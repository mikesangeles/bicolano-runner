import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface CallerPhotographerRow {
  id: string;
  role: string;
  is_active: boolean;
  email: string;
}

interface TargetPhotographerRow {
  id: string;
  auth_user_id: string | null;
  email: string;
  name: string;
  is_active: boolean;
}

interface CrewAuthPostBody {
  action?: string;
  photographerId?: string;
  password?: string;
  is_active?: boolean;
}

function getAdminSupabase(): SupabaseClient | null {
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

async function verifySuperAdmin(
  request: NextRequest,
  admin: SupabaseClient
): Promise<
  | { ok: true; callerPhotographer: CallerPhotographerRow }
  | { ok: false; status: number; error: string }
> {
  let callerUserId: string | null = null;
  let callerEmail: string | null = null;

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = bearerMatch?.[1]?.trim();

  if (token) {
    const { data, error } = await admin.auth.getUser(token);
    if (error) {
      return { ok: false, status: 401, error: `Auth token error: ${error.message}` };
    }
    if (data.user) {
      callerUserId = data.user.id;
      callerEmail = data.user.email ?? null;
    }
  } else {
    const serverClient = await createServerSupabaseClient();
    if (serverClient) {
      const { data, error } = await serverClient.auth.getUser();
      if (!error && data.user) {
        callerUserId = data.user.id;
        callerEmail = data.user.email ?? null;
      }
    }
  }

  if (!callerUserId) {
    return { ok: false, status: 401, error: "Sign in required." };
  }

  let { data: row, error: rowErr } = await admin
    .from("photographers")
    .select("id, role, is_active, email")
    .eq("auth_user_id", callerUserId)
    .maybeSingle();

  if (rowErr) {
    return {
      ok: false,
      status: 500,
      error: `Database lookup error (check SUPABASE_SERVICE_ROLE_KEY): ${rowErr.message}`
    };
  }

  if (!row && callerEmail) {
    const byEmail = await admin
      .from("photographers")
      .select("id, role, is_active, email")
      .ilike("email", callerEmail.trim())
      .maybeSingle();

    if (byEmail.error) {
      return {
        ok: false,
        status: 500,
        error: `Database email lookup error: ${byEmail.error.message}`
      };
    }
    row = byEmail.data;
  }

  if (!row) {
    return {
      ok: false,
      status: 403,
      error: `No photographer profile linked to ${callerEmail || callerUserId}.`
    };
  }

  const typedRow = row as CallerPhotographerRow;
  if (!typedRow.is_active) {
    return { ok: false, status: 403, error: "Your crew account is paused." };
  }
  if (typedRow.role !== "super_admin") {
    return {
      ok: false,
      status: 403,
      error: `Super Admin access required (your role is "${typedRow.role}").`
    };
  }

  return { ok: true, callerPhotographer: typedRow };
}

export async function GET(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ enabled: false });
  }

  const auth = await verifySuperAdmin(request, admin);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  return NextResponse.json({ enabled: true });
}

export async function POST(request: NextRequest) {
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "In-app login management is not configured yet. Add SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables."
      },
      { status: 503 }
    );
  }

  const auth = await verifySuperAdmin(request, admin);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: CrewAuthPostBody;
  try {
    body = (await request.json()) as CrewAuthPostBody;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const { action, photographerId, password, is_active } = body;
  if (typeof photographerId !== "string" || !photographerId.trim()) {
    return NextResponse.json({ error: "Photographer ID is required." }, { status: 400 });
  }

  const { data: targetRow, error: targetErr } = await admin
    .from("photographers")
    .select("id, auth_user_id, email, name, is_active")
    .eq("id", photographerId.trim())
    .maybeSingle();

  if (targetErr || !targetRow) {
    return NextResponse.json({ error: "Photographer not found." }, { status: 404 });
  }

  const target = targetRow as TargetPhotographerRow;
  const targetEmail = target.email.trim().toLowerCase();

  if (action === "set_password") {
    if (typeof password !== "string" || password.trim().length < 8) {
      return NextResponse.json(
        { error: "Temporary password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const cleanPass = password.trim();

    if (target.auth_user_id) {
      const { error: updateErr } = await admin.auth.admin.updateUserById(target.auth_user_id, {
        password: cleanPass,
        email: targetEmail,
        email_confirm: true
      });

      if (!updateErr) {
        return NextResponse.json({
          ok: true,
          auth_user_id: target.auth_user_id,
          mode: "reset"
        });
      }

      if (!/not found/i.test(updateErr.message)) {
        return NextResponse.json({ error: updateErr.message }, { status: 400 });
      }
    }

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: targetEmail,
      password: cleanPass,
      email_confirm: true
    });

    if (!createErr && created.user) {
      const { error: bindErr } = await admin
        .from("photographers")
        .update({ auth_user_id: created.user.id })
        .eq("id", target.id);

      if (bindErr) {
        return NextResponse.json({ error: bindErr.message }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        auth_user_id: created.user.id,
        mode: "created"
      });
    }

    if (createErr && /already|registered|exists/i.test(createErr.message)) {
      const { data: listed, error: listErr } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000
      });

      if (listErr) {
        return NextResponse.json({ error: listErr.message }, { status: 400 });
      }

      const existing = listed?.users.find((u) => u.email?.toLowerCase() === targetEmail);
      if (existing) {
        const { error: relinkErr } = await admin.auth.admin.updateUserById(existing.id, {
          password: cleanPass,
          email: targetEmail,
          email_confirm: true
        });

        if (relinkErr) {
          return NextResponse.json({ error: relinkErr.message }, { status: 400 });
        }

        const { error: bindErr } = await admin
          .from("photographers")
          .update({ auth_user_id: existing.id })
          .eq("id", target.id);

        if (bindErr) {
          return NextResponse.json({ error: bindErr.message }, { status: 500 });
        }

        return NextResponse.json({
          ok: true,
          auth_user_id: existing.id,
          mode: "linked_reset"
        });
      }
    }

    return NextResponse.json(
      { error: createErr?.message || "Failed to provision login." },
      { status: 400 }
    );
  }

  if (action === "sync_email") {
    if (!target.auth_user_id) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const { error: syncErr } = await admin.auth.admin.updateUserById(target.auth_user_id, {
      email: targetEmail,
      email_confirm: true
    });

    if (syncErr) {
      return NextResponse.json({ error: syncErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  }

  if (action === "toggle_access") {
    if (target.id === auth.callerPhotographer.id) {
      return NextResponse.json(
        { error: "You cannot pause your own Super Admin account." },
        { status: 400 }
      );
    }

    if (!target.auth_user_id) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const { error: banErr } = await admin.auth.admin.updateUserById(target.auth_user_id, {
      ban_duration: is_active ? "none" : "876000h"
    });

    if (banErr) {
      return NextResponse.json({ error: banErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
