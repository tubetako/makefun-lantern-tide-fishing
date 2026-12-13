// Pelita Tide — a complete fishing game on a lantern-lit river ferry.
// Cast with timing, hook on the bite, land the fish by managing line
// tension against its runs, then sell the catch at the market, fill
// grandmother's logbook, and answer the passengers' quests before the
// last ferry crosses at midnight.
// Species, quests and shop data load first from src/data.js
// (classic scripts, so the game also opens straight from file://).
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const W = 1280, H = 720, WATER_Y = 430;
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let seed = Number(params.get('seed') || 1897);
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- state ----------
const S = {
  mode: 'aim',            // aim | charging | flying | waiting | bite | fighting | caught | panel
  hour: 6.2,              // dawn; the day ends at 24:00
  coins: 45, day: 1, weather: WEATHER[0],
  gear: { rod: 0, line: 0, lantern: 0, bait: 0 },
  basket: [],             // caught fish not yet sold
  log: {},                // speciesId -> {count, bestKg}
  questsDone: {}, totalCaught: 0, totalEarned: 0,
  power: 0, powerDir: 1, aimX: 820,
  bobber: null, fish: null, tension: 0, stamina: 1, distance: 0,
  biteAt: 0, biteWindow: 0, splash: [], ripples: [], birds: [],
  message: '', panel: null, sound: true, t: 0, lastCatch: null,
  dayOver: false,
};
try {
  const saved = JSON.parse(localStorage.getItem('pelita-tide') || 'null');
  if (saved && !shot) Object.assign(S, saved, { mode: 'aim', bobber: null, fish: null, panel: null });
} catch (e) { /* fresh start */ }
function save() {
  if (shot) return;
  const { mode, bobber, fish, panel, splash, ripples, birds, ...keep } = S;
  try { localStorage.setItem('pelita-tide', JSON.stringify(keep)); } catch (e) {}
}

// ---------- sound (WebAudio, no files) ----------
let AC = null;
function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0) {
  if (!S.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), AC.currentTime + dur);
    g.gain.setValueAtTime(gain, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch (e) {}
}
const sfx = {
  cast: () => tone(620, 0.25, 'sine', 0.05, -380),
  splash: () => tone(240, 0.18, 'triangle', 0.09, -140),
  bite: () => { tone(880, 0.12, 'square', 0.05); setTimeout(() => tone(1174, 0.16, 'square', 0.05), 110); },
  reel: () => tone(190 + rnd() * 60, 0.05, 'triangle', 0.03),
  caught: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.07), i * 110)),
  snap: () => tone(1400, 0.2, 'sawtooth', 0.06, -1200),
  coin: () => { tone(1568, 0.1, 'square', 0.04); setTimeout(() => tone(2093, 0.18, 'square', 0.04), 80); },
};

// ---------- helpers ----------
const $ = id => document.getElementById(id);
function say(html) { $('msg').innerHTML = html; }
function clock() {
  const h = Math.floor(S.hour) % 24, m = Math.floor((S.hour % 1) * 60);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
function basketValue() { return S.basket.reduce((a, f) => a + f.value, 0); }
function hud() {
  $('hud').innerHTML =
    `Day <b>${S.day}</b> · 🕰 <b>${clock()}</b> · ${S.weather.icon} ${S.weather.label}` +
    ` · 🪙 <b>${S.coins}</b> · 🧺 ${S.basket.length} fish (${basketValue()}c)` +
    ` · 📖 ${Object.keys(S.log).length}/${SPECIES.length} species`;
}
function skyColors() {
  const h = S.hour;
  const stops = [
    [4.5, '#1b2a4a', '#3d4a6b'], [6.5, '#7a5a7e', '#e8975a'], [9, '#7ec8e3', '#dff3f7'],
    [16, '#79b8d8', '#f2e3b8'], [18.5, '#b45a6e', '#f0a35e'], [20, '#2a2a55', '#6e4460'],
    [24, '#101a33', '#24304f'],
  ];
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const t = (h - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return [mix(stops[i - 1][1], stops[i][1], t), mix(stops[i - 1][2], stops[i][2], t)];
    }
  }
  return [stops.at(-1)[1], stops.at(-1)[2]];
}
function mix(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(lerp(v, pb[i], t)).toString(16).padStart(2, '0')).join('');
}
const isNight = () => S.hour >= 18.6 || S.hour < 5.6;

// ---------- fishing logic ----------
function pickSpecies(depthFrac) {
  const pool = [];
  for (const sp of SPECIES) {
    const [h0, h1] = sp.hours;
    if (S.hour < h0 || S.hour > h1) continue;
    if (sp.weather && sp.weather !== S.weather.id) continue;
    let w = Math.pow(0.42, sp.rarity - 1);
    w *= 1 - Math.abs(sp.depth - depthFrac) * 0.85;          // cast depth matters
    if (sp.rarity >= 4) w *= 1 + S.gear.lantern * 0.55;      // lantern draws rarities
    if (S.weather.id === 'rain') w *= 1.25;
    if (S.weather.id === 'mist' && sp.rarity >= 3) w *= 1.6;
    pool.push([sp, Math.max(0.001, w)]);
  }
  let total = pool.reduce((a, p) => a + p[1], 0), r = rnd() * total;
  for (const [sp, w] of pool) { r -= w; if (r <= 0) return sp; }
  return pool[0][0];
}
function startCharge() {
  if (S.mode !== 'aim' || S.dayOver) return;
  S.mode = 'charging'; S.power = 0; S.powerDir = 1;
}
function releaseCast() {
  if (S.mode !== 'charging') return;
  const reach = 260 + S.power * (520 + S.gear.rod * 60);
  const tx = clamp(300 + reach, 380, 1230);
  S.bobber = { x: 300, y: WATER_Y - 120, tx, t: 0, landed: false, depth: clamp((tx - 380) / 850, 0, 1) };
  S.mode = 'flying'; sfx.cast();
  say('The line sings out over the water…');
}
function landBobber() {
  const b = S.bobber; b.landed = true; b.y = WATER_Y + 6 + b.depth * 60;
  S.mode = 'waiting';
  splashAt(b.x, b.y, 14); sfx.splash();
  const wait = (2.2 + rnd() * 4.5) / (1 + S.gear.bait * 0.35);
  S.biteAt = S.t + wait;
  say('Bobber down. Watch it — hook with <kbd>Space</kbd> the instant it plunges!');
}
function startBite() {
  S.mode = 'bite'; S.biteWindow = S.t + 0.85;
  splashAt(S.bobber.x, S.bobber.y, 10); sfx.bite();
  say('❗ <b>BITE!</b> Press <kbd>Space</kbd> NOW!');
}
function hookFish() {
  const sp = pickSpecies(S.bobber.depth);
  const kg = +(sp.minKg + Math.pow(rnd(), 1.6) * (sp.maxKg - sp.minKg)).toFixed(2);
  S.fish = { sp, kg, x: S.bobber.x, y: S.bobber.y + 40, run: 0, dir: 1 };
  S.mode = 'fighting'; S.tension = 0.35; S.stamina = 1;
  S.distance = clamp((S.bobber.x - 300) / 9, 18, 100);
  say(`Hooked! Hold <kbd>Space</kbd> to reel, release when tension runs red. Land it!`);
}
function landFish() {
  const { sp, kg } = S.fish;
  const value = Math.max(1, Math.round(sp.price * (0.55 + kg / sp.maxKg)));
  const entry = { id: sp.id, name: sp.name, kg, value };
  S.basket.push(entry); S.totalCaught++;
  const rec = S.log[sp.id] || { count: 0, bestKg: 0 };
  rec.count++; rec.bestKg = Math.max(rec.bestKg, kg); S.log[sp.id] = rec;
  S.lastCatch = { ...entry, sp, isNew: rec.count === 1 };
  S.fish = null; S.bobber = null; S.mode = 'caught'; sfx.caught();
  say(`🎣 <b>${sp.name}</b> — ${kg} kg, worth ${value} coins.` +
      (rec.count === 1 ? ' <b>New in grandmother\'s logbook!</b>' : '') +
      ' Press <kbd>Space</kbd> to cast again, <kbd>M</kbd> to sell.');
  advanceTime(0.22); save();
}
function loseFish(why) {
  S.fish = null; S.bobber = null; S.mode = 'aim'; sfx.snap();
  say(why + ' Cast again with <kbd>Space</kbd>.');
  advanceTime(0.12);
}
function advanceTime(h) {
  S.hour += h;
  if (S.hour >= 24 && !S.dayOver) {
    S.dayOver = true;
    showPanel('dayend');
    say('🌙 The last ferry has crossed. Sell the basket, then start a new day.');
  }
  hud();
}
function splashAt(x, y, n) {
  for (let i = 0; i < n; i++)
    S.splash.push({ x, y, vx: (rnd() - 0.5) * 130, vy: -40 - rnd() * 130, life: 0.6 });
  S.ripples.push({ x, y: WATER_Y + 4, r: 6, life: 1 });
}

// ---------- drawing ----------
function drawFishShape(x, y, size, sp, flip = 1, wiggle = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(flip, 1); ctx.rotate(wiggle);
  ctx.fillStyle = sp.color;
  ctx.beginPath(); ctx.ellipse(0, 0, size, size * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = sp.belly;
  ctx.beginPath(); ctx.ellipse(size * 0.08, size * 0.16, size * 0.78, size * 0.24, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = sp.fin;                                     // tail
  ctx.beginPath(); ctx.moveTo(-size * 0.9, 0);
  ctx.lineTo(-size * 1.45, -size * 0.5); ctx.lineTo(-size * 1.45, size * 0.5);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-size * 0.1, -size * 0.38);     // dorsal fin
  ctx.lineTo(size * 0.35, -size * 0.72); ctx.lineTo(size * 0.55, -size * 0.3);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2;     // gill + stripes
  ctx.beginPath(); ctx.arc(size * 0.45, 0, size * 0.34, -1.1, 1.1); ctx.stroke();
  if (sp.id === 'tiger' || sp.id === 'king')
    for (let i = -1; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * size * 0.32, -size * 0.4);
      ctx.lineTo(i * size * 0.32 - 6, size * 0.4); ctx.stroke();
    }
  ctx.fillStyle = '#10202e';
  ctx.beginPath(); ctx.arc(size * 0.68, -size * 0.1, Math.max(2.5, size * 0.09), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawScene() {
  const [top, horizon] = skyColors();
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, top); sky.addColorStop(1, horizon);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, WATER_Y);
  // sun / moon travelling the day arc
  const dayFrac = clamp((S.hour - 5) / 19, 0, 1);
  const sx = 120 + dayFrac * 1040, sy = 330 - Math.sin(dayFrac * Math.PI) * 250;
  if (isNight()) {
    ctx.fillStyle = '#f5efdc'; ctx.beginPath(); ctx.arc(1080, 92, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = top; ctx.beginPath(); ctx.arc(1096, 82, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,240,.9)';
    for (let i = 0; i < 70; i++) {
      const x = (i * 173) % W, y = (i * 97) % 300;
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    const sun = ctx.createRadialGradient(sx, sy, 8, sx, sy, 90);
    sun.addColorStop(0, 'rgba(255,240,190,1)'); sun.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(sx, sy, 90, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  }
  // far bank: mangroves, stilt houses, temple roof
  ctx.fillStyle = isNight() ? '#16283a' : '#3f6b57';
  ctx.beginPath(); ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 64) ctx.lineTo(x, WATER_Y - 46 - Math.sin(x * 0.011 + 2) * 26);
  ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 7; i++) {
    const hx = 560 + i * 104, hy = WATER_Y - 58 - (i % 3) * 10;
    ctx.fillStyle = isNight() ? '#0f1e2e' : '#7a5a3a';
    ctx.fillRect(hx, hy, 54, 34);
    ctx.fillStyle = isNight() ? '#0a1622' : '#5a3d26';
    ctx.beginPath(); ctx.moveTo(hx - 8, hy); ctx.lineTo(hx + 27, hy - 26); ctx.lineTo(hx + 62, hy);
    ctx.closePath(); ctx.fill();
    if (isNight() || S.hour > 17.5) {
      ctx.fillStyle = '#ffca6a'; ctx.fillRect(hx + 20, hy + 12, 12, 12);
    }
  }
  // birds
  ctx.strokeStyle = 'rgba(20,30,40,.75)'; ctx.lineWidth = 2;
  for (const b of S.birds) {
    const flap = Math.sin(S.t * 9 + b.ph) * 5;
    ctx.beginPath();
    ctx.moveTo(b.x - 11, b.y + flap); ctx.quadraticCurveTo(b.x, b.y - 5, b.x + 11, b.y + flap);
    ctx.stroke();
  }
  // water
  const wat = ctx.createLinearGradient(0, WATER_Y, 0, H);
  wat.addColorStop(0, isNight() ? '#14304a' : '#2e7d9b');
  wat.addColorStop(1, isNight() ? '#081a2c' : '#14506e');
  ctx.fillStyle = wat; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const y = WATER_Y + 14 + i * 11, off = Math.sin(S.t * 1.4 + i * 1.7) * 18;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 42) ctx.lineTo(x, y + Math.sin(x * 0.02 + S.t * 2 + i) * 2.4);
    ctx.globalAlpha = 0.16 + (i % 4) * 0.05; ctx.stroke(); ctx.globalAlpha = 1;
    void off;
  }
  // lantern reflection + sun glitter path
  const glowX = isNight() ? 250 : sx;
  const grad = ctx.createLinearGradient(0, WATER_Y, 0, H);
  grad.addColorStop(0, isNight() ? 'rgba(255,180,80,.5)' : 'rgba(255,240,190,.45)');
  grad.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(glowX - 26, WATER_Y); ctx.lineTo(glowX + 26, WATER_Y);
  ctx.lineTo(glowX + 90, H); ctx.lineTo(glowX - 90, H); ctx.closePath(); ctx.fill();
  // depth zones hint
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = 'italic 15px Georgia';
  ctx.fillText('shallows', 430, WATER_Y + 26);
  ctx.fillText('the deep pool', 1010, WATER_Y + 26);
  // underwater silhouettes drifting
  for (let i = 0; i < 6; i++) {
    const fx = ((i * 231 + S.t * (14 + i * 4)) % (W + 160)) - 80;
    const fy = WATER_Y + 90 + (i % 3) * 62 + Math.sin(S.t + i * 2) * 8;
    ctx.globalAlpha = 0.35;
    drawFishShape(fx, fy, 26 + i * 3, SPECIES[i % SPECIES.length], 1, Math.sin(S.t * 3 + i) * 0.08);
    ctx.globalAlpha = 1;
  }
  if (S.weather.id === 'rain') {
    ctx.strokeStyle = 'rgba(200,225,245,.55)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 130; i++) {
      const x = (i * 137 + S.t * 420) % W, y = (i * 89 + S.t * 640) % H;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 16); ctx.stroke();
    }
  }
  if (S.weather.id === 'mist') {
    ctx.fillStyle = 'rgba(230,238,240,.20)';
    for (let i = 0; i < 5; i++) ctx.fillRect(0, WATER_Y - 70 + i * 42 + Math.sin(S.t * 0.5 + i) * 6, W, 30);
  }
  drawBoat();
  drawLine();
  // ripples & splashes
  for (const r of S.ripples) {
    ctx.strokeStyle = `rgba(255,255,255,${r.life * 0.6})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(240,250,255,.95)';
  for (const p of S.splash) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
  if (S.mode === 'charging') drawPower();
  if (S.mode === 'fighting') drawFight();
  if (S.mode === 'caught' && S.lastCatch) drawCatchCard();
  if (S.mode === 'bite') {
    ctx.fillStyle = '#ffdf6b'; ctx.font = 'bold 54px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('!', S.bobber.x, S.bobber.y - 46); ctx.textAlign = 'left';
  }
}
function drawBoat() {
  const bob = Math.sin(S.t * 1.6) * 3;
  ctx.save(); ctx.translate(0, bob);
  // jetty
  ctx.fillStyle = '#5a4028'; ctx.fillRect(0, WATER_Y + 26, 250, 14);
  for (let x = 18; x < 250; x += 46) ctx.fillRect(x, WATER_Y + 26, 10, 74);
  // ferry boat hull
  ctx.fillStyle = '#7a4a26';
  ctx.beginPath();
  ctx.moveTo(70, WATER_Y + 18); ctx.lineTo(360, WATER_Y + 18);
  ctx.lineTo(322, WATER_Y + 66); ctx.lineTo(112, WATER_Y + 66);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#96622f'; ctx.fillRect(70, WATER_Y + 10, 290, 12);
  ctx.strokeStyle = 'rgba(0,0,0,.3)';
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(84, WATER_Y + 18 + i * 12); ctx.lineTo(348 - i * 8, WATER_Y + 18 + i * 12); ctx.stroke();
  }
  // canopy + lantern pole
  ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(120, WATER_Y + 12); ctx.lineTo(120, WATER_Y - 118); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(250, WATER_Y + 12); ctx.lineTo(250, WATER_Y - 118); ctx.stroke();
  ctx.fillStyle = '#a03d2e';
  ctx.beginPath(); ctx.moveTo(96, WATER_Y - 112); ctx.lineTo(185, WATER_Y - 152);
  ctx.lineTo(276, WATER_Y - 112); ctx.closePath(); ctx.fill();
  const lx = 292, ly = WATER_Y - 96;
  ctx.strokeStyle = '#4a341e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(262, WATER_Y + 10); ctx.lineTo(lx, ly - 22); ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 86 + S.gear.lantern * 26);
  lampGlow.addColorStop(0, 'rgba(255,205,110,.95)'); lampGlow.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = lampGlow; ctx.beginPath(); ctx.arc(lx, ly, 86 + S.gear.lantern * 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2a16'; ctx.fillRect(lx - 11, ly - 20, 22, 34);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(lx - 7, ly - 15, 14, 24);
  ctx.fillStyle = '#ff9d3c';
  ctx.beginPath(); ctx.ellipse(lx, ly - 2 + Math.sin(S.t * 11) * 1.5, 4, 8, 0, 0, Math.PI * 2); ctx.fill();
  // fisher: hat, body, arm to rod
  const fx = 205, fy = WATER_Y - 6;
  ctx.fillStyle = '#2e5a6e'; ctx.fillRect(fx - 15, fy - 74, 30, 62);          // shirt
  ctx.fillStyle = '#8a5a3a'; ctx.beginPath(); ctx.arc(fx, fy - 92, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9b96a';                                                  // conical hat
  ctx.beginPath(); ctx.moveTo(fx - 34, fy - 100); ctx.lineTo(fx, fy - 128); ctx.lineTo(fx + 34, fy - 100);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5a4028'; ctx.fillRect(fx - 14, fy - 14, 12, 20); ctx.fillRect(fx + 4, fy - 14, 12, 20);
  // basket of fish beside her
  ctx.fillStyle = '#b08a4a';
  ctx.beginPath(); ctx.moveTo(132, WATER_Y - 2); ctx.lineTo(182, WATER_Y - 2);
  ctx.lineTo(174, WATER_Y + 24); ctx.lineTo(140, WATER_Y + 24); ctx.closePath(); ctx.fill();
  S.basket.slice(-3).forEach((f, i) => {
    const sp = SPECIES.find(s => s.id === f.id);
    drawFishShape(146 + i * 14, WATER_Y - 8 - i * 4, 17, sp, i % 2 ? -1 : 1, 0.5);
  });
  ctx.restore();
  // rod (drawn after bob so the tip anchors the line)
  const bend = S.mode === 'fighting' ? S.tension * 46 : S.mode === 'charging' ? S.power * 26 : 8;
  ctx.strokeStyle = '#6e4a22'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(222, WATER_Y - 58 + bob);
  ctx.quadraticCurveTo(300, WATER_Y - 138 + bob, 372, WATER_Y - 158 + bend + bob);
  ctx.stroke();
  S.rodTip = { x: 372, y: WATER_Y - 158 + bend + bob };
}
function drawLine() {
  if (!S.bobber && !S.fish) return;
  const tip = S.rodTip || { x: 372, y: WATER_Y - 150 };
  const target = S.fish ? S.fish : S.bobber;
  ctx.strokeStyle = 'rgba(255,250,230,.85)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
  const sag = S.mode === 'fighting' ? 4 : 46;
  ctx.quadraticCurveTo((tip.x + target.x) / 2, Math.max(tip.y, target.y) + sag, target.x, target.y);
  ctx.stroke();
  if (S.bobber && S.mode !== 'fighting') {
    const b = S.bobber, dip = S.mode === 'bite' ? 9 : Math.sin(S.t * 3.2) * 2.5;
    ctx.fillStyle = '#d8402e'; ctx.beginPath(); ctx.arc(b.x, b.y + dip, 8, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.arc(b.x, b.y + dip, 8, 0, Math.PI); ctx.fill();
  }
  if (S.fish) {
    const f = S.fish;
    drawFishShape(f.x, f.y, 30 + f.kg * 7, f.sp, -1, Math.sin(S.t * 10) * 0.16);
    if (f.y < WATER_Y + 26 && !shot) splashAt(f.x, WATER_Y + 6, 1);
  }
}
function drawPower() {
  ctx.fillStyle = 'rgba(10,18,28,.72)'; ctx.fillRect(430, 96, 420, 44);
  ctx.strokeStyle = '#d9a84e'; ctx.strokeRect(430, 96, 420, 44);
  const g = ctx.createLinearGradient(440, 0, 840, 0);
  g.addColorStop(0, '#7ec86e'); g.addColorStop(0.7, '#ffd98a'); g.addColorStop(1, '#e85a3c');
  ctx.fillStyle = g; ctx.fillRect(440, 108, 400 * S.power, 20);
  ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 17px Georgia';
  ctx.fillText('CAST POWER — release in the gold for the deep pool', 452, 92);
}
function drawFight() {
  const f = S.fish;
  ctx.fillStyle = 'rgba(10,18,28,.78)'; ctx.fillRect(400, 66, 520, 104);
  ctx.strokeStyle = '#d9a84e'; ctx.lineWidth = 2; ctx.strokeRect(400, 66, 520, 104);
  ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 21px Georgia';
  ctx.fillText(`🎣 ${f.sp.name} · ${f.kg} kg — ${Math.ceil(S.distance)} m out`, 420, 96);
  ctx.font = '15px Georgia'; ctx.fillStyle = '#f3e9d2';
  ctx.fillText('LINE TENSION', 420, 122);
  ctx.fillStyle = '#24344a'; ctx.fillRect(540, 110, 350, 16);
  ctx.fillStyle = S.tension > 0.82 ? '#e83c2e' : S.tension > 0.6 ? '#f0a35e' : '#7ec86e';
  ctx.fillRect(540, 110, 350 * clamp(S.tension, 0, 1), 16);
  ctx.fillStyle = '#f3e9d2'; ctx.fillText('FISH STAMINA', 420, 150);
  ctx.fillStyle = '#24344a'; ctx.fillRect(540, 138, 350, 16);
  ctx.fillStyle = '#6ec8e8'; ctx.fillRect(540, 138, 350 * clamp(S.stamina, 0, 1), 16);
  if (f.run > 0) {
    ctx.fillStyle = '#ffdf6b'; ctx.font = 'bold 19px Georgia';
    ctx.fillText('💨 IT RUNS — ease off!', 560, 196);
  }
}
function drawCatchCard() {
  const c = S.lastCatch;
  ctx.fillStyle = 'rgba(24,30,20,.92)'; ctx.fillRect(430, 120, 460, 240);
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3; ctx.strokeRect(430, 120, 460, 240);
  ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 26px Georgia'; ctx.textAlign = 'center';
  ctx.fillText(c.isNew ? '✦ NEW LOGBOOK ENTRY ✦' : 'CAUGHT!', 660, 162);
  drawFishShape(660, 222, 74, c.sp, 1, Math.sin(S.t * 4) * 0.05);
  ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 24px Georgia';
  ctx.fillText(`${c.name} · ${c.kg} kg · ${c.value} coins`, 660, 292);
  ctx.font = 'italic 15px Georgia'; ctx.fillStyle = '#cfe0ea';
  wrapText(c.sp.note, 660, 320, 420, 19);
  ctx.textAlign = 'left';
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW) { ctx.fillText(line, x, yy); line = ''; yy += lh; }
    line += w + ' ';
  }
  ctx.fillText(line, x, yy);
}

// ---------- panels: logbook, market/shop, quests, help ----------
function showPanel(kind) {
  S.panel = kind;
  const p = $('panel');
  if (!kind) { p.style.display = 'none'; return; }
  p.style.display = 'block';
  if (kind === 'log') {
    p.innerHTML = `<h2>📖 Grandmother's logbook</h2>` + SPECIES.map(sp => {
      const r = S.log[sp.id];
      return `<div class="row"><span>${r ? '🐟' : '·'} <b>${r ? sp.name : '???'}</b>` +
        (r ? `<br><i>${sp.latin}</i> ×${r.count}, best ${r.bestKg} kg` : `<br><i>not yet caught</i>`) +
        `</span><span>${'★'.repeat(sp.rarity)}</span></div>`;
    }).join('') + `<p style="margin-top:8px">Total caught: ${S.totalCaught} · earned: ${S.totalEarned} coins</p>`;
  }
  if (kind === 'shop') {
    const rows = S.basket.map((f, i) =>
      `<div class="row"><span>${f.name} ${f.kg} kg</span><span>${f.value}c ` +
      `<button data-sell="${i}">sell</button></span></div>`).join('') ||
      '<p>The basket is empty. The river is waiting.</p>';
    const gear = SHOP.map(g => {
      const lvl = S.gear[g.id], cost = Math.round(g.base * Math.pow(1.7, lvl));
      return `<div class="row"><span><b>${g.name}</b> ${'●'.repeat(lvl)}${'○'.repeat(g.max - lvl)}` +
        `<br><i>${g.blurb}</i></span>` +
        (lvl >= g.max ? '<span>max</span>' :
          `<button data-buy="${g.id}" ${S.coins < cost ? 'disabled' : ''}>${cost}c</button>`) + `</div>`;
    }).join('');
    p.innerHTML = `<h2>🧺 Market &amp; shop — 🪙 ${S.coins}</h2>${rows}` +
      (S.basket.length ? `<p style="margin:8px 0"><button data-sellall="1">Sell all for ${basketValue()}c</button></p>` : '') +
      `<h2 style="margin-top:12px">Gear</h2>${gear}`;
    p.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => sellFish(+b.dataset.sell));
    p.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => buyGear(b.dataset.buy));
    const all = p.querySelector('[data-sellall]');
    if (all) all.onclick = () => { while (S.basket.length) sellFish(0, true); showPanel('shop'); };
  }
  if (kind === 'quest') {
    p.innerHTML = `<h2>✉️ Passengers' quests</h2>` + QUESTS.map(q => {
      const sp = SPECIES.find(s => s.id === q.want);
      const have = S.basket.filter(f => f.id === q.want).length;
      const done = S.questsDone[q.id];
      return `<div class="row"><span><b>${q.who}</b><br><i>“${q.text}”</i><br>` +
        `Wants ${q.count}× ${sp.name} — in basket: ${have}</span>` +
        (done ? '<span>✓ done</span>' :
          `<button data-quest="${q.id}" ${have < q.count ? 'disabled' : ''}>deliver · ${q.reward}c</button>`) +
        `</div>`;
    }).join('');
    p.querySelectorAll('[data-quest]').forEach(b => b.onclick = () => deliverQuest(b.dataset.quest));
  }
  if (kind === 'help') {
    p.innerHTML = `<h2>🏮 How to fish the Pelita</h2>
      <ul>
      <li>Hold <kbd>Space</kbd> / mouse: charge the cast. Release to throw — far casts reach the deep pool.</li>
      <li>When the bobber plunges and <b>!</b> shows, tap <kbd>Space</kbd> fast to hook.</li>
      <li>Hold <kbd>Space</kbd> to reel. Tension in the red snaps the line; when the fish runs, ease off and let its stamina drain.</li>
      <li>Species keep hours: dawn, dusk and night each bring different fish. Rain and mist stir the rare ones.</li>
      <li>Sell at the market (<kbd>M</kbd>), upgrade rod, line, lantern and bait, fill the logbook (<kbd>L</kbd>), answer quests (<kbd>Q</kbd>).</li>
      <li>The day runs 06:00–24:00. At midnight the last ferry crosses; start a new day with your gear and logbook kept.</li>
      </ul>`;
  }
  if (kind === 'dayend') {
    p.innerHTML = `<h2>🌙 The last ferry has crossed</h2>
      <p>Day ${S.day} is done. In the basket: ${S.basket.length} fish worth ${basketValue()} coins.
      Logbook: ${Object.keys(S.log).length}/${SPECIES.length} species. Total earned: ${S.totalEarned}.</p>
      <p style="margin-top:10px"><button data-sellall="1">Sell all (${basketValue()}c)</button>
      <button data-newday="1">☀ Start day ${S.day + 1}</button></p>`;
    const all = p.querySelector('[data-sellall]');
    if (all) all.onclick = () => { while (S.basket.length) sellFish(0, true); showPanel('dayend'); };
    p.querySelector('[data-newday]').onclick = newDay;
  }
}
function sellFish(i, quiet = false) {
  const f = S.basket.splice(i, 1)[0];
  if (!f) return;
  S.coins += f.value; S.totalEarned += f.value; sfx.coin(); hud(); save();
  if (!quiet) showPanel('shop');
}
function buyGear(id) {
  const g = SHOP.find(x => x.id === id);
  const cost = Math.round(g.base * Math.pow(1.7, S.gear[id]));
  if (S.coins < cost || S.gear[id] >= g.max) return;
  S.coins -= cost; S.gear[id]++; sfx.coin(); hud(); save(); showPanel('shop');
  say(`Bought: <b>${g.name}</b> (level ${S.gear[id]}). ${g.blurb}`);
}
function deliverQuest(id) {
  const q = QUESTS.find(x => x.id === id);
  let need = q.count;
  S.basket = S.basket.filter(f => !(f.id === q.want && need-- > 0));
  S.coins += q.reward; S.totalEarned += q.reward; S.questsDone[id] = true;
  sfx.caught(); hud(); save(); showPanel('quest');
  say(`✉️ Quest done for <b>${q.who}</b> — +${q.reward} coins.`);
}
function newDay() {
  S.day++; S.hour = 6.2; S.dayOver = false; S.mode = 'aim';
  S.weather = WEATHER[Math.floor(rnd() * WEATHER.length)];
  showPanel(null); hud(); save();
  say(`☀ Day ${S.day} on the river — ${S.weather.label.toLowerCase()} today. Cast when ready.`);
}

// ---------- input ----------
let holding = false;
function press() {
  if (S.panel && S.panel !== 'dayend') { showPanel(null); }
  if (S.mode === 'aim') startCharge();
  else if (S.mode === 'bite') hookFish();
  else if (S.mode === 'caught') { S.mode = 'aim'; say('Hold <kbd>Space</kbd> to charge the next cast.'); }
  holding = true;
}
function release() {
  holding = false;
  if (S.mode === 'charging') releaseCast();
}
addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); press(); }
  else if (e.key === 'l' || e.key === 'L') showPanel(S.panel === 'log' ? null : 'log');
  else if (e.key === 'm' || e.key === 'M') showPanel(S.panel === 'shop' ? null : 'shop');
  else if (e.key === 'q' || e.key === 'Q') showPanel(S.panel === 'quest' ? null : 'quest');
  else if (e.key === 'h' || e.key === 'H') showPanel(S.panel === 'help' ? null : 'help');
  else if (e.key === 'Escape') showPanel(null);
});
addEventListener('keyup', e => { if (e.code === 'Space') release(); });
cv.addEventListener('mousedown', press);
addEventListener('mouseup', release);
$('b-log').onclick = () => showPanel(S.panel === 'log' ? null : 'log');
$('b-shop').onclick = () => showPanel(S.panel === 'shop' ? null : 'shop');
$('b-quest').onclick = () => showPanel(S.panel === 'quest' ? null : 'quest');
$('b-help').onclick = () => showPanel(S.panel === 'help' ? null : 'help');
$('b-new').onclick = () => { if (S.dayOver) newDay(); else showPanel('dayend'); };
$('b-sound').onclick = e => {
  S.sound = !S.sound;
  e.target.textContent = S.sound ? '🔊 Sound' : '🔇 Muted';
};

// ---------- update ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  S.t += dt;
  if (shot) { drawScene(); requestAnimationFrame(frame); return; }
  if (rnd() < dt * 0.25 && S.birds.length < 5)
    S.birds.push({ x: -30, y: 70 + rnd() * 130, ph: rnd() * 6 });
  S.birds = S.birds.filter(b => (b.x += dt * 55) < W + 40);
  S.splash = S.splash.filter(p => {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
    return (p.life -= dt) > 0;
  });
  S.ripples = S.ripples.filter(r => { r.r += dt * 46; return (r.life -= dt * 0.8) > 0; });

  if (S.mode === 'charging') {
    S.power += S.powerDir * dt * 1.15;
    if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
    if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
  }
  if (S.mode === 'flying' && S.bobber) {
    const b = S.bobber; b.t += dt * 1.5;
    b.x = lerp(372, b.tx, Math.min(1, b.t));
    b.y = lerp(WATER_Y - 150, WATER_Y + 6 + b.depth * 60, Math.min(1, b.t))
        - Math.sin(Math.min(1, b.t) * Math.PI) * 120;
    if (b.t >= 1) landBobber();
  }
  if (S.mode === 'waiting') {
    if (S.t >= S.biteAt) startBite();
    else if (rnd() < dt * 0.7) S.ripples.push({ x: S.bobber.x + (rnd() - 0.5) * 60, y: WATER_Y + 8, r: 4, life: 0.8 });
  }
  if (S.mode === 'bite' && S.t > S.biteWindow) {
    S.mode = 'waiting'; S.biteAt = S.t + 1.6 + rnd() * 3;
    say('Too slow — it stole the bait and laughed. Wait for the next plunge…');
  }
  if (S.mode === 'fighting' && S.fish) {
    const f = S.fish, fight = f.sp.fight;
    if (f.run > 0) f.run -= dt;
    else if (rnd() < dt * 0.32 * fight) { f.run = 0.8 + rnd() * 0.9; }
    const reeling = holding;
    if (reeling) {
      S.distance -= dt * (7 + (1 - S.stamina) * 9) / Math.sqrt(fight);
      S.tension += dt * (0.34 * fight + (f.run > 0 ? 0.55 * fight : 0)) / (1 + S.gear.line * 0.22);
      S.stamina -= dt * 0.055 * (S.tension > 0.45 && S.tension < 0.85 ? 1.7 : 1);
      if (rnd() < dt * 9) sfx.reel();
    } else {
      S.tension -= dt * 0.85;
      S.distance += dt * (f.run > 0 ? 5.5 * fight : 0.7);
      S.stamina += dt * 0.012;
    }
    S.tension = clamp(S.tension, 0, 1.15);
    S.stamina = clamp(S.stamina, 0, 1);
    f.x = 330 + S.distance * 8.4 + Math.sin(S.t * 2.2) * 14;
    f.y = WATER_Y + 34 + Math.sin(S.t * 3.1) * 22 - (1 - S.stamina) * 16;
    if (S.tension >= 1.12) loseFish('💥 The line snapped like a kite string in a storm!');
    else if (S.distance >= 108) loseFish('It reached the mangrove roots and was gone.');
    else if (S.distance <= 2) landFish();
  }
  drawScene();
  requestAnimationFrame(frame);
}

// ---------- screenshot states (real renders of this same code) ----------
function setupShot() {
  if (!shot) return;
  S.weather = WEATHER[0];
  if (shot === 'start') {
    S.hour = 6.4; S.mode = 'charging'; S.power = 0.72;
    S.basket = [{ id: 'silver', name: 'Silver Ribbon', kg: 0.8, value: 5 }];
    say('Dawn on the Pelita. Hold <kbd>Space</kbd> to charge the cast — gold power reaches the deep pool.');
  } else if (shot === 'fight') {
    S.hour = 18.9; S.mode = 'fighting'; S.tension = 0.68; S.stamina = 0.45; S.distance = 46;
    S.fish = { sp: SPECIES.find(s => s.id === 'lantern'), kg: 2.1, x: 716, y: WATER_Y + 30, run: 1 };
    S.basket = [
      { id: 'ember', name: 'Ember Barb', kg: 1.2, value: 8 },
      { id: 'silver', name: 'Silver Ribbon', kg: 0.9, value: 6 },
    ];
    say('The Lanternfish runs — ease off, let its stamina drain, then reel.');
  } else if (shot === 'caught') {
    S.hour = 19.6; S.mode = 'caught';
    const sp = SPECIES.find(s => s.id === 'ghost');
    S.lastCatch = { id: sp.id, name: sp.name, kg: 2.74, value: 58, sp, isNew: true };
    S.basket = [
      { id: 'moon', name: 'Moonscale', kg: 1.4, value: 13 },
      { id: 'catfish', name: 'Old Ferryman Catfish', kg: 3.9, value: 16 },
      { id: 'ghost', name: sp.name, kg: 2.74, value: 58 },
    ];
    S.log = { silver: { count: 4, bestKg: 1.0 }, ember: { count: 2, bestKg: 1.3 },
              moon: { count: 1, bestKg: 1.4 }, ghost: { count: 1, bestKg: 2.74 } };
    S.totalCaught = 9; S.coins = 132;
    say('🎣 <b>Ghost Koi of the Far Bank</b> — a new logbook entry! Sell at the market with <kbd>M</kbd>.');
  } else if (shot === 'shop') {
    S.hour = 20.4; S.mode = 'aim'; S.coins = 164;
    S.basket = [
      { id: 'lantern', name: 'Lanternfish of 1897', kg: 2.1, value: 38 },
      { id: 'tiger', name: 'Tiger Perch', kg: 3.4, value: 29 },
      { id: 'moon', name: 'Moonscale', kg: 1.4, value: 13 },
    ];
    S.gear = { rod: 1, line: 1, lantern: 1, bait: 0 };
    S.log = { silver: { count: 4, bestKg: 1 }, lantern: { count: 1, bestKg: 2.1 } };
    showPanel('shop');
    say('🧺 The day\'s catch, counted and priced — sell, then upgrade the lantern before tomorrow.');
  }
  hud();
}
setupShot();
hud();
requestAnimationFrame(frame);
