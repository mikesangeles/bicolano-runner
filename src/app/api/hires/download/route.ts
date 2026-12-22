import { NextRequest, NextResponse } from "next/server";
import { getR2Config, presignR2GetUrl } from "@/lib/r2";
import { getAdminSupabase, isActiveCrewCaller } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";

interface PhotoRow {
  id: string;
  event_id: string;
  bib_numbers: string[] | null;
  original_path: string | null;
}

interface EventRow {
  id: string;
  name: string;
  status: string;
  free_hires_download: boolean | null;
}

interface UnlockRow {
  id: string;
  photo_id: string | null;
  event_id: string | null;
  bib_number: string;
  request_type: string;
}

interface HiResPostBody {
  photoId?: string;
  gcashRef?: string;
}

async function authorizeAndSignHiRes(
  request: NextRequest,
  photoId: string,
  gcashRef?: string
): Promise<
  | { ok: true; downloadUrl: string; filename: string; unlockedPhotoIds: string[] }
  | { ok: false; status: number; error: string }
> {
  const admin = getAdminSupabase();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: "Hi-Res vault is not configured yet (missing SUPABASE_SERVICE_ROLE_KEY)."
    };
  }

  const { data: photoData, error: photoErr } = await admin
    .from("photos")
    .select("id, event_id, bib_numbers, original_path")
    .eq("id", photoId.trim())
    .maybeSingle();

  if (photoErr || !photoData) {
    return { ok: false, status: 404, error: "Photo not found." };
  }

  const photo = photoData as PhotoRow;
  if (!photo.original_path) {
    return {
      ok: false,
      status: 404,
      error: "Clean Hi-Res original was not uploaded for this photo."
    };
  }

  const { data: eventData } = await admin
    .from("events")
    .select("id, name, status, free_hires_download")
    .eq("id", photo.event_id)
    .maybeSingle();

  const event = eventData as EventRow | null;
  const bibs = Array.isArray(photo.bib_numbers) ? photo.bib_numbers : [];

  let authorized = Boolean(
    event && event.status !== "archived" && event.free_hires_download
  );
  const unlockedIds = new Set<string>([photo.id]);

  if (!authorized) {
    authorized = await isActiveCrewCaller(request, admin);
  }

  const cleanRef = gcashRef?.trim() ?? "";
  if (cleanRef) {
    const { data: reqRows } = await admin
      .from("unlock_requests")
      .select("id, photo_id, event_id, bib_number, request_type")
      .eq("status", "approved")
      .ilike("gcash_ref", cleanRef);

    const rows = (reqRows as UnlockRow[] | null) ?? [];
    for (const row of rows) {
      const directMatch = row.photo_id === photo.id;
      const bundleMatch =
        row.request_type === "bib_bundle" &&
        row.event_id === photo.event_id &&
        bibs.includes(row.bib_number);

      if (directMatch || bundleMatch) {
        authorized = true;
      }

      if (bundleMatch && row.event_id) {
        const { data: bundlePhotos } = await admin
          .from("photos")
          .select("id")
          .eq("event_id", row.event_id)
          .contains("bib_numbers", [row.bib_number]);

        const matchingRows = (bundlePhotos as Array<{ id: string }> | null) ?? [];
        for (const matchRow of matchingRows) {
          unlockedIds.add(matchRow.id);
        }
      }
    }
  }

  if (!authorized) {
    return {
      ok: false,
      status: 403,
      error:
        "This photo is not unlocked yet. Submit your GCash Ref # and wait for Mike to approve it, or double-check your Ref #."
    };
  }

  const safeBib = (bibs[0] || "Photo").replace(/[^a-zA-Z0-9_-]/g, "");
  const filename = `BicolanoRunner_Bib${safeBib}_HiRes.jpg`;

  if (photo.original_path.startsWith("r2:")) {
    const r2Key = photo.original_path.slice(3).replace(/^\/+/, "");
    const r2 = getR2Config();
    if (!r2) {
      return {
        ok: false,
        status: 503,
        error: "Cloudflare R2 storage is not configured (missing R2 env vars)."
      };
    }

    const signedUrl = presignR2GetUrl({
      config: r2,
      bucket: r2.originalsBucketName,
      key: r2Key,
      expiresSeconds: 600,
      downloadFilename: filename
    });

    return {
      ok: true,
      downloadUrl: signedUrl,
      filename,
      unlockedPhotoIds: Array.from(unlockedIds)
    };
  }

  const { data: signed, error: signErr } = await admin.storage
    .from("originals")
    .createSignedUrl(photo.original_path, 600, { download: filename });

  if (signErr || !signed?.signedUrl) {
    return {
      ok: false,
      status: 500,
      error: signErr?.message || "Failed to generate Hi-Res download link."
    };
  }

  return {
    ok: true,
    downloadUrl: signed.signedUrl,
    filename,
    unlockedPhotoIds: Array.from(unlockedIds)
  };
}

export async function POST(request: NextRequest) {
  let body: HiResPostBody;
  try {
    body = (await request.json()) as HiResPostBody;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const photoId = typeof body.photoId === "string" ? body.photoId.trim() : "";
  if (!photoId) {
    return NextResponse.json({ error: "Photo ID is required." }, { status: 400 });
  }

  const gcashRef = typeof body.gcashRef === "string" ? body.gcashRef : undefined;
  const result = await authorizeAndSignHiRes(request, photoId, gcashRef);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const proxyParams = new URLSearchParams({ photoId });
  if (gcashRef?.trim()) {
    proxyParams.set("ref", gcashRef.trim());
  }

  return NextResponse.json({
    ok: true,
    downloadUrl: `/api/hires/download?${proxyParams.toString()}`,
    filename: result.filename,
    unlockedPhotoIds: result.unlockedPhotoIds
  });
}

export async function GET(request: NextRequest) {
  const photoId = request.nextUrl.searchParams.get("photoId")?.trim() ?? "";
  const ref = request.nextUrl.searchParams.get("ref") ?? undefined;

  if (!photoId) {
    return NextResponse.json({ error: "Photo ID is required." }, { status: 400 });
  }

  const result = await authorizeAndSignHiRes(request, photoId, ref);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  // Stream the file server-side so in-app browsers (e.g. Facebook/Messenger)
  // appending ?fbclid=... never invalidate the presigned R2/Supabase signature.
  const upstream = await fetch(result.downloadUrl, { cache: "no-store" });
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: "Failed to fetch Hi-Res file from storage." },
      { status: upstream.status === 404 ? 404 : 502 }
    );
  }

  const safeFilename = result.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
    "Content-Disposition": `attachment; filename="${safeFilename}"`,
    "Cache-Control": "private, no-store"
  });
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) {
    headers.set("Content-Length", contentLength);
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers
  });
}
