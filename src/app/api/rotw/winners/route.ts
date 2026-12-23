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

  if (!isAdminMode) {
    return NextResponse.json({
      ok: true,
      enabled: true,
      officialWinner: enrichedWinner
    });
  }

  const crew = await getActiveCrewCaller(request, admin);
  if (!crew || crew.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Super Admin access required." }, { status: 403 });
  }

  // Gather top leading photos from the last 7 days with verified vote counts
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: recentPhotos } = await admin
    .from("photos")
    .select("id, event_id, photographer_id, bib_numbers, preview_url, votes, created_at")
    .gte("created_at", sevenDaysAgo)
    .order("votes", { ascending: false })
    .limit(20);

  const photoList = (recentPhotos as PhotoLiteRow[] | null) ?? [];
  const candidateIds = photoList.map((p) => p.id);

  const verifiedCountByPhoto = new Map<string, number>();
  if (candidateIds.length > 0) {
    const { data: voteRows } = await admin
      .from("photo_votes")
      .select("photo_id")
      .in("photo_id", candidateIds);
    for (const row of (voteRows as Array<{ photo_id: string }> | null) ?? []) {
      verifiedCountByPhoto.set(
        row.photo_id,
        (verifiedCountByPhoto.get(row.photo_id) ?? 0) + 1
      );
    }
  }

  const candidates = photoList
    .map((p) => ({
      id: p.id,
      event_id: p.event_id,
      photographer_id: p.photographer_id,
      bib_number: p.bib_numbers?.[0] ?? "0000",
      preview_url: p.preview_url,
      legacy_votes: p.votes ?? 0,
      verified_votes: verifiedCountByPhoto.get(p.id) ?? 0,
      created_at: p.created_at
    }))
    .sort((a, b) => b.verified_votes - a.verified_votes || b.legacy_votes - a.legacy_votes)
    .slice(0, 5);

  return NextResponse.json({
    ok: true,
    enabled: true,
    officialWinner: enrichedWinner,
    winners,
    candidates,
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
