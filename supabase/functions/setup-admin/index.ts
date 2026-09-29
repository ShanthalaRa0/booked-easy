import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// One-time maintenance: makes techno.enon@gmail.com the only admin.
// Requires the service role key as bearer token, so it cannot be called from the browser.
const ADMIN_EMAIL = "techno.enon@gmail.com";

Deno.serve(async (req) => {
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { password } = await req.json();
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey);
  const log: string[] = [];

  const { data: { users } } = await admin.auth.admin.listUsers({ perPage: 1000 });
  // One-time only: refuse once the target admin already exists.
  if (users.some((u) => u.email?.toLowerCase() === ADMIN_EMAIL)) {
    return new Response(JSON.stringify({ error: "Already done" }), { status: 403 });
  }
  let target = users.find((u) => u.email?.toLowerCase() === ADMIN_EMAIL);
  if (target) {
    await admin.auth.admin.updateUserById(target.id, { password, email_confirm: true });
    log.push("updated existing target");
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: ADMIN_EMAIL, password, email_confirm: true,
      user_metadata: { username: "admin", company_name: "ITI" },
    });
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 400 });
    target = data.user;
    log.push("created target");
  }
  await admin.from("profiles").update({ is_deleted: false, can_edit: true }).eq("user_id", target.id);
  await admin.from("email_verifications").delete().eq("user_id", target.id);
  const { data: hasRole } = await admin.from("user_roles").select("id").eq("user_id", target.id).eq("role", "admin").maybeSingle();
  if (!hasRole) await admin.from("user_roles").insert({ user_id: target.id, role: "admin" });

  const { data: admins } = await admin.from("user_roles").select("user_id").eq("role", "admin");
  for (const a of admins || []) {
    if (a.user_id === target.id) continue;
    await admin.from("bookings").delete().eq("user_id", a.user_id);
    await admin.from("user_roles").delete().eq("user_id", a.user_id);
    await admin.from("profiles").delete().eq("user_id", a.user_id);
    await admin.from("email_verifications").delete().eq("user_id", a.user_id);
    const { error } = await admin.auth.admin.deleteUser(a.user_id);
    log.push(`deleted admin ${a.user_id}${error ? " ERR " + error.message : ""}`);
  }
  return new Response(JSON.stringify({ ok: true, log }), { headers: { "Content-Type": "application/json" } });
});
