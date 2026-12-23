import { NextRequest, NextResponse } from "next/server";
import { deleteObjectFromR2, getR2Config } from "@/lib/r2";
import { getAdminSupabase, isSuperAdminCaller } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BATCH_LIMIT = 500;

interface EventPhotoRow {
  id: string;
  preview_url: string;
  original_path: string | null;
}

function isSafeKey(key: string): boolean {
  return Boolean(key) && !key.split("/").some((seg) => !seg || seg === "." || seg === "..");
}

function extractR2KeyFromPublicUrl(url: string, publicBaseUrl: string): string | null {
  if (!url) return null;
  try {
    const target = new URL(url);
    const base = new URL(publicBaseUrl);
    if (target.origin !== base.origin) return null;

    const basePath = base.pathname.replace(/\/+$/, "");
    let pathname = decodeURIComponent(target.pathname);
    if (basePath && pathname.startsWith(basePath)) {
      pathname = pathname.slice(basePath.length);
    }
    const clean = pathname.replace(/^\/+/, "");
    if (!isSafeKey(clean)) return null;
    return clean;
  } catch {
    return null;
  }
}

function hasThumbParam(url: string): boolean {
  try {
    return new URL(url).searchParams.get("thumb") === "1";
  } catch {
    return false;
  }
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

  const eventId = request.nextUrl.searchParams.get("eventId")?.trim() ?? "";
  if (!eventId) {
    return NextResponse.json({ ok: false, error: "eventId is required." }, { status: 400 });
  }

  const [totalRes, hiResRes] = await Promise.all([
    admin
      .from("photos")
      .select("id", { count: "exact", head: true })
      .eq("event_id", eventId),
    admin
      .from("photos")
      .select("id", { count: "exact", head: true })
      .eq("event_id", eventId)
      .not("original_path", "is", null)
  ]);

  if (totalRes.error) {
    return NextResponse.json({ ok: false, error: totalRes.error.message }, { status: 500 });
  }
  if (hiResRes.error) {
    return NextResponse.json({ ok: false, error: hiResRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    eventId,
    photoCount: typeof totalRes.count === "number" ? totalRes.count : 0,
    hiResCount: typeof hiResRes.count === "number" ? hiResRes.count : 0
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

  let body: { eventId?: unknown; mode?: unknown };
  try {
    body = (await request.json()) as { eventId?: unknown; mode?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }

  const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
  const mode = body.mode === "delete_all" ? "delete_all" : body.mode === "hires_only" ? "hires_only" : "";

  if (!eventId) {
    return NextResponse.json({ ok: false, error: "eventId is required." }, { status: 400 });
  }
  if (!mode) {
    return NextResponse.json(
      { ok: false, error: "mode must be 'hires_only' or 'delete_all'." },
      { status: 400 }
    );
  }

  const r2 = getR2Config();

  if (mode === "hires_only") {
    const { data, error } = await admin
      .from("photos")
      .select("id, preview_url, original_path")
      .eq("event_id", eventId)
      .not("original_path", "is", null)
      .order("created_at", { ascending: true })
      .limit(BATCH_LIMIT);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const rows = (data as EventPhotoRow[] | null) ?? [];
    if (!rows.length) {
      return NextResponse.json({
        ok: true,
        eventId,
        mode,
        clearedIds: [],
        deletedCount: 0,
        failedCount: 0,
        remainingCount: 0
      });
    }

    const r2Rows = rows.filter((r) => r.original_path?.startsWith("r2:"));
    const sbRows = rows.filter((r) => r.original_path && !r.original_path.startsWith("r2:"));
    const clearedIds: string[] = [];
    let failedCount = 0;

    if (r2Rows.length) {
      if (!r2) {
        failedCount += r2Rows.length;
      } else {
        const results = await Promise.allSettled(
          r2Rows.map(async (row) => {
            const key = (row.original_path as string).slice(3).replace(/^\/+/, "");
            if (!isSafeKey(key)) throw new Error("Invalid R2 key");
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
        isSafeKey((row.original_path as string).replace(/^\/+/, ""))
      );
      const paths = validSbRows.map((row) =>
        (row.original_path as string).replace(/^\/+/, "")
      );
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
      .eq("event_id", eventId)
      .not("original_path", "is", null);

    return NextResponse.json({
      ok: failedCount === 0,
      eventId,
      mode,
      clearedIds,
      deletedCount: clearedIds.length,
      failedCount,
      remainingCount: typeof remainingCount === "number" ? remainingCount : 0
    });
  }

  // mode === "delete_all"
  const { data, error } = await admin
    .from("photos")
    .select("id, preview_url, original_path")
    .eq("event_id", eventId)
    .order("created_at", { ascending: true })
    .limit(BATCH_LIMIT);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const rows = (data as EventPhotoRow[] | null) ?? [];
  if (!rows.length) {
    return NextResponse.json({
      ok: true,
      eventId,
      mode,
      clearedIds: [],
      deletedCount: 0,
      failedCount: 0,
      remainingCount: 0
    });
  }

  const sbOriginalPaths: string[] = [];
  const r2Tasks: Array<Promise<void>> = [];

  for (const row of rows) {
    if (r2 && row.preview_url) {
      const previewKey = extractR2KeyFromPublicUrl(row.preview_url.trim(), r2.publicUrl);
      if (previewKey) {
        r2Tasks.push(
          deleteObjectFromR2({
            config: r2,
            bucket: r2.bucketName,
            key: previewKey
          })
        );
        if (hasThumbParam(row.preview_url) && !previewKey.startsWith("thumbs/")) {
          r2Tasks.push(
            deleteObjectFromR2({
              config: r2,
              bucket: r2.bucketName,
              key: `thumbs/${previewKey}`
            })
          );
        }
      }
    }

    if (row.original_path) {
      if (row.original_path.startsWith("r2:")) {
        if (r2) {
          const origKey = row.original_path.slice(3).replace(/^\/+/, "");
          if (isSafeKey(origKey)) {
            r2Tasks.push(
              deleteObjectFromR2({
                config: r2,
                bucket: r2.originalsBucketName,
                key: origKey
              })
            );
          }
        }
      } else {
        const cleanPath = row.original_path.replace(/^\/+/, "");
        if (isSafeKey(cleanPath)) {
          sbOriginalPaths.push(cleanPath);
        }
      }
    }
  }

  let failedCount = 0;

  if (r2Tasks.length) {
    const r2Results = await Promise.allSettled(r2Tasks);
    failedCount += r2Results.filter((r) => r.status === "rejected").length;
  }

  if (sbOriginalPaths.length) {
    const { error: removeErr } = await admin.storage
      .from("originals")
      .remove(sbOriginalPaths);
    if (removeErr) {
      failedCount += sbOriginalPaths.length;
    }
  }

  const deletedIds = rows.map((r) => r.id);
  const { error: deleteErr } = await admin
    .from("photos")
    .delete()
    .in("id", deletedIds);

  if (deleteErr) {
    return NextResponse.json(
      { ok: false, error: deleteErr.message },
      { status: 500 }
    );
  }

  const { count: remainingCount } = await admin
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId);

  return NextResponse.json({
    ok: failedCount === 0,
    eventId,
    mode,
    clearedIds: deletedIds,
    deletedCount: deletedIds.length,
    failedCount,
    remainingCount: typeof remainingCount === "number" ? remainingCount : 0
  });
}
