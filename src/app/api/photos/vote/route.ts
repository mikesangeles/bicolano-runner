import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/crew-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Allow up to 5 distinct devices per photo on the same IP (fair for shared race-day Wi-Fi).
const MAX_VOTES_PER_IP_PER_PHOTO = 5;

function getClientIp(request: NextRequest): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

function hashValue(raw: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${raw}`).digest("hex");
}

export async function POST(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Server voting service is not configured." },
      { status: 503 }
    );
  }

  let body: { photoId?: unknown; deviceId?: unknown };
  try {
    body = (await request.json()) as { photoId?: unknown; deviceId?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }

  const photoId = typeof body.photoId === "string" ? body.photoId.trim() : "";
  if (!photoId) {
    return NextResponse.json({ ok: false, error: "photoId is required." }, { status: 400 });
  }

  const rawDeviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  const clientIp = getClientIp(request);
  const salt =
    process.env.VOTE_HASH_SALT?.trim() ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "br-vote-salt").slice(0, 24);

  const ipHash = clientIp !== "unknown" ? hashValue(`ip:${clientIp}`, salt) : null;
  const voterKey = rawDeviceId.length >= 8 ? `dev:${rawDeviceId}` : `ip:${clientIp}`;
  const voterHash = hashValue(voterKey, salt);

  // Check if photo exists first
  const { data: photoRow, error: photoErr } = await admin
    .from("photos")
    .select("id, votes")
    .eq("id", photoId)
    .maybeSingle();

  if (photoErr || !photoRow) {
    return NextResponse.json({ ok: false, error: "Photo not found." }, { status: 404 });
  }

  // Enforce per-voter uniqueness (1 vote per photo per device/IP)
  const { data: existingVote, error: existingErr } = await admin
    .from("photo_votes")
    .select("id")
    .eq("photo_id", photoId)
    .eq("voter_hash", voterHash)
    .maybeSingle();

  if (existingErr) {
    return NextResponse.json(
      {
        ok: false,
        needsMigration: true,
        error: "Vote verification table is not ready yet. Run migration 005 in Supabase."
      },
      { status: 503 }
    );
  }

  if (existingVote) {
    const { count: currentCount } = await admin
      .from("photo_votes")
      .select("id", { count: "exact", head: true })
      .eq("photo_id", photoId);

    return NextResponse.json({
      ok: false,
      alreadyVoted: true,
      votes: typeof currentCount === "number" ? currentCount : photoRow.votes,
      error: "You already voted for this photo."
    });
  }

  // Soft anti-spam cap per IP per photo
  if (ipHash) {
    const { count: ipCount } = await admin
      .from("photo_votes")
      .select("id", { count: "exact", head: true })
      .eq("photo_id", photoId)
      .eq("ip_hash", ipHash);

    if (typeof ipCount === "number" && ipCount >= MAX_VOTES_PER_IP_PER_PHOTO) {
      return NextResponse.json(
        {
          ok: false,
          alreadyVoted: false,
          rateLimited: true,
          votes: photoRow.votes,
          error: "Too many votes for this photo from the same network."
        },
        { status: 429 }
      );
    }
  }

  const { error: insertErr } = await admin.from("photo_votes").insert({
    photo_id: photoId,
    voter_hash: voterHash,
    ip_hash: ipHash
  });

  if (insertErr) {
    if (insertErr.code === "23505") {
      const { count: currentCount } = await admin
        .from("photo_votes")
        .select("id", { count: "exact", head: true })
        .eq("photo_id", photoId);
      return NextResponse.json({
        ok: false,
        alreadyVoted: true,
        votes: typeof currentCount === "number" ? currentCount : photoRow.votes,
        error: "You already voted for this photo."
      });
    }
    return NextResponse.json({ ok: false, error: insertErr.message }, { status: 500 });
  }

  const { count: exactCount } = await admin
    .from("photo_votes")
    .select("id", { count: "exact", head: true })
    .eq("photo_id", photoId);

  const verifiedVotes = typeof exactCount === "number" ? exactCount : (photoRow.votes ?? 0) + 1;

  await admin.from("photos").update({ votes: verifiedVotes }).eq("id", photoId);

  return NextResponse.json({
    ok: true,
    alreadyVoted: false,
    votes: verifiedVotes
  });
}
