import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Verify caller is admin
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const token = authHeader.replace("Bearer ", "");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: claimsErr } = await callerClient.auth.getClaims(token);
    if (claimsErr || !claimsData?.claims) return json({ error: "Unauthorized" }, 401);

    const callerId = claimsData.claims.sub as string;

    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", callerId)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleData) return json({ error: "Forbidden: Admin only" }, 403);

    const PROTECTED_ADMIN_EMAIL = "admin@admin.com";

    const { action, ...payload } = await req.json();

    // Helper: resolve user_id to email
    const isProtectedAdmin = async (userId: string) => {
      const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(userId);
      return user?.email?.toLowerCase() === PROTECTED_ADMIN_EMAIL;
    };

    // ── CREATE USER ──
    if (action === "create-user") {
      const { email, password, username, company_name, can_edit, role } = payload;

      // Check duplicate email before attempting creation
      const { data: { users: existingUsers } } = await supabaseAdmin.auth.admin.listUsers();
      const duplicate = existingUsers?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
      if (duplicate) {
        return json({ error: "A user with this email already exists." }, 400);
      }

      const assignRole = role === "admin" ? "admin" : "user";

      const { data: newUser, error: createErr } =
        await supabaseAdmin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { username, company_name },
        });

      if (createErr) {
        if (createErr.message.includes("already been registered")) {
          return json({ error: "A user with this email already exists." }, 400);
        }
        return json({ error: createErr.message }, 400);
      }

      await supabaseAdmin
        .from("profiles")
        .update({ can_edit: can_edit ?? true })
        .eq("user_id", newUser.user.id);

      await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: newUser.user.id, role: assignRole });

      return json({ success: true, user_id: newUser.user.id });
    }

    // ── UPDATE USER ──
    if (action === "update-user") {
      const { user_id, username, company_name, can_edit, is_deleted } = payload;
      if (await isProtectedAdmin(user_id)) {
        return json({ error: "This system admin account cannot be modified." }, 403);
      }
      await supabaseAdmin
        .from("profiles")
        .update({
          ...(username !== undefined && { username }),
          ...(company_name !== undefined && { company_name }),
          ...(can_edit !== undefined && { can_edit }),
          ...(is_deleted !== undefined && { is_deleted }),
        })
        .eq("user_id", user_id);
      return json({ success: true });
    }

    // ── DELETE USER ──
    if (action === "delete-user") {
      const { user_id } = payload;
      if (await isProtectedAdmin(user_id)) {
        return json({ error: "The default system admin cannot be deleted." }, 403);
      }

      // Check if target is admin
      const { data: targetRole } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", user_id)
        .maybeSingle();

      if (targetRole?.role === "admin") {
        // Count total admins
        const { count } = await supabaseAdmin
          .from("user_roles")
          .select("id", { count: "exact", head: true })
          .eq("role", "admin");

        if ((count ?? 0) <= 1) {
          return json({ error: "At least one Admin must remain in the system." }, 400);
        }
      }

      await supabaseAdmin.from("bookings").delete().eq("user_id", user_id);
      await supabaseAdmin.from("user_roles").delete().eq("user_id", user_id);
      await supabaseAdmin.from("profiles").delete().eq("user_id", user_id);
      const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(user_id);
      if (authErr) return json({ error: authErr.message }, 400);

      return json({ success: true });
    }

    // ── LIST USERS ──
    if (action === "list-users") {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: true });

      const { data: allRoles } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role");

      const roleMap: Record<string, string> = {};
      for (const r of allRoles || []) {
        roleMap[r.user_id] = r.role;
      }

      const enriched = [];
      for (const p of profiles || []) {
        const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(p.user_id);
        enriched.push({
          ...p,
          email: user?.email || "",
          role: roleMap[p.user_id] || "user",
        });
      }

      // Filter out the caller
      const filtered = enriched.filter((p) => p.user_id !== callerId);

      return json({ users: filtered });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    return json({ error: err.message }, 500);
  }
});
