import { NextRequest, NextResponse } from "next/server";
import { deleteObjectFromR2, getR2Config } from "@/lib/r2";
import { getAdminSupabase, isSuperAdminCaller } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DEFAULT_DAYS = 90;
const BATCH_LIMIT = 500;

interface OldOriginalRow {
  id: string;
  original_path: string;
}

function parseDays(raw: unknown): number {
  const num = typeof raw === "string" ? Number.parseInt(raw, 10) : Number(raw);
  if (!Number.isFinite(num) || num < 1) return DEFAULT_DAYS;
  return Math.min(Math.floor(num), 3650);
}

function getCutoffIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function isSafeKey(key: string): boolean {
  return Boolean(key) && !key.split("/").some((seg) => !seg || seg === "." || seg === "..");
}

export async function GET(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Server auth is not configured (missing SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 503 }
    );
  }

  const authorized = await isSuperAdminCaller(request, admin);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "Super Admin access required." },
      { status: 403 }
    );
  }

  const days = parseDays(request.nextUrl.searchParams.get("days") ?? DEFAULT_DAYS);
  const cutoffIso = getCutoffIso(days);

  const { data, count, error } = await admin
    .from("photos")
    .select("id, original_path", { count: "exact" })
    .not("original_path", "is", null)
    .lt("created_at", cutoffIso)
    .limit(1000);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const rows = (data as OldOriginalRow[] | null) ?? [];
  const r2Count = rows.filter((r) => r.original_path?.startsWith("r2:")).length;
  const supabaseCount = rows.length - r2Count;
  const totalCount = typeof count === "number" ? count : rows.length;

  return NextResponse.json({
    ok: true,
    days,
    cutoffIso,
    count: totalCount,
    r2Count,
    supabaseCount
  });
}

export async function POST(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Server auth is not configured (missing SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 503 }
    );
  }

  const authorized = await isSuperAdminCaller(request, admin);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "Super Admin access required." },
      { status: 403 }
    );
  }

  let rawDays: unknown = DEFAULT_DAYS;
  try {
    const body = (await request.json()) as { days?: unknown };
    if (body?.days !== undefined) rawDays = body.days;
  } catch {
    // Allow empty POST body using default days
  }

  const days = parseDays(rawDays);
  const cutoffIso = getCutoffIso(days);

  const { data, error } = await admin
    .from("photos")
    .select("id, original_path")
    .not("original_path", "is", null)
    .lt("created_at", cutoffIso)
    .order("created_at", { ascending: true })
    .limit(BATCH_LIMIT);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const rows = (data as OldOriginalRow[] | null) ?? [];
  if (!rows.length) {
    return NextResponse.json({
      ok: true,
      days,
      clearedIds: [],
      deletedCount: 0,
      failedCount: 0,
      remainingCount: 0
    });
  }

  const r2 = getR2Config();
  const r2Rows = rows.filter((r) => r.original_path.startsWith("r2:"));
  const sbRows = rows.filter((r) => !r.original_path.startsWith("r2:"));

  const clearedIds: string[] = [];
  let failedCount = 0;

  if (r2Rows.length) {
    if (!r2) {
      failedCount += r2Rows.length;
    } else {
      const results = await Promise.allSettled(
        r2Rows.map(async (row) => {
          const key = row.original_path.slice(3).replace(/^\/+/, "");
          if (!isSafeKey(key)) {
            throw new Error("Invalid R2 key");
          }
          await deleteObjectFromR2({
            config: r2,
            bucket: r2.originalsBucketName,
            key
          });
          return row.id;
        })
      );

      for (const res of results) {
        if (res.status === "fulfilled") {
          clearedIds.push(res.value);
        } else {
          failedCount += 1;
        }
      }
    }
  }

  if (sbRows.length) {
    const validSbRows = sbRows.filter((row) =>
      isSafeKey(row.original_path.replace(/^\/+/, ""))
    );
    const paths = validSbRows.map((row) => row.original_path.replace(/^\/+/, ""));
    if (paths.length) {
      const { error: removeErr } = await admin.storage.from("originals").remove(paths);
      if (removeErr) {
        failedCount += validSbRows.length;
      } else {
        for (const row of validSbRows) {
          clearedIds.push(row.id);
        }
      }
    }
  }

  if (clearedIds.length) {
    const { error: updateErr } = await admin
      .from("photos")
      .update({ original_path: null })
      .in("id", clearedIds);

    if (updateErr) {
      return NextResponse.json(
        {
          ok: false,
          error: `Storage files removed, but DB update failed: ${updateErr.message}`
        },
        { status: 500 }
      );
    }
  }

  const { count: remainingCount } = await admin
    .from("photos")
    .select("id", { count: "exact", head: true })
    .not("original_path", "is", null)
    .lt("created_at", cutoffIso);

  return NextResponse.json({
    ok: failedCount === 0,
    days,
    clearedIds,
    deletedCount: clearedIds.length,
    failedCount,
    remainingCount: typeof remainingCount === "number" ? remainingCount : 0
  });
}
