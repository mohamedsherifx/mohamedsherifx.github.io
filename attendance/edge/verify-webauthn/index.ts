// WebAuthn verification for intern attendance.
// Runs with the service role: verifies registration/assertion signatures, then writes attendance.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { verifyRegistrationResponse, verifyAuthenticationResponse } from "npm:@simplewebauthn/server@13.1.1";

const ORIGIN = "https://mohamedsherifx.github.io";
const RPID = "mohamedsherifx.github.io";

const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const toB64url = (u: Uint8Array) =>
  btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, error: "طلب غير مقروء" }, 400); }

  const { action, token, credential, lat, lng, acc, label, transports } = body ?? {};
  if (!token || !action || !credential) return json({ ok: false, error: "طلب ناقص" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. session
  const { data: sess } = await db
    .from("sessions")
    .select("user_id, expires_at, users(id, role, student_id, active)")
    .eq("token", token)
    .maybeSingle();
  const user: any = sess?.users;
  if (!sess || !user || !user.active || new Date(sess.expires_at) < new Date()) {
    return json({ ok: false, error: "الجلسة انتهت" }, 401);
  }
  const studentId: string | null = user.student_id ?? null;
  if (user.role !== "student" || !studentId) return json({ ok: false, error: "الحساب مش حساب طالب" }, 403);

  const kind = action === "register" ? "enroll" : action === "checkin" ? "check_in" : "check_out";

  // 2. server-side challenge (never trusted from the client)
  const { data: ch } = await db
    .from("challenges")
    .select("id, challenge, expires_at")
    .eq("user_id", user.id)
    .eq("kind", kind)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!ch) return json({ ok: false, error: "الطلب انتهت صلاحيته، جرّب تاني" }, 400);

  // 3a. registration
  if (action === "register") {
    let v;
    try {
      v = await verifyRegistrationResponse({
        response: credential,
        expectedChallenge: ch.challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RPID,
        requireUserVerification: true,
      });
    } catch (e) {
      return json({ ok: false, error: "التسجيل مرفوض: " + (e as Error).message }, 400);
    }
    if (!v.verified || !v.registrationInfo) return json({ ok: false, error: "التسجيل مرفوض" }, 400);
    const cred = v.registrationInfo.credential;
    const { data: saved, error } = await db.rpc("svc_save_credential", {
      p_student: studentId,
      p_cred_id: cred.id,
      p_public_key: toB64url(cred.publicKey),
      p_counter: cred.counter ?? 0,
      p_label: (label ?? "جهاز").slice(0, 60),
      p_transports: (transports ?? credential?.response?.transports ?? []).join(","),
    });
    if (error || !saved?.ok) return json({ ok: false, error: error?.message ?? saved?.error ?? "فشل الحفظ" }, 400);
    await db.from("challenges").delete().eq("id", ch.id);
    return json({ ok: true, cred_id: cred.id });
  }

  // 3b. assertion
  const { data: row } = await db
    .from("credentials")
    .select("cred_id, public_key, counter, student_id")
    .eq("cred_id", credential.id)
    .maybeSingle();
  if (!row || row.student_id !== studentId || !row.public_key) {
    return json({ ok: false, error: "الجهاز ده مش متسجل للطالب" }, 403);
  }

  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: ch.challenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RPID,
      credential: {
        id: row.cred_id,
        publicKey: fromB64url(row.public_key),
        counter: Number(row.counter ?? 0),
      },
      requireUserVerification: true,
    });
  } catch (e) {
    return json({ ok: false, error: "التوقيع مش صحيح: " + (e as Error).message }, 400);
  }
  if (!v.verified || !v.authenticationInfo) return json({ ok: false, error: "التوقيع مش صحيح" }, 400);

  await db.rpc("svc_touch_credential", {
    p_cred_id: row.cred_id,
    p_counter: v.authenticationInfo.newCounter ?? Number(row.counter ?? 0),
  });
  await db.from("challenges").delete().eq("id", ch.id);

  const { data: rec, error: recErr } = await db.rpc("svc_record_attendance", {
    p_student: studentId,
    p_kind: action === "checkin" ? "check_in" : "check_out",
    p_cred_id: row.cred_id,
    p_lat: lat ?? null,
    p_lng: lng ?? null,
    p_acc: acc ?? null,
  });
  if (recErr) return json({ ok: false, error: recErr.message }, 400);
  if (rec && rec.ok === false) return json(rec, 400);
  return json(rec ?? { ok: true });
});
