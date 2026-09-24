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

const PROTECTED_ADMIN_EMAIL = "techno.enon@gmail.com";
const APP_NAME = "Meeting Room Booking";
const TOKEN_TTL_HOURS = Number(Deno.env.get("VERIFICATION_TOKEN_TTL_HOURS") ?? "24");
const RESEND_COOLDOWN_SECONDS = 60;
const GMAIL_URL = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const b64 = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
const hdr = (v: string) => (/^[\x00-\x7F]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sendGmail(to: string, name: string, link: string, replyTo: string) {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gmailKey = Deno.env.get("GOOGLE_MAIL_API_KEY");
  if (!lovableKey || !gmailKey) throw new Error("Email sending is not configured.");

  const html = `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,sans-serif;color:#1f2937">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<h2 style="color:#0d9488;margin:0 0 16px">${APP_NAME}</h2>
<p>Hello ${esc(name)},</p>
<p>An administrator is creating a new ${APP_NAME} account for you. Please confirm this email address to activate your account.</p>
<p style="margin:28px 0"><a href="${link}" style="background:#0d9488;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Verify Email Address</a></p>
<p style="font-size:13px;color:#6b7280">This link is temporary and expires in ${TOKEN_TTL_HOURS} hours. It can be used only once.</p>
<p style="font-size:13px;color:#6b7280">If you did not expect this registration, you can safely ignore this email.</p>
</div></body></html>`;

  const raw = [
    `To: ${to}`,
    `Reply-To: ${replyTo}`,
    `Subject: ${hdr(`Verify your email for ${APP_NAME}`)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    html,
  ].join("\r\n");

  const res = await fetch(`${GMAIL_URL}/users/me/messages/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": gmailKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Gmail send failed [${res.status}]: ${body}`);
    throw new Error("Failed to send verification email.");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const token = authHeader.replace("Bearer ", "");
    const callerClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: claimsErr } = await callerClient.auth.getClaims(token);
    if (claimsErr || !claimsData?.claims) return json({ error: "Unauthorized" }, 401);
    const callerId = claimsData.claims.sub as string;
    const callerEmail = (claimsData.claims.email as string) || PROTECTED_ADMIN_EMAIL;

    const { data: roleData } = await supabaseAdmin
      .from("user_roles").select("role").eq("user_id", callerId).eq("role", "admin").maybeSingle();
    if (!roleData) return json({ error: "Forbidden: Admin only" }, 403);

    const body = await req.json();
    const { action, ...payload } = body;
    const origin = typeof body.origin === "string" && /^https?:\/\//.test(body.origin)
      ? body.origin.replace(/\/$/, "")
      : (req.headers.get("origin") ?? "");

    const getUser = async (userId: string) => (await supabaseAdmin.auth.admin.getUserById(userId)).data.user;
    const isProtectedAdmin = async (userId: string) =>
      (await getUser(userId))?.email?.toLowerCase() === PROTECTED_ADMIN_EMAIL;

    // Issue a fresh token (invalidating older ones) and email it.
    const issueVerification = async (userId: string, email: string, name: string, enforceCooldown: boolean) => {
      if (enforceCooldown) {
        const { data: last } = await supabaseAdmin
          .from("email_verifications").select("created_at")
          .eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (last && Date.now() - new Date(last.created_at).getTime() < RESEND_COOLDOWN_SECONDS * 1000) {
          return { error: "Please wait a minute before sending another verification email." };
        }
      }
      await supabaseAdmin.from("email_verifications")
        .update({ invalidated_at: new Date().toISOString() })
        .eq("user_id", userId).is("used_at", null).is("invalidated_at", null);

      const raw = newToken();
      const { error: insErr } = await supabaseAdmin.from("email_verifications").insert({
        user_id: userId,
        email,
        token_hash: await sha256(raw),
        status: "PENDING_EMAIL_VERIFICATION",
        expires_at: new Date(Date.now() + TOKEN_TTL_HOURS * 3600 * 1000).toISOString(),
        sent_by: callerId,
      });
      if (insErr) throw new Error(insErr.message);
      await sendGmail(email, name, `${origin}/verify-email?token=${encodeURIComponent(raw)}`, callerEmail);
      return { error: null };
    };

    // ── CREATE USER (pending until verified) ──
    if (action === "create-user") {
      const { email: rawEmail, password, username, company_name, can_edit, role } = payload;
      const email = String(rawEmail ?? "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return json({ error: "Invalid email address." }, 400);

      const { data: { users: existing } } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
      if (existing?.some((u) => u.email?.toLowerCase() === email)) {
        return json({ error: "A user with this email already exists." }, 400);
      }

      const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { username, company_name },
      });
      if (createErr) {
        if (createErr.message.includes("already been registered")) {
          return json({ error: "A user with this email already exists." }, 400);
        }
        return json({ error: createErr.message }, 400);
      }
      const uid = newUser.user.id;
      await Promise.all([
        supabaseAdmin.from("profiles").update({ can_edit: can_edit ?? true }).eq("user_id", uid),
        supabaseAdmin.from("user_roles").insert({ user_id: uid, role: role === "admin" ? "admin" : "user" }),
      ]);

      try {
        await issueVerification(uid, email, username || email, false);
      } catch (e) {
        return json({ success: true, user_id: uid, email_sent: false, warning: (e as Error).message });
      }
      return json({ success: true, user_id: uid, email_sent: true });
    }

    // ── RESEND VERIFICATION ──
    if (action === "resend-verification") {
      const { user_id } = payload;
      const user = await getUser(user_id);
      if (!user) return json({ error: "User not found." }, 404);
      const { data: last } = await supabaseAdmin.from("email_verifications").select("status")
        .eq("user_id", user_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (last?.status !== "PENDING_EMAIL_VERIFICATION") return json({ error: "This user is already active." }, 400);
      const { data: profile } = await supabaseAdmin.from("profiles").select("username").eq("user_id", user_id).maybeSingle();
      const r = await issueVerification(user_id, user.email!, profile?.username || user.email!, true);
      if (r.error) return json({ error: r.error }, 429);
      return json({ success: true });
    }

    // ── CHANGE EMAIL OF PENDING USER ──
    if (action === "change-email") {
      const { user_id } = payload;
      const email = String(payload.email ?? "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return json({ error: "Invalid email address." }, 400);
      if (await isProtectedAdmin(user_id)) return json({ error: "This system admin account cannot be modified." }, 403);
      const { data: last } = await supabaseAdmin.from("email_verifications").select("status")
        .eq("user_id", user_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (last?.status !== "PENDING_EMAIL_VERIFICATION") {
        return json({ error: "Only pending users can have their email corrected." }, 400);
      }
      const { data: { users: existing } } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
      if (existing?.some((u) => u.id !== user_id && u.email?.toLowerCase() === email)) {
        return json({ error: "A user with this email already exists." }, 400);
      }
      const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(user_id, { email, email_confirm: true });
      if (upErr) return json({ error: upErr.message }, 400);
      const { data: profile } = await supabaseAdmin.from("profiles").select("username").eq("user_id", user_id).maybeSingle();
      try {
        await issueVerification(user_id, email, profile?.username || email, false);
      } catch (e) {
        return json({ error: (e as Error).message }, 502);
      }
      return json({ success: true });
    }

    // ── UPDATE USER ──
    if (action === "update-user") {
      const { user_id, username, company_name, can_edit, is_deleted } = payload;
      if (await isProtectedAdmin(user_id)) return json({ error: "This system admin account cannot be modified." }, 403);
      await supabaseAdmin.from("profiles").update({
        ...(username !== undefined && { username }),
        ...(company_name !== undefined && { company_name }),
        ...(can_edit !== undefined && { can_edit }),
        ...(is_deleted !== undefined && { is_deleted }),
      }).eq("user_id", user_id);
      return json({ success: true });
    }

    // ── DELETE USER ──
    if (action === "delete-user") {
      const { user_id } = payload;
      if (await isProtectedAdmin(user_id)) return json({ error: "The default system admin cannot be deleted." }, 403);
      const { data: targetRole } = await supabaseAdmin
        .from("user_roles").select("role").eq("user_id", user_id).eq("role", "admin").maybeSingle();
      if (targetRole) {
        const { count } = await supabaseAdmin
          .from("user_roles").select("id", { count: "exact", head: true }).eq("role", "admin");
        if ((count ?? 0) <= 1) return json({ error: "At least one Admin must remain in the system." }, 400);
      }
      await Promise.all([
        supabaseAdmin.from("bookings").delete().eq("user_id", user_id),
        supabaseAdmin.from("user_roles").delete().eq("user_id", user_id),
        supabaseAdmin.from("profiles").delete().eq("user_id", user_id),
        supabaseAdmin.from("email_verifications").delete().eq("user_id", user_id),
      ]);
      const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(user_id);
      if (authErr) return json({ error: authErr.message }, 400);
      return json({ success: true });
    }

    // ── LIST USERS ──
    if (action === "list-users") {
      const [{ data: profiles }, { data: allRoles }, { data: verifs }, { data: authList }] = await Promise.all([
        supabaseAdmin.from("profiles").select("*").order("created_at", { ascending: true }),
        supabaseAdmin.from("user_roles").select("user_id, role"),
        supabaseAdmin.from("email_verifications").select("user_id, status, created_at").order("created_at", { ascending: false }),
        supabaseAdmin.auth.admin.listUsers({ perPage: 1000 }),
      ]);
      const roleMap: Record<string, string> = {};
      for (const r of allRoles || []) if (roleMap[r.user_id] !== "admin") roleMap[r.user_id] = r.role;
      const statusMap: Record<string, string> = {};
      for (const v of verifs || []) if (!statusMap[v.user_id]) statusMap[v.user_id] = v.status;
      const emailMap: Record<string, string> = {};
      for (const u of authList?.users || []) emailMap[u.id] = u.email || "";

      return json({
        users: (profiles || []).map((p) => ({
          ...p,
          email: emailMap[p.user_id] || "",
          role: roleMap[p.user_id] || "user",
          account_status: statusMap[p.user_id] === "PENDING_EMAIL_VERIFICATION" ? "PENDING_EMAIL_VERIFICATION" : "ACTIVE",
        })),
      });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: (err as Error).message }, 500);
  }
});
