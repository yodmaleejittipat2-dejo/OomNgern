/* แอปออมเงิน: โค้ดหน้าแอปทั้งหมด
 * ข้อมูลทั้งหมดอยู่ในตัวแปร S และบันทึกในมือถือผ่าน window.Android (ถ้าเปิดในเบราว์เซอร์จะใช้ localStorage แทน)
 */
(function () {
"use strict";
const A = window.Android || null;
const $ = id => document.getElementById(id);
const call = (fn, ...a) => { try { return A && A[fn] ? A[fn](...a) : undefined; } catch (e) { return undefined; } };

/* ======================================================================
   ข้อมูล
   ====================================================================== */
const EMO = ["🎯","✈️","📱","🏠","🚗","🎓","💍","🐷","💻","🎁","🏍️","🎮","👶","🏥","💰","🌏"];
const THEMES = {
  green:  {name:"เขียว", g1:"#12B886", g2:"#0B8F6C", g3:"#2FD39F", soft:"#E8F7F1", softD:"rgba(18,184,134,.16)", line:"#9ADFC6"},
  pink:   {name:"ชมพู",  g1:"#F06595", g2:"#C2255C", g3:"#FF8FB1", soft:"#FFEAF1", softD:"rgba(240,101,149,.16)", line:"#FFB3CB"},
  blue:   {name:"ฟ้า",   g1:"#339AF0", g2:"#1864AB", g3:"#74C0FC", soft:"#E7F3FF", softD:"rgba(51,154,240,.16)", line:"#A5D8FF"},
  purple: {name:"ม่วง",  g1:"#845EF7", g2:"#5F3DC4", g3:"#B197FC", soft:"#F0EBFF", softD:"rgba(132,94,247,.18)", line:"#D0BFFF"},
  orange: {name:"ส้ม",   g1:"#FD7E14", g2:"#D9480F", g3:"#FFA94D", soft:"#FFF0E3", softD:"rgba(253,126,20,.16)", line:"#FFC9A0"}
};
const DEF = {v:2, goals:[], active:null, times:["07:30","12:30","20:00"], enabled:[true,true,true], skipIfSaved:true,
  theme:"green", dark:"auto", style:"piggy", sound:true, pin:null, bio:false, badges:{}, ms:{}, flags:{}, updLater:null};
let S;

function migrate(s) {
  s = Object.assign({}, DEF, s || {});
  // เวอร์ชันแรกมีเป้าหมายเดียว (goal + log) → ย้ายเข้าระบบหลายเป้าหมาย
  if (s.goal) {
    const g = s.goal, log = s.log || {};
    s.goals = [{id: "g1", name: g.name || "เป้าหมายของฉัน", emoji: g.emoji || "🎯", target: g.target, daily: g.daily,
      start: g.start || Object.keys(log).sort()[0] || today(), photo: null,
      entries: Object.keys(log).sort().map(d => ({d, a: Number(log[d]) || 0, t: 0}))}];
    s.active = "g1";
  }
  delete s.goal; delete s.log;
  if (!Array.isArray(s.goals)) s.goals = [];
  s.goals.forEach(g => { if (!Array.isArray(g.entries)) g.entries = []; });
  if (!s.goals.find(g => g.id === s.active)) s.active = s.goals[0] ? s.goals[0].id : null;
  if (!THEMES[s.theme]) s.theme = "green";
  s.badges = s.badges || {}; s.ms = s.ms || {}; s.flags = s.flags || {};
  // ไม่ฉลองย้อนหลังสำหรับหลักที่ผ่านมาแล้วก่อนมีระบบนี้
  s.goals.forEach(g => { if (!s.ms[g.id]) { const p = calc(g).pctSaved; s.ms[g.id] = [25,50,75,100].filter(m => p >= m); } });
  return s;
}
function load() {
  let raw = null;
  try { raw = A ? A.getState() : localStorage.getItem("oom_state"); } catch (e) {}
  let s = null; try { s = raw ? JSON.parse(raw) : null; } catch (e) {}
  S = migrate(s);
}
function save() {
  const j = JSON.stringify(S);
  if (A) call("saveState", j); else try { localStorage.setItem("oom_state", j); } catch (e) {}
}
/** อ่านข้อมูลล่าสุดก่อนแก้ (กันข้อมูลที่กดจากวิดเจ็ต/แจ้งเตือนหาย) แล้วบันทึก */
function act(fn) { load(); fn(); save(); }

const G = () => S.goals.find(g => g.id === S.active) || null;
const byId = id => S.goals.find(g => g.id === id);

/* ======================================================================
   วันที่และตัวเลข
   ====================================================================== */
const pad = n => String(n).padStart(2, "0");
const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function today() { return key(new Date()); }
const fromKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return key(d); };
const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000);
const baht = n => (n < 0 ? "-" : "") + "฿" + Math.round(Math.abs(n)).toLocaleString("th-TH");
const thDate = (d, o) => d.toLocaleDateString("th-TH", o || {day: "numeric", month: "short", year: "numeric"});
const fmtPct = p => { const r = Math.round(p * 10) / 10; return r % 1 === 0 ? r.toFixed(0) : r.toFixed(1); };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ======================================================================
   คำนวณความคืบหน้าของแต่ละเป้า
   ====================================================================== */
function calc(g) {
  const t = today();
  let saved = 0; const dep = {}, wd = {};
  g.entries.forEach(e => { saved += e.a; if (e.a > 0) dep[e.d] = (dep[e.d] || 0) + e.a; else if (e.a < 0) wd[e.d] = (wd[e.d] || 0) + e.a; });
  const remain = Math.max(0, g.target - saved);
  const pctSaved = Math.max(0, Math.min(100, saved / g.target * 100));
  const daysLeft = Math.ceil(remain / g.daily);
  const savedToday = !!dep[t];
  const fin = new Date(); fin.setDate(fin.getDate() + (savedToday ? daysLeft : Math.max(0, daysLeft - 1)));
  // ออมต่อเนื่อง
  let streak = 0, k = savedToday ? t : addDays(t, -1);
  while (dep[k]) { streak++; k = addDays(k, -1); }
  const days = Object.keys(dep).sort();
  let best = 0, run = 0, prev = null;
  days.forEach(d => { run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; });
  // เทียบกับแผน
  const elapsed = Math.max(1, daysBetween(g.start, t) + 1);
  const planned = Math.min(g.target, elapsed * g.daily);
  const diffDays = Math.round((saved - planned) / g.daily);
  // ไม่ได้ออมกี่วันแล้ว
  const last = days.length ? days[days.length - 1] : null;
  const missed = savedToday ? 0 : daysBetween(last || addDays(g.start, -1), t) - 1;
  return {saved, remain, pctSaved, pctLeft: 100 - pctSaved, daysLeft, savedToday, fin, streak, best, dep, wd,
    elapsed, planned, diffDays, missed: Math.max(0, missed), depDays: days.length, done: remain <= 0};
}

/* ======================================================================
   ธีมและโหมดมืด
   ====================================================================== */
function isDark() {
  if (S.dark === "dark") return true;
  if (S.dark === "light") return false;
  const n = call("isSystemDark");
  if (typeof n === "boolean") return n;
  return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
}
function applyTheme() {
  const th = THEMES[S.theme], dark = isDark(), r = document.documentElement.style;
  document.documentElement.classList.toggle("dark", dark);
  r.setProperty("--g1", th.g1); r.setProperty("--g2", th.g2); r.setProperty("--g3", th.g3);
  r.setProperty("--soft", dark ? th.softD : th.soft); r.setProperty("--softline", th.line);
  call("setBars", dark ? "#0E131B" : "#F3F5FA", dark);
}

/* ======================================================================
   เสียง / สั่น / พลุ / toast
   ====================================================================== */
let actx = null;
function ding() {
  if (!S.sound) return;
  call("vibrate", 35);
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const now = actx.currentTime;
    [[1567.98, 0], [2093, .09]].forEach(([f, d]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + d); g.gain.exponentialRampToValueAtTime(0.25, now + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.45);
      o.connect(g).connect(actx.destination); o.start(now + d); o.stop(now + d + 0.5);
    });
  } catch (e) {}
}
let tt;
function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2400); }
function confetti() {
  const c = document.createElement("div"); c.className = "confetti";
  const th = THEMES[S.theme], col = [th.g1, "#F6B93B", "#4DABF7", "#F783AC", "#FFD43B", th.g3];
  for (let i = 0; i < 80; i++) {
    const p = document.createElement("i"); p.style.left = Math.random() * 100 + "vw"; p.style.background = col[i % col.length];
    p.style.animationDelay = Math.random() * .8 + "s"; p.style.animationDuration = 2 + Math.random() * 1.5 + "s"; c.appendChild(p);
  }
  document.body.appendChild(c); setTimeout(() => c.remove(), 4600);
}

/* ======================================================================
   กระปุกหมู / วงแหวน
   ====================================================================== */
function piggySVG(g, p) {
  const id = "pc" + g.id, y = 37 + 116 * (1 - p / 100);
  return '<div class="piggy" id="pig-' + g.id + '"><svg viewBox="0 0 220 175">' +
    '<defs><clipPath id="' + id + '"><ellipse cx="110" cy="95" rx="78" ry="58"/></clipPath>' +
    '<linearGradient id="gd' + g.id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE066"/><stop offset="1" stop-color="#F59F00"/></linearGradient></defs>' +
    '<path d="M34 92 q-22 -4 -16 -22 q4 -10 14 -4" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>' +
    '<rect x="52" y="128" width="24" height="34" rx="10" fill="#fff"/><rect x="84" y="134" width="24" height="30" rx="10" fill="#fff"/>' +
    '<rect x="124" y="134" width="24" height="30" rx="10" fill="#fff"/><rect x="152" y="128" width="24" height="34" rx="10" fill="#fff"/>' +
    '<path d="M138 50 L160 14 L176 58 Z" fill="#fff"/><path d="M146 46 L159 24 L168 52 Z" fill="#FFC9D9"/>' +
    '<ellipse cx="110" cy="95" rx="78" ry="58" fill="rgba(255,255,255,.93)"/>' +
    '<g clip-path="url(#' + id + ')"><g class="lvl" style="transform:translateY(' + y + 'px)">' +
    '<path class="wave" d="M0 6 q20 -10 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V200 H0 Z" fill="url(#gd' + g.id + ')"/></g></g>' +
    '<ellipse cx="110" cy="95" rx="78" ry="58" fill="none" stroke="rgba(0,0,0,.06)" stroke-width="2"/>' +
    '<ellipse cx="190" cy="98" rx="20" ry="24" fill="#FFC9D9"/><ellipse cx="184" cy="96" rx="4" ry="7" fill="#E8879F"/><ellipse cx="196" cy="96" rx="4" ry="7" fill="#E8879F"/>' +
    '<circle cx="158" cy="78" r="6" fill="#14213D"/><circle cx="160" cy="76" r="2" fill="#fff"/>' +
    '<rect x="92" y="40" width="42" height="8" rx="4" fill="#14213D" opacity=".75"/>' +
    '</svg><div class="ptxt">' + fmtPct(p) + '%</div></div>';
}
function ringSVG(p) {
  return '<div class="ring"><svg width="124" height="124" viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" stroke="rgba(255,255,255,.22)" stroke-width="13" fill="none"/>' +
    '<circle cx="64" cy="64" r="54" stroke="#fff" stroke-width="13" fill="none" stroke-linecap="round" stroke-dasharray="339.3" stroke-dashoffset="' + (339.3 * (1 - p / 100)) + '"/></svg>' +
    '<div class="pct"><div><b>' + fmtPct(p) + '%</b><small>ออมแล้ว</small></div></div></div>';
}
const SHARE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

function heroHTML(g) {
  const c = calc(g), st = g.photo ? ' style="background-image:url(' + g.photo + ')"' : "";
  return '<div class="slide" data-id="' + g.id + '"><div class="hero' + (g.photo ? " photo" : "") + '"' + st + '>' +
    '<div class="top"><div class="emoji">' + esc(g.emoji || "🎯") + '</div><span>' + esc(g.name) + '</span>' +
    '<button class="sharebtn" data-share="' + g.id + '" aria-label="แชร์">' + SHARE_ICON + '</button></div>' +
    '<div class="row">' + (S.style === "ring" ? ringSVG(c.pctSaved) : piggySVG(g, c.pctSaved)) +
    '<div><div class="amt">ออมไปแล้ว</div><div class="big">' + baht(c.saved) + '</div><div class="of">จากเป้า <b>' + baht(g.target) + '</b></div>' +
    (c.done ? '<div class="pctbig donetag">🎉 ครบเป้าแล้ว</div>' : '<div class="pctbig">วันละ ' + baht(g.daily) + '</div>') + '</div></div></div></div>';
}

/* ======================================================================
   หน้า / แท็บ
   ====================================================================== */
let curPage = "home";
function show(p) {
  if (p !== "welcome" && !S.goals.length && (p === "home" || p === "stats")) p = "welcome";
  curPage = p;
  document.querySelectorAll(".page").forEach(e => e.classList.toggle("on", e.id === p));
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.p === p || (p === "welcome" && b.dataset.p === "home")));
  $("editBtn").style.visibility = p === "home" ? "visible" : "hidden";
  if (p === "home") renderHome();
  if (p === "stats") window.OOM.renderStats();
  if (p === "badges") window.OOM.renderBadges();
  if (p === "settings") window.OOM.renderSettings();
  window.scrollTo(0, 0);
}
function renderHeader() {
  const h = new Date().getHours();
  $("hello").textContent = {home: h < 12 ? "สวัสดีตอนเช้า ☀️" : h < 17 ? "สวัสดีตอนบ่าย 🌤️" : "สวัสดีตอนเย็น 🌙",
    welcome: "ออมเงิน 🐷", stats: "สถิติ 📊", badges: "เหรียญรางวัล 🏆", settings: "ตั้งค่า ⚙️"}[curPage] || "ออมเงิน";
  $("hdate").textContent = thDate(new Date(), {weekday: "long", day: "numeric", month: "long", year: "numeric"});
}

/* ---------- หน้าหลัก ---------- */
const QUOTES = [
  "เงินออมวันนี้ คือของขวัญให้ตัวเองในอนาคต 🎁", "ทีละนิด ทีละหน่อย เดี๋ยวก็ถึง 🐢", "ไม่ต้องออมเยอะ แค่ออมทุกวันก็พอ 💪",
  "ก่อนจะซื้อ ลองถามตัวเองว่า \"จำเป็นไหม?\" 🤔", "กาแฟ 1 แก้ว = ใกล้เป้าหมายขึ้นอีกวัน ☕", "คนที่รวยไม่ใช่คนที่หาได้มาก แต่คือคนที่เก็บเป็น 💰",
  "อย่าออมเงินที่เหลือจากการใช้ แต่ใช้เงินที่เหลือจากการออม ✨", "วินัยวันนี้ คืออิสระในวันหน้า 🕊️", "ความฝันจะไม่หนีไปไหน ถ้าเราไม่หยุดเดิน 🌈",
  "เหรียญเล็ก ๆ รวมกันก็เป็นกระปุกเต็มได้ 🐷"
];
let calOffset = 0, scrollTimer = null;
function renderHome() {
  if (!S.goals.length) { show("welcome"); return; }
  const car = $("carousel");
  car.innerHTML = S.goals.map(heroHTML).join("") +
    '<div class="slide addslide"><div class="hero" id="addGoal"><div class="plus">+</div><b>เพิ่มเป้าหมายใหม่</b><small>ออมหลายอย่างพร้อมกันได้</small></div></div>';
  $("dots").innerHTML = S.goals.map(g => '<i class="' + (g.id === S.active ? "on" : "") + '"></i>').join("") + "<i></i>";
  const idx = Math.max(0, S.goals.findIndex(g => g.id === S.active));
  car.style.scrollBehavior = "auto"; car.scrollLeft = idx * (car.clientWidth - 36 + 12); car.style.scrollBehavior = "";
  $("addGoal").onclick = () => openGoal(null);
  car.querySelectorAll("[data-share]").forEach(b => b.onclick = e => { e.stopPropagation(); openShare(byId(b.dataset.share)); });
  renderGoalInfo();
}
function slideIndex() { const car = $("carousel"), w = car.clientWidth - 36 + 12; return Math.round(car.scrollLeft / w); }
$("carousel").addEventListener("scroll", () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    const i = slideIndex(), dots = $("dots").children;
    for (let k = 0; k < dots.length; k++) dots[k].classList.toggle("on", k === i);
    const g = S.goals[i];
    if (g && g.id !== S.active) { S.active = g.id; save(); renderGoalInfo(); }
  }, 90);
});

function renderGoalInfo() {
  const g = G(); if (!g) return;
  const c = calc(g);
  $("pctLeft").innerHTML = fmtPct(c.pctLeft) + "<span>%</span>";
  $("amtLeft").textContent = "ยังขาดอีก " + baht(c.remain);
  $("daysLeft").innerHTML = c.daysLeft + "<span>วัน</span>";
  $("finishDate").textContent = c.done ? "ถึงเป้าแล้ว!" : "ครบประมาณ " + thDate(c.fin);
  $("planLine").innerHTML = c.done ? "" : c.diffDays >= 1 ? 'เร็วกว่าแผน <b class="ok">' + c.diffDays + ' วัน</b> 🚀'
    : c.diffDays <= -1 ? 'ช้ากว่าแผน <b class="bad">' + (-c.diffDays) + ' วัน</b> · ออมเพิ่มอีก ' + baht(c.planned - c.saved) + ' จะตามทัน' : 'เป็นไป<b class="ok">ตามแผน</b> 👍';
  // เตือนขาดออม
  $("missBox").innerHTML = !c.done && c.missed >= 3 ? '<div class="miss"><b>😢 ไม่ได้ออมมา ' + c.missed + ' วันแล้ว</b>ลืมกดบันทึกหรือเปล่า? บันทึกย้อนหลังได้นะ ' +
    (c.diffDays < 0 ? 'ตอนนี้ช้ากว่าแผน ' + (-c.diffDays) + ' วัน' : '') + '<br><button id="missBtn">บันทึกย้อนหลัง</button></div>' : "";
  if ($("missBtn")) $("missBtn").onclick = () => openAmt(addDays(today(), -1));
  const btn = $("saveBtn");
  if (c.done) {
    $("doneBox").innerHTML = '<div class="card donebox"><div class="e">🎉</div><h3 style="margin:6px 0 4px">ยินดีด้วย! ออมครบเป้าแล้ว</h3><div style="color:var(--muted);font-size:14px">ปัดไปทางขวาสุดเพื่อเพิ่มเป้าหมายใหม่</div></div>';
    btn.style.display = "none";
  } else {
    $("doneBox").innerHTML = ""; btn.style.display = "flex";
    if (c.savedToday) { btn.classList.add("done"); btn.textContent = "✓ วันนี้ออมแล้ว " + baht(c.dep[today()]); }
    else { btn.classList.remove("done"); btn.textContent = "🐷 ออมแล้ววันนี้ " + baht(g.daily); }
  }
  const qi = (new Date().getDate() + S.goals.indexOf(g)) % QUOTES.length;
  $("quote").innerHTML = "<i>💡</i><div>" + QUOTES[qi] + "</div>";
  renderCal();
  $("streak").textContent = c.streak + " วัน"; $("bestStreak").textContent = c.best + " วัน";
}

function renderCal() {
  const g = G(); if (!g) return;
  const c = calc(g), base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + calOffset);
  $("calTitle").textContent = thDate(base, {month: "long", year: "numeric"});
  const first = base.getDay(), dim = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate(), t = today();
  let html = "";
  for (let i = 0; i < first; i++) html += '<div class="cd empty"></div>';
  for (let d = 1; d <= dim; d++) {
    const k = key(new Date(base.getFullYear(), base.getMonth(), d));
    const cls = (c.dep[k] ? " ok" : "") + (c.wd[k] ? " out" : "") + (k === t ? " today" : "") + (k > t ? " fut" : "") + (k < g.start && !c.dep[k] ? " pre" : "");
    html += '<div class="cd' + cls + '" data-k="' + k + '">' + d + '</div>';
  }
  $("cal").innerHTML = html;
  $("calNext").style.visibility = calOffset >= 0 ? "hidden" : "visible";
  $("cal").querySelectorAll(".cd[data-k]").forEach(el => el.onclick = () => { if (el.dataset.k <= today()) openAmt(el.dataset.k); });
}
$("calPrev").onclick = () => { calOffset--; renderCal(); };
$("calNext").onclick = () => { if (calOffset < 0) { calOffset++; renderCal(); } };

/* ---------- ปุ่มออมวันนี้ ---------- */
$("saveBtn").onclick = () => {
  const id = S.active, t = today();
  if (calc(G()).savedToday) {
    if (confirm("ยกเลิกการออมของวันนี้?")) { act(() => { const g = byId(id); g.entries = g.entries.filter(e => !(e.d === t && e.a > 0)); }); refresh(); toast("ยกเลิกแล้ว"); }
    return;
  }
  act(() => { const g = byId(id); g.entries.push({d: t, a: g.daily, t: Date.now()}); });
  coinDrop(id); ding();
  setTimeout(() => { refresh(); toast(["เก่งมาก! 🎉", "เยี่ยมไปเลย! 💪", "ใกล้เป้าขึ้นอีกนิด! 🐷", "สุดยอด! ✨"][Math.floor(Math.random() * 4)]); afterChange(id); }, 800);
};
function coinDrop(id) {
  const pig = $("pig-" + id); if (!pig) return;
  const c = document.createElement("div"); c.className = "coin-drop"; c.textContent = "฿"; pig.appendChild(c);
  pig.classList.add("wobble"); setTimeout(() => { c.remove(); pig.classList.remove("wobble"); }, 1300);
}
function refresh() {
  renderHeader();
  if (curPage === "home") { if (!S.goals.length) show("welcome"); else renderHome(); }
  else if (curPage === "stats") window.OOM.renderStats(); else if (curPage === "badges") window.OOM.renderBadges(); else if (curPage === "settings") window.OOM.renderSettings();
  else if (curPage === "welcome" && S.goals.length) show("home");
}

/* ======================================================================
   แผ่นบันทึกรายการ (ออม / ถอน / ย้อนหลัง)
   ====================================================================== */
let amtType = "in";
function setAmtType(v) {
  amtType = v; document.querySelectorAll("#amtType button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  const g = G(), c = calc(g);
  $("aHint").textContent = v === "out" ? "ถอนได้สูงสุด " + baht(c.saved) + " · ยอดออมจะลดลงตามจริง" : "";
  $("aSave").className = "btn " + (v === "out" ? "danger" : "green");
  $("aSave").textContent = v === "out" ? "บันทึกการถอน" : "บันทึกการออม";
}
function openAmt(date) {
  const g = G(); if (!g) return;
  $("amtGoal").textContent = (g.emoji || "🎯") + " " + g.name;
  $("aAmt").value = g.daily; $("aDate").value = date || today(); $("aDate").max = today(); $("aNote").value = "";
  setAmtType("in"); $("amtMask").classList.add("on");
}
document.querySelectorAll("#amtType button").forEach(b => b.onclick = () => setAmtType(b.dataset.v));
$("customBtn").onclick = () => openAmt();
$("aCancel").onclick = () => $("amtMask").classList.remove("on");
$("aSave").onclick = () => {
  const v = Math.round(Number($("aAmt").value)), d = $("aDate").value, note = $("aNote").value.trim(), id = S.active;
  if (!(v > 0)) { toast("กรุณาใส่จำนวนเงิน"); return; }
  if (!d || d > today()) { toast("เลือกวันที่ไม่ถูกต้อง"); return; }
  if (amtType === "out" && v > calc(G()).saved) { toast("ถอนเกินยอดที่ออมไว้ไม่ได้"); return; }
  act(() => { const g = byId(id); const e = {d, a: amtType === "out" ? -v : v, t: Date.now()}; if (note) e.n = note; g.entries.push(e); });
  $("amtMask").classList.remove("on");
  if (amtType === "in") { coinDrop(id); ding(); }
  setTimeout(() => { refresh(); toast(amtType === "out" ? "บันทึกการถอน " + baht(v) + " แล้ว" : "บันทึก " + baht(v) + " แล้ว"); afterChange(id); }, amtType === "in" ? 800 : 50);
};

/* ======================================================================
   แผ่นตั้ง/แก้ไขเป้าหมาย
   ====================================================================== */
let editId = null, pickEmoji = "🎯", pickPhoto = null;
function openGoal(id) {
  editId = id; const g = id ? byId(id) : null;
  $("goalTitle").textContent = g ? "แก้ไขเป้าหมาย" : (S.goals.length ? "เพิ่มเป้าหมายใหม่" : "ตั้งเป้าหมาย");
  $("fName").value = g ? g.name : ""; $("fTarget").value = g ? g.target : ""; $("fDaily").value = g ? g.daily : "";
  pickEmoji = g ? (g.emoji || "🎯") : "🎯"; pickPhoto = g ? g.photo || null : null;
  drawEmoji(); drawPhoto(); preview();
  $("fEditBtns").style.display = g ? "block" : "none";
  $("fCancel").style.display = S.goals.length ? "block" : "none";
  $("goalMask").classList.add("on");
}
function drawEmoji() {
  $("emojis").innerHTML = EMO.map(e => '<button class="' + (e === pickEmoji ? "on" : "") + '">' + e + '</button>').join("");
  $("emojis").querySelectorAll("button").forEach(b => b.onclick = () => { pickEmoji = b.textContent; drawEmoji(); });
}
function drawPhoto() {
  const p = $("fPhotoPrev");
  p.style.backgroundImage = pickPhoto ? "url(" + pickPhoto + ")" : ""; p.textContent = pickPhoto ? "" : "🖼️";
  $("fPhotoDel").style.display = pickPhoto ? "inline-block" : "none";
}
$("fPhoto").onchange = e => {
  const f = e.target.files && e.target.files[0]; e.target.value = "";
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 900, sc = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement("canvas"); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      pickPhoto = cv.toDataURL("image/jpeg", 0.72); drawPhoto();
    };
    img.onerror = () => toast("เปิดรูปนี้ไม่ได้");
    img.src = rd.result;
  };
  rd.readAsDataURL(f);
};
$("fPhoto").addEventListener("click", () => window.__suppressLock && window.__suppressLock());
$("fPhotoDel").onclick = () => { pickPhoto = null; drawPhoto(); };
function preview() {
  const t = Number($("fTarget").value), d = Number($("fDaily").value);
  if (!(t > 0 && d > 0)) { $("fPreview").innerHTML = "กรอกตัวเลขเพื่อดูว่าใช้เวลากี่วัน"; return; }
  const g = editId ? byId(editId) : null, saved = g ? calc(g).saved : 0;
  const days = Math.ceil(Math.max(0, t - saved) / d), f = new Date(); f.setDate(f.getDate() + Math.max(0, days - 1));
  const m = days >= 60 ? " (ประมาณ " + (days / 30).toFixed(1).replace(".0", "") + " เดือน)" : "";
  $("fPreview").innerHTML = "ใช้เวลา <b>" + days.toLocaleString("th-TH") + " วัน</b>" + m + "<br>จะครบเป้าประมาณ <b>" + thDate(f) + "</b>";
}
["fTarget", "fDaily"].forEach(id => $(id).oninput = preview);
document.querySelectorAll(".chips[data-for]").forEach(c => c.querySelectorAll("button").forEach(b => b.onclick = () => { $(c.dataset.for).value = b.textContent.replace(/,/g, ""); preview(); }));
$("fCancel").onclick = () => $("goalMask").classList.remove("on");
$("fSave").onclick = () => {
  const name = $("fName").value.trim() || "เป้าหมายของฉัน", t = Math.round(Number($("fTarget").value)), d = Math.round(Number($("fDaily").value));
  if (!(t > 0)) { toast("กรุณาใส่ยอดเป้าหมาย"); return; }
  if (!(d > 0)) { toast("กรุณาใส่จำนวนที่จะออมต่อวัน"); return; }
  if (d > t) { toast("ออมต่อวันต้องไม่เกินยอดเป้าหมาย"); return; }
  const isNew = !editId, first = !S.goals.length;
  act(() => {
    if (isNew) {
      const id = "g" + Date.now().toString(36);
      S.goals.push({id, name, emoji: pickEmoji, target: t, daily: d, start: today(), photo: pickPhoto, entries: []});
      S.active = id; S.ms[id] = [];
    } else { Object.assign(byId(editId), {name, emoji: pickEmoji, target: t, daily: d, photo: pickPhoto}); }
  });
  $("goalMask").classList.remove("on"); show("home"); renderHeader();
  toast(isNew ? "ตั้งเป้าหมายแล้ว เริ่มออมกันเลย!" : "บันทึกการแก้ไขแล้ว");
  if (first && A && !call("hasNotificationPermission")) call("requestNotificationPermission");
  afterChange(S.active);
};
$("fResetLog").onclick = () => {
  if (!confirm("ล้างประวัติการออมทั้งหมดของเป้านี้ แล้วเริ่มนับใหม่ตั้งแต่วันนี้?")) return;
  act(() => { const g = byId(editId); g.entries = []; g.start = today(); S.ms[g.id] = []; });
  $("goalMask").classList.remove("on"); refresh(); toast("เริ่มนับใหม่แล้ว");
};
$("fDelete").onclick = () => {
  const g = byId(editId); if (!g) return;
  if (!confirm("ลบเป้าหมาย \"" + g.name + "\" และประวัติทั้งหมด? (กู้คืนไม่ได้)")) return;
  act(() => { S.goals = S.goals.filter(x => x.id !== editId); delete S.ms[editId]; if (S.active === editId) S.active = S.goals[0] ? S.goals[0].id : null; });
  $("goalMask").classList.remove("on"); refresh(); toast("ลบเป้าหมายแล้ว");
};
$("startBtn").onclick = () => openGoal(null);
$("editBtn").onclick = () => { if (G()) openGoal(S.active); };

/* ส่วนที่เหลืออยู่ใน app2.js */
window.OOM = {get S() { return S; }, A, $, call, act, load, save, G, byId, calc, today, key, fromKey, addDays, daysBetween, baht, thDate, fmtPct, esc,
  THEMES, applyTheme, toast, confetti, ding, show, refresh, renderHeader, renderHome, openGoal, openAmt, piggySVG, curPage: () => curPage};
let afterChange = () => {};
window.OOM.setAfterChange = f => { afterChange = f; };
window.OOM.openShare = g => openShare(g);
let openShare = () => {};
window.OOM.setOpenShare = f => { openShare = f; };
load();
})();
