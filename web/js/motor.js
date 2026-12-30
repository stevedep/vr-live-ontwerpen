/* De motor: XR-start, lucht, wijzen/knijpen, overgangen tussen werelden en tekstpanelen.
   Een wereld is WERELDEN.id = { naam, kleur, maak(groep, M) -> { data(d), update(dt, t) } } en staat in js/<id>.js.
   Jij staat in het midden en kijkt naar -z; ooghoogte 1,60 m (aangepast aan jou bij de start). */
(function () {
'use strict';
const THREE = window.THREE, KLANK = window.KLANK, VOICE = window.VOICE || {};
const M = window.M = { THREE, d: null };
window.WERELDEN = {};
const V = M.V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = M.C = c => new THREE.Color(c);
const R = M.R = Math.random;
const OOG = V(0, 1.6, 0);

const renderer = M.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = M.scene = new THREE.Scene(), camera = M.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 220);
camera.rotation.order = 'YXZ'; camera.position.copy(OOG);
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
scene.add(M.hemi = new THREE.HemisphereLight('#fff6e0', '#2a3550', 1.6));
const zonlicht = M.zonlicht = new THREE.DirectionalLight('#ffe9c0', 1.4); zonlicht.position.set(3, 6, 2); scene.add(zonlicht);
scene.fog = new THREE.FogExp2('#05070f', 0.012);

// ---------- lucht ----------
const luchtU = { top: { value: C('#05070f') }, bot: { value: C('#16213f') } };
const lucht = new THREE.Mesh(new THREE.SphereGeometry(100, 40, 20), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: luchtU,
  vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 p; void main(){ float h = normalize(p).y; vec3 c = mix(bot, top, smoothstep(-0.02,0.6,h)); c = mix(c, bot*0.3, smoothstep(0.0,-0.5,h)); gl_FragColor = vec4(c,1.);\n#include <colorspace_fragment>\n}'
})); lucht.renderOrder = -10; scene.add(lucht);
M.sfeer = (top, bot, mist) => { luchtU.top.value.set(top); luchtU.bot.value.set(bot); scene.fog.color.set(bot); scene.fog.density = mist == null ? 0.012 : mist; };

// ---------- bouwstenen ----------
M.mat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.05 }, o));
M.flat = (color, o) => new THREE.MeshBasicMaterial(Object.assign({ color }, o));
M.glas = (color, opacity = 0.14) => new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.05, metalness: 0.2, depthWrite: false });
const gloedTex = M.gloedTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
M.gloed = function (kleur, maat, sterkte = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gloedTex, color: kleur, transparent: true, opacity: sterkte, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.setScalar(maat); return s;
};
M.stof = function (groep, n, kleur, maat, plaats, o) { // lichtdeeltjes
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set(plaats(i), i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const punten = new THREE.Points(g, new THREE.PointsMaterial(Object.assign({ map: gloedTex, color: kleur, size: maat, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }, o)));
  punten.frustumCulled = false; groep.add(punten);
  return { punten, p, n, ververs: () => { g.attributes.position.needsUpdate = true; } };
};
M.rondom = (min, max, hmin, hmax) => { const a = R() * Math.PI * 2, r = min + R() * (max - min); return [Math.sin(a) * r, hmin + R() * (hmax - hmin), Math.cos(a) * r]; };

// ---------- tekst ----------
const FONT = 'system-ui, "Segoe UI", sans-serif';
M.font = (px, dik = 400) => `${dik} ${px}px ${FONT}`;
M.vak = function (g, x, y, w, h, r, vul, rand, dik = 3) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  if (vul) { g.fillStyle = vul; g.fill(); }
  if (rand) { g.strokeStyle = rand; g.lineWidth = dik; g.stroke(); }
};
M.tekst = function (g, s, x, y, px, kleur = '#eef3fb', dik = 400, lijn = 'left', max) {
  g.font = M.font(px, dik); g.fillStyle = kleur; g.textAlign = lijn; g.textBaseline = 'alphabetic';
  let t = String(s);
  if (max && g.measureText(t).width > max) { while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); t += '…'; }
  g.fillText(t, x, y);
};
/* paneel(breedte m, hoogte m, teken(g, W, H, waarde)) -> mesh; mesh.zet(waarde) tekent alleen opnieuw als de waarde anders is */
M.paneel = function (w, h, teken, o = {}) {
  const ppm = o.ppm || 640, c = document.createElement('canvas');
  c.width = Math.min(2048, Math.round(w * ppm)); c.height = Math.min(2048, Math.round(h * ppm));
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  let vorige;
  m.zet = waarde => {
    const s = JSON.stringify(waarde === undefined ? null : waarde);
    if (s === vorige) return m;
    vorige = s; g.clearRect(0, 0, c.width, c.height); teken(g, c.width, c.height, waarde); tex.needsUpdate = true; return m;
  };
  if (!o.leeg) m.zet(o.waarde);
  return m;
};
M.kaart = (g, W, H, rand) => M.vak(g, 3, 3, W - 6, H - 6, Math.min(36, H / 4), 'rgba(9,15,32,.86)', rand || 'rgba(140,175,255,.35)');
M.label = function (tekst, hoogte = 0.08, kleur = '#fff') {
  const meet = document.createElement('canvas').getContext('2d'); meet.font = M.font(56, 650);
  const px = Math.ceil(meet.measureText(tekst).width) + 56;
  return M.paneel(px / 96 * hoogte, hoogte, (g, W, H) => {
    M.vak(g, 2, 2, W - 4, H - 4, H / 2, 'rgba(8,14,30,.75)');
    M.tekst(g, tekst, W / 2, H * 0.7, H * 0.58, kleur, 650, 'center');
  }, { ppm: 96 / hoogte });
};
M.kijk = obj => { obj.parent?.updateWorldMatrix(true, false); const p = obj.getWorldPosition(V(0, 0, 0)); obj.lookAt(toneel.localToWorld(V(0, p.y - toneel.position.y - scene.position.y > 2.4 ? 1.6 : p.y - toneel.position.y - scene.position.y, 0))); };

// ---------- klikbaar ----------
const toneel = M.toneel = new THREE.Group(); scene.add(toneel);   // alles op lichaamshoogte; schuift mee met je ooghoogte
let klikbaar = [], vast = [];
/* M.klik(obj, fn(punt), { sleep(dy), los(gesleept) }) ; blijvend = niet weg bij een andere wereld */
M.klik = function (obj, klik, extra, blijvend) { const k = Object.assign({ obj, klik }, extra); (blijvend ? vast : klikbaar).push(k); obj.userData.k = k; return k; };
M.weg = obj => { klikbaar = klikbaar.filter(k => k.obj !== obj); vast = vast.filter(k => k.obj !== obj); };
M.knop = function (tekst, w, h, actie, o = {}) {
  let t = tekst, hot = false, aan = !!o.aan;
  const m = M.paneel(w, h, (g, W, H) => {
    M.vak(g, 3, 3, W - 6, H - 6, Math.min(H / 2.4, 34), hot ? '#2f6bf0' : aan ? '#1d4ed8' : o.kleur || 'rgba(14,26,52,.92)', aan ? '#bcd1ff' : 'rgba(140,175,255,.5)');
    M.tekst(g, t, W / 2, H / 2 + H * 0.15, H * (o.letter || 0.42), '#fff', 650, 'center', W - 20);
  }, { leeg: true });
  const teken = () => m.zet([t, hot, aan]);
  teken();
  m.userData.hot = v => { hot = v; teken(); };
  m.userData.tekst = v => { t = v; teken(); };
  m.userData.aan = v => { aan = v; teken(); };
  M.klik(m, actie, undefined, o.blijvend);
  return m;
};

// ---------- verbinding met de server ----------
M.fout = '';
M.haal = async function () {
  try {
    const r = await fetch('api/stand', { cache: 'no-store' });
    if (r.status === 401) { window.PAGINA?.code(); return; }
    if (!r.ok) throw new Error(r.status);
    M.d = await r.json(); M.fout = '';
    wereld?.data?.(M.d); dockData(M.d); window.PAGINA?.data(M.d);
  } catch (e) { M.fout = 'Geen verbinding met de server'; window.PAGINA?.data(null); }
};
let meldTijd = 0;
const melding = M.paneel(0.9, 0.11, (g, W, H, s) => { if (!s) return; M.kaart(g, W, H); M.tekst(g, s, W / 2, H * 0.64, H * 0.36, '#ffd166', 650, 'center', W - 30); }, { leeg: true });
melding.position.set(0, 1.2, -1.15); melding.rotation.x = -0.35; melding.renderOrder = 30; melding.material.depthTest = false; melding.visible = false; toneel.add(melding);
M.meld = s => { melding.zet(s); melding.visible = true; meldTijd = 3.5; };

// ---------- geluid en stem ----------
const stem = new Audio(); let stemAan = true; const gehoord = new Set();
M.spreek = function (id, altijd) {
  if (!stemAan || !gestart || !VOICE[id] || (!altijd && gehoord.has(id))) return;
  gehoord.add(id); stem.src = VOICE[id]; stem.play().catch(() => {});
};
let ac = null;
M.toon = function (freq, duur = 0.12, vol = 0.1, naar, type = 'sine') {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (naar) o.frequency.exponentialRampToValueAtTime(naar, t + duur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + duur);
  o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + duur + 0.05);
};
M.tril = function (sterk = 0.3, ms = 30) {
  const s = renderer.xr.getSession(); if (!s) return;
  for (const src of s.inputSources) src.gamepad?.hapticActuators?.[0]?.pulse(sterk, ms)?.catch?.(() => {});
};

// ---------- werelden en overgang ----------
const VOLGORDE = M.VOLGORDE = ['plein', 'studio', 'hut', 'ontwerp'];
let wereld = null, huidig = null, doel = null, vaag = 1, groep = null;
const sluier = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16), new THREE.MeshBasicMaterial({ color: '#000', side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false }));
sluier.renderOrder = 100; sluier.frustumCulled = false; scene.add(sluier);
M.ga = function (id) {
  if (doel || id === huidig || !window.WERELDEN[id]) return;
  doel = id; sluier.material.color.set(window.WERELDEN[id].kleur).multiplyScalar(0.25); stem.pause(); M.toon(220, 0.7, 0.08, 880);
};
function ruim(o) { o.traverse(x => { if (x.userData.hou) return; if (!x.geometry?.userData.hou) x.geometry?.dispose?.(); if (x.material) { if (x.material.map && x.material.map !== gloedTex && !x.material.map.userData.hou) x.material.map.dispose(); x.material.dispose?.(); } }); }
function zetWereld(id) {
  if (groep) { toneel.remove(groep); ruim(groep); }
  M.vang = null; document.getElementById('muurveld')?.remove();
  M.weggaan?.(); M.weggaan = null;
  klikbaar = []; boven = new Set(); controllers.forEach(c => { c.userData.greep = null; }); muisGreep = null;
  huidig = id; groep = new THREE.Group(); toneel.add(groep);
  const W = window.WERELDEN[id];
  M.sfeer('#05070f', '#16213f'); M.hemi.intensity = 1.6; zonlicht.intensity = 1.4;
  wereld = W.maak(groep, M) || {};
  if (M.d) wereld.data?.(M.d);
  KLANK.kies(id); M.spreek(id);
  dock.children.forEach(k => k.userData.aan?.(k.userData.id === id));
  zetKamer(M.inKamer);
  window.LIVE?.bouw(id, groep, wereld);
}
function stap(richting) { const i = VOLGORDE.filter(id => window.WERELDEN[id]); M.ga(i[(i.indexOf(huidig) + richting + i.length) % i.length]); }

// ---------- het dock: altijd bij de hand ----------
const dock = new THREE.Group(); dock.position.set(0, 0.82, -0.85); dock.rotation.x = -0.75; toneel.add(dock);
const dockKop = M.paneel(1.0, 0.07, (g, W, H, s) => { if (!s) return; M.tekst(g, s, W / 2, H * 0.72, H * 0.6, '#c9d7f5', 600, 'center'); }, { leeg: true });
dockKop.position.y = 0.085; dock.add(dockKop);
function maakDock() {
  const ids = VOLGORDE.filter(id => window.WERELDEN[id]), w = 0.14;
  ids.forEach((id, i) => {
    const k = M.knop(window.WERELDEN[id].naam, w - 0.008, 0.062, () => M.ga(id), { blijvend: true, letter: 0.34 });
    k.userData.id = id; k.position.set((i - (ids.length - 1) / 2) * w, 0, 0); dock.add(k);
  });
  window.GELUID?.maak(M, dock, (ids.length - 1) / 2 * w + 0.155);
}
function dockData(d) {
  const nu = new Date(d.tijd * 1000);
  dockKop.zet(`${nu.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}${M.fout ? '  ·  ' + M.fout : ''}`);
}

// ---------- kamer (passthrough) ----------
M.inKamer = false;
function zetKamer(aan) { M.inKamer = aan; lucht.visible = !aan; groep?.traverse(o => { if (o.userData.decor) o.visible = !aan; }); if (aan) scene.fog.density = 0; }
// binnen een sessie wisselen tussen de eigen kamer (see-through) en de virtuele wereld; kan alleen na "Start in je kamer"
M.kamer = aan => { const s = renderer.xr.getSession(); if (!s || s.environmentBlendMode === 'opaque') return false; zetKamer(aan); if (!aan) M.herbouw(); return true; };

// ---------- wijzen, knijpen, muis ----------
const ray = new THREE.Raycaster();
const zichtbaar = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function zoek() {
  const lijst = vast.concat(klikbaar).filter(k => zichtbaar(k.obj));
  const h = ray.intersectObjects(lijst.map(k => k.obj), false)[0];
  const uit = h ? { k: h.object.userData.k, punt: h.point, afstand: h.distance } : null;
  // M.vang: een wereld wil zelf weten waar je op drukt (bv. een muur) als je geen knop raakt
  if (M.vang && (!uit || uit.k.vloer)) {
    const straal = ray.ray.clone();
    return { k: { obj: { userData: {} }, vloer: true, klik: () => { if (!M.vang?.klik(straal) && uit) uit.k.klik(uit.punt); } }, punt: uit?.punt || straal.at(3, V()), afstand: uit?.afstand || 3 };
  }
  return uit;
}
let boven = new Set();
function markeer(nieuw) {
  for (const o of boven) if (!nieuw.has(o)) o.userData.hot?.(false);
  for (const o of nieuw) if (!boven.has(o)) { o.userData.hot?.(true); M.tril(0.08, 10); }
  boven = nieuw;
}
function druk(t) {
  if (!t || doel) return null;
  M.tril(0.35, 30); M.toon(660, 0.09, 0.08, 990);
  t.k.klik?.(t.punt);
  return t.k.sleep || t.k.los ? { k: t.k, afstand: t.afstand, begin: t.punt.y, gesleept: 0 } : null;
}
M.druk = druk;
function sleep(greep, punt) { const dy = punt.y - greep.begin; greep.gesleept = Math.max(greep.gesleept, Math.abs(dy)); greep.k.sleep?.(dy, greep.gesleept); }
const controllers = [0, 1].map(n => {
  const c = renderer.xr.getController(n);
  const straal = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, -1)]), new THREE.LineBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0.45, fog: false }));
  const punt = M.gloed('#ffffff', 0.03), hand = M.gloed('#9fd4ff', 0.07, 0.8);
  c.add(straal, punt, hand); scene.add(c);
  c.userData = { straal, punt, greep: null, bron: null, knop: {} };
  c.addEventListener('selectstart', () => { richt(c); const t = zoek(); if (M.gereedschap?.begin(c, t)) return; if (M.praat?.begin(c, t)) return; c.userData.greep = druk(t); });
  c.addEventListener('selectend', () => { if (M.gereedschap?.eind(c) || M.praat?.eind(c)) return; const g = c.userData.greep; if (g) g.k.los?.(g.gesleept); c.userData.greep = null; });
  c.addEventListener('connected', e => { c.userData.bron = e.data; });
  c.addEventListener('disconnected', () => { c.userData.bron = null; c.userData.greep = null; });
  return c;
});
const tm = new THREE.Matrix4();
function richt(c) { c.updateMatrixWorld(); tm.extractRotation(c.matrixWorld); ray.ray.origin.setFromMatrixPosition(c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(tm); }
let stickRust = true;
function werkControllers(dt) {
  const nieuw = new Set(); let sx = 0, sy = 0;
  for (const c of controllers) {
    richt(c);
    const u = c.userData, pad = u.bron?.gamepad;
    const t = u.greep ? null : zoek();
    if (u.greep) sleep(u.greep, ray.ray.at(u.greep.afstand, V(0, 0, 0)));
    const lang = u.greep ? u.greep.afstand : t ? t.afstand : 0.7;
    u.straal.scale.z = lang; u.punt.position.z = -lang; u.punt.visible = !!t;
    if (t) nieuw.add(t.k.obj);
    if (wereld?.eigenKnoppen) { /* de wereld leest de controllers zelf */ }
    else if (pad && wereld?.vlieg) { const b = !!pad.buttons[5]?.pressed; if (b && !u.knop.b) M.ga('plein'); u.knop.b = b; }   // de knuppels zijn van de wereld zelf
    else if (pad && !(u.bron.handedness === 'right' && M.praat?.kiest?.())) {   // tijdens het praten kiest de rechterknuppel (praat.js)
      if (Math.abs(pad.axes[2] || 0) > Math.abs(sx)) sx = pad.axes[2];
      if (Math.abs(pad.axes[3] || 0) > Math.abs(sy)) sy = pad.axes[3];
      const b = !!pad.buttons[5]?.pressed; if (b && !u.knop.b) M.ga('plein'); u.knop.b = b;
    }
  }
  markeer(nieuw);
  if (wereld?.eigenKnoppen) return;
  if (wereld?.vlieg) return wereld.vlieg(dt, controllers);
  // joystick: links/rechts = volgende wereld, voor/achter = voor de wereld zelf (tijd reizen, lopen)
  if (Math.abs(sx) > 0.75 && stickRust && Math.abs(sy) < 0.5) { stap(Math.sign(sx)); stickRust = false; }
  if (Math.abs(sx) < 0.3) stickRust = true;
  if (Math.abs(sy) > 0.2 && Math.abs(sx) < 0.6) wereld?.stick?.(sy, dt);
}
const el = renderer.domElement; let drag = null, muisGreep = null;
const muisStraal = e => ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
el.addEventListener('pointerdown', e => {
  // rechtermuisknop ingedrukt = altijd rondkijken, waar de muis ook staat
  if (e.button === 2) { M.start(); drag = { x: e.clientX, y: e.clientY, kijk: true }; el.setPointerCapture(e.pointerId); return; }
  if (e.button !== 0) return;
  M.start(); muisStraal(e); const t = zoek();
  if (M.gereedschap?.begin(null, t, ray.ray)) { el.setPointerCapture(e.pointerId); return; }
  drag = { x: e.clientX, y: e.clientY, kijk: !t };
  // op de vloer: slepen = rondkijken, alleen een klik (zonder slepen) verspringt
  if (t?.k.vloer) Object.assign(drag, { kijk: true, vloer: t, x0: e.clientX, y0: e.clientY });
  else if (t) muisGreep = druk(t);
  el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', e => {
  muisStraal(e); M.gereedschap?.beweeg(ray.ray);
  if (muisGreep) return sleep(muisGreep, ray.ray.at(muisGreep.afstand, V(0, 0, 0)));
  if (drag?.kijk) { camera.rotation.y += (e.clientX - drag.x) * 0.003; camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x + (e.clientY - drag.y) * 0.003, -1.3, 1.3); drag.x = e.clientX; drag.y = e.clientY; return; }
  const t = zoek(); markeer(new Set(t ? [t.k.obj] : [])); el.style.cursor = t ? 'pointer' : 'grab';
});
el.addEventListener('contextmenu', e => e.preventDefault());
el.addEventListener('pointerup', e => { M.gereedschap?.eind(null); if (drag?.vloer && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) druk(drag.vloer); if (muisGreep) muisGreep.k.los?.(muisGreep.gesleept); muisGreep = null; drag = null; });
addEventListener('keydown', e => { if (e.key === 'ArrowRight') stap(1); else if (e.key === 'ArrowLeft') stap(-1); else if (e.key === 'Escape') M.ga('plein'); else if (e.key === 'ArrowUp') wereld?.stick?.(-1, 0.1); else if (e.key === 'ArrowDown') wereld?.stick?.(1, 0.1); });
el.addEventListener('wheel', e => wereld?.stick?.(Math.sign(e.deltaY), 0.1), { passive: true });

// ---------- lus ----------
let gestart = false, hoogteNa = 0, optillen = 0;   // optillen: panelen op ooghoogte
M.start = function () {
  if (gestart) return;
  gestart = true;
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {}
  KLANK.start(); KLANK.kies(huidig); window.GELUID?.begin(); M.spreek(huidig);
};
M.startVR = async function (meld, soort = 'immersive-vr') {
  try {
    meld('sessie vragen');
    const sessie = await navigator.xr.requestSession(soort, { optionalFeatures: ['local-floor', 'hand-tracking'] });
    let vloer = true; try { await sessie.requestReferenceSpace('local-floor'); } catch (e) { vloer = false; }
    renderer.xr.setReferenceSpaceType(vloer ? 'local-floor' : 'local');
    scene.position.y = vloer ? 0 : -1.6;
    await renderer.xr.setSession(sessie);
    renderer.xr.setFoveation?.(0.6);
    hoogteNa = 12; zetKamer(soort === 'immersive-ar');
    sessie.addEventListener('end', () => { zetKamer(false); scene.position.y = 0; toneel.position.y = 0; optillen = 0; camera.position.copy(OOG); meld('gestopt'); });
    M.start(); M.haal(); meld('gestart');
  } catch (e) { meld('mislukt: ' + e.name + ' ' + e.message); }
};
const klok = new THREE.Clock(); let t = 0, fout = false;
const kop = V(0, 0, 0);
M.begin = function (eerste) {
  maakDock(); zetWereld(window.WERELDEN[eerste] ? eerste : 'plein');
  M.haal(); setInterval(() => { if (!document.hidden || renderer.xr.isPresenting) M.haal(); }, 8000);
  renderer.setAnimationLoop(() => {
    const dt = Math.min(klok.getDelta(), 0.05); t += dt;
    try {
      const xr = renderer.xr.isPresenting, cam = xr ? renderer.xr.getCamera() : camera;
      cam.getWorldPosition(kop);
      lucht.position.copy(kop); sluier.position.copy(kop);
      if (doel) { vaag = Math.min(1, vaag + dt * 2.6); if (vaag >= 1) { zetWereld(doel); doel = null; } } else vaag = Math.max(0, vaag - dt * 1.6);
      sluier.material.opacity = vaag; sluier.visible = vaag > 0.01;
      if (xr) {
        if (hoogteNa && !--hoogteNa) { const y = kop.y - scene.position.y; if (y > 0.9 && y < 2.2) optillen = y - 1.6; }
        toneel.position.y = optillen;
        werkControllers(dt);
      }
      if (meldTijd > 0 && (meldTijd -= dt) <= 0) melding.visible = false;
      wereld?.update?.(dt, t, kop);
      window.LIVE?.update(dt, t);
      KLANK.werkBij(dt, cam, !stem.paused);
    } catch (e) { if (!fout) { fout = true; window.FOUTEN.push('animatie: ' + e.message); console.error(e); } }
    renderer.render(scene, camera);
  });
};
M.scene = scene;
M.herbouw = () => zetWereld(huidig);
M.stemAanUit = () => { stemAan = !stemAan; if (!stemAan) stem.pause(); return stemAan; };
// voor tests
M.test = {
  huidig: () => huidig, ga: id => zetWereld(id), controllers,
  staat: () => ({ huidig, draws: renderer.info.render.calls, tris: renderer.info.render.triangles, knoppen: klikbaar.length, presenting: renderer.xr.isPresenting }),
  klik: i => klikbaar[i]?.klik?.(V(0, 0, 0)), knoppen: () => klikbaar, kijk: (y, x = 0) => { camera.rotation.y = y; camera.rotation.x = x; }
};
})();
