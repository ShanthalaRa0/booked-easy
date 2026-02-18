import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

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
    if (!authHeader) {
      console.error("No Authorization header found");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: claimsErr } = await callerClient.auth.getClaims(token);

    if (claimsErr || !claimsData?.claims) {
      console.error("getClaims failed:", claimsErr?.message);
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const caller = { id: claimsData.claims.sub as string };

    // Check admin role
    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleData) {
      return new Response(JSON.stringify({ error: "Forbidden: Admin only" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { action, ...payload } = await req.json();

    if (action === "create-user") {
      const { email, password, username, company_name, can_edit } = payload;

      // Try to create user; if already exists, find and link them
      const { data: newUser, error: createErr } =
        await supabaseAdmin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { username, company_name },
        });

      if (createErr) {
        // If user already exists in auth, find them and ensure they have a profile
        if (createErr.message.includes("already been registered")) {
          const { data: { users } } = await supabaseAdmin.auth.admin.listUsers();
          const existing = users?.find((u) => u.email === email);
          if (!existing) {
            return new Response(JSON.stringify({ error: createErr.message }), {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }

          // Check if profile exists
          const { data: existingProfile } = await supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("user_id", existing.id)
            .maybeSingle();

          if (existingProfile) {
            // Update existing profile
            await supabaseAdmin
              .from("profiles")
              .update({ username, company_name, can_edit: can_edit ?? true })
              .eq("user_id", existing.id);
          } else {
            // Create profile for existing auth user
            await supabaseAdmin
              .from("profiles")
              .insert({ user_id: existing.id, username, company_name, can_edit: can_edit ?? true });
          }

          // Update password
          await supabaseAdmin.auth.admin.updateUserById(existing.id, { password });

          // Ensure user role exists
          const { data: roleExists } = await supabaseAdmin
            .from("user_roles")
            .select("id")
            .eq("user_id", existing.id)
            .maybeSingle();
          if (!roleExists) {
            await supabaseAdmin
              .from("user_roles")
              .insert({ user_id: existing.id, role: "user" });
          }

          return new Response(
            JSON.stringify({ success: true, user_id: existing.id, linked: true }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        return new Response(JSON.stringify({ error: createErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Update profile with can_edit (trigger already created the profile)
      await supabaseAdmin
        .from("profiles")
        .update({ can_edit: can_edit ?? true })
        .eq("user_id", newUser.user.id);

      // Assign user role
      await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: newUser.user.id, role: "user" });

      return new Response(
        JSON.stringify({ success: true, user_id: newUser.user.id }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (action === "update-user") {
      const { user_id, username, company_name, can_edit, is_deleted } = payload;

      await supabaseAdmin
        .from("profiles")
        .update({
          ...(username !== undefined && { username }),
          ...(company_name !== undefined && { company_name }),
          ...(can_edit !== undefined && { can_edit }),
          ...(is_deleted !== undefined && { is_deleted }),
        })
        .eq("user_id", user_id);

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "delete-user") {
      const { user_id } = payload;

      // Delete profile, role, bookings, then auth user
      await supabaseAdmin.from("bookings").delete().eq("user_id", user_id);
      await supabaseAdmin.from("user_roles").delete().eq("user_id", user_id);
      await supabaseAdmin.from("profiles").delete().eq("user_id", user_id);
      const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(user_id);
      if (authErr) {
        return new Response(JSON.stringify({ error: authErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "list-users") {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: true });

      // Get emails from auth
      const enriched = [];
      for (const p of profiles || []) {
        const {
          data: { user },
        } = await supabaseAdmin.auth.admin.getUserById(p.user_id);
        enriched.push({
          ...p,
          email: user?.email || "",
        });
      }

      // Filter out admin
      const nonAdmin = enriched.filter((p) => p.user_id !== caller.id);

      return new Response(JSON.stringify({ users: nonAdmin }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
