import { NextRequest, NextResponse } from "next/server";
import { deleteObjectFromR2, getR2Config } from "@/lib/r2";
import { getAdminSupabase, isActiveCrewCaller } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface DeleteBody {
  previewUrl?: string | null;
  originalPath?: string | null;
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
    if (!clean) return null;
    if (clean.split("/").some((seg) => !seg || seg === "." || seg === "..")) {
      return null;
    }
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

export async function POST(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Server auth is not configured (missing SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 503 }
    );
  }

  const authorized = await isActiveCrewCaller(request, admin);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "Active crew login required to delete media." },
      { status: 403 }
    );
  }

  const r2 = getR2Config();
  if (!r2) {
    return NextResponse.json({ ok: true, enabled: false, deleted: 0 });
  }

  let body: DeleteBody;
  try {
    body = (await request.json()) as DeleteBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }

  const tasks: Array<Promise<void>> = [];

  if (typeof body.previewUrl === "string" && body.previewUrl.trim()) {
    const previewKey = extractR2KeyFromPublicUrl(body.previewUrl.trim(), r2.publicUrl);
    if (previewKey) {
      tasks.push(
        deleteObjectFromR2({
          config: r2,
          bucket: r2.bucketName,
          key: previewKey
        })
      );
      if (hasThumbParam(body.previewUrl) && !previewKey.startsWith("thumbs/")) {
        tasks.push(
          deleteObjectFromR2({
            config: r2,
            bucket: r2.bucketName,
            key: `thumbs/${previewKey}`
          })
        );
      }
    }
  }

  if (typeof body.originalPath === "string" && body.originalPath.startsWith("r2:")) {
    const originalKey = body.originalPath.slice(3).replace(/^\/+/, "");
    if (
      originalKey &&
      !originalKey.split("/").some((seg) => !seg || seg === "." || seg === "..")
    ) {
      tasks.push(
        deleteObjectFromR2({
          config: r2,
          bucket: r2.originalsBucketName,
          key: originalKey
        })
      );
    }
  }

  const results = await Promise.allSettled(tasks);
  const deleted = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.filter((r) => r.status === "rejected").length;

  return NextResponse.json({
    ok: failed === 0,
    enabled: true,
    deleted,
    failed
  });
}
