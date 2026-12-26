{
const $ = id => document.getElementById(id);
const app = $("app"), scene = $("scene"), hud = $("hud"), hint = $("hint"), main = $("main");

// ---- 抽選:百本の棒から1本。番号ごとに運勢は固定 ----
const rand = n => { // 偏りのない 0..n-1
  const a = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
};
const pick = a => a[rand(a.length)];
const deck = FORTUNES.flatMap(f => Array(f.count).fill(f));
const fortuneOf = no => deck[(no * 37) % 100]; // 37と100は互いに素なので1対1に散らばる
const kanjiNo = n => {
  const d = "〇一二三四五六七八九";
  if (n === 100) return "百";
  const t = Math.floor(n / 10), o = n % 10;
  return (t ? (t > 1 ? d[t] : "") + "十" : "") + (o ? d[o] : "");
};
const column = (s, y, step) => [...s].map((c, i) => `<text y="${y + i * step}">${c}</text>`).join("");
$("kanji").innerHTML = column("いぐのば", -38, 46);

// ---- 状態 ----
let state = "title";      // title → shake → out → slip
let motion = false;       // センサーが実際に届いているか
let flipped = false;      // 箱が逆さか
let upShakes = 0, downShakes = 0, need = 5, number = 0;
const pos = { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0 }; // 箱の揺れ(ばね)
let drag = null, turn = 0, slide = 0, slideTo = 0;

function setHint() {
  const how = motion ? "スマホを振って" : "箱を指で振って";
  hint.textContent =
    state === "out" ? (motion ? "出ました\n元の向きに戻してください" : "出ました\n棒をタップしてください") :
    flipped ? (downShakes ? "出てきました\nもっと振って" : "そのまま、さらに振って") :
    upShakes >= 4 ? (motion ? "よく混ざりました\nスマホを逆さにしてください" : "よく混ざりました\n箱を逆さにしてください") :
    how + "\nおみくじを混ぜましょう";
  main.hidden = motion && state === "shake";
  main.textContent = state === "out" ? "おみくじを読む" : flipped ? "元に戻す" : "箱を逆さにする";
}

function reset() {
  state = "shake"; upShakes = downShakes = 0; slide = slideTo = 0; number = 0;
  if (!motion) flipped = false;
  need = 4 + rand(4);
  hud.classList.toggle("flip", motion && flipped);
  setHint();
}

function setFlip(v) {
  if (v === flipped) return;
  flipped = v;
  hud.classList.toggle("flip", motion && v);
  if (state === "out") { if (!v) openSlip(); return; }
  if (state !== "shake") return;
  downShakes = 0; slideTo = 0; // 途中で戻せば棒も箱の中へ
  clack(3); setHint();
}

function shake(power = 1) {
  if (state !== "shake") return;
  clack(flipped ? 3 : 4);
  navigator.vibrate?.(18);
  if (!flipped) { upShakes++; setHint(); return; }
  if (!downShakes) {
    number = 1 + rand(100);
    // 逆さで読む文字なので180度回しておく
    const s = kanjiNo(number);
    $("num").innerHTML = `<g transform="translate(0 ${38 + s.length * 17}) rotate(180)">${column(s, 14, 17)}</g>`;
  }
  downShakes++;
  slideTo = Math.min(1, downShakes / need) * 0.72;
  if (downShakes >= need) {
    slideTo = 1; state = "out";
    navigator.vibrate?.([40, 40, 90]); chime(660, 0.1);
  }
  setHint();
}

// ---- 描画 ----
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  const tx = drag ? drag.dx : 0, ty = drag ? drag.dy : 0;
  const k = drag ? 900 : 260, c = drag ? 34 : 11;
  pos.vx += ((tx - pos.x) * k - pos.vx * c) * dt;
  pos.vy += ((ty - pos.y) * k - pos.vy * c) * dt;
  pos.vr += ((tx * 0.12 - pos.r) * 300 - pos.vr * 10) * dt;
  pos.x += pos.vx * dt; pos.y += pos.vy * dt; pos.r += pos.vr * dt;
  // センサー時は端末ごと逆さになるので、画面上の箱は回さない
  turn += ((flipped && !motion ? 180 : 0) - turn) * Math.min(1, dt * 9);
  slide += (slideTo - slide) * Math.min(1, dt * 12);
  $("box").setAttribute("transform", `translate(${195 + pos.x} ${385 + pos.y}) rotate(${turn + pos.r})`);
  $("stick").setAttribute("transform", `translate(0 ${-130 - slide * 122})`);
  const sh = $("shadow"), lift = Math.max(0.4, 1 + pos.y / 260);
  sh.setAttribute("cx", 195 + pos.x); sh.setAttribute("cy", motion && flipped ? 225 : 565);
  sh.setAttribute("rx", 92 * lift); sh.style.opacity = flipped ? 0 : 1;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function kick(x, y) { pos.vx += x; pos.vy += y; pos.vr += x * 0.12; }

// ---- レイアウト。センサー使用中は画面の自動回転を打ち消して端末に固定 ----
function layout() {
  const w = innerWidth, h = innerHeight;
  const a = motion ? ((screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360 : 0;
  const side = a % 180 !== 0;
  app.style.width = (side ? h : w) + "px";
  app.style.height = (side ? w : h) + "px";
  app.style.transform = `translate(-50%,-50%) rotate(${-a}deg)`;
  // 横長の画面では箱全体が入るように
  scene.setAttribute("preserveAspectRatio", app.offsetWidth > app.offsetHeight * 0.62 ? "xMidYMid meet" : "xMidYMid slice");
  scene.style.overflow = "visible";
}
addEventListener("resize", layout);
addEventListener("orientationchange", layout);
layout();

// ---- 指で振る ----
scene.addEventListener("pointerdown", e => {
  if (state === "title") return;
  if (state === "out") { openSlip(); return; }
  scene.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, ex: e.clientX, ey: e.clientY, dir: null, far: 0 };
});
scene.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const x = e.clientX, y = e.clientY, lim = v => 110 * Math.tanh(v / 110);
  drag.dx = lim(x - drag.sx); drag.dy = lim(y - drag.sy);
  drag.far = Math.max(drag.far, Math.hypot(x - drag.sx, y - drag.sy));
  const mx = x - drag.ex, my = y - drag.ey, len = Math.hypot(mx, my);
  if (!drag.dir) {
    if (len > 24) { drag.dir = [mx / len, my / len]; drag.ex = x; drag.ey = y; shake(); }
  } else {
    // 振る向きが反転するたびに1回と数える
    const p = mx * drag.dir[0] + my * drag.dir[1];
    if (p > 0) { drag.ex = x; drag.ey = y; }
    else if (p < -24) { drag.dir = [mx / len, my / len]; drag.ex = x; drag.ey = y; shake(); }
  }
});
const drop = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const tap = drag.far < 8 && e.type === "pointerup"; drag = null;
  if (tap) { kick(rand(2) ? 700 : -700, -500); shake(); }
};
scene.addEventListener("pointerup", drop);
scene.addEventListener("pointercancel", drop);

// ---- スマホを振る ----
const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const sign = iOS ? -1 : 1; // iOSは加速度の符号が逆
let grav = null, armed = true, lastHit = 0;
function onMotion(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.y == null) return;
  const v = [g.x * sign, g.y * sign, g.z * sign];
  if (!grav) grav = v.slice();
  grav = grav.map((o, i) => o + (v[i] - o) * 0.08); // ならした値を重力とみなす
  if (!motion) { motion = true; layout(); if (state === "shake") setHint(); }
  if (grav[1] < -4.5) setFlip(true); else if (grav[1] > 3) setFlip(false);
  const a = v.map((o, i) => o - grav[i]), m = Math.hypot(...a);
  const t = performance.now();
  if (state === "shake" && m > 3) kick(-a[0] * 11, a[1] * 11); // 箱は手の動きに遅れてついてくる
  if (m > 11 && armed && t - lastHit > 130) { armed = false; lastHit = t; shake(); }
  if (m < 7 || t - lastHit > 260) armed = true;
}
let perms = null;
const ready = window.claude?.use ? window.claude.use("permissions").then(p => perms = p, () => {}) : Promise.resolve();
async function enableMotion() {
  if (typeof DeviceMotionEvent === "undefined" || !matchMedia("(pointer:coarse)").matches) return;
  try {
    if (perms) await perms.request(["motion"]); // claude.ai上で開いたとき
    if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== "granted") return;
  } catch { /* 使えなければ指で振る操作のまま */ }
  addEventListener("devicemotion", onMotion);
}

// ---- 音 ----
let ac = null, sound = true;
function wake() { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { ac = null; } }
function clack(n) { // 木の棒がぶつかる音
  if (!ac || !sound) return;
  for (let i = 0; i < n; i++) {
    const t = ac.currentTime + i * 0.028 + Math.random() * 0.02, len = Math.floor(ac.sampleRate * 0.035);
    const b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let j = 0; j < len; j++) d[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.16));
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = b; f.type = "bandpass"; f.frequency.value = 1100 + Math.random() * 1500; f.Q.value = 5; g.gain.value = 0.9;
    s.connect(f).connect(g).connect(ac.destination); s.start(t);
  }
}
function chime(hz, vol) {
  if (!ac || !sound) return;
  [1, 2.76, 5.4].forEach((m, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.frequency.value = hz * m; g.gain.setValueAtTime(vol / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 / (i + 1));
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.7);
  });
}

// ---- 結果 ----
const splitVerse = v => { // 五・七・五らしく三行に。語が多い歌は中の句にまとめる
  const w = v.split(" ");
  return w.length < 3 ? w : [w[0], w.slice(1, -1).join(""), w.at(-1)];
};
function openSlip() {
  if (state !== "out") return;
  state = "slip";
  const f = fortuneOf(number), [verse, msg, pay] = pick(f.patterns);
  const slip = $("slip");
  slip.style.setProperty("--c", f.color);
  $("no").textContent = `第${kanjiNo(number)}番`;
  $("rank").textContent = f.name;
  $("verse").innerHTML = splitVerse(verse).map(s => `<span>${s}</span>`).join("");
  $("msg").textContent = msg;
  $("items").innerHTML = Object.entries(f.items[0]).map(([k, v]) => `<div><b>${k}</b>${pick(v)}</div>`).join("") +
    `<div class="pay"><b>課金</b>${pay}</div>`;
  slip.hidden = false; slip.scrollTop = 0; slip.classList.add("open");
  chime(880, 0.16);
  $("again").focus({ preventScroll: true });
}
$("again").onclick = () => { $("slip").hidden = true; $("slip").classList.remove("open"); reset(); };

main.onclick = async () => {
  wake();
  if (state === "title") { reset(); await enableMotion(); }
  else if (state === "out") openSlip();
  else setFlip(!flipped);
};
$("snd").onclick = e => { sound = !sound; wake(); e.target.textContent = sound ? "音 オン" : "音 オフ"; e.target.setAttribute("aria-pressed", sound); };
$("bars").innerHTML = FORTUNES.map(f => `<div class="odd"><span>${f.name}</span><i style="width:${f.count / 35 * 100}%"></i><span>${f.count}%</span></div>`).join("");
$("oddsBtn").onclick = () => { $("odds").hidden = false; $("oddsClose").focus(); };
$("oddsClose").onclick = () => { $("odds").hidden = true; $("oddsBtn").focus(); };
addEventListener("keydown", e => {
  if (e.key === "Escape") $("odds").hidden = true;
  if (e.target.closest?.("button") || !$("odds").hidden) return;
  if (e.key === " ") { e.preventDefault(); kick(rand(2) ? 700 : -700, -400); shake(); }
});
}
