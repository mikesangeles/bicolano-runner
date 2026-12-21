import { NextRequest, NextResponse } from "next/server";
import { getR2Config, encodeS3Key, putObjectToR2 } from "@/lib/r2";
import { getAdminSupabase, isActiveCrewCaller } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type AllowedBucket = "race-photos" | "merch-assets" | "originals";
const ALLOWED_BUCKETS = new Set<AllowedBucket>([
  "race-photos",
  "merch-assets",
  "originals"
]);

function sanitizeStoragePath(raw: string): string | null {
  const cleaned = raw.trim().replace(/^\/+/, "").replace(/\/{2,}/g, "/");
  if (!cleaned) return null;
  const segments = cleaned.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  return cleaned;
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
      { ok: false, error: "Active crew login required to upload media." },
      { status: 403 }
    );
  }

  const r2 = getR2Config();
  if (!r2) {
    return NextResponse.json({ ok: false, enabled: false }, { status: 200 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, enabled: true, error: "Invalid multipart form data." },
      { status: 400 }
    );
  }

  const rawBucket = formData.get("bucket");
  const rawPath = formData.get("path");
  const fileEntry = formData.get("file");

  if (typeof rawBucket !== "string" || !ALLOWED_BUCKETS.has(rawBucket as AllowedBucket)) {
    return NextResponse.json(
      { ok: false, enabled: true, error: "Invalid storage bucket." },
      { status: 400 }
    );
  }

  if (typeof rawPath !== "string") {
    return NextResponse.json(
      { ok: false, enabled: true, error: "Storage path is required." },
      { status: 400 }
    );
  }

  const cleanPath = sanitizeStoragePath(rawPath);
  if (!cleanPath) {
    return NextResponse.json(
      { ok: false, enabled: true, error: "Invalid storage path." },
      { status: 400 }
    );
  }

  if (!(fileEntry instanceof Blob) || fileEntry.size === 0) {
    return NextResponse.json(
      { ok: false, enabled: true, error: "File payload is required." },
      { status: 400 }
    );
  }

  const bucket = rawBucket as AllowedBucket;
  const contentType = fileEntry.type || "image/jpeg";
  const body = Buffer.from(await fileEntry.arrayBuffer());

  try {
    if (bucket === "originals") {
      const hasSeparateOriginalsBucket =
        r2.originalsBucketName !== r2.bucketName;
      const targetBucket = r2.originalsBucketName;
      const targetKey = hasSeparateOriginalsBucket
        ? cleanPath
        : `originals/${cleanPath}`;

      await putObjectToR2({
        config: r2,
        bucket: targetBucket,
        key: targetKey,
        body,
        contentType,
        cacheControl: "private, max-age=31536000"
      });

      return NextResponse.json({
        ok: true,
        enabled: true,
        path: `r2:${targetKey}`
      });
    }

    const targetKey = bucket === "merch-assets" ? `merch/${cleanPath}` : cleanPath;

    await putObjectToR2({
      config: r2,
      bucket: r2.bucketName,
      key: targetKey,
      body,
      contentType,
      cacheControl: "public, max-age=31536000, immutable"
    });

    const publicUrl = `${r2.publicUrl}/${encodeS3Key(targetKey)}`;
    return NextResponse.json({
      ok: true,
      enabled: true,
      url: publicUrl
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        enabled: true,
        error: err instanceof Error ? err.message : "R2 upload failed."
      },
      { status: 502 }
    );
  }
}
