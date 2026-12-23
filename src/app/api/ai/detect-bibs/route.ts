import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface DetectBibBody {
  imageBase64?: string;
  mimeType?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

async function verifyActiveCrew(request: NextRequest): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = bearerMatch?.[1]?.trim();

  if (serviceRoleKey) {
    const admin = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    let userId: string | null = null;
    let userEmail: string | null = null;

    if (token) {
      const { data } = await admin.auth.getUser(token);
      if (data.user) {
        userId = data.user.id;
        userEmail = data.user.email ?? null;
      }
    } else {
      const serverClient = await createServerSupabaseClient();
      if (serverClient) {
        const { data } = await serverClient.auth.getUser();
        if (data.user) {
          userId = data.user.id;
          userEmail = data.user.email ?? null;
        }
      }
    }

    if (!userId) return false;

    const { data: byId } = await admin
      .from("photographers")
      .select("id, is_active")
      .eq("auth_user_id", userId)
      .eq("is_active", true)
      .maybeSingle();
    if (byId) return true;

    if (userEmail) {
      const { data: byEmail } = await admin
        .from("photographers")
        .select("id, is_active")
        .ilike("email", userEmail.trim())
        .eq("is_active", true)
        .maybeSingle();
      if (byEmail) return true;
    }

    return false;
  }

  if (!anonKey) return false;

  if (token) {
    const client = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { data: userData } = await client.auth.getUser(token);
    if (!userData.user) return false;

    const { data: crew } = await client
      .from("photographers")
      .select("id")
      .eq("auth_user_id", userData.user.id)
      .eq("is_active", true)
      .maybeSingle();
    return Boolean(crew);
  }

  const serverClient = await createServerSupabaseClient();
  if (!serverClient) return false;
  const { data: userData } = await serverClient.auth.getUser();
  if (!userData.user) return false;
  const { data: crew } = await serverClient
    .from("photographers")
    .select("id")
    .eq("auth_user_id", userData.user.id)
    .eq("is_active", true)
    .maybeSingle();
  return Boolean(crew);
}

export async function GET() {
  return NextResponse.json({ enabled: Boolean(process.env.GEMINI_API_KEY) });
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ ok: false, configured: false });
  }

  const isCrew = await verifyActiveCrew(request);
  if (!isCrew) {
    return NextResponse.json({ error: "Crew authentication required." }, { status: 401 });
  }

  let body: DetectBibBody;
  try {
    body = (await request.json()) as DetectBibBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  const mimeType =
    typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
      ? body.mimeType
      : "image/jpeg";

  if (!imageBase64 || imageBase64.length > 4_000_000) {
    return NextResponse.json(
      { error: "Image payload missing or exceeds 4 MB limit." },
      { status: 400 }
    );
  }

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: 'Extract ONLY visible runner race bib numbers printed on the runners\' bib tags (chest/torso/shorts), including dashed/hyphenated formats like 60-22 or 60-45. Ignore years like 2024, 2025, 2026, 2027, clock digits, dates, and distance labels like 5K, 10K, 21K. Return strict JSON in the format {"bibs":["10196","60-22"]}.'
                },
                {
                  inlineData: {
                    mimeType,
                    data: imageBase64
                  }
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json"
          }
        })
      }
    );

    const geminiJson = (await geminiRes.json()) as GeminiResponse;
    if (!geminiRes.ok) {
      return NextResponse.json(
        { error: geminiJson.error?.message || "Gemini API error." },
        { status: 502 }
      );
    }

    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    let rawBibs: unknown[] = [];
    try {
      const parsed = JSON.parse(cleaned) as { bibs?: unknown[] };
      if (Array.isArray(parsed.bibs)) {
        rawBibs = parsed.bibs;
      }
    } catch {
      const matches = cleaned.match(/\b(?:\d{1,5}-\d{1,5}|\d{2,6})\b/g) ?? [];
      rawBibs = matches;
    }

    const yearNoise = new Set(["2024", "2025", "2026", "2027"]);
    const sanitized = Array.from(
      new Set(
        rawBibs
          .map((item) => String(item).replace(/^#/, "").trim())
          .filter((val) => /^(?:\d{2,6}|\d{1,5}-\d{1,5})$/.test(val) && !yearNoise.has(val))
      )
    ).slice(0, 8);

    return NextResponse.json({
      ok: true,
      configured: true,
      engine: "gemini",
      bibs: sanitized
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run Gemini OCR." },
      { status: 500 }
    );
  }
}
