import { NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export function getAdminSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

export interface ActiveCrewCaller {
  id: string;
  role: string;
}

export async function getActiveCrewCaller(
  request: NextRequest,
  admin: SupabaseClient
): Promise<ActiveCrewCaller | null> {
  let userId: string | null = null;
  let userEmail: string | null = null;

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = bearerMatch?.[1]?.trim();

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

  if (!userId) return null;

  const { data: byId } = await admin
    .from("photographers")
    .select("id, role")
    .eq("auth_user_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  if (byId) return byId as ActiveCrewCaller;

  if (userEmail) {
    const { data: byEmail } = await admin
      .from("photographers")
      .select("id, role")
      .ilike("email", userEmail.trim())
      .eq("is_active", true)
      .maybeSingle();
    if (byEmail) return byEmail as ActiveCrewCaller;
  }

  return null;
}

export async function isActiveCrewCaller(
  request: NextRequest,
  admin: SupabaseClient
): Promise<boolean> {
  const crew = await getActiveCrewCaller(request, admin);
  return Boolean(crew);
}

export async function isSuperAdminCaller(
  request: NextRequest,
  admin: SupabaseClient
): Promise<boolean> {
  const crew = await getActiveCrewCaller(request, admin);
  return crew?.role === "super_admin";
}
