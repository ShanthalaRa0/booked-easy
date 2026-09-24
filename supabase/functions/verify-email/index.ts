import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const { token } = await req.json().catch(() => ({}));
    if (typeof token !== "string" || token.length < 20 || token.length > 200) return json({ result: "invalid" });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: row } = await admin.from("email_verifications")
      .select("id, user_id, email, expires_at, used_at, invalidated_at")
      .eq("token_hash", await sha256(token)).maybeSingle();

    if (!row || row.invalidated_at) return json({ result: "invalid" });
    if (row.used_at) return json({ result: "used" });
    if (new Date(row.expires_at).getTime() < Date.now()) return json({ result: "expired" });

    const { data: { user } } = await admin.auth.admin.getUserById(row.user_id);
    if (!user || user.email?.toLowerCase() !== row.email.toLowerCase()) return json({ result: "invalid" });

    // Atomically mark as used (guards against double clicks).
    const { data: updated } = await admin.from("email_verifications")
      .update({ used_at: new Date().toISOString(), status: "ACTIVE" })
      .eq("id", row.id).is("used_at", null).select("id");
    if (!updated?.length) return json({ result: "used" });

    return json({ result: "success" });
  } catch (e) {
    console.error(e);
    return json({ result: "invalid" });
  }
});
