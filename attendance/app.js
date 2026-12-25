/* حضور امتياز التمريض — app */
const CFG = { url: "https://spdmuukgbdkzqpepqmhs.supabase.co", anon: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNwZG11dWtnYmRrenFwZXBxbWhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgxNDEwMzUsImV4cCI6MjExMzcxNzAzNX0.Qmfo_Z-i8kZPlQJPqCSvIxpC2f0EtOhCuGpsciXDD6U" };
const TZ = "Africa/Cairo";
const $ = (s, r = document) => r.querySelector(s);
const el = (t, a = {}, ...kids) => {
  const n = document.createElement(t);
  for (const k in a) {
    if (k === "class") n.className = a[k];
    else if (k === "html") n.innerHTML = a[k];
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), a[k]);
    else if (a[k] !== null && a[k] !== undefined) n.setAttribute(k, a[k]);
  }
  kids.flat().forEach(k => n.append(k?.nodeType ? k : document.createTextNode(k ?? "")));
  return n;
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowCairo = () => new Date(new Date().toLocaleString("en-US", { timeZone: TZ }));
const fmtTime = iso => iso ? new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "—";
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString("ar-EG", { timeZone: TZ, day: "numeric", month: "long" }) : "—";
const ICON = {
  fp: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3.5c-4.4 0-8 3.6-8 8v1.5"/><path d="M12 7c-2.5 0-4.5 2-4.5 4.5V15"/><path d="M12 10.5c-.8 0-1.5.7-1.5 1.5v6"/><path d="M12 3.5c4.4 0 8 3.6 8 8v2c0 1.7-.3 3.2-1 4.5"/><path d="M15.5 11.2A3.5 3.5 0 0 0 12 7.7"/><path d="M16.5 19.5c.7-1.5 1-3.2 1-5V13"/><path d="M8 19.5c.6-1.2 1-2.6 1-4v-4"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M20 11a8 8 0 1 0-2.3 5.6"/><path d="M20 4v7h-7"/></svg>',
  dl: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 4v10"/><path d="M8 11l4 4 4-4"/><path d="M5 19h14"/></svg>',
  print: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 9V4h10v5"/><path d="M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v6H7z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  out: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 5h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/></svg>',
  cap: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 9l9-4 9 4-9 4-9-4z"/><path d="M7 11v4.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V11"/></svg>',
  upload: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 16V5"/><path d="M8 9l4-4 4 4"/><path d="M5 19h14"/></svg>'
};
const ico = n => { const s = document.createElement("span"); s.style.display = "inline-flex"; s.style.alignItems = "center"; s.innerHTML = ICON[n]; return s; };
const DOW = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const DOWS = ["أحد", "اثنين", "ثلاثاء", "أربع", "خميس", "جمعة", "سبت"];
const SHIFT = { long: "لونج", night: "نايت", off: "راحة", none: "مفيش شيفت" };

const S = { token: localStorage.getItem("att.token") || "", me: null, tab: "", timer: null, headDate: "", headDept: "" };

/* ---------- api ---------- */
function sessionLost() {
  if (!S.token) return;
  S.token = ""; S.me = null;
  localStorage.removeItem("att.token");
  try { closeSheet(); } catch (e) {}
  render();
  toast("الجلسة انتهت، سجّل الدخول تاني", 1);
}
const isSessionErr = m => /الجلسة انتهت/.test(m || "");

async function safeFetch(url, opts) {
  try { return await fetch(url, opts); }
  catch (e) { const err = new Error(NET_MSG); err.name = "NetError"; throw err; }
}

async function rpc(fn, params = {}) {
  const r = await safeFetch(`${CFG.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: CFG.anon, Authorization: `Bearer ${CFG.anon}`, "Content-Type": "application/json" },
    body: JSON.stringify(params)
  });
  let j;
  try { j = await r.json(); } catch { throw new Error("مشكلة في الاتصال بالسيرفر"); }
  if (!r.ok) throw new Error(j.message || j.error || "خطأ في السيرفر");
  if (j && j.ok === false) { if (isSessionErr(j.error)) sessionLost(); throw new Error(j.error || "حصلت مشكلة"); }
  return j;
}
const call = (fn, extra = {}) => rpc(fn, { p_token: S.token, ...extra });

/* كل عمليات البصمة بتتحقق من السيرفر (Edge Function) قبل أي كتابة */
const FN = CFG.url + "/functions/v1/verify-webauthn";
async function fn(body) {
  const r = await safeFetch(FN, {
    method: "POST",
    headers: { apikey: CFG.anon, Authorization: `Bearer ${CFG.anon}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  let j;
  try { j = await r.json(); } catch { throw new Error("مشكلة في الاتصال بالسيرفر"); }
  if (!j || j.ok === false) {
    if (isSessionErr(j && j.error)) sessionLost();
    throw new Error((j && j.error) || "فشل التحقق من البصمة");
  }
  return j;
}
const credJSON = c => ({
  id: c.id, rawId: b64e(c.rawId), type: c.type,
  authenticatorAttachment: c.authenticatorAttachment || undefined,
  clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {},
  response: {
    clientDataJSON: b64e(c.response.clientDataJSON),
    attestationObject: c.response.attestationObject ? b64e(c.response.attestationObject) : undefined,
    transports: c.response.getTransports ? c.response.getTransports() : undefined
  }
});
const assertJSON = c => ({
  id: c.id, rawId: b64e(c.rawId), type: c.type,
  authenticatorAttachment: c.authenticatorAttachment || undefined,
  clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {},
  response: {
    clientDataJSON: b64e(c.response.clientDataJSON),
    authenticatorData: b64e(c.response.authenticatorData),
    signature: b64e(c.response.signature),
    userHandle: c.response.userHandle ? b64e(c.response.userHandle) : undefined
  }
});

function toast(msg, bad) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast on" + (bad ? " err" : "");
  clearTimeout(t._t);
  t._t = setTimeout(() => (t.className = "toast"), bad ? 4200 : 2600);
}
function sheet(title, node) {
  const s = $("#sheet");
  $("#sheetin").replaceChildren(el("h3", {}, title), node);
  s.classList.add("on");
  s.onclick = e => { if (e.target === s) s.classList.remove("on"); };
}
const closeSheet = () => $("#sheet").classList.remove("on");

/* ---------- base64url ---------- */
const b64e = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = s => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/")); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/* ---------- auth ---------- */
async function login(user, pass) {
  const r = await rpc("app_login", { p_username: user, p_password: pass });
  S.token = r.token; localStorage.setItem("att.token", r.token);
  S.me = r; S.org = r.org || ""; S.tab = "";
  render();
}
function logout() {
  call("app_logout").catch(() => {});
  S.token = ""; S.me = null; localStorage.removeItem("att.token");
  clearInterval(S.timer); render();
}

function loginView() {
  const u = el("input", { placeholder: "اسم المستخدم", autocomplete: "username", inputmode: "text" });
  const p = el("input", { type: "password", placeholder: "كلمة المرور", autocomplete: "current-password" });
  const go = async () => {
    if (!u.value.trim() || !p.value) return toast("اكتب اسم المستخدم وكلمة المرور", 1);
    goBtn.disabled = true;
    try { await login(u.value.trim(), p.value); } catch (e) { toast(e.message, 1); } finally { goBtn.disabled = false; }
  };
  const goBtn = el("button", { class: "btn", onclick: go }, "دخول");
  p.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  const demo = el("div", { class: "card tight" },
    el("div", { class: "small muted", style: "margin-bottom:6px" }, "حسابات تجريبية للتجربة (كلمة المرور demo1234):"),
    el("div", { class: "row", style: "gap:6px;flex-wrap:wrap" },
      el("button", { class: "chip sky", onclick: () => { u.value = "ahmed"; p.value = "demo1234"; go(); } }, "طالب"),
      el("button", { class: "chip sky", onclick: () => { u.value = "head"; p.value = "demo1234"; go(); } }, "رئيس التمريض"),
      el("button", { class: "chip sky", onclick: () => { u.value = "admin"; p.value = "demo1234"; go(); } }, "الإدارة")));
  return el("div", {},
    el("div", { class: "card" },
      el("div", { class: "center", style: "margin-bottom:14px" },
        el("div", { style: "color:#162D57;display:flex;justify-content:center" }, ico("fp")),
        el("div", { style: "font-weight:700;font-size:17px" }, S.org || "حضور امتياز التمريض"),
        el("div", { class: "small muted" }, "بصمة الموبايل + الموقع، بدل ورقة الحضور")),
      el("label", { class: "fld" }, "اسم المستخدم"), u,
      el("div", { style: "height:10px" }),
      el("label", { class: "fld" }, "كلمة المرور"), p,
      el("div", { style: "height:14px" }), goBtn),
    demo,
    el("div", { class: "foot" }, "الحضور بيتسجل من موبايلك انت، والملف كله على سيرفر آمن."));
}

/* ---------- webauthn ---------- */
async function ensureEnrolled() {
  const ch = await call("wa_challenge", { p_kind: "enroll" });
  const uid = crypto.getRandomValues(new Uint8Array(16));
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: b64d(ch.challenge),
      rp: { id: ch.rp_id, name: "حضور امتياز التمريض" },
      user: { id: uid, name: S.me.name || "student", displayName: S.me.name || "student" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      timeout: 60000, attestation: "none"
    }
  });
  await fn({
    action: "register", token: S.token, credential: credJSON(cred),
    label: (navigator.userAgentData?.platform || navigator.platform || "جهاز").slice(0, 60),
    transports: cred.response.getTransports ? cred.response.getTransports() : []
  });
  toast("تم تفعيل البصمة على الجهاز");
}

function geo() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error("الموبايل مش بيدعم تحديد الموقع"));
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      e => rej(new Error(e.code === 1 ? "لازم تسمح بالوصول للموقع عشان تسجل حضور" : "مش قادر أحدد موقعك، جرّب تاني")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 }
    );
  });
}

async function bio(kind) {
  const ch = await call("wa_challenge", { p_kind: kind });
  if (!ch.cred_ids || !ch.cred_ids.length) throw new Error("__ENROLL__");
  const allow = ch.cred_ids.map(id => ({ type: "public-key", id: b64d(id) }));
  const a = await navigator.credentials.get({
    publicKey: { challenge: b64d(ch.challenge), rpId: ch.rp_id, allowCredentials: allow, userVerification: "required", timeout: 60000 }
  });
  return assertJSON(a);
}

/* ---------- student ---------- */
async function studentView() {
  const v = $("#view");
  v.replaceChildren(el("div", { class: "card center" }, el("div", { class: "muted small" }, "بنحمّل…")));
  let d;
  try { d = await call("student_home"); } catch (e) { return v.replaceChildren(el("div", { class: "card" }, e.message)); }
  const t = d.today, c = d.month;
  const cairo = nowCairo();
  const shiftChip = { long: "chip sky", night: "chip", off: "chip", none: "chip" }[t.shift] || "chip";
  const statusChip = { present: ["ok", "حاضر"], late: ["warn", "متأخر"], flagged: ["bad", "محتاج مراجعة"], absent: ["bad", "غايب"] }[t.status];

  const todayCard = el("div", { class: "card" },
    el("div", { class: "row between" },
      el("div", {},
        el("div", { class: "small muted" }, DOW[cairo.getDay()] + " " + cairo.toLocaleDateString("ar-EG", { day: "numeric", month: "long" })),
        el("div", { style: "font-weight:700;font-size:17px;margin-top:2px" }, d.student.name),
        el("div", { class: "small muted" }, d.student.department || "—")),
      el("div", { class: "center" }, el("div", { class: "big-clock" }, pad(cairo.getHours()) + ":" + pad(cairo.getMinutes())),
        el("div", { class: "small muted" }, "توقيت القاهرة"))),
    el("div", { style: "height:12px" }),
    el("div", { class: "row between" },
      el("span", { class: shiftChip }, (t.active ? "" : "الجاي: ") + (SHIFT[t.shift] || "—")),
      t.starts && t.shift !== "none" ? el("span", { class: "small muted", dir: "ltr" }, fmtTime(t.starts) + " – " + fmtTime(t.ends)) : null),
    el("div", { style: "height:12px" }),
    !t.active
      ? el("div", { style: "background:#f7f9fc;border:1px dashed var(--line);border-radius:12px;padding:14px;text-align:center" },
          el("div", { style: "font-weight:700" }, "مفيش شيفت جاري دلوقتي"),
          el("div", { class: "small muted" },
            t.starts ? "شيفتك الجاي " + DOWS[new Date(t.date + "T12:00:00").getDay()] + " " + fmtDate(t.date) + " الساعة " + fmtTime(t.starts)
                     : "مفيش شيفتات جاية في الروستر"))
      : t.check_in_at
      ? el("div", {},
          el("div", { class: "row between" },
            el("div", {}, el("div", { class: "small muted" }, "الحضور"), el("div", { style: "font-weight:700" }, fmtTime(t.check_in_at))),
            el("div", {}, el("div", { class: "small muted" }, "الانصراف"), el("div", { style: "font-weight:700" }, t.check_out_at ? fmtTime(t.check_out_at) : "—"))),
          el("div", { style: "height:10px" }),
          el("div", { class: "row", style: "gap:6px;flex-wrap:wrap" },
            statusChip ? el("span", { class: "chip " + statusChip[0] }, statusChip[1]) : null,
            t.in_distance ? el("span", { class: "chip" }, "المسافة " + t.in_distance + " م") : null,
            (t.flags || []).includes("outside_geofence") ? el("span", { class: "chip bad" }, "بره نطاق المستشفى") : null,
            (t.flags || []).includes("low_gps_accuracy") ? el("span", { class: "chip warn" }, "دقة موقع ضعيفة") : null),
          t.check_out_at ? null : el("div", { style: "height:12px" }),
          t.check_out_at ? null : el("button", { class: "btn line", onclick: ev => doMark("check_out", ev.currentTarget) }, "تسجيل الانصراف"))
      : el("div", { class: "stack" },
          el("button", { class: "btn sky", onclick: ev => startCheckIn(ev.currentTarget, d) }, "امسح كود الشيفت وسجّل الحضور"),
          el("button", { class: "btn line sm", onclick: async ev => {
            const code = prompt("الصق كود الشيفت");
            if (code) doMark("check_in", ev.currentTarget, code.trim());
          } }, "عندي الكود بالنص")),
    el("div", { class: "row small muted", style: "margin-top:9px;justify-content:center;gap:5px" }, ico("pin"), el("span", {}, (d.site_name || "موقع المستشفى") + " · لازم تكون في المكان عشان التسجيل يعدي")));

  const stats = el("div", { class: "stats", style: "margin-bottom:4px" },
    stat("متوقع", c.expected, ""), stat("حضر", c.present, "p"), stat("متأخر", c.late, "l"), stat("غايب", c.absent, "f"));

  const days = el("div", { class: "day" });
  (d.upcoming || []).forEach(u => {
    const dt = new Date(u.date + "T12:00:00");
    days.append(el("div", { class: "d " + (u.shift || "off") + (u.date === t.date ? " today" : "") },
      el("div", { class: "small" }, DOWS[dt.getDay()]), el("b", {}, dt.getDate()),
      el("div", { class: "small", style: "font-size:10px" }, u.shift === "long" ? "لونج" : u.shift === "night" ? "نايت" : "راحة")));
  });

  const hist = el("div", { class: "card tight" });
  if (!(d.history || []).length) hist.append(el("div", { class: "small muted" }, "مفيش سجل لسه."));
  (d.history || []).slice(0, 10).forEach(h => {
    const st = { present: ["ok", "حاضر"], late: ["warn", "متأخر"], flagged: ["bad", "مراجعة"], absent: ["bad", "غايب"] }[h.status] || ["", h.status];
    hist.append(el("div", { class: "item" },
      el("span", { class: "dot " + st[0] }),
      el("div", { class: "nm" }, el("b", {}, fmtDate(h.date)), el("span", {}, (SHIFT[h.shift] || "") + " · دخول " + (h.in || "—") + (h.out ? " · انصراف " + h.out : ""))),
      el("span", { class: "chip " + st[0] }, st[1])));
  });

  v.replaceChildren(
    el("div", { class: "card", style: "display:flex;gap:10px;align-items:center;padding:11px 14px" },
      el("div", { style: "color:#162D57;display:flex" }, ico("cap")),
      el("div", { style: "flex:1" }, el("div", { style: "font-weight:700" }, "أهلاً " + d.student.name.split(" ")[0]),
        el("div", { class: "small muted" }, "كود " + (d.student.code || "—") + " · " + (d.student.department || ""))),
      el("button", { class: "btn sm line", onclick: () => sheet("البصمة والجهاز", enrolSheet(d)) }, d.enrolled ? "الجهاز ✓" : "فعّل البصمة")),
    todayCard,
    el("h2", { class: "sec" }, "الشهر ده"), stats,
    el("h2", { class: "sec" }, "الشيفتات الجاية"),
    el("div", { class: "card tight" }, days),
    el("h2", { class: "sec" }, "سجلي"), hist,
    el("div", { class: "foot" }, "التسجيل محتاج البصمة والموقع مع بعض. لو حصلت مشكلة كلم رئيس التمريض."));
}

function stat(l, n, k) { return el("div", { class: "stat " + k }, el("b", {}, n ?? 0), el("span", {}, l)); }

function enrolSheet(d) {
  const box = el("div", { class: "stack" });
  box.append(el("p", { class: "small muted", style: "margin:0" },
    "البصمة بتتربط بالجهاز ده مرة واحدة. بعد كده كل تسجيل حضور بيتأكد ببصمة الموبايل نفسها، ومحدش يقدر يسجل من موبايل تاني."));
  if (!d.enrolled) box.append(el("button", {
    class: "btn", onclick: async ev => {
      ev.currentTarget.disabled = true;
      try { await ensureEnrolled(); closeSheet(); render(); } catch (e) { if (!isSessionErr(e.message)) toast(friendly(e), 1); ev.currentTarget.disabled = false; }
    }
  }, "فعّل البصمة على الجهاز ده"));
  if (d.enrolled) box.append(el("div", { class: "small muted" },
    "البصمة مربوطة بالجهاز ده ومش ممكن تحذفها أو تغيّرها من حسابك. لو غيّرت الموبايل، كلّم إدارة التمريض وهي اللي تصفّرها لك."));
  box.append(el("div", { class: "small muted" }, "على الآيفون: لازم تفتح الصفحة من Safari أو Chrome وتسجل البصمة/الوش من إعدادات الجهاز الأول."));
  return box;
}

const NET_MSG = "مفيش نت، جرّب تاني";
function friendly(e) {
  const n = e?.name || "";
  if (n === "NetError") return NET_MSG;
  if (n === "NotAllowedError") return "البصمة اتلغت أو مرفوضة، جرّب تاني";
  if (n === "InvalidStateError") return "الجهاز ده متسجل بالفعل";
  if (n === "SecurityError") return "المتصفح مش سامح بالبصمة على الصفحة دي";
  return e?.message || "حصلت مشكلة";
}

async function startCheckIn(btn, d) {
  const code = await askQR();
  if (!code) return;
  if (!/^ATT1\./.test(code)) return toast("ده مش كود حضور", 1);
  await doMark("check_in", btn, code);
}

async function doMark(kind, btn, qr) {
  const label = kind === "check_in" ? "الحضور" : "الانصراف";
  btn.disabled = true; const old = btn.textContent; btn.textContent = "بيتأكد من البصمة…";
  try {
    const pos = await geo();
    btn.textContent = "بيتأكد من البصمة…";
    const assertion = await bio(kind);
    btn.textContent = "بيسجل…";
    const r = await fn({
      action: kind === "check_in" ? "checkin" : "checkout",
      token: S.token, credential: assertion, qr: qr || null,
      lat: pos.lat, lng: pos.lng, acc: pos.acc
    });
    toast(`تم تسجيل ${label} الساعة ${fmtTime(r.at)}` + (r.distance ? ` · المسافة ${r.distance} م` : ""));
    if ((r.flags || []).includes("outside_geofence")) toast("تنبيه: موقعك بعيد عن المستشفى، التسجيل اتسجل كمحتاج مراجعة", 1);
    await render();
  } catch (e) {
    const msg = e?.message || "";
    if (msg === "__ENROLL__") { toast("لازم تفعّل البصمة الأول"); sheet("البصمة والجهاز", enrolSheet({ enrolled: false })); }
    else if (/^سجلت حضور/.test(msg)) toast(msg);            // already recorded: a confirmation, not a failure
    else if (!isSessionErr(msg)) toast(friendly(e), 1);
  } finally { if (btn && btn.tagName === "BUTTON") { btn.disabled = false; btn.textContent = old; } }
}

/* ---------- head nurse ---------- */
async function headView() {
  const v = $("#view");
  /* بيفتح على الشيفت اللي شغال دلوقتي؛ لو المستخدم اختار يوم بنمشي عليه */
  v.replaceChildren(el("div", { class: "card center" }, el("div", { class: "muted small" }, "بنحمّل اللوحة…")));
  let d;
  try { d = await call("head_dashboard", { p_date: S.headDate || null, p_dept: S.headDept ? +S.headDept : null }); }
  catch (e) { return v.replaceChildren(el("div", { class: "card" }, e.message)); }
  const c = d.counts || {};
  const dateIn = el("input", { type: "date", value: d.date, onchange: e => { S.headDate = e.target.value; render(); } });
  const fixedDept = S.me?.role === "head" && S.me?.department_id;
  const depSel = fixedDept
    ? el("div", { class: "chip sky", style: "padding:11px 14px;border-radius:12px" }, "قسمي: " + ((d.departments || []).find(x => x.id === S.me.department_id)?.name || ""))
    : el("select", { onchange: e => { S.headDept = e.target.value; render(); } },
        el("option", { value: "" }, "كل الأقسام"),
        ...(d.departments || []).map(x => el("option", { value: x.id, selected: String(x.id) === String(S.headDept || "") ? "" : null }, x.name)));

  const rows = (d.rows || []);
  const order = { flagged: 0, late: 1, absent: 2, present: 3, upcoming: 4, off: 5 };
  rows.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.name.localeCompare(b.name, "ar"));

  const list = el("div", { class: "card tight" });
  const ST = { present: ["ok", "حاضر"], late: ["warn", "متأخر"], flagged: ["bad", "مراجعة"], absent: ["bad", "غايب"], off: ["", "راحة"], upcoming: ["", "لسه ما بدأش"] };
  const F = S.headFilter || "all";
  const paint = () => {
    const q = (S.headQuery || "").trim();
    const shown = rows.filter(r => (F === "all" || (F === "in_now" ? r.in_now : r.status === F)) && (!q || r.name.includes(q) || (r.code || "").includes(q)));
    list.replaceChildren();
    if (!shown.length) list.append(el("div", { class: "small muted" }, q || F !== "all" ? "مفيش نتايج للفلتر ده" : "مفيش روستر في اليوم ده."));
    shown.forEach(r => {
    const st = ST[r.status] || ["", r.status];
    list.append(el("div", { class: "item", onclick: () => headSheet(r, d) },
      el("span", { class: "dot " + st[0] }),
      el("div", { class: "nm" },
        el("b", {}, r.name),
        el("div", { class: "row small muted", style: "gap:5px;flex-wrap:wrap;margin-top:2px" },
          el("span", {}, (r.department || "") + " · " + (SHIFT[r.shift] || "")),
          r.in ? el("span", { class: "chip", style: "font-size:10.5px;padding:1px 7px" }, "دخول ", el("bdi", { dir: "ltr" }, r.in)) : null,
          r.out ? el("span", { class: "chip", style: "font-size:10.5px;padding:1px 7px" }, "انصراف ", el("bdi", { dir: "ltr" }, r.out)) : null,
          r.minutes_late > 0 && r.in ? el("span", { class: "chip warn", style: "font-size:10.5px;padding:1px 7px" }, "+" + r.minutes_late + " د") : null)),
      el("span", { class: "chip " + st[0] }, st[1]),
      r.in_now ? el("span", { class: "chip sky" }, "داخل") : null));
    });
  };
  paint();

  const exportBar = el("div", { class: "row", style: "gap:8px;margin-top:4px" },
    el("button", { class: "btn line sm", style: "flex:1", onclick: () => exportCSV(d) }, ico("dl"), "Excel"),
    el("button", { class: "btn sky sm", style: "flex:1", onclick: qrSheet }, "كود الحضور"),
    el("button", { class: "btn line sm", style: "flex:1", onclick: () => printReport(d) }, ico("print"), "تقرير PDF"),
    el("button", { class: "btn sm", style: "flex:0 0 auto", onclick: render, "aria-label": "تحديث" }, ico("refresh")));

  v.replaceChildren(
    el("div", { class: "banner" }, ico("refresh"), el("span", {}, "اللوحة بتتحدث لوحدها كل ٢٠ ثانية · آخر تحديث " + new Date().toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }))),
    el("div", { class: "card" },
      el("div", { class: "row", style: "gap:8px" }, dateIn, depSel),
      el("div", { style: "height:12px" }),
      el("div", { class: "stats" },
        stat("متوقع", c.expected, ""), stat("حضر", c.present, "p"), stat("متأخر", c.late, "l"), stat("مراجعة", c.flagged, "f")),
      el("div", { style: "height:8px" }),
      el("div", { class: "row between small" },
        el("span", { class: "chip sky" }, "داخل الشيفت دلوقتي: " + (c.in_now ?? 0)),
        el("span", { class: "chip bad" }, "غايب: " + (c.absent ?? 0))),
      el("div", { style: "height:10px" }), exportBar),
    el("h2", { class: "sec" }, "الطلبة — " + DOWS[new Date(d.date + "T12:00:00").getDay()] + " " + fmtDate(d.date)),
    el("div", { class: "day", style: "gap:6px;margin-bottom:8px" },
      ...[["all", "الكل", rows.length], ["in_now", "داخل الشيفت", c.in_now], ["late", "متأخر", c.late],
          ["flagged", "مراجعة", c.flagged], ["absent", "غايب", c.absent], ["upcoming", "لسه ما بدأش", c.upcoming]]
        .map(([k, l, n]) => el("button", {
          class: "btn sm " + (F === k ? "" : "line"), style: "flex:0 0 auto",
          onclick: () => { S.headFilter = k; render(); }
        }, l + " " + (n ?? 0)))),
    el("input", { placeholder: "دور على طالب بالاسم أو الكود", value: S.headQuery || "",
      oninput: e => { S.headQuery = e.target.value; paint(); }, style: "margin-bottom:8px" }),
    list,
    el("div", { class: "foot" }, "دوس على أي طالب تشوف تفاصيله أو تعدّل حالته."));
}

function headSheet(r, d) {
  const box = el("div", { class: "stack" });
  const line = (k, v) => el("div", { class: "row between" }, el("span", { class: "small muted" }, k), el("span", { style: "font-weight:700" }, v ?? "—"));
  box.append(
    line("القسم", r.department), line("الشيفت", SHIFT[r.shift]),
    line("بداية الشيفت", fmtTime(r.starts)), line("الحضور", r.in), line("الانصراف", r.out),
    line("المسافة عن المستشفى", r.distance ? r.distance + " م" : "—"),
    line("التأخير", r.minutes_late != null ? r.minutes_late + " دقيقة" : "—"),
    line("البصمة", r.enrolled ? "مفعّلة على جهاز" : "لسه مش مفعّلة"),
    (r.flags || []).length ? el("div", { class: "row", style: "gap:6px;flex-wrap:wrap" },
      ...r.flags.map(f => el("span", { class: "chip bad" }, f === "outside_geofence" ? "بره النطاق" : f === "late" ? "متأخر" : f === "low_gps_accuracy" ? "دقة موقع ضعيفة" : f))) : null);
  box.append(el("div", { style: "height:6px" }));
  box.append(el("button", {
    class: "btn line", onclick: async () => {
      try { await call("admin_set_attendance", { p_student: r.student_id, p_date: d.date, p_shift: r.shift === "off" ? "long" : r.shift, p_status: "present", p_note: "اعتماد رئيس التمريض" }); toast("تم الاعتماد كحضور"); closeSheet(); render(); }
      catch (e) { toast(e.message, 1); }
    }
  }, "اعتمد الحضور يدوي"));
  if (r.enrolled) box.append(el("button", {
    class: "btn line", onclick: async () => {
      if (!confirm("هيتشال جهاز " + r.name + " من حسابه، ويسجّل البصمة من جديد على الموبايل الجديد. تكمل؟")) return;
      try { await call("admin_reset_credential", { p_student: r.student_id }); toast("اتصفّر جهاز " + r.name); closeSheet(); render(); }
      catch (e) { toast(e.message, 1); }
    }
  }, "صفّر بصمة الطالب (موبايل جديد)"));
  box.append(el("button", {
    class: "btn danger", onclick: async () => {
      if (!confirm("تسجله غايب؟")) return;
      try { await call("admin_set_attendance", { p_student: r.student_id, p_date: d.date, p_shift: r.shift === "off" ? "long" : r.shift, p_status: "absent", p_note: "تسجيل غياب يدوي" }); toast("اتسجل غايب"); closeSheet(); render(); }
      catch (e) { toast(e.message, 1); }
    }
  }, "سجّل غياب"));
  sheet(r.name, box);
}

/* ---------- rotating check-in QR ---------- */
function qrSheet() {
  const box = el("div", { class: "stack center" });
  const info = el("div", { style: "font-weight:700" });
  const sub = el("div", { class: "small muted" });
  const qrBox = el("div", { style: "display:flex;justify-content:center;padding:6px 0" });
  const bar = el("div", { style: "height:6px;background:#eef3f9;border-radius:6px;overflow:hidden" });
  const fill = el("div", { style: "height:100%;background:var(--sky);width:100%;transition:width 1s linear" });
  bar.append(fill);
  const left = el("div", { class: "small muted" });
  const codeTxt = el("div", { style: "direction:ltr;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14px;line-height:1.5;word-break:break-all;background:#f1f5fb;border:1px solid #dbe6f4;border-radius:10px;padding:9px 10px;width:100%;user-select:all;-webkit-user-select:all;text-align:center" }, "—");
  const codeLabel = el("div", { class: "small muted", style: "text-align:center" }, "أو اكتب الكود ده في «عندي الكود بالنص»");
  box.append(info, sub, qrBox, bar, left, codeLabel, codeTxt,
    el("div", { class: "small muted" }, "الكود بيتغير كل دقيقة، وبيتأكد إن الطالب واقف في القسم في الشيفت الصح. صورة قديمة للكود مش بتنفع."));
  sheet("كود الحضور", box);
  let timer, deadline = 0;
  const tick = () => {
    const s = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    left.textContent = "بيتغير بعد " + s + " ثانية";
    fill.style.width = Math.min(100, (s / 60) * 100) + "%";
    if (s <= 0) load();
  };
  const load = async () => {
    try {
      const r = await call("qr_current", { p_dept: S.headDept ? +S.headDept : null });
      info.textContent = (r.dept_name || "القسم") + " · " + (SHIFT[r.shift] || r.shift);
      sub.textContent = "الشيفت الحالي";
      codeTxt.textContent = r.code;
      const q = qrcode(0, "M"); q.addData(r.code); q.make();
      qrBox.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      const svg = qrBox.querySelector("svg");
      if (svg) { svg.style.width = "min(70vw,260px)"; svg.style.height = "auto"; }
      deadline = Date.now() + (r.seconds_left || 60) * 1000;
      clearInterval(timer);
      timer = setInterval(tick, 1000);
      tick();
    } catch (e) { toast(e.message, 1); }
  };
  load();
  const s = $("#sheet");
  const obs = new MutationObserver(() => { if (!s.classList.contains("on")) { clearInterval(timer); obs.disconnect(); } });
  obs.observe(s, { attributes: true });
}

async function decodeQR(file) {
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas");
  const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const res = jsQR(data.data, c.width, c.height);
  return res ? res.data : null;
}

function askQR() {
  return new Promise(resolve => {
    const file = el("input", { type: "file", accept: "image/*", capture: "environment", style: "display:none" });
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return resolve(null);
      try {
        const code = await decodeQR(f);
        if (!code) { toast("مش قادر أقرا الكود، جرّب تاني أو قرّب الكاميرا", 1); return resolve(null); }
        resolve(code);
      } catch (e) { toast("مش قادر أقرا الصورة", 1); resolve(null); }
    };
    document.body.append(file);
    file.click();
    setTimeout(() => { if (!file.files.length) resolve(null); }, 60000);
  });
}

/* ---------- export ---------- */
async function monthData(d) {
  const from = d.date.slice(0, 7) + "-01";
  const to = new Date(new Date(from + "T12:00:00").getFullYear(), new Date(from + "T12:00:00").getMonth() + 1, 0);
  return call("head_month", { p_from: from, p_to: ymd(to), p_dept: S.headDept ? +S.headDept : null });
}

function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function toCSV(rows) { return "\ufeff" + rows.map(r => r.map(csvCell).join(",")).join("\r\n"); }
function download(name, text, type = "text/csv;charset=utf-8") {
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}

async function exportCSV(d) {
  toast("بنجهز التقرير…");
  let m;
  try { m = await monthData(d); } catch (e) { return toast(e.message, 1); }
  const out = [];
  out.push([m.org || "حضور امتياز التمريض"]);
  out.push(["القسم", m.dept_name || "كل الأقسام"]);
  out.push(["الشهر", d.date.slice(0, 7)]);
  out.push([]);
  out.push(["الاسم", "الكود", "القسم", "أيام متوقعة", "حضر", "متأخر", "محتاج مراجعة", "غايب", "ساعات"]);
  (m.summary || []).forEach(s => out.push([s.name, s.code, s.department, s.expected, s.present, s.late, s.flagged, s.absent, s.hours]));
  out.push([]);
  out.push(["التاريخ", "الاسم", "الكود", "القسم", "الشيفت", "الحالة", "الحضور", "الانصراف", "المسافة (م)", "ملاحظات"]);
  (m.days || []).forEach(x => out.push([x.date, x.name, x.code, x.department, SHIFT[x.shift] || x.shift,
    ({ present: "حاضر", late: "متأخر", flagged: "مراجعة", absent: "غايب", off: "راحة" }[x.status] || x.status),
    x.in, x.out, x.distance, (x.flags || []).map(f => f === "outside_geofence" ? "بره النطاق" : f === "late" ? "متأخر" : f).join(" | ")]));
  download(`attendance-${d.date.slice(0, 7)}.csv`, toCSV(out));
  toast("التقرير اتنزل، افتحه في Excel");
}

async function printReport(d) {
  toast("بنجهز التقرير…");
  let m;
  try { m = await monthData(d); } catch (e) { return toast(e.message, 1); }
  const pa = $("#printarea");
  const monthLabel = new Date(m.from + "T12:00:00").toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
  const th = t => `<th>${esc(t)}</th>`;
  pa.innerHTML = `
  <div style="padding:10px 4px;font-family:'PlexAr',sans-serif;direction:rtl">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #162D57;padding-bottom:8px;margin-bottom:12px">
      <div><div style="font-size:18px;font-weight:700;color:#162D57">${esc(m.org || "حضور امتياز التمريض")}</div>
      <div style="font-size:12px;color:#555">تقرير حضور الشهر — ${esc(m.dept_name || "كل الأقسام")} — ${esc(monthLabel)}</div></div>
      <div style="font-size:11px;color:#555;text-align:left">اتطبع: ${new Date().toLocaleDateString("ar-EG", { timeZone: TZ })}<br>${esc(d.date.slice(0, 7))}</div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px">
      <thead><tr style="background:#eef4fb;color:#162D57">${["الاسم", "الكود", "القسم", "متوقع", "حضر", "متأخر", "مراجعة", "غايب", "ساعات"].map(th).join("")}</tr></thead>
      <tbody>${(m.summary || []).map(s => `<tr><td style="border-bottom:1px solid #ddd;padding:4px">${esc(s.name)}</td><td style="border-bottom:1px solid #ddd;padding:4px">${esc(s.code || "")}</td><td style="border-bottom:1px solid #ddd;padding:4px">${esc(s.department || "")}</td><td style="border-bottom:1px solid #ddd;padding:4px;text-align:center">${s.expected}</td><td style="border-bottom:1px solid #ddd;padding:4px;text-align:center">${s.present}</td><td style="border-bottom:1px solid #ddd;padding:4px;text-align:center">${s.late}</td><td style="border-bottom:1px solid #ddd;padding:4px;text-align:center">${s.flagged}</td><td style="border-bottom:1px solid #ddd;padding:4px;text-align:center">${s.absent}</td><td style="border-bottom:1px solid #ddd;padding:4px;text-align:center">${s.hours}</td></tr>`).join("")}</tbody>
    </table>
    <div style="font-size:13px;font-weight:700;color:#162D57;margin:10px 0 6px">تفصيل يوم بيوم</div>
    <table style="width:100%;border-collapse:collapse;font-size:10px">
      <thead><tr style="background:#eef4fb;color:#162D57">${["التاريخ", "الاسم", "الشيفت", "الحالة", "حضور", "انصراف", "المسافة"].map(th).join("")}</tr></thead>
      <tbody>${(m.days || []).filter(x => x.shift !== "off").map(x => `<tr><td style="border-bottom:1px solid #eee;padding:3px">${esc(x.date)}</td><td style="border-bottom:1px solid #eee;padding:3px">${esc(x.name)}</td><td style="border-bottom:1px solid #eee;padding:3px">${esc(SHIFT[x.shift] || x.shift)}</td><td style="border-bottom:1px solid #eee;padding:3px">${esc({ present: "حاضر", late: "متأخر", flagged: "مراجعة", absent: "غايب" }[x.status] || x.status)}</td><td style="border-bottom:1px solid #eee;padding:3px">${esc(x.in || "—")}</td><td style="border-bottom:1px solid #eee;padding:3px">${esc(x.out || "—")}</td><td style="border-bottom:1px solid #eee;padding:3px">${esc(x.distance)}</td></tr>`).join("")}</tbody>
    </table>
    <div style="margin-top:14px;font-size:10px;color:#666;border-top:1px solid #ccc;padding-top:6px">
      الحضور مسجل بالبصمة والموقع الجغرافي وكود الشيفت. أي تسجيل خارج نطاق المستشفى أو محتاج مراجعة معروض في الجدول بحالته.
    </div>
    <table style="width:100%;margin-top:26px;font-size:11px;text-align:center;border-collapse:collapse">
      <tr>
        <td style="width:33%;padding-top:34px;border-top:1px solid #333">رئيس التمريض</td>
        <td style="width:33%;padding-top:34px;border-top:1px solid #333">مدير إدارة التمريض</td>
        <td style="width:33%;padding-top:34px;border-top:1px solid #333">التاريخ</td>
      </tr>
    </table>
  </div>`;
  document.body.classList.add("printing");
  window.print();
  setTimeout(() => document.body.classList.remove("printing"), 800);
}

/* ---------- admin ---------- */
async function adminView() {
  const v = $("#view");
  v.replaceChildren(el("div", { class: "card center" }, el("div", { class: "muted small" }, "بنحمّل…")));
  let d;
  try { d = await call("admin_data"); } catch (e) { return v.replaceChildren(el("div", { class: "card" }, e.message)); }
  const demoOn = !!(d.demo && d.demo.on);
  const tabs = [["students", "الطلبة"], ["roster", "الروستر"], ["staff", "الحسابات"], ["settings", "الإعدادات"]];
  const bar = el("div", { class: "day", style: "gap:6px" }, ...tabs.map(([k, l]) =>
    el("button", { class: "btn sm " + (S.tab === k ? "" : "line"), onclick: () => { S.tab = k; render(); } }, l)));
  const body = el("div", {});
  v.replaceChildren(
    demoOn ? el("div", { class: "banner" }, el("span", { class: "chip warn", style: "flex:0 0 auto" }, "تجريبي"), el("span", { style: "flex:1" }, "البيانات اللي في النظام دلوقتي تجريبية (روستر وأسماء وهمية)."),
      el("button", { class: "btn sm line", onclick: resetDemo }, "رجّع البيانات التجريبية")) : null,
    el("div", { class: "card tight" },
      el("div", { style: "font-weight:700;margin-bottom:4px" }, "البدء الفعلي"),
      el("div", { class: "small muted", style: "margin-bottom:8px" }, "لما تكون جاهز تشتغل ببيانات حقيقية: امسح البيانات التجريبية، وبعدها ضيف الطلبة وارفع الروستر الحقيقي."),
      el("button", { class: "btn danger", onclick: clearDemo }, "امسح البيانات التجريبية وابدأ فاضي")),
    el("div", { class: "card tight" }, bar),
    body);

  if (S.tab === "roster" || S.tab === "") return rosterTab(body, d);
  if (S.tab === "staff") return staffTab(body, d);
  if (S.tab === "settings") return settingsTab(body, d);
  return studentsTab(body, d);
}

function studentsTab(body, d) {
  const list = el("div", { class: "card tight" });
  (d.students || []).forEach(s => list.append(el("div", { class: "item", onclick: () => studentSheet(s, d) },
    el("span", { class: "dot " + (s.enrolled ? "ok" : "") }),
    el("div", { class: "nm" }, el("b", {}, s.name),
      el("span", {}, (s.code || "") + " · " + (s.department || "") + " · " + (s.username || "")),
      s.last_reset_at ? el("span", { style: "color:#b45309" }, "آخر تصفير للبصمة: " + fmtDate(s.last_reset_at.slice(0, 10)) + " · " + (s.last_reset_by || "")) : null),
    el("span", { class: "chip " + (s.enrolled ? "ok" : "") }, s.enrolled ? "بصمة ✓" : "لسه"))));
  body.replaceChildren(
    el("div", { class: "row between", style: "margin:4px 4px 10px" },
      el("h2", { class: "sec", style: "margin:0" }, "الطلبة (" + (d.students || []).length + ")"),
      el("div", { class: "row", style: "gap:6px" },
        el("button", { class: "btn sm line", onclick: () => bulkSheet(d) }, "دفعة"),
        el("button", { class: "btn sm", onclick: () => studentSheet(null, d) }, "＋ طالب"))),
    list,
    el("div", { class: "small muted", style: "margin:10px 4px 4px" }, "البصمة بتتقفل على أول جهاز يسجل بيها. تصفيرها من هنا بس، وبيتسجل مين صفّرها وامتى."),
    auditCard(d));
}

function auditCard(d) {
  const rows = (d.audit || []).filter(x => x.action === "credential_reset").slice(0, 15);
  const card = el("div", { class: "card tight" },
    el("div", { style: "font-weight:700;margin-bottom:6px" }, "سجل تصفير البصمات"));
  if (!rows.length) card.append(el("div", { class: "small muted" }, "مفيش تصفير لسه."));
  rows.forEach(x => card.append(el("div", { class: "item" },
    el("span", { class: "dot warn" }),
    el("div", { class: "nm" }, el("b", {}, x.student || "—"),
      el("span", {}, "بواسطة " + (x.actor || "—") + " (" + (x.role === "head" ? "رئيس التمريض" : "الإدارة") + ")")),
    el("span", { class: "small muted" }, new Date(x.at).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })))));
  return card;
}

function bulkSheet(d) {
  const names = el("textarea", { rows: 8, placeholder: "اسم في كل سطر\nممكن تلصق الأسماء من الإكسيل" });
  const dep = el("select", {}, ...(d.departments || []).map(x => el("option", { value: x.id }, x.name)));
  const pw = el("input", { value: "1234", placeholder: "كلمة المرور الأولى" });
  const out = el("div", {});
  const box = el("div", { class: "stack" },
    el("div", { class: "small muted" }, "الصق أسماء الطلبة، والنظام يعمل لكل واحد حساب باسم مستخدم من الكود (N-001 → n001) وكلمة مرور أولى."),
    el("label", { class: "fld" }, "الأسماء"), names,
    el("label", { class: "fld" }, "القسم"), dep,
    el("label", { class: "fld" }, "كلمة المرور الأولى"), pw,
    el("button", {
      class: "btn", onclick: async ev => {
        const arr = names.value.split(/\n+/).map(x => x.trim()).filter(Boolean);
        if (!arr.length) return toast("اكتب الأسماء الأول", 1);
        ev.currentTarget.disabled = true;
        try {
          const r = await call("admin_bulk_students", { p_names: arr, p_dept: +dep.value, p_password: pw.value });
          const rows = r.accounts || [];
          out.replaceChildren(
            el("div", { class: "small", style: "margin:10px 0 4px;font-weight:700" }, "اتعمل " + rows.filter(x => !x.exists).length + " حساب جديد:"),
            el("div", { class: "card tight", style: "background:#f7f9fc" },
              ...rows.map(x => el("div", { class: "item" },
                el("div", { class: "nm" }, el("b", {}, x.name), el("span", {}, (x.code || "") + " · " + x.username)),
                el("span", { class: "chip " + (x.exists ? "" : "ok") }, x.exists ? "موجود" : (x.password || ""))))),
            el("button", {
              class: "btn line", onclick: () => {
                const txt = rows.map(x => `${x.name}\t${x.code || ""}\t${x.username}\t${x.password || "—"}`).join("\n");
                download("accounts.csv", "\ufeff" + "الاسم,الكود,المستخدم,كلمة المرور\n" + txt, "text/csv;charset=utf-8");
              }
            }, ico("dl"), "نزّل الأسماء وكلمات المرور"));
          toast("تم");
        } catch (e) { toast(e.message, 1); }
        ev.currentTarget.disabled = false;
      }
    }, "اعمل الحسابات"),
    out);
  sheet("دفعة طلبة", box);
}

function studentSheet(s, d) {
  const name = el("input", { value: s?.name || "", placeholder: "اسم الطالب" });
  const code = el("input", { value: s?.code || "", placeholder: "الكود (اختياري)" });
  const uname = el("input", { value: s?.username || "", placeholder: "اسم المستخدم" });
  const pass = el("input", { type: "text", placeholder: s ? "كلمة مرور جديدة (اختياري)" : "كلمة المرور" });
  const dep = el("select", {}, ...(d.departments || []).map(x => el("option", { value: x.id, selected: x.id === s?.department_id ? "" : null }, x.name)));
  const box = el("div", { class: "stack" },
    el("label", { class: "fld" }, "الاسم"), name,
    el("label", { class: "fld" }, "الكود"), code,
    el("label", { class: "fld" }, "القسم"), dep,
    s ? null : el("label", { class: "fld" }, "اسم المستخدم"), s ? null : uname,
    el("label", { class: "fld" }, s ? "كلمة مرور جديدة" : "كلمة المرور"), pass,
    el("button", {
      class: "btn", onclick: async () => {
        try {
          await call("admin_save_student", { p_id: s?.id || null, p_name: name.value, p_code: code.value, p_dept: +dep.value, p_username: uname.value, p_password: pass.value });
          toast("تم الحفظ"); closeSheet(); render();
        } catch (e) { toast(e.message, 1); }
      }
    }, "حفظ"),
    s && s.enrolled ? el("button", {
      class: "btn line", onclick: async () => {
        if (!confirm("هيتشال جهاز " + s.name + " من حسابه، ويسجّل البصمة من جديد على الموبايل الجديد. تكمل؟")) return;
        try { await call("admin_reset_credential", { p_student: s.id }); toast("اتصفّر جهاز " + s.name); closeSheet(); render(); }
        catch (e) { toast(e.message, 1); }
      }
    }, "صفّر البصمة (موبايل جديد)") : null,
    s && s.last_reset_at ? el("div", { class: "small muted" },
      "آخر تصفير للبصمة: " + new Date(s.last_reset_at).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " · " + (s.last_reset_by || "")) : null,
    s ? el("button", {
      class: "btn line", onclick: async () => {
        if (!confirm("تصفّر كلمة مرور " + s.name + " وتخرجه من أي جهاز؟")) return;
        try {
          const r = await call("admin_reset_password", { p_student: s.id, p_password: null });
          toast("كلمة المرور الجديدة: " + r.password);
        } catch (e) { toast(e.message, 1); }
      }
    }, "صفّر كلمة المرور") : null,
    s ? el("button", {
      class: "btn danger", onclick: async () => {
        if (!confirm("تحذف الطالب وكل سجله؟")) return;
        try { await call("admin_delete_student", { p_id: s.id }); toast("اتحذف"); closeSheet(); render(); } catch (e) { toast(e.message, 1); }
      }
    }, "حذف الطالب") : null);
  sheet(s ? "تعديل طالب" : "طالب جديد", box);
}

function rosterTab(body, d) {
  const month = el("input", { type: "month", value: S.headDate ? S.headDate.slice(0, 7) : ymd(nowCairo()).slice(0, 7) });
  const dep = el("select", {}, el("option", { value: "" }, "كل الأقسام"), ...(d.departments || []).map(x => el("option", { value: x.id }, x.name)));
  const fname = el("span", { class: "small muted" }, "اختار ملف الشيت");
  const file = el("input", { type: "file", accept: ".xlsx,.xls,.csv", style: "display:none",
    onchange: e => { fname.textContent = e.target.files[0]?.name || "اختار ملف الشيت"; importFile(e.target.files[0], month.value, dep.value); } });
  const prev = el("div", { class: "small muted" });
  const picker = el("label", { class: "btn line", style: "cursor:pointer;margin:0" }, ico("upload"), fname, file);
  body.replaceChildren(
    el("div", { class: "card" },
      el("div", { style: "font-weight:700;margin-bottom:6px" }, "استيراد الروستر من الإكسيل"),
      el("p", { class: "small muted", style: "margin:0 0 10px" },
        "ارفع نفس شيت الروستر اللي بتستخدموه: صف فيه أرقام الأيام (١..٣١) وأسماء الطلبة في العمود الأول، والخلايا «ل» = لونج و«ن» = نايت."),
      el("div", { class: "row", style: "gap:8px;margin-bottom:8px" }, month, dep),
      el("label", { class: "fld" }, "ملف الشيت"), picker, prev),
    el("div", { class: "card tight" },
      el("div", { class: "small" }, "الاستيراد بيعمل الطلبة اللي مش موجودين وبيحدّث شيفتات الشهر. الاسم هو المفتاح، فخلي الأسماء زي ما هي.")));
}

async function importFile(f, month, dept) {
  if (!f) return;
  try {
    let rows = [];
    if (/\.csv$/i.test(f.name)) {
      const txt = await f.text();
      const lines = txt.split(/\r?\n/).filter(Boolean);
      lines.forEach(l => {
        const p = l.split(",").map(x => x.trim());
        if (p.length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(p[1])) rows.push({ name: p[0], date: p[1], shift: shiftOf(p[2]) || "long" });
        else if (p.length >= 3 && /^\d{1,2}$/.test(p[1])) rows.push({ name: p[0], date: `${month}-${pad(p[1])}`, shift: shiftOf(p[2]) || "long" });
      });
    } else {
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
      rows = parseGrid(grid, month);
    }
    if (!rows.length) return toast("مفيش صفوف اتقريت من الملف", 1);
    if (!confirm(`اتقري ${rows.length} شيفت. تحفظهم في الروستر؟`)) return;
    for (let i = 0; i < rows.length; i += 500) {
      await call("admin_import_roster", { p_rows: rows.slice(i, i + 500), p_dept: dept ? +dept : null });
    }
    toast("تم استيراد " + rows.length + " شيفت");
  } catch (e) { toast(e.message || "الملف مش مقروء", 1); }
}

function shiftOf(v) {
  const s = String(v || "").replace(/[\u064B-\u0652]/g, "").trim();
  if (!s || s === "-" || s === "—") return null;
  if (/^(ل|l|long|لونج|طويل)$/i.test(s)) return "long";
  if (/^(ن|n|night|نايت|ليلي)$/i.test(s)) return "night";
  if (/^(ر|off|راحة|rest)$/i.test(s)) return "off";
  return null;
}

function parseGrid(grid, month) {
  let hi = -1, best = 0, cols = {};
  grid.forEach((r, i) => {
    const map = {}; let n = 0;
    (r || []).forEach((c, j) => {
      const v = String(c ?? "").trim();
      if (/^\d{1,2}$/.test(v)) { const dd = +v; if (dd >= 1 && dd <= 31 && !(dd in map)) { map[dd] = j; n++; } }
    });
    if (n > best && n >= 5) { best = n; hi = i; cols = map; }
  });
  if (hi < 0) throw new Error("مش لاقي صف أرقام الأيام في الشيت");
  const minCol = Math.min(...Object.values(cols));
  const out = [];
  for (let i = hi + 1; i < grid.length; i++) {
    const r = grid[i] || [];
    let name = "";
    for (let j = 0; j < Math.max(minCol, 2); j++) {
      const v = String(r[j] ?? "").trim();
      if (v && !/^\d+$/.test(v) && !/^(اسم|name)$/i.test(v)) { name = v; break; }
    }
    if (!name) continue;
    if (/إجمالي|اجمالي|total|المجموع|عدد/i.test(name)) break;
    for (const dd in cols) {
      const v = String(r[cols[dd]] ?? "").trim();
      const sh = shiftOf(v);
      if (sh) out.push({ name, date: `${month}-${pad(dd)}`, shift: sh });
    }
  }
  return out;
}

function staffTab(body, d) {
  const list = el("div", { class: "card tight" });
  (d.staff || []).forEach(s => list.append(el("div", { class: "item" },
    el("span", { class: "dot sky" }),
    el("div", { class: "nm" }, el("b", {}, s.name || s.username), el("span", {}, (s.role === "head" ? "رئيس تمريض" : "إدارة") + " · " + s.username + " · " + (s.department || "كل الأقسام"))))));
  const uname = el("input", { placeholder: "اسم المستخدم" });
  const nm = el("input", { placeholder: "الاسم" });
  const pw = el("input", { type: "text", placeholder: "كلمة المرور" });
  const role = el("select", {}, el("option", { value: "head" }, "رئيس تمريض"), el("option", { value: "admin" }, "إدارة"));
  const dep = el("select", {}, el("option", { value: "" }, "كل الأقسام"), ...(d.departments || []).map(x => el("option", { value: x.id }, x.name)));
  body.replaceChildren(list, el("div", { class: "card" },
    el("div", { style: "font-weight:700;margin-bottom:8px" }, "إضافة حساب"),
    el("div", { class: "stack" }, nm, uname, pw, role, dep,
      el("button", {
        class: "btn", onclick: async () => {
          try { await call("admin_save_staff", { p_id: null, p_username: uname.value, p_name: nm.value, p_role: role.value, p_dept: dep.value ? +dep.value : null, p_password: pw.value }); toast("تم إنشاء الحساب"); render(); }
          catch (e) { toast(e.message, 1); }
        }
      }, "إنشاء"))));
}

function settingsTab(body, d) {
  const st = d.settings || {};
  const site = st.site || {}, org = st.org || {}, shifts = st.shifts || { long: {}, night: {} }, rules = st.rules || {};
  const orgName = el("input", { value: org.name || "" });
  const lat = el("input", { value: site.lat ?? "", inputmode: "decimal" });
  const lng = el("input", { value: site.lng ?? "", inputmode: "decimal" });
  const rad = el("input", { value: site.radius ?? 300, inputmode: "numeric" });
  const siteName = el("input", { value: site.name || "" });
  const ls = el("input", { value: shifts.long?.start || "08:00", type: "time" });
  const le = el("input", { value: shifts.long?.end || "20:00", type: "time" });
  const ns = el("input", { value: shifts.night?.start || "20:00", type: "time" });
  const ne = el("input", { value: shifts.night?.end || "08:00", type: "time" });
  const grace = el("input", { value: rules.grace_minutes ?? 15, inputmode: "numeric" });
  const save = async () => {
    try {
      await call("admin_save_settings", { p_key: "org", p_value: { name: orgName.value } });
      await call("admin_save_settings", { p_key: "site", p_value: { lat: +lat.value, lng: +lng.value, radius: +rad.value, name: siteName.value } });
      await call("admin_save_settings", { p_key: "shifts", p_value: { long: { start: ls.value, end: le.value }, night: { start: ns.value, end: ne.value } } });
      await call("admin_save_settings", { p_key: "rules", p_value: { grace_minutes: +grace.value, max_accuracy: rules.max_accuracy ?? 150 } });
      toast("تم حفظ الإعدادات");
    } catch (e) { toast(e.message, 1); }
  };
  const ipSet = st.ip || { mode: "off", ranges: [] };
  const ipMode = el("select", {}, el("option", { value: "off", selected: ipSet.mode !== "on" ? "" : null }, "مقفول (الافتراضي)"),
    el("option", { value: "on", selected: ipSet.mode === "on" ? "" : null }, "شغال — بيتحقق من شبكة المستشفى"));
  const ipRanges = el("textarea", { rows: 3, placeholder: "مثال:\n41.65.0.0/16\n197.44.12.7" });
  ipRanges.value = (ipSet.ranges || []).join("\n");
  const ipNow = el("div", { class: "small muted" }, "IP بتاعك دلوقتي: …");
  const loadIp = async () => {
    try { const r = await fn({ action: "ip" }); ipNow.textContent = "IP بتاعك دلوقتي: " + (r.ip || "غير معروف"); }
    catch { ipNow.textContent = "IP بتاعك دلوقتي: غير معروف"; }
  };
  loadIp();
  const ipBlock = el("div", { class: "stack" },
    el("div", { style: "font-weight:700;margin-top:10px" }, "شبكة المستشفى (اختياري)"),
    el("div", { class: "small muted" }, "المتصفح مابيقراش اسم الواي فاي، فالبديل إننا نسمح بنطاقات IP العامة بتاعة المستشفى. لو التسجيل جاي من برّه النطاقات، بيتسجل ويتحط «مراجعة» — مش بيتمنع."),
    el("label", { class: "fld" }, "الحالة"), ipMode,
    ipNow,
    el("button", { class: "btn line sm", onclick: async () => { try { const r = await fn({ action: "ip" }); if (r.ip) { const cur = ipRanges.value.trim(); ipRanges.value = (cur ? cur + "\n" : "") + r.ip + "/32"; toast("اتضاف، اضغط حفظ"); } } catch (e) { toast(e.message, 1); } } }, "ضيف IP ده للقائمة"),
    el("label", { class: "fld" }, "النطاقات (كل واحد في سطر)"), ipRanges,
    el("button", { class: "btn line", onclick: async () => {
      const ranges = ipRanges.value.split(/\n+/).map(x => x.trim()).filter(Boolean);
      try { await call("admin_save_settings", { p_key: "ip", p_value: { mode: ipMode.value, ranges } }); toast("تم حفظ الشبكة"); }
      catch (e) { toast(e.message, 1); }
    } }, "حفظ إعدادات الشبكة"));

  const dsh = st.dept_shifts || {};
  const dsel = el("select", {}, ...(d.departments || []).map(x => el("option", { value: x.id }, x.name)));
  const g = (k, f) => (shifts[k] && shifts[k][f]) || "";
  const dls = el("input", { type: "time", value: g("long", "start") });
  const dle = el("input", { type: "time", value: g("long", "end") });
  const dns = el("input", { type: "time", value: g("night", "start") });
  const dne = el("input", { type: "time", value: g("night", "end") });
  const fillDept = () => {
    const o = (dsh[dsel.value] || {});
    dls.value = (o.long && o.long.start) || g("long", "start");
    dle.value = (o.long && o.long.end) || g("long", "end");
    dns.value = (o.night && o.night.start) || g("night", "start");
    dne.value = (o.night && o.night.end) || g("night", "end");
  };
  dsel.onchange = fillDept; fillDept();
  const deptBlock = el("div", { class: "stack" },
    el("div", { style: "font-weight:700;margin-top:10px" }, "مواعيد الشيفت لكل قسم"),
    el("div", { class: "small muted" }, "لو القسم مالوش مواعيد خاصة، بياخد المواعيد العامة اللي فوق. شفت النايت اللي بيعدي نص الليل بيتحسب صح لوحده."),
    el("label", { class: "fld" }, "القسم"), dsel,
    el("div", { class: "row", style: "gap:8px" }, el("div", { style: "flex:1" }, el("label", { class: "fld" }, "لونج — من"), dls), el("div", { style: "flex:1" }, el("label", { class: "fld" }, "إلى"), dle)),
    el("div", { class: "row", style: "gap:8px" }, el("div", { style: "flex:1" }, el("label", { class: "fld" }, "نايت — من"), dns), el("div", { style: "flex:1" }, el("label", { class: "fld" }, "إلى"), dne)),
    el("button", {
      class: "btn line", onclick: async () => {
        const next = { ...(st.dept_shifts || {}) };
        next[dsel.value] = { long: { start: dls.value, end: dle.value }, night: { start: dns.value, end: dne.value } };
        try { await call("admin_save_settings", { p_key: "dept_shifts", p_value: next }); st.dept_shifts = next; toast("تم حفظ مواعيد القسم"); }
        catch (e) { toast(e.message, 1); }
      }
    }, "حفظ مواعيد القسم"),
    el("button", {
      class: "btn line sm", onclick: async () => {
        const next = { ...(st.dept_shifts || {}) }; delete next[dsel.value];
        try { await call("admin_save_settings", { p_key: "dept_shifts", p_value: next }); st.dept_shifts = next; toast("رجع للمواعيد العامة"); fillDept(); }
        catch (e) { toast(e.message, 1); }
      }
    }, "امسح الخاص بالقسم"));

  body.replaceChildren(el("div", { class: "card stack" },
    el("div", { style: "font-weight:700" }, "الجهة"),
    el("label", { class: "fld" }, "اسم الإدارة/المستشفى"), orgName,
    el("div", { style: "height:6px" }),
    el("div", { style: "font-weight:700" }, "موقع التسجيل (الجيو فينس)"),
    el("div", { class: "banner", style: "margin:0" }, el("span", { class: "chip warn", style: "flex:0 0 auto" }, "تجريبي"),
      el("span", { style: "flex:1" }, "الإحداثيات دي نقطة المستشفى على الخريطة. لو المبنى اتغيّر أو النقطة مش مضبوطة، افتح الصفحة وانت هناك واضغط «استخدم موقعي الحالي»، أو ابعت بين الموقع.")),
    el("label", { class: "fld" }, "اسم المكان"), siteName,
    el("div", { class: "row", style: "gap:8px" }, el("div", { style: "flex:1" }, el("label", { class: "fld" }, "خط العرض"), lat), el("div", { style: "flex:1" }, el("label", { class: "fld" }, "خط الطول"), lng)),
    el("button", { class: "btn line sm", onclick: async () => { try { const p = await geo(); lat.value = p.lat.toFixed(5); lng.value = p.lng.toFixed(5); toast("اتسجل موقعك الحالي"); } catch (e) { toast(e.message, 1); } } }, ico("pin"), "استخدم موقعي الحالي"),
    el("label", { class: "fld" }, "نطاق القبول (متر)"), rad,
    el("div", { style: "height:6px" }),
    el("div", { style: "font-weight:700" }, "مواعيد الشيفتات"),
    el("div", { class: "row", style: "gap:8px" }, el("div", { style: "flex:1" }, el("label", { class: "fld" }, "لونج — من"), ls), el("div", { style: "flex:1" }, el("label", { class: "fld" }, "إلى"), le)),
    el("div", { class: "row", style: "gap:8px" }, el("div", { style: "flex:1" }, el("label", { class: "fld" }, "نايت — من"), ns), el("div", { style: "flex:1" }, el("label", { class: "fld" }, "إلى"), ne)),
    el("label", { class: "fld" }, "سماحية التأخير (دقيقة)"), grace,
    el("button", { class: "btn", onclick: save }, "حفظ الإعدادات")),
    el("div", { class: "card stack" }, deptBlock),
    el("div", { class: "card stack" }, ipBlock),
    el("div", { class: "card tight small muted" }, "أي تسجيل خارج النطاق ده بيظهر لرئيس التمريض بحالة «مراجعة»، ومش بيتمسح لوحده."));
}

async function clearDemo() {
  if (!confirm("هيمسح كل الطلبة والروستر والحضور. متأكد؟")) return;
  if (!confirm("تأكيد أخير: البيانات مش هترجع.")) return;
  try { await call("demo_clear"); toast("اتمسحت، ابدأ ضيف الطلبة"); render(); } catch (e) { toast(e.message, 1); }
}

async function resetDemo() {
  if (!confirm("هيمسح الطلبة والروستر والحضور الحالي ويحط بيانات تجريبية جديدة. تكمل؟")) return;
  try { await call("seed_demo"); toast("تم"); render(); } catch (e) { toast(e.message, 1); }
}

/* ---------- router ---------- */
function render() {
  clearInterval(S.timer);
  document.title = (S.org ? S.org + " — " : "") + "حضور امتياز التمريض";
  const out = $("#out"), tabs = $("#tabs");
  if (!S.token) {
    out.classList.add("hidden"); tabs.classList.add("hidden");
    $("#sub").textContent = "حضور امتياز التمريض — بالبصمة والموقع";
    $("#view").replaceChildren(loginView());
    return;
  }
  out.classList.remove("hidden"); out.onclick = logout;
  const role = S.me?.role;
  $("#ttl").textContent = S.me?.org || "حضور امتياز التمريض";
  $("#sub").textContent = (role === "student" ? "طالب امتياز" : role === "head" ? "رئيس التمريض" : "الإدارة") + " · " + (S.me?.name || "");
  if (role === "student") {
    tabs.classList.add("hidden");
    studentView();
  } else if (role === "head") {
    tabs.classList.add("hidden");
    headView();
    S.timer = setInterval(() => { if (!document.hidden && !$("#sheet").classList.contains("on")) headView(); }, 20000);
  } else {
    tabs.classList.add("hidden");
    adminView();
  }
}

(async function init() {
  if (location.hash === "#demo") { /* noop */ }
  if (S.token) {
    try { S.me = await call("app_me"); S.org = S.me.org || ""; } catch { S.token = ""; localStorage.removeItem("att.token"); }
  }
  render();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
