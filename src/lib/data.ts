import {
  DEMO_CLUBS,
  DEMO_EVENTS,
  DEMO_MERCH,
  DEMO_ORDERS,
  DEMO_PHOTOGRAPHERS,
  DEMO_PHOTOS,
  DEMO_SETTINGS,
  DEMO_UNLOCK_REQUESTS
} from "@/lib/demo-data";
import { createBrowserSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type {
  AppSettings,
  MerchOrder,
  MerchProduct,
  Photographer,
  RaceEvent,
  RacePhoto,
  RunningClub,
  UnlockRequest
} from "@/types/database";

export const PHOTOS_PAGE_SIZE = 500;

export interface PhotoStatRow {
  id: string;
  event_id: string;
  photographer_id: string;
  free_downloads: number;
  votes: number;
}

export interface AppDataBundle {
  settings: AppSettings;
  photographers: Photographer[];
  events: RaceEvent[];
  photos: RacePhoto[];
  photoStats: PhotoStatRow[];
  totalPhotosCount: number | null;
  hasMorePhotos: boolean;
  merch: MerchProduct[];
  clubs: RunningClub[];
  isLive: boolean;
}

export async function fetchAllPhotoStats(): Promise<PhotoStatRow[]> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return DEMO_PHOTOS.map((p) => ({
      id: p.id,
      event_id: p.event_id,
      photographer_id: p.photographer_id,
      free_downloads: p.free_downloads,
      votes: p.votes
    }));
  }

  const all: PhotoStatRow[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("photos")
      .select("id, event_id, photographer_id, free_downloads, votes")
      .range(offset, offset + pageSize - 1);

    if (error || !data || data.length === 0) {
      break;
    }

    all.push(...(data as PhotoStatRow[]));
    if (data.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return all;
}

export async function fetchInitialAppBundle(): Promise<AppDataBundle> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return {
      settings: DEMO_SETTINGS,
      photographers: DEMO_PHOTOGRAPHERS,
      events: DEMO_EVENTS,
      photos: DEMO_PHOTOS,
      photoStats: DEMO_PHOTOS.map((p) => ({
        id: p.id,
        event_id: p.event_id,
        photographer_id: p.photographer_id,
        free_downloads: p.free_downloads,
        votes: p.votes
      })),
      totalPhotosCount: DEMO_PHOTOS.length,
      hasMorePhotos: false,
      merch: DEMO_MERCH,
      clubs: DEMO_CLUBS,
      isLive: false
    };
  }

  try {
    const [settingsRes, pgRes, evRes, phRes, merchRes, clubRes, statsRows] =
      await Promise.all([
        supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("photographers").select("*").order("created_at", { ascending: true }),
        supabase.from("events").select("*").order("event_date", { ascending: false }),
        supabase
          .from("photos")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false })
          .range(0, PHOTOS_PAGE_SIZE - 1),
        supabase.from("merch_products").select("*").order("sort_order", { ascending: true }),
        supabase.from("running_clubs").select("*").order("name", { ascending: true }),
        fetchAllPhotoStats()
      ]);

    const initialPhotos = (phRes.data as RacePhoto[] | null) ?? [];
    const totalCount = typeof phRes.count === "number" ? phRes.count : null;
    const hasMore =
      totalCount !== null
        ? initialPhotos.length < totalCount
        : initialPhotos.length >= PHOTOS_PAGE_SIZE;

    return {
      settings: (settingsRes.data as AppSettings | null) ?? DEMO_SETTINGS,
      photographers: (pgRes.data as Photographer[] | null)?.length
        ? (pgRes.data as Photographer[])
        : DEMO_PHOTOGRAPHERS,
      events: (evRes.data as RaceEvent[] | null)?.length
        ? (evRes.data as RaceEvent[])
        : DEMO_EVENTS,
      photos: initialPhotos,
      photoStats: statsRows,
      totalPhotosCount: totalCount,
      hasMorePhotos: hasMore,
      merch: (merchRes.data as MerchProduct[] | null)?.length
        ? (merchRes.data as MerchProduct[])
        : DEMO_MERCH,
      clubs: (clubRes.data as RunningClub[] | null)?.length
        ? (clubRes.data as RunningClub[])
        : DEMO_CLUBS,
      isLive: true
    };
  } catch {
    return {
      settings: DEMO_SETTINGS,
      photographers: DEMO_PHOTOGRAPHERS,
      events: DEMO_EVENTS,
      photos: DEMO_PHOTOS,
      photoStats: DEMO_PHOTOS.map((p) => ({
        id: p.id,
        event_id: p.event_id,
        photographer_id: p.photographer_id,
        free_downloads: p.free_downloads,
        votes: p.votes
      })),
      totalPhotosCount: DEMO_PHOTOS.length,
      hasMorePhotos: false,
      merch: DEMO_MERCH,
      clubs: DEMO_CLUBS,
      isLive: false
    };
  }
}

export async function fetchMorePhotos(
  offset: number,
  limit = PHOTOS_PAGE_SIZE
): Promise<{ photos: RacePhoto[]; totalCount: number | null; hasMore: boolean }> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return { photos: [], totalCount: null, hasMore: false };
  }

  const start = Math.max(0, offset);
  const end = start + Math.max(1, limit) - 1;
  const { data, count, error } = await supabase
    .from("photos")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(start, end);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data as RacePhoto[] | null) ?? [];
  const totalCount = typeof count === "number" ? count : null;
  const hasMore =
    totalCount !== null ? start + rows.length < totalCount : rows.length >= limit;

  return { photos: rows, totalCount, hasMore };
}

export async function searchPhotosInDatabase(params: {
  bib?: string;
  eventId?: string;
  photographerId?: string;
  limit?: number;
}): Promise<RacePhoto[]> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return [];

  const cleanBib = params.bib?.trim().replace(/^#/, "") ?? "";
  const isBibQuery = /^(?:\d+|\d{1,5}-\d{1,5})$/.test(cleanBib);
  const hasEvent = Boolean(params.eventId && params.eventId !== "all");
  const hasPg = Boolean(params.photographerId && params.photographerId !== "all");

  if (!isBibQuery && !hasEvent && !hasPg) {
    return [];
  }

  // For bib queries (e.g. "23", "60-22"), scan lightweight (id, bib_numbers) rows
  // across all uploaded photos so partial matches like "123" or "60-23" are found
  // immediately without clicking Load More.
  if (isBibQuery) {
    const needle = cleanBib.toLowerCase();
    const pageSize = 1000;
    const maxScanRows = 10000;
    const matchedIds: string[] = [];
    const maxResults = params.limit ?? 1000;

    for (let offset = 0; offset < maxScanRows; offset += pageSize) {
      let scanQuery = supabase
        .from("photos")
        .select("id, bib_numbers")
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (hasEvent && params.eventId) {
        scanQuery = scanQuery.eq("event_id", params.eventId);
      }
      if (hasPg && params.photographerId) {
        scanQuery = scanQuery.eq("photographer_id", params.photographerId);
      }

      const { data, error } = await scanQuery;
      if (error || !data || data.length === 0) break;

      for (const row of data as Array<{ id: string; bib_numbers: string[] | null }>) {
        if (
          Array.isArray(row.bib_numbers) &&
          row.bib_numbers.some((b) => String(b).toLowerCase().includes(needle))
        ) {
          matchedIds.push(row.id);
          if (matchedIds.length >= maxResults) break;
        }
      }

      if (matchedIds.length >= maxResults || data.length < pageSize) break;
    }

    if (matchedIds.length === 0) return [];
    return fetchPhotosByIds(matchedIds);
  }

  let query = supabase
    .from("photos")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 1000);

  if (hasEvent && params.eventId) {
    query = query.eq("event_id", params.eventId);
  }
  if (hasPg && params.photographerId) {
    query = query.eq("photographer_id", params.photographerId);
  }

  const { data, error } = await query;
  if (error) return [];
  return (data as RacePhoto[] | null) ?? [];
}

export async function fetchPhotoById(photoId: string): Promise<RacePhoto | null> {
  const cleanId = photoId.trim();
  if (!cleanId) return null;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("photos")
    .select("*")
    .eq("id", cleanId)
    .maybeSingle();
  if (error || !data) return null;
  return data as RacePhoto;
}

export async function fetchPhotosByIds(photoIds: string[]): Promise<RacePhoto[]> {
  const uniqueIds = Array.from(new Set(photoIds.map((id) => id.trim()).filter(Boolean)));
  if (!uniqueIds.length) return [];
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return [];

  const results: RacePhoto[] = [];
  const chunkSize = 100;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from("photos")
      .select("*")
      .in("id", chunk);
    if (!error && data) {
      results.push(...(data as RacePhoto[]));
    }
  }
  return results;
}

export interface FaceIndexedPhotoLite {
  id: string;
  event_id: string;
  photographer_id: string;
  face_descriptors: number[][];
}

export async function fetchAllFaceIndexedPhotos(params?: {
  eventId?: string;
  photographerId?: string;
}): Promise<FaceIndexedPhotoLite[]> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return [];

  const hasEvent = Boolean(params?.eventId && params.eventId !== "all");
  const hasPg = Boolean(params?.photographerId && params.photographerId !== "all");

  const pageSize = 500;
  const maxRows = 10000;
  const collected: FaceIndexedPhotoLite[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    let query = supabase
      .from("photos")
      .select("id, event_id, photographer_id, face_descriptors")
      .not("face_descriptors", "is", null)
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (hasEvent && params?.eventId) {
      query = query.eq("event_id", params.eventId);
    }
    if (hasPg && params?.photographerId) {
      query = query.eq("photographer_id", params.photographerId);
    }

    const { data, error } = await query;
    if (error || !data || data.length === 0) break;

    for (const row of data as Array<{
      id: string;
      event_id: string;
      photographer_id: string;
      face_descriptors: number[][] | null;
    }>) {
      if (Array.isArray(row.face_descriptors) && row.face_descriptors.length > 0) {
        collected.push({
          id: row.id,
          event_id: row.event_id,
          photographer_id: row.photographer_id,
          face_descriptors: row.face_descriptors
        });
      }
    }

    if (data.length < pageSize) break;
  }

  return collected;
}

export async function fetchAdminTransactions(): Promise<{
  unlockRequests: UnlockRequest[];
  orders: MerchOrder[];
}> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return {
      unlockRequests: DEMO_UNLOCK_REQUESTS,
      orders: DEMO_ORDERS
    };
  }

  const [reqRes, ordRes] = await Promise.all([
    supabase.from("unlock_requests").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("merch_orders").select("*").order("created_at", { ascending: false }).limit(100)
  ]);

  return {
    unlockRequests: (reqRes.data as UnlockRequest[] | null) ?? [],
    orders: (ordRes.data as MerchOrder[] | null) ?? []
  };
}

export function isBakedPreviewUrl(url: string): boolean {
  if (!url) return false;
  if (url.includes("/storage/v1/object/")) return true;
  if (url.includes(".r2.dev") || url.includes(".r2.cloudflarestorage.com")) return true;
  return /^https?:\/\//i.test(url);
}

export function getThumbUrl(previewUrl: string): string {
  if (!previewUrl) return previewUrl;
  try {
    const parsed = new URL(previewUrl);
    if (parsed.searchParams.get("thumb") !== "1") {
      return previewUrl;
    }

    const supabaseMarker = "/storage/v1/object/public/race-photos/";
    const markerIdx = parsed.pathname.indexOf(supabaseMarker);
    if (markerIdx !== -1) {
      const objectPath = parsed.pathname.slice(markerIdx + supabaseMarker.length);
      if (objectPath && !objectPath.startsWith("thumbs/")) {
        parsed.pathname =
          parsed.pathname.slice(0, markerIdx + supabaseMarker.length) +
          `thumbs/${objectPath}`;
      }
      parsed.searchParams.delete("thumb");
      return parsed.toString();
    }

    const trimmedPath = parsed.pathname.replace(/^\/+/, "");
    if (trimmedPath && !trimmedPath.startsWith("thumbs/")) {
      parsed.pathname = `/thumbs/${trimmedPath}`;
    }
    parsed.searchParams.delete("thumb");
    return parsed.toString();
  } catch {
    return previewUrl;
  }
}

export async function uploadFileToBucket(
  bucket: "race-photos" | "merch-assets" | "receipts" | "originals",
  path: string,
  file: Blob | File
): Promise<string | null> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;

  // Anonymous runner payment receipts always go directly to Supabase Storage.
  if (bucket !== "receipts") {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    if (accessToken) {
      type R2UploadResponse = {
        ok?: boolean;
        enabled?: boolean;
        url?: string;
        path?: string;
        error?: string;
      };

      const attempt: { resOk: boolean; payload: R2UploadResponse | null } = await (async () => {
        try {
          const formData = new FormData();
          formData.append("bucket", bucket);
          formData.append("path", path);
          formData.append("file", file, path.split("/").pop() || "upload.jpg");

          const res = await fetch("/api/storage/upload", {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
            body: formData
          });
          const data = (await res.json().catch(() => null)) as R2UploadResponse | null;
          return { resOk: res.ok, payload: data };
        } catch {
          // Network or unconfigured route fallback to Supabase Storage.
          return { resOk: false, payload: null };
        }
      })();

      if (attempt.payload?.enabled === true) {
        if (attempt.resOk && attempt.payload.ok) {
          return bucket === "originals"
            ? attempt.payload.path ?? null
            : attempt.payload.url ?? null;
        }
        throw new Error(attempt.payload.error || "Cloudflare R2 upload failed.");
      }
    }
  }

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: true,
    cacheControl: "31536000",
    contentType: file.type || "image/jpeg"
  });
  if (error) {
    throw new Error(error.message);
  }
  if (bucket === "receipts" || bucket === "originals") {
    return path;
  }
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

export async function recordPhotoVote(photoId: string): Promise<number | null> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("increment_photo_vote", { p_photo_id: photoId });
  return typeof data === "number" ? data : null;
}

export async function recordPhotoDownload(photoId: string): Promise<number | null> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("increment_photo_download", { p_photo_id: photoId });
  return typeof data === "number" ? data : null;
}

export async function recordEventRsvp(eventId: string): Promise<number | null> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("increment_event_rsvp", { p_event_id: eventId });
  return typeof data === "number" ? data : null;
}

export function formatPeso(amount: number): string {
  return `₱${Math.round(amount).toLocaleString("en-US")}`;
}

export { isSupabaseConfigured };
