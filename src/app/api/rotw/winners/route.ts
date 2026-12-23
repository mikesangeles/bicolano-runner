import { NextRequest, NextResponse } from "next/server";
import { getActiveCrewCaller, getAdminSupabase } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface WinnerRow {
  id: string;
  week_start: string;
  week_end: string;
  photo_id: string;
  photographer_id: string | null;
  event_id: string | null;
  bib_number: string;
  verified_votes: number;
  status: "pending" | "approved" | "rejected";
  validated_by: string | null;
  validated_at: string | null;
  note: string | null;
  created_at: string;
}

interface PhotoLiteRow {
  id: string;
  event_id: string;
  photographer_id: string;
  bib_numbers: string[] | null;
  preview_url: string;
  votes: number;
  created_at: string;
}

function getCurrentWeekBounds(): { weekStart: string; weekEnd: string } {
  // Use Philippine Time (UTC+8) so Monday-Sunday weeks match local race schedules.
  const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
  const phtNow = new Date(Date.now() + PHT_OFFSET_MS);
  const day = phtNow.getUTCDay(); // 0 = Sun, 1 = Mon...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    Date.UTC(phtNow.getUTCFullYear(), phtNow.getUTCMonth(), phtNow.getUTCDate() + diffToMonday)
  );
  const sunday = new Date(
    Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 6)
  );
  return {
    weekStart: monday.toISOString().slice(0, 10),
    weekEnd: sunday.toISOString().slice(0, 10)
  };
}

export async function GET(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ ok: true, enabled: false, officialWinner: null });
  }

  const isAdminMode = request.nextUrl.searchParams.get("admin") === "1";

  // Check if migration 005 tables exist
  const { data: winnerRows, error: winnerErr } = await admin
    .from("runner_of_week_winners")
    .select("*")
    .order("week_end", { ascending: false })
    .limit(12);

  if (winnerErr) {
    return NextResponse.json({
      ok: true,
      enabled: false,
      needsMigration: true,
      officialWinner: null,
      winners: [],
      candidates: []
    });
  }

  const winners = (winnerRows as WinnerRow[] | null) ?? [];
  const approved = winners.find((w) => w.status === "approved") ?? null;

  let enrichedWinner: (WinnerRow & {
    photo_preview_url: string | null;
    event_name: string | null;
    photographer_name: string | null;
    photographer_handle: string | null;
  }) | null = null;

  if (approved) {
    const [phRes, evRes, pgRes] = await Promise.all([
      admin.from("photos").select("preview_url").eq("id", approved.photo_id).maybeSingle(),
      approved.event_id
        ? admin.from("events").select("name").eq("id", approved.event_id).maybeSingle()
        : Promise.resolve({ data: null }),
      approved.photographer_id
        ? admin
            .from("photographers")
            .select("name, handle")
            .eq("id", approved.photographer_id)
            .maybeSingle()
        : Promise.resolve({ data: null })
    ]);

    enrichedWinner = {
      ...approved,
      photo_preview_url: (phRes.data as { preview_url?: string } | null)?.preview_url ?? null,
      event_name: (evRes.data as { name?: string } | null)?.name ?? null,
      photographer_name: (pgRes.data as { name?: string } | null)?.name ?? null,
      photographer_handle: (pgRes.data as { handle?: string } | null)?.handle ?? null
    };
  }

  // Gather top leading photos from the last 7 days with verified vote counts (shared by public leaderboard & admin verification)
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [{ data: recentPhotos }, { data: recentVoteRows }] = await Promise.all([
    admin
      .from("photos")
      .select("id, event_id, photographer_id, bib_numbers, preview_url, votes, created_at")
      .gte("created_at", sevenDaysAgo)
      .order("votes", { ascending: false })
      .limit(25),
    admin
      .from("photo_votes")
      .select("photo_id")
      .gte("created_at", sevenDaysAgo)
      .limit(2000)
  ]);

  const photoMap = new Map<string, PhotoLiteRow>();
  for (const row of (recentPhotos as PhotoLiteRow[] | null) ?? []) {
    photoMap.set(row.id, row);
  }

  const verifiedCountByPhoto = new Map<string, number>();
  const extraVotedPhotoIds: string[] = [];
  for (const row of (recentVoteRows as Array<{ photo_id: string }> | null) ?? []) {
    verifiedCountByPhoto.set(
      row.photo_id,
      (verifiedCountByPhoto.get(row.photo_id) ?? 0) + 1
    );
    if (!photoMap.has(row.photo_id) && !extraVotedPhotoIds.includes(row.photo_id)) {
      extraVotedPhotoIds.push(row.photo_id);
    }
  }

  if (extraVotedPhotoIds.length > 0) {
    const { data: extraPhotos } = await admin
      .from("photos")
      .select("id, event_id, photographer_id, bib_numbers, preview_url, votes, created_at")
      .in("id", extraVotedPhotoIds.slice(0, 25));
    for (const row of (extraPhotos as PhotoLiteRow[] | null) ?? []) {
      photoMap.set(row.id, row);
    }
  }

  const photoList = Array.from(photoMap.values());
  const eventIds = Array.from(new Set(photoList.map((p) => p.event_id).filter(Boolean)));
  const photographerIds = Array.from(
    new Set(photoList.map((p) => p.photographer_id).filter(Boolean))
  );

  const [evMapRes, pgMapRes] = await Promise.all([
    eventIds.length > 0
      ? admin.from("events").select("id, name, status").in("id", eventIds)
      : Promise.resolve({ data: [] }),
    photographerIds.length > 0
      ? admin.from("photographers").select("id, name, handle").in("id", photographerIds)
      : Promise.resolve({ data: [] })
  ]);

  const eventMap = new Map<string, { name: string; status: string }>();
  for (const ev of (evMapRes.data as Array<{ id: string; name: string; status: string }> | null) ?? []) {
    eventMap.set(ev.id, { name: ev.name, status: ev.status });
  }

  const photographerMap = new Map<string, { name: string; handle: string | null }>();
  for (const pg of (pgMapRes.data as Array<{ id: string; name: string; handle: string | null }> | null) ?? []) {
    photographerMap.set(pg.id, { name: pg.name, handle: pg.handle });
  }

  const rankedCandidates = photoList
    .filter((p) => eventMap.get(p.event_id)?.status !== "archived")
    .map((p) => {
      const verified = verifiedCountByPhoto.get(p.id) ?? 0;
      const legacy = p.votes ?? 0;
      const ev = eventMap.get(p.event_id);
      const pg = photographerMap.get(p.photographer_id);
      return {
        id: p.id,
        event_id: p.event_id,
        photographer_id: p.photographer_id,
        bib_number: p.bib_numbers?.[0] ?? "0000",
        preview_url: p.preview_url,
        legacy_votes: legacy,
        verified_votes: verified,
        display_votes: verified > 0 ? verified : legacy,
        event_name: ev?.name ?? null,
        photographer_name: pg?.name ?? null,
        photographer_handle: pg?.handle ?? null,
        created_at: p.created_at
      };
    })
    .sort((a, b) => {
      if (b.display_votes !== a.display_votes) return b.display_votes - a.display_votes;
      if (b.verified_votes !== a.verified_votes) return b.verified_votes - a.verified_votes;
      if (b.legacy_votes !== a.legacy_votes) return b.legacy_votes - a.legacy_votes;
      return Date.parse(b.created_at || "") - Date.parse(a.created_at || "");
    });

  const publicLeaderboard = rankedCandidates.filter((c) => c.display_votes > 0).slice(0, 5);

  if (!isAdminMode) {
    return NextResponse.json({
      ok: true,
      enabled: true,
      officialWinner: enrichedWinner,
      leaderboard: publicLeaderboard
    });
  }

  const crew = await getActiveCrewCaller(request, admin);
  if (!crew || crew.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Super Admin access required." }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    enabled: true,
    officialWinner: enrichedWinner,
    winners,
    candidates: rankedCandidates.slice(0, 5),
    leaderboard: publicLeaderboard,
    currentWeek: getCurrentWeekBounds()
  });
}

export async function POST(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Server auth is not configured." },
      { status: 503 }
    );
  }

  const crew = await getActiveCrewCaller(request, admin);
  if (!crew || crew.role !== "super_admin") {
    return NextResponse.json(
      { ok: false, error: "Super Admin access required." },
      { status: 403 }
    );
  }

  let body: {
    action?: "approve" | "reject" | "remove";
    photoId?: string;
    winnerId?: string;
    note?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }

  const action = body.action;
  if (action !== "approve" && action !== "reject" && action !== "remove") {
    return NextResponse.json({ ok: false, error: "Invalid action." }, { status: 400 });
  }

  const { data: adminProfile } = await admin
    .from("photographers")
    .select("name")
    .eq("id", crew.id)
    .maybeSingle();
  const validatorName = (adminProfile as { name?: string } | null)?.name || "Team Admin";

  if (action === "approve") {
    const photoId = body.photoId?.trim();
    if (!photoId) {
      return NextResponse.json({ ok: false, error: "photoId is required." }, { status: 400 });
    }

    const { data: photoData, error: photoErr } = await admin
      .from("photos")
      .select("id, event_id, photographer_id, bib_numbers, votes")
      .eq("id", photoId)
      .maybeSingle();

    if (photoErr || !photoData) {
      return NextResponse.json({ ok: false, error: "Photo not found." }, { status: 404 });
    }

    const photo = photoData as {
      id: string;
      event_id: string;
      photographer_id: string;
      bib_numbers: string[] | null;
      votes: number;
    };

    const { count: verifiedCount } = await admin
      .from("photo_votes")
      .select("id", { count: "exact", head: true })
      .eq("photo_id", photoId);

    const { weekStart, weekEnd } = getCurrentWeekBounds();
    const officialVotes =
      typeof verifiedCount === "number" && verifiedCount > 0
        ? verifiedCount
        : photo.votes ?? 0;

    const { data: saved, error: upsertErr } = await admin
      .from("runner_of_week_winners")
      .upsert(
        {
          week_start: weekStart,
          week_end: weekEnd,
          photo_id: photo.id,
          photographer_id: photo.photographer_id,
          event_id: photo.event_id,
          bib_number: photo.bib_numbers?.[0] ?? "0000",
          verified_votes: officialVotes,
          status: "approved",
          validated_by: validatorName,
          validated_at: new Date().toISOString(),
          note: body.note?.trim() || null
        },
        { onConflict: "week_start,week_end" }
      )
      .select("*")
      .single();

    if (upsertErr) {
      return NextResponse.json({ ok: false, error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, winner: saved });
  }

  const winnerId = body.winnerId?.trim();
  if (!winnerId) {
    return NextResponse.json({ ok: false, error: "winnerId is required." }, { status: 400 });
  }

  if (action === "reject") {
    const { data: updated, error } = await admin
      .from("runner_of_week_winners")
      .update({
        status: "rejected",
        validated_by: validatorName,
        validated_at: new Date().toISOString()
      })
      .eq("id", winnerId)
      .select("*")
      .single();
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, winner: updated });
  }

  const { error: delErr } = await admin
    .from("runner_of_week_winners")
    .delete()
    .eq("id", winnerId);
  if (delErr) {
    return NextResponse.json({ ok: false, error: delErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, removedId: winnerId });
}
