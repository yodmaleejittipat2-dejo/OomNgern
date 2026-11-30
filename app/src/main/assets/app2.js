/* แอปออมเงิน ส่วนที่ 2: สถิติ เหรียญรางวัล ฉลอง แชร์ ตั้งค่า ล็อก PIN สำรองข้อมูล อัปเดต */
(function () {
"use strict";
const O = window.OOM, A = O.A, $ = O.$, call = O.call;
const {calc, baht, thDate, fmtPct, esc, today, key, fromKey, addDays, daysBetween, toast} = O;
const S = () => O.S;

/* กันล็อกซ้ำตอนกลับมาจากหน้าเลือกไฟล์/แชร์/ตั้งค่า */
let suppressUntil = 0;
window.__suppressLock = () => { suppressUntil = Date.now() + 180000; };

/* ======================================================================
   สถิติ
   ====================================================================== */
let statId = null, histShown = 30;
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace(".0", "") + "k" : String(Math.round(n));

function renderStats() {
  const s = S();
  if (!s.goals.find(g => g.id === statId)) statId = s.active;
  const g = O.byId(statId); if (!g) return;
  $("statGoals").innerHTML = s.goals.map(x => '<button data-id="' + x.id + '" class="' + (x.id === statId ? "on" : "") + '">' + esc(x.emoji) + " " + esc(x.name) + "</button>").join("");
  $("statGoals").querySelectorAll("button").forEach(b => b.onclick = () => { statId = b.dataset.id; histShown = 30; renderStats(); });
  const c = calc(g);
  let out = 0; g.entries.forEach(e => { if (e.a < 0) out -= e.a; });
  const consistency = Math.min(100, c.depDays / c.elapsed * 100);
  const box = (k, v, h) => '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="h">' + h + '</div></div>';
  $("statNums").innerHTML =
    box("ยอดออมสุทธิ", baht(c.saved), fmtPct(c.pctSaved) + "% ของเป้า") +
    box("ออมตามแผน", fmtPct(consistency) + "<span>%</span>", "ออม " + c.depDays + " จาก " + c.elapsed + " วัน") +
    box("ต่อเนื่องสูงสุด", c.best + "<span>วัน</span>", "ตอนนี้ " + c.streak + " วัน") +
    box("เฉลี่ยต่อวัน", baht(c.saved / c.elapsed), "แผนวันละ " + baht(g.daily)) +
    box("ถอนออกไป", baht(out), out ? "รวมทุกครั้ง" : "ยังไม่เคยถอน 👍") +
    box("เริ่มออมเมื่อ", '<span style="font-size:17px;color:var(--ink);margin:0">' + thDate(fromKey(g.start)) + "</span>", "ผ่านมา " + c.elapsed + " วัน");
  lineChart(g, c); barChart(g); renderHist(g);
}

function lineChart(g, c) {
  const n = c.elapsed;
  if (n < 2) { $("lineChart").innerHTML = '<div class="empty">กราฟจะแสดงเมื่อออมครบ 2 วันขึ้นไป</div>'; return; }
  const W = 340, H = 170, L = 40, B = 22, T = 10, R = 8;
  const byDay = {}; let pre = 0;
  g.entries.forEach(e => { if (e.d < g.start) pre += e.a; else byDay[e.d] = (byDay[e.d] || 0) + e.a; });
  const act = [], plan = []; let cum = pre;
  for (let i = 0; i < n; i++) { cum += byDay[addDays(g.start, i)] || 0; act.push(cum); plan.push(Math.min(g.target, (i + 1) * g.daily)); }
  const max = Math.max(1, ...act, ...plan) * 1.08;
  const x = i => L + (W - L - R) * i / (n - 1), y = v => T + (H - T - B) * (1 - Math.max(0, v) / max);
  const step = Math.max(1, Math.ceil(n / 80));
  const pts = arr => arr.map((v, i) => (i % step === 0 || i === n - 1) ? x(i).toFixed(1) + "," + y(v).toFixed(1) : null).filter(Boolean).join(" ");
  let grid = "";
  [0, .5, 1].forEach(f => { const v = max / 1.08 * f; grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)"/><text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + short(v) + '</text>'; });
  const area = pts(act) + " " + x(n - 1) + "," + y(0) + " " + x(0) + "," + y(0);
  $("lineChart").innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '">' + grid +
    '<polygon points="' + area + '" fill="var(--g1)" opacity=".12"/>' +
    '<polyline points="' + pts(plan) + '" fill="none" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="4 3"/>' +
    '<polyline points="' + pts(act) + '" fill="none" stroke="var(--g1)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<circle cx="' + x(n - 1) + '" cy="' + y(act[n - 1]) + '" r="4" fill="var(--g1)"/>' +
    '<text x="' + L + '" y="' + (H - 6) + '">' + thDate(fromKey(g.start), {day: "numeric", month: "short"}) + '</text>' +
    '<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">วันนี้</text></svg>';
}

function barChart(g) {
  const t = today(), sums = [];
  for (let w = 7; w >= 0; w--) {
    const end = addDays(t, -w * 7), start = addDays(end, -6); let s = 0;
    g.entries.forEach(e => { if (e.a > 0 && e.d >= start && e.d <= end) s += e.a; });
    sums.push({s, start});
  }
  const W = 340, H = 160, B = 22, T = 16, max = Math.max(g.daily * 7, ...sums.map(x => x.s)), bw = 28, gap = (W - bw * 8) / 8;
  let svg = '<svg viewBox="0 0 ' + W + " " + H + '">';
  const goalY = T + (H - T - B) * (1 - g.daily * 7 / max);
  svg += '<line x1="0" x2="' + W + '" y1="' + goalY + '" y2="' + goalY + '" stroke="var(--muted)" stroke-dasharray="4 3" opacity=".7"/>';
  sums.forEach((b, i) => {
    const h = (H - T - B) * b.s / max, x = gap / 2 + i * (bw + gap), last = i === 7;
    svg += '<rect x="' + x + '" y="' + (H - B - h) + '" width="' + bw + '" height="' + Math.max(h, 2) + '" rx="7" fill="var(--g1)" opacity="' + (last ? 1 : .55) + '"/>';
    if (b.s) svg += '<text x="' + (x + bw / 2) + '" y="' + (H - B - h - 4) + '" text-anchor="middle">' + short(b.s) + '</text>';
    const d = fromKey(b.start);
    svg += '<text x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (last ? "สัปดาห์นี้" : d.getDate() + "/" + (d.getMonth() + 1)) + '</text>';
  });
  $("barChart").innerHTML = svg + "</svg>";
}

function renderHist(g) {
  const list = g.entries.map((e, i) => ({...e, i})).sort((a, b) => a.d === b.d ? (b.t || 0) - (a.t || 0) : (a.d < b.d ? 1 : -1));
  if (!list.length) { $("histList").innerHTML = '<div class="empty">ยังไม่มีประวัติ<br>กด "ออมแล้ววันนี้" ที่หน้าหลักได้เลย</div>'; return; }
  $("histList").innerHTML = list.slice(0, histShown).map(e => {
    const d = fromKey(e.d), tm = e.t ? new Date(e.t) : null, neg = e.a < 0;
    return '<div class="hist' + (neg ? " neg" : "") + '"><div class="dot">' + (neg ? "↓" : d.getDate()) + '</div><div class="d">' +
      (neg ? "ถอนเงิน · " : "") + thDate(d, {weekday: "short", day: "numeric", month: "short", year: "2-digit"}) +
      '<small>' + (tm ? pad2(tm.getHours()) + ":" + pad2(tm.getMinutes()) + " น." : "") + (e.n ? " · " + esc(e.n) : "") + '</small></div>' +
      '<div class="a">' + (neg ? "" : "+") + baht(e.a) + '</div><button class="x" data-d="' + e.d + '" data-a="' + e.a + '" data-t="' + (e.t || 0) + '" aria-label="ลบ">✕</button></div>';
  }).join("") + (list.length > histShown ? '<button class="more" id="histMore">ดูเพิ่ม (' + (list.length - histShown) + ")</button>" : "");
  if ($("histMore")) $("histMore").onclick = () => { histShown += 50; renderHist(g); };
  $("histList").querySelectorAll(".x").forEach(b => b.onclick = () => {
    if (!confirm("ลบรายการ " + baht(Number(b.dataset.a)) + " วันที่ " + thDate(fromKey(b.dataset.d)) + " ?")) return;
    const id = g.id, d = b.dataset.d, a = Number(b.dataset.a), t = Number(b.dataset.t);
    O.act(() => { const gg = O.byId(id); const k = gg.entries.findIndex(e => e.d === d && e.a === a && (e.t || 0) === t); if (k >= 0) gg.entries.splice(k, 1); });
    renderStats(); toast("ลบแล้ว");
  });
}
const pad2 = n => String(n).padStart(2, "0");

/* ======================================================================
   เหรียญรางวัล
   ====================================================================== */
function agg() {
  const s = S(); let deps = 0, best = 0, maxPct = 0, done = 0, total = 0, early = false, comeback = false;
  s.goals.forEach(g => {
    const c = calc(g); best = Math.max(best, c.best); maxPct = Math.max(maxPct, c.pctSaved); if (c.done) done++; total += c.saved;
    g.entries.forEach(e => { if (e.a > 0) { deps++; if (e.t && new Date(e.t).getHours() < 8 && key(new Date(e.t)) === e.d) early = true; } });
    const days = Object.keys(c.dep).sort();
    for (let i = 1; i < days.length; i++) if (daysBetween(days[i - 1], days[i]) >= 4) comeback = true;
  });
  return {deps, best, maxPct, done, total, goals: s.goals.length, early, comeback, flags: s.flags};
}
const BADGES = [
  {id: "first", e: "🌱", n: "ก้าวแรก", d: "ออมครั้งแรก", ok: x => x.deps >= 1},
  {id: "s3", e: "🔥", n: "เริ่มติดไฟ", d: "ออมต่อเนื่อง 3 วัน", ok: x => x.best >= 3},
  {id: "s7", e: "⚡", n: "ครบสัปดาห์", d: "ออมต่อเนื่อง 7 วัน", ok: x => x.best >= 7},
  {id: "s30", e: "🌙", n: "ครบเดือน", d: "ออมต่อเนื่อง 30 วัน", ok: x => x.best >= 30},
  {id: "s100", e: "💎", n: "ร้อยวันไม่พัก", d: "ออมต่อเนื่อง 100 วัน", ok: x => x.best >= 100},
  {id: "p25", e: "🥉", n: "ได้ 1 ใน 4", d: "ถึง 25% ของเป้า", ok: x => x.maxPct >= 25},
  {id: "p50", e: "🥈", n: "ครึ่งทางแล้ว", d: "ถึง 50% ของเป้า", ok: x => x.maxPct >= 50},
  {id: "p75", e: "🥇", n: "ใกล้แล้ว!", d: "ถึง 75% ของเป้า", ok: x => x.maxPct >= 75},
  {id: "done1", e: "🏆", n: "สำเร็จเป้าแรก", d: "ออมครบ 1 เป้าหมาย", ok: x => x.done >= 1},
  {id: "done3", e: "👑", n: "นักออมตัวจริง", d: "ออมครบ 3 เป้าหมาย", ok: x => x.done >= 3},
  {id: "t1k", e: "💵", n: "พันแรก", d: "ออมรวมครบ ฿1,000", ok: x => x.total >= 1000},
  {id: "t10k", e: "💰", n: "หลักหมื่น", d: "ออมรวมครบ ฿10,000", ok: x => x.total >= 10000},
  {id: "t100k", e: "🏦", n: "หลักแสน", d: "ออมรวมครบ ฿100,000", ok: x => x.total >= 100000},
  {id: "g3", e: "🎯", n: "นักวางแผน", d: "มี 3 เป้าหมายพร้อมกัน", ok: x => x.goals >= 3},
  {id: "early", e: "🐓", n: "นกตื่นเช้า", d: "กดออมก่อน 8 โมงเช้า", ok: x => x.early},
  {id: "comeback", e: "💪", n: "กลับมาแล้ว", d: "กลับมาออมหลังหยุดไป 3 วัน", ok: x => x.comeback},
  {id: "backup", e: "🛡️", n: "ปลอดภัยไว้ก่อน", d: "สำรองข้อมูลครั้งแรก", ok: x => !!x.flags.backup},
  {id: "share", e: "📣", n: "อวดหน่อย", d: "แชร์ความคืบหน้าครั้งแรก", ok: x => !!x.flags.share}
];
const badgeHTML = (b, got) => '<div class="badge' + (got ? "" : " lock") + '"><div class="be">' + b.e + '</div><b>' + b.n + '</b><small>' +
  (got && got !== true ? "ได้เมื่อ " + thDate(fromKey(got), {day: "numeric", month: "short"}) : b.d) + '</small></div>';
function renderBadges() {
  const s = S(), n = BADGES.filter(b => s.badges[b.id]).length;
  $("badgeCount").textContent = n + " / " + BADGES.length;
  const sorted = BADGES.slice().sort((a, b) => (s.badges[b.id] ? 1 : 0) - (s.badges[a.id] ? 1 : 0));
  $("badgeGrid").innerHTML = sorted.map(b => badgeHTML(b, s.badges[b.id])).join("");
}
function newBadges() {
  const x = agg(), s = S(), got = BADGES.filter(b => !s.badges[b.id] && b.ok(x));
  if (got.length) O.act(() => got.forEach(b => { O.S.badges[b.id] = today(); }));
  return got;
}

/* ======================================================================
   ฉลองหลักสำคัญ 25 / 50 / 75 / 100%
   ====================================================================== */
let celebQ = [], celebGoal = null;
function afterChange(id) {
  const g = O.byId(id); let m = null;
  if (g) {
    const p = calc(g).pctSaved, seen = O.S.ms[id] || [];
    const hit = [25, 50, 75, 100].filter(v => p >= v && seen.indexOf(v) < 0);
    if (hit.length) { O.act(() => { O.S.ms[id] = (O.S.ms[id] || []).concat(hit); }); m = Math.max(...hit); }
  }
  const b = newBadges();
  if (m || b.length) { celebQ.push({g: m ? O.byId(id) : g, m, b}); if (!$("celebMask").classList.contains("on")) nextCeleb(); }
  if (O.curPage() === "badges") renderBadges();
}
O.setAfterChange(afterChange);
function nextCeleb() {
  const it = celebQ.shift(); if (!it) return;
  const g = it.g, c = g ? calc(g) : null;
  celebGoal = g;
  if (it.m) {
    $("celebEmoji").textContent = {25: "🥉", 50: "🥈", 75: "🥇", 100: "🏆"}[it.m];
    $("celebTitle").textContent = it.m === 100 ? "ครบเป้าหมายแล้ว!" : "ถึง " + it.m + "% แล้ว!";
    $("celebText").innerHTML = it.m === 100 ? "ยินดีด้วย! คุณออมครบ " + baht(g.target) + "<br>สำหรับ \"" + esc(g.name) + "\" แล้ว 🎉"
      : "ออมไปแล้ว " + baht(c.saved) + " จาก " + baht(g.target) + "<br>อีก " + c.daysLeft + " วันจะถึงเป้า \"" + esc(g.name) + "\"";
  } else {
    $("celebEmoji").textContent = "🏅"; $("celebTitle").textContent = "ได้เหรียญรางวัลใหม่!"; $("celebText").textContent = "เก่งมาก ทำต่อไปนะ";
  }
  $("celebBadges").innerHTML = it.b.length ? (it.m ? '<p class="lead" style="margin:4px 0 0">ได้เหรียญรางวัลใหม่ด้วย</p>' : "") +
    '<div class="celeb-badges">' + it.b.map(b => badgeHTML(b, true)).join("") + "</div>" : "";
  $("celebShare").style.display = g ? "block" : "none";
  $("celebMask").classList.add("on"); O.confetti(); call("vibrate", 60);
}
$("celebOk").onclick = () => { $("celebMask").classList.remove("on"); setTimeout(nextCeleb, 250); };
$("celebShare").onclick = () => { $("celebMask").classList.remove("on"); if (celebGoal) openShare(celebGoal); };

/* ======================================================================
   แชร์รูปความคืบหน้า
   ====================================================================== */
let shareData = null;
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function drawShare(g) {
  return new Promise(res => {
    const th = O.THEMES[O.S.theme], c = calc(g), cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1350;
    const ctx = cv.getContext("2d"), F = "NotoThai, sans-serif";
    const finish = () => {
      // การ์ดสีขาว
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
      rr(ctx, 90, 470, 900, 700, 56); ctx.fillStyle = "#fff"; ctx.fill(); ctx.restore();
      ctx.textAlign = "center"; ctx.fillStyle = "#fff";
      ctx.font = "120px sans-serif"; ctx.fillText(g.emoji || "🎯", 540, 230);
      ctx.font = "800 70px " + F; ctx.fillText(fit(ctx, g.name, 900), 540, 360);
      ctx.font = "500 38px " + F; ctx.globalAlpha = .9; ctx.fillText(c.done ? "ออมครบเป้าหมายแล้ว! 🎉" : "ความคืบหน้าการออมของฉัน", 540, 425); ctx.globalAlpha = 1;
      ctx.fillStyle = "#6B7489"; ctx.font = "600 40px " + F; ctx.fillText("ออมไปแล้ว", 540, 575);
      ctx.fillStyle = th.g2; ctx.font = "800 190px " + F; ctx.fillText(fmtPct(c.pctSaved) + "%", 540, 760);
      rr(ctx, 170, 810, 740, 40, 20); ctx.fillStyle = "#EEF1F6"; ctx.fill();
      if (c.pctSaved > 0) { rr(ctx, 170, 810, Math.max(40, 740 * c.pctSaved / 100), 40, 20); const gr = ctx.createLinearGradient(170, 0, 910, 0); gr.addColorStop(0, th.g1); gr.addColorStop(1, th.g3); ctx.fillStyle = gr; ctx.fill(); }
      ctx.fillStyle = "#14213D"; ctx.font = "800 56px " + F; ctx.fillText(baht(c.saved) + " / " + baht(g.target), 540, 950);
      ctx.fillStyle = "#6B7489"; ctx.font = "500 40px " + F;
      ctx.fillText(c.done ? "สำเร็จแล้ว ภูมิใจในตัวเองมาก ๆ" : "อีก " + c.daysLeft + " วันถึงเป้าหมาย", 540, 1030);
      if (c.streak > 1) ctx.fillText("🔥 ออมต่อเนื่อง " + c.streak + " วัน", 540, 1100);
      ctx.fillStyle = "#fff"; ctx.font = "700 40px " + F; ctx.fillText("🐷 แอปออมเงิน", 540, 1270);
      res(cv.toDataURL("image/png"));
    };
    const bg = () => { const gr = ctx.createLinearGradient(0, 0, 1080, 1350); gr.addColorStop(0, th.g3); gr.addColorStop(.45, th.g1); gr.addColorStop(1, th.g2); ctx.fillStyle = gr; ctx.fillRect(0, 0, 1080, 1350); };
    const go = () => {
      bg();
      if (!g.photo) { finish(); return; }
      const im = new Image();
      im.onload = () => {
        const sc = Math.max(1080 / im.width, 1350 / im.height), w = im.width * sc, h = im.height * sc;
        ctx.drawImage(im, (1080 - w) / 2, (1350 - h) / 2, w, h);
        const ov = ctx.createLinearGradient(0, 0, 0, 1350); ov.addColorStop(0, "rgba(0,0,0,.45)"); ov.addColorStop(1, "rgba(0,0,0,.6)");
        ctx.fillStyle = ov; ctx.fillRect(0, 0, 1080, 1350); finish();
      };
      im.onerror = finish; im.src = g.photo;
    };
    (document.fonts && document.fonts.load ? Promise.all([document.fonts.load("800 70px NotoThai", "ออม"), document.fonts.load("500 40px NotoThai", "ออม")]) : Promise.resolve()).then(go, go);
  });
}
function fit(ctx, t, w) { let s = t; while (ctx.measureText(s).width > w && s.length > 3) s = s.slice(0, -2); return s === t ? t : s + "…"; }
let shareGoal = null;
function openShare(g) {
  if (!g) return; shareGoal = g; toast("กำลังสร้างรูป...");
  drawShare(g).then(url => { shareData = url; $("shareImg").src = url; $("toast").classList.remove("on"); $("shareMask").classList.add("on"); });
}
O.setOpenShare(openShare);
$("shareCancel").onclick = () => $("shareMask").classList.remove("on");
$("shareGo").onclick = () => {
  if (!shareData) return;
  const c = calc(shareGoal), txt = "ฉันออมเงินเพื่อ \"" + shareGoal.name + "\" ไปแล้ว " + fmtPct(c.pctSaved) + "% 🐷";
  if (A && A.shareImage) { window.__suppressLock(); call("shareImage", shareData.split(",")[1], txt); }
  else { const a = document.createElement("a"); a.href = shareData; a.download = "oomngern.png"; a.click(); }
  $("shareMask").classList.remove("on");
  if (!O.S.flags.share) { O.act(() => { O.S.flags.share = today(); }); afterChange(shareGoal.id); }
};

/* ======================================================================
   ตั้งค่า
   ====================================================================== */
function slotInfo(t) { const h = +t.split(":")[0]; return h < 11 ? ["☀️", "ตอนเช้า"] : h < 16 ? ["🌤️", "ตอนกลางวัน"] : h < 19 ? ["🌇", "ตอนเย็น"] : ["🌙", "ตอนค่ำ"]; }
function renderSettings() {
  const s = S();
  let html = "";
  for (let i = 0; i < 3; i++) {
    const t = s.times[i], [ic, lb] = slotInfo(t), on = s.enabled[i];
    html += '<div class="rem' + (on ? "" : " off") + '"><div class="ic">' + ic + '</div><div class="t"><small>ครั้งที่ ' + (i + 1) + " · " + lb + "</small>" +
      '<div class="tbox"><b>' + t + '<em>น. ✎</em></b><input type="time" data-i="' + i + '" value="' + t + '"></div></div>' +
      '<label class="sw"><input type="checkbox" data-sw="' + i + '"' + (on ? " checked" : "") + "><span></span></label></div>";
  }
  $("remList").innerHTML = html;
  $("remList").querySelectorAll("input[type=time]").forEach(el => {
    el.onclick = () => { try { el.showPicker(); } catch (e) {} };
    el.onchange = () => { if (!el.value) return; const i = +el.dataset.i; O.act(() => { O.S.times[i] = el.value; }); renderSettings(); toast("ตั้งเวลาครั้งที่ " + (i + 1) + " เป็น " + el.value + " น."); };
  });
  $("remList").querySelectorAll("input[data-sw]").forEach(el => el.onchange = () => {
    const i = +el.dataset.sw; O.act(() => { O.S.enabled[i] = el.checked; }); renderSettings(); toast(el.checked ? "เปิดการแจ้งเตือนแล้ว" : "ปิดการแจ้งเตือนแล้ว");
  });
  $("skipSw").checked = !!s.skipIfSaved;
  // แบนเนอร์สิทธิ์
  let b = "";
  if (A && !call("hasNotificationPermission")) b = '<div class="banner">⚠️ แอปยังไม่ได้รับอนุญาตให้แจ้งเตือน<br><button id="permBtn">อนุญาตการแจ้งเตือน</button></div>';
  else if (A && call("canExactAlarm") === false) b = '<div class="banner">⏱️ เปิดสิทธิ์ "การปลุกและการแจ้งเตือน" เพื่อให้เตือนตรงเวลา<br><button id="exactBtn">ไปที่การตั้งค่า</button></div>';
  $("permBanner").innerHTML = b;
  if ($("permBtn")) $("permBtn").onclick = () => { window.__suppressLock(); call("requestNotificationPermission"); };
  if ($("exactBtn")) $("exactBtn").onclick = () => { window.__suppressLock(); call("openExactAlarmSettings"); };
  // ธีม
  $("swatches").innerHTML = Object.keys(O.THEMES).map(k => '<button data-k="' + k + '" class="' + (k === s.theme ? "on" : "") + '" style="background:linear-gradient(135deg,' + O.THEMES[k].g3 + "," + O.THEMES[k].g2 + ')" aria-label="' + O.THEMES[k].name + '"></button>').join("");
  $("swatches").querySelectorAll("button").forEach(x => x.onclick = () => { O.act(() => { O.S.theme = x.dataset.k; }); O.applyTheme(); renderSettings(); });
  segSet("darkSeg", s.dark); segSet("styleSeg", s.style);
  $("soundSw").checked = !!s.sound;
  // PIN
  $("pinSw").checked = !!s.pin;
  const bioOk = !!call("canBiometric");
  $("pinExtra").innerHTML = s.pin ? '<div class="line"></div><button class="rowbtn" id="pinChange">🔑 เปลี่ยนรหัส PIN <span>›</span></button>' +
    (bioOk ? '<div class="line"></div><div class="opt"><p>ปลดล็อกด้วยลายนิ้วมือ / ใบหน้า<small>ใช้แทนการพิมพ์รหัสได้</small></p><label class="sw"><input type="checkbox" id="bioSw"' + (s.bio ? " checked" : "") + '><span></span></label></div>' : "") : "";
  if ($("pinChange")) $("pinChange").onclick = () => pinFlow("change");
  if ($("bioSw")) $("bioSw").onchange = e => { O.act(() => { O.S.bio = e.target.checked; }); toast(e.target.checked ? "เปิดใช้สแกนนิ้วแล้ว" : "ปิดใช้สแกนนิ้วแล้ว"); };
  $("backupHint").textContent = s.flags.backup ? "สำรองล่าสุด: " + thDate(fromKey(s.flags.backup)) : "ยังไม่เคยสำรองข้อมูล แนะนำให้บันทึกไฟล์ไว้ใน Google Drive";
  showVersion();
}
function segSet(id, v) { $(id).querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === v)); }
$("darkSeg").querySelectorAll("button").forEach(b => b.onclick = () => { O.act(() => { O.S.dark = b.dataset.v; }); O.applyTheme(); segSet("darkSeg", b.dataset.v); });
$("styleSeg").querySelectorAll("button").forEach(b => b.onclick = () => { O.act(() => { O.S.style = b.dataset.v; }); segSet("styleSeg", b.dataset.v); toast("เปลี่ยนแล้ว ดูได้ที่หน้าหลัก"); });
$("soundSw").onchange = e => { O.act(() => { O.S.sound = e.target.checked; }); if (e.target.checked) O.ding(); };
$("skipSw").onchange = e => { O.act(() => { O.S.skipIfSaved = e.target.checked; }); };
$("testBtn").onclick = () => { if (A) call("testNotification"); else toast("ทดสอบได้เมื่อติดตั้งบนมือถือ"); };
$("pinSw").onchange = e => { e.target.checked = !!O.S.pin; pinFlow(O.S.pin ? "off" : "new"); };

/* ======================================================================
   รหัส PIN และหน้าล็อก
   ====================================================================== */
function hpin(p) { let h = 2166136261; const s = "oomngern:" + p; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); }
const BACK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/><path d="m18 9-6 6M12 9l6 6"/></svg>';
const FP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12C2 6.5 6.5 2 12 2a10 10 0 0 1 8 4"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2"/></svg>';
function makePad(el, onKey, extra) {
  const keys = ["1","2","3","4","5","6","7","8","9", extra ? "E" : "", "0", "D"];
  el.innerHTML = keys.map(k => k === "" ? "<span></span>" : '<button data-k="' + k + '" class="' + (k === "D" || k === "E" ? "fn" : "") + '">' + (k === "D" ? BACK_ICON : k === "E" ? extra : k) + "</button>").join("");
  el.querySelectorAll("button").forEach(b => b.onclick = () => { call("vibrate", 12); onKey(b.dataset.k); });
}
function dots(id, n) { const d = $(id).children; for (let i = 0; i < 4; i++) d[i].classList.toggle("on", i < n); }
function shake(id) { const e = $(id); e.classList.remove("shake"); void e.offsetWidth; e.classList.add("shake"); }

// หน้าล็อกตอนเปิดแอป
let lockBuf = "", locked = false;
function lockShow() {
  if (!O.S.pin) return;
  locked = true; lockBuf = ""; dots("lockDots", 0); $("lockSub").textContent = "เพื่อเข้าใช้แอปออมเงิน";
  const bio = O.S.bio && call("canBiometric");
  makePad($("lockPad"), k => {
    if (k === "E") { call("authBiometric"); return; }
    if (k === "D") lockBuf = lockBuf.slice(0, -1); else if (lockBuf.length < 4) lockBuf += k;
    dots("lockDots", lockBuf.length);
    if (lockBuf.length === 4) setTimeout(() => {
      if (hpin(lockBuf) === O.S.pin) unlock(); else { shake("lockDots"); $("lockSub").textContent = "รหัสไม่ถูกต้อง ลองอีกครั้ง"; call("vibrate", 120); }
      lockBuf = ""; dots("lockDots", 0);
    }, 120);
  }, bio ? FP_ICON : null);
  $("lock").classList.add("on");
  if (bio) setTimeout(() => call("authBiometric"), 350);
}
function unlock() { locked = false; $("lock").classList.remove("on"); }
window.onBioResult = ok => { if (ok) unlock(); };

// แผ่นตั้ง / เปลี่ยน / ปิด PIN
let pinStage = "", pinBuf = "", pinFirst = "", pinMode = "";
function pinFlow(mode) {
  pinMode = mode; pinBuf = ""; pinFirst = "";
  pinStage = mode === "new" ? "new" : "verify";
  pinText(); $("pinMask").classList.add("on");
  makePad($("pinPad"), k => {
    if (k === "D") pinBuf = pinBuf.slice(0, -1); else if (pinBuf.length < 4) pinBuf += k;
    dots("pinDots", pinBuf.length);
    if (pinBuf.length === 4) setTimeout(pinStep, 120);
  });
  dots("pinDots", 0);
}
function pinText() {
  $("pinTitle").textContent = {verify: "ใส่รหัส PIN ปัจจุบัน", new: "ตั้งรหัส PIN ใหม่ 4 หลัก", confirm: "ใส่รหัสอีกครั้งเพื่อยืนยัน"}[pinStage];
  $("pinSub").textContent = pinStage === "new" ? "อย่าลืมรหัสนะ ถ้าลืมต้องลบแอปแล้วติดตั้งใหม่ (สำรองข้อมูลไว้ก่อน)" : "";
}
function pinStep() {
  const v = pinBuf; pinBuf = ""; dots("pinDots", 0);
  if (pinStage === "verify") {
    if (hpin(v) !== O.S.pin) { shake("pinDots"); $("pinSub").textContent = "รหัสไม่ถูกต้อง"; return; }
    if (pinMode === "off") { O.act(() => { O.S.pin = null; O.S.bio = false; }); $("pinMask").classList.remove("on"); renderSettings(); toast("ปิดล็อกแอปแล้ว"); return; }
    pinStage = "new"; pinText(); return;
  }
  if (pinStage === "new") { pinFirst = v; pinStage = "confirm"; pinText(); return; }
  if (v !== pinFirst) { shake("pinDots"); pinStage = "new"; pinText(); $("pinSub").textContent = "รหัสไม่ตรงกัน ตั้งใหม่อีกครั้ง"; return; }
  O.act(() => { O.S.pin = hpin(v); });
  $("pinMask").classList.remove("on"); renderSettings(); toast("ตั้งรหัส PIN แล้ว 🔒");
}
$("pinCancel").onclick = () => { $("pinMask").classList.remove("on"); renderSettings(); };

/* ======================================================================
   สำรอง / กู้คืนข้อมูล
   ====================================================================== */
function backupJSON() {
  const d = JSON.parse(JSON.stringify(O.S)); delete d.pin; delete d.bio; delete d.updLater;
  return JSON.stringify({app: "oomngern", v: 2, exportedAt: new Date().toISOString(), data: d});
}
$("exportBtn").onclick = () => {
  const name = "ออมเงิน-สำรอง-" + today() + ".json", j = backupJSON();
  if (A && A.exportBackup) { window.__suppressLock(); call("exportBackup", j, name); }
  else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([j], {type: "application/json"})); a.download = name; a.click(); window.onExportDone(true); }
};
window.onExportDone = ok => {
  if (!ok) { toast("ยังไม่ได้บันทึกไฟล์"); return; }
  O.act(() => { O.S.flags.backup = today(); }); toast("สำรองข้อมูลเรียบร้อย 🛡️");
  if (O.curPage() === "settings") renderSettings();
  afterChange(O.S.active);
};
function startImport() {
  if (A && A.importBackup) { window.__suppressLock(); call("importBackup"); } else $("importFile").click();
}
$("importBtn").onclick = startImport;
$("welcomeImport").onclick = startImport;
$("importFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const r = new FileReader(); r.onload = () => window.onImportData(r.result); r.readAsText(f); };
window.onImportData = text => {
  let o; try { o = JSON.parse(text); } catch (e) { toast("ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอปออมเงิน"); return; }
  const d = o && o.data ? o.data : o;
  if (!d || !(Array.isArray(d.goals) || d.goal)) { toast("ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอปออมเงิน"); return; }
  const n = Array.isArray(d.goals) ? d.goals.length : 1;
  if (O.S.goals.length && !confirm("แทนที่ข้อมูลในแอปตอนนี้ ด้วยข้อมูลจากไฟล์ (" + n + " เป้าหมาย)?")) return;
  const keepPin = O.S.pin, keepBio = O.S.bio;
  try { localStorage.removeItem("x"); } catch (e) {}
  const raw = JSON.stringify(Object.assign({}, d, {pin: keepPin, bio: keepBio}));
  if (A) call("saveState", raw); else localStorage.setItem("oom_state", raw);
  O.load(); O.save(); O.applyTheme(); O.show("home"); O.renderHeader(); toast("กู้คืนข้อมูลแล้ว ✓");
};

/* ======================================================================
   อัปเดตแอป
   ====================================================================== */
let UPD = null, updManual = false;
const updEnabled = () => !!call("updateEnabled");
function showVersion() {
  const v = call("appVersion") || "-";
  $("verText").innerHTML = "เวอร์ชัน " + esc(v) + (UPD ? '<span class="newdot"></span>มีอัปเดต' : "");
}
function checkUpdate(manual) {
  if (!updEnabled()) { if (manual) toast(A ? "แอปนี้ไม่ได้ build จาก GitHub จึงอัปเดตอัตโนมัติไม่ได้" : "ตรวจอัปเดตได้เมื่อติดตั้งบนมือถือ"); return; }
  updManual = manual; if (manual) toast("กำลังตรวจสอบ..."); call("checkUpdate");
}
window.onUpdateInfo = info => {
  if (info.status === "available") {
    UPD = info; showVersion();
    const lt = O.S.updLater, snooze = lt && lt.code === info.code && Date.now() < lt.until;
    if (updManual || !snooze) openUpdate();
  } else if (updManual) toast(info.status === "latest" ? "✓ ใช้เวอร์ชันล่าสุดอยู่แล้ว" : (info.message || "ตรวจสอบไม่สำเร็จ"));
  updManual = false;
};
function openUpdate() {
  $("updVer").textContent = UPD.version + (UPD.size ? " · " + (UPD.size / 1048576).toFixed(1) + " MB" : "");
  $("updNotes").textContent = (UPD.notes || "ปรับปรุงแอปให้ดีขึ้น").trim();
  $("updProg").style.display = "none"; $("updBar").style.width = "0"; $("updStatus").textContent = "";
  $("updGo").disabled = false; $("updGo").textContent = "อัปเดตเลย"; delete $("updGo").dataset.mode;
  $("updMask").classList.add("on");
}
$("updGo").onclick = () => {
  if (!UPD) return;
  window.__suppressLock();
  if ($("updGo").dataset.mode === "install") { call("installUpdate"); return; }
  $("updGo").disabled = true; $("updGo").textContent = "กำลังดาวน์โหลด...";
  $("updProg").style.display = "block"; $("updStatus").textContent = "กำลังดาวน์โหลด 0%";
  call("startUpdate", UPD.url);
};
$("updLater").onclick = () => { if (UPD) { const c = UPD.code; O.act(() => { O.S.updLater = {code: c, until: Date.now() + 864e5}; }); } $("updMask").classList.remove("on"); };
window.onUpdateProgress = p => { $("updBar").style.width = p + "%"; $("updStatus").textContent = "กำลังดาวน์โหลด " + p + "%"; };
window.onUpdateStage = st => {
  const go = $("updGo"); go.disabled = false; go.dataset.mode = "install"; $("updBar").style.width = "100%";
  if (st === "permission") $("updStatus").textContent = 'เปิด "อนุญาตจากแหล่งนี้" แล้วกดย้อนกลับมาที่แอป';
  if (st === "denied") { $("updStatus").textContent = "ต้องอนุญาตก่อนจึงจะติดตั้งได้"; go.textContent = "ลองอีกครั้ง"; }
  if (st === "installing") { $("updStatus").textContent = 'กด "อัปเดต" ในหน้าต่างที่เด้งขึ้นมา'; go.textContent = "ติดตั้งอัปเดต"; }
};
window.onUpdateError = msg => {
  $("updStatus").innerHTML = esc(msg) + (UPD && UPD.page ? '<br><a href="#" id="updWeb" style="color:var(--g2);font-weight:700">ดาวน์โหลดผ่านเบราว์เซอร์แทน</a>' : "");
  $("updGo").disabled = false; $("updGo").textContent = "ลองอีกครั้ง"; delete $("updGo").dataset.mode;
  if ($("updWeb")) $("updWeb").onclick = e => { e.preventDefault(); call("openUrl", UPD.page); };
};
$("chkUpd").onclick = () => { if (UPD) openUpdate(); else checkUpdate(true); };

/* ======================================================================
   เชื่อมกับ Android และเริ่มต้นแอป
   ====================================================================== */
let pausedAt = 0;
window.onNativePause = () => { pausedAt = Date.now(); };
window.onNativeResume = () => {
  O.load(); O.applyTheme(); O.refresh();
  if (O.S.pin && !locked && pausedAt && Date.now() - pausedAt > 30000 && Date.now() > suppressUntil) lockShow();
  pausedAt = 0; suppressUntil = 0;
};
window.onNativeBack = () => {
  if (locked) return false;
  const m = document.querySelector(".mask.on");
  if (m) { if (m.id === "goalMask" && !O.S.goals.length) return false; m.classList.remove("on"); if (m.id === "pinMask") renderSettings(); return true; }
  if (O.curPage() !== "home" && O.curPage() !== "welcome") { O.show("home"); O.renderHeader(); return true; }
  return false;
};
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { O.show(b.dataset.p); O.renderHeader(); });
document.querySelectorAll(".mask").forEach(m => m.addEventListener("click", e => {
  if (e.target !== m || m.id === "pinMask") return;
  if (m.id === "goalMask" && !O.S.goals.length) return;
  m.classList.remove("on"); if (m.id === "celebMask") setTimeout(nextCeleb, 250);
}));
if (window.matchMedia) try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", O.applyTheme); } catch (e) {}

// ส่งฟังก์ชันให้ app.js เรียก
O.renderStats = renderStats; O.renderBadges = renderBadges; O.renderSettings = renderSettings;

O.applyTheme();
O.show(O.S.goals.length ? "home" : "welcome");
O.renderHeader();
if (O.S.pin) lockShow();
showVersion();
setTimeout(() => { if (O.S.goals.length) afterChange(O.S.active); }, 900);
setTimeout(() => checkUpdate(false), 1800);
})();
