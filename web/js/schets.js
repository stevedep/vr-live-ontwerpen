/* Ontwerpen: tekenen, meten en aanwijzen op een 3D-ontwerp. Praten en het handmenu komen uit praat.js, ontwerpen
   laden en versturen loopt via server.py. Maten zijn in mm. */
(function () {
'use strict';
function bouw(M) {
const THREE = M.THREE, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = id => document.getElementById(id);

const ROLLEN = { deel: { naam: 'Onderdeel', kleur: '#3b82f6' }, gat: { naam: 'Gat / uitsparing', kleur: '#ef4444' }, bestaand: { naam: 'Bestaand voorwerp', kleur: '#9ca3af' } };
const TOOLS = [['doos', 'Doos'], ['cilinder', 'Cilinder'], ['lijn', 'Lijn'], ['pen', 'Vrije pen'], ['maat', 'Meetlint'], ['notitie', 'Spraaknotitie'], ['kies', 'Kies / verplaats']];
const STAPPEN = [1, 2, 5, 10];

// ---------- toestand (bewaard in de browser) ----------
let S = { vormen: [], audio: {}, fotos: [], ontwerp: null, volgnr: 1 };
try { const s = JSON.parse(localStorage.getItem('vr-schets') || 'null'); if (s && s.vormen) S = Object.assign(S, s); } catch (e) {}
let tool = 'doos', rol = 'deel', stap = 5, gekozen = null, maatIndex = 0, vergroting = 1;
const ongedaan = [];
function bewaar() { try { localStorage.setItem('vr-schets', JSON.stringify(S)); } catch (e) { status('Let op: te groot om in de browser te bewaren. Verstuur de schets.'); } }
function onthoud() { ongedaan.push(JSON.stringify(S.vormen)); if (ongedaan.length > 60) ongedaan.shift(); }

// ---------- scène ----------
const renderer = M.renderer, camera = M.camera, scene = new THREE.Group();   // "scene" = alles van deze wereld
const vloer = new THREE.GridHelper(12, 24, '#27457a', '#1b2c4d'); vloer.userData.decor = true; vloer.userData.door = true; scene.add(vloer);
// het werkblad: een raster van 40 x 40 cm waarin alles getekend wordt (1 eenheid = 1 mm)
const blad = new THREE.Group(); blad.position.set(0, 1.0, -0.45); scene.add(blad);
const tekening = new THREE.Group(); tekening.scale.setScalar(0.001); blad.add(tekening);
const raster = new THREE.GridHelper(400, 40, '#93c5fd', '#64748b'); raster.material.transparent = true; raster.material.opacity = 0.55; tekening.add(raster);
const assen = new THREE.AxesHelper(60); tekening.add(assen);
const inhoud = new THREE.Group(); tekening.add(inhoud);
// 3D-raster: een blokje rasterlijnen rond je pen (over het hele blad zouden het bij 1 mm miljoenen lijnen zijn), met een bolletje op het punt waar je vastklikt
let raster3d = localStorage.getItem('vr-raster3d') === 'aan';
{ const n = +localStorage.getItem('vr-stap'); if (STAPPEN.includes(n)) stap = n; }
const blok = new THREE.Group(); blok.visible = false; tekening.add(blok);
{
  const N = 6, net = { plek: [], kleur: [] }, kruis = { plek: [], kleur: [] }, tint = V => Math.max(0, 1 - Math.hypot(...V) / N) ** 1.4;
  for (let as = 0; as < 3; as++) for (let u = -N; u <= N; u++) for (let v = -N; v <= N; v++) for (let w = -N; w < N; w++) {
    const p = [], q = []; p[as] = w; q[as] = w + 1; p[(as + 1) % 3] = q[(as + 1) % 3] = u; p[(as + 2) % 3] = q[(as + 2) % 3] = v;
    if (u && v) continue;                                    // alleen de drie vlakken door het klikpunt: een vol blok lijnen wordt een witte vlek
    const a = tint(p), b = tint(q); if (a + b < 0.04) continue;
    const door = !u && !v, k = door ? [[1, 0.35, 0.35], [0.35, 1, 0.45], [0.4, 0.6, 1]][as] : [0.58, 0.77, 0.99];   // de drie lijnen door het klikpunt in de kleur van hun as
    const { plek, kleur } = door ? kruis : net; plek.push(...p, ...q); kleur.push(...k, door ? a : a * 0.6, ...k, door ? b : b * 0.6);
  }
  const l = new THREE.Group(); blok.add(l);
  for (const { plek, kleur } of [net, kruis]) {              // het net verdwijnt achter een voorwerp, het kruis door het klikpunt blijf je altijd zien
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(plek, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(kleur, 4));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: plek === net.plek, fog: false })); m.raycast = () => {}; if (plek !== net.plek) m.renderOrder = 6; l.add(m);
  }
  const punt = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#fde047', depthTest: false, transparent: true, fog: false })); punt.renderOrder = 7; punt.raycast = () => {}; blok.add(punt); blok.userData = { l, punt };
}

function canvasVlak(w, h, pw, ph) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  m.userData = { c, g: c.getContext('2d'), t }; return m;
}
function box(g, x, y, w, h, r, f, s) { g.beginPath(); g.roundRect(x, y, w, h, r); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.lineWidth = 4; g.stroke(); } }
// maatkaartje dat altijd naar je kijkt
const kaartjes = new Set();
function kaartje(tekst, kleur = '#ffffff') {
  const m = canvasVlak(0.16, 0.025, 512, 80), { g, t } = m.userData;
  g.font = '600 44px system-ui, sans-serif'; const w = Math.min(504, g.measureText(tekst).width + 36);
  box(g, 256 - w / 2, 6, w, 68, 20, 'rgba(8,14,28,.85)'); g.fillStyle = kleur; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tekst, 256, 42, 490); t.needsUpdate = true;
  m.material.depthTest = false; m.renderOrder = 8; kaartjes.add(m); return m;
}

// ---------- vormen ----------
function maten(v) {
  if (v.type === 'doos') return [['breedte', 's', 0], ['hoogte', 's', 1], ['diepte', 's', 2]];
  if (v.type === 'cilinder') return [['diameter', 'r'], ['hoogte', 'h']];
  if (v.type === 'lijn' || v.type === 'maat') return [['lengte', 'l']];
  return [];
}
const lengte = v => V(...v.b).distanceTo(V(...v.a));
function maatWaarde(v, m) { return m[1] === 's' ? v.s[m[2]] : m[1] === 'r' ? v.r * 2 : m[1] === 'h' ? v.h : Math.round(lengte(v)); }
function zetMaat(v, m, w) {
  w = Math.max(m[1] === 's' || m[1] === 'h' ? 0 : 1, Math.round(w));
  if (m[1] === 's') { const oud = v.s[m[2]]; v.s[m[2]] = w; if (m[2] === 1) v.c[1] += (w - oud) / 2; } // de onderkant blijft liggen
  else if (m[1] === 'r') v.r = w / 2; else if (m[1] === 'h') v.h = w;
  else { const a = V(...v.a), d = V(...v.b).sub(a).normalize(); v.b = a.addScaledVector(d, w).toArray().map(Math.round); }
}
function omschrijving(v) {
  if (v.type === 'doos') return v.s.join(' × ') + ' mm';
  if (v.type === 'cilinder') return 'Ø' + Math.round(v.r * 2) + ' × ' + Math.round(v.h) + ' mm';
  if (v.type === 'lijn' || v.type === 'maat') return Math.round(lengte(v)) + ' mm';
  if (v.type === 'notitie') return '🎤 ' + v.nr + ' (' + v.duur + ' s)';
  return '';
}
const AS = { y: V(0, 1, 0), x: V(1, 0, 0), z: V(0, 0, 1) };
function maakObject(v, los) {
  const g = new THREE.Group(), kleur = ROLLEN[v.rol].kleur, dik = v.id === gekozen, fijn = 1 / Math.max(1, vergroting);   // ingezoomd blijven lijnen even dun
  const vulling = () => new THREE.MeshStandardMaterial({ color: kleur, transparent: true, opacity: v.rol === 'bestaand' ? 0.3 : 0.42, depthWrite: false, side: THREE.DoubleSide, emissive: dik ? '#665500' : '#000000' });
  const rand = geo => new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: dik ? '#fde047' : kleur }));
  let midden = V();
  if (v.type === 'doos') {
    const geo = new THREE.BoxGeometry(v.s[0] || 0.4, v.s[1] || 0.4, v.s[2] || 0.4); const m = new THREE.Mesh(geo, vulling()), r = rand(geo); m.position.set(...v.c); r.position.set(...v.c); g.add(m, r); midden = V(...v.c);
  } else if (v.type === 'cilinder') {
    const as = AS[v.as], geo = new THREE.CylinderGeometry(v.r || 1, v.r || 1, v.h || 0.4, 48); const m = new THREE.Mesh(geo, vulling()), r = rand(geo);
    midden = V(...v.c).addScaledVector(as, v.h / 2);
    for (const o of [m, r]) { o.position.copy(midden); o.quaternion.setFromUnitVectors(AS.y, as); g.add(o); }
  } else if (v.type === 'lijn' || v.type === 'maat') {
    const a = V(...v.a), b = V(...v.b), d = b.clone().sub(a), l = d.length() || 0.1;
    const staaf = new THREE.Mesh(new THREE.CylinderGeometry((v.type === 'maat' ? 0.5 : 1.2) * fijn, (v.type === 'maat' ? 0.5 : 1.2) * fijn, l, 8), new THREE.MeshBasicMaterial({ color: v.type === 'maat' ? '#fde047' : dik ? '#fde047' : kleur }));
    staaf.position.copy(a).addScaledVector(d, 0.5); staaf.quaternion.setFromUnitVectors(AS.y, d.normalize()); g.add(staaf);
    for (const p of [a, b]) { const bol = new THREE.Mesh(new THREE.SphereGeometry((v.type === 'maat' ? 2 : 2.4) * fijn, 10, 8), staaf.material); bol.position.copy(p); g.add(bol); }
    midden = a.add(b).multiplyScalar(0.5);
  } else if (v.type === 'pen') {
    const p = v.punten.map(q => V(...q));
    if (p.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'centripetal'), Math.min(600, p.length * 3), 1.3 * fijn, 6), new THREE.MeshBasicMaterial({ color: dik ? '#fde047' : kleur })));
    midden = p[Math.floor(p.length / 2)];
  } else if (v.type === 'notitie') {
    const bol = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), new THREE.MeshStandardMaterial({ color: '#a855f7', emissive: dik ? '#665500' : '#3b1a6a' })); bol.position.set(...v.p); g.add(bol); midden = V(...v.p);
  }
  const tekst = omschrijving(v);
  if (tekst && (v.type === 'maat' || v.type === 'notitie' || dik || los)) { const k = kaartje(tekst, v.type === 'maat' ? '#fde047' : '#ffffff'); k.position.copy(midden); k.position.y += v.type === 'doos' ? v.s[1] / 2 + 14 : v.type === 'cilinder' ? 20 : 22 * fijn; k.scale.setScalar(1000 / vergroting); g.add(k); }
  g.userData.id = v.id; return g;
}
function leegmaken(o) { o.traverse(x => { kaartjes.delete(x); x.geometry?.dispose(); x.material?.map?.dispose(); x.material?.dispose(); }); o.clear(); }
let zichtbaarTot = Infinity; // voor de herhaling
function teken() {
  leegmaken(inhoud);
  for (const v of S.vormen) if (v.t <= zichtbaarTot) inhoud.add(maakObject(v));
  tekenPaneel();
}

// ---------- vastklikken ----------
function hoekpunten() {
  const uit = [];
  for (const v of S.vormen) {
    if (v.type === 'doos') for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) uit.push(V(v.c[0] + x * v.s[0] / 2, v.c[1] + y * v.s[1] / 2, v.c[2] + z * v.s[2] / 2));
    if (v.type === 'cilinder') uit.push(V(...v.c), V(...v.c).addScaledVector(AS[v.as], v.h));
    if (v.type === 'lijn') uit.push(V(...v.a), V(...v.b));
  }
  if (ontwerpLaag.visible) uit.push(...ontwerpHoeken);
  return uit;
}
const opRaster = p => V(Math.round(p.x / stap) * stap, Math.round(p.y / stap) * stap, Math.round(p.z / stap) * stap);
function klik(p, opHoek = true) {
  if (raster3d && tool !== 'maat') return opRaster(p);      // met het 3D-raster aan telt alleen het raster; het meetlint pakt nog wel hoeken
  if (opHoek) { let best = null, bd = 9 / vergroting + 3; for (const h of hoekpunten()) { const d = h.distanceTo(p); if (d < bd) { best = h; bd = d; } } if (best) return best.clone(); }
  return opRaster(p);
}
function zetStap() { stap = STAPPEN[(STAPPEN.indexOf(stap) + 1) % STAPPEN.length]; localStorage.setItem('vr-stap', stap); status('Raster ' + stap + ' mm.' + (stap < 5 && vergroting < 3 ? ' Zoom in met de linker joystick om precies te tekenen.' : '')); }
function zetRaster3d() { raster3d = !raster3d; localStorage.setItem('vr-raster3d', raster3d ? 'aan' : 'uit'); status(raster3d ? 'Raster van ' + stap + ' mm rond je pen. Lijnen en vormen klikken op het gele punt.' : '3D-raster uit: vormen klikken op hoeken en op ' + stap + ' mm.'); }
function werkRasterBij(h, opPaneel) {
  for (const x of hand) for (const o of x.c.children) if (o.isSprite && o !== x.c.userData.punt) o.material.opacity = raster3d && x === h ? 0.12 : 0.8;   // de lichtbol om je controller verbergt anders het raster
  blok.visible = !!(raster3d && h && !opPaneel && ['doos', 'cilinder', 'lijn'].includes(tool)); if (!blok.visible) return;
  blok.position.copy(klik(penPunt(h))); blok.userData.l.scale.setScalar(stap); blok.userData.punt.scale.setScalar(Math.min(stap * 0.3, 2.2 / vergroting));
}
function rechtzetten(a, b) { // een bijna rechte lijn langs een as wordt precies recht
  const d = b.clone().sub(a), ax = ['x', 'y', 'z'].reduce((m, k) => Math.abs(d[k]) > Math.abs(d[m]) ? k : m, 'x');
  if (Math.abs(d[ax]) > d.length() * Math.cos(THREE.MathUtils.degToRad(8))) { const u = a.clone(); u[ax] = b[ax]; return u; }
  return b;
}
const arr = v => [v.x, v.y, v.z].map(n => Math.round(n * 10) / 10);
function nieuw(v) { v.id = 'v' + S.volgnr++; v.rol = v.rol || rol; v.t = Date.now(); return v; }
// de vorm die ontstaat als je van a naar b sleept
function uitSleep(a, b) {
  if (tool === 'doos') { const s = [0, 1, 2].map(i => Math.abs(b.getComponent(i) - a.getComponent(i))); for (let i = 0; i < 3; i++) if (s[i] < stap) s[i] = 0; return { type: 'doos', c: [0, 1, 2].map(i => (a.getComponent(i) + b.getComponent(i)) / 2), s }; }
  if (tool === 'cilinder') { const dy = b.y - a.y, r = Math.round(Math.hypot(b.x - a.x, b.z - a.z) / stap) * stap; return { type: 'cilinder', c: arr(dy < 0 ? a.clone().setY(b.y) : a), r, h: Math.abs(dy), as: 'y' }; }
  if (tool === 'lijn') return { type: 'lijn', a: arr(a), b: arr(raster3d ? b : rechtzetten(a, b)) };
  return { type: 'maat', a: arr(a), b: arr(b) };
}
const groot = v => v.type === 'doos' ? v.s.filter(x => x > 0).length >= 2 : v.type === 'cilinder' ? v.r > 0 : lengte(v) >= (raster3d ? Math.min(3, stap) : 3);

// ---------- spraak ----------
let micro = null, recorder = null;
async function microAan() {
  if (micro) return true;
  try { micro = await navigator.mediaDevices.getUserMedia({ audio: true }); return true; } catch (e) { status('Geen microfoon: ' + e.message + '. Spraaknotities werken niet.'); return false; }
}
function neemOp(p) {
  if (!micro) { status('Geen microfoon. Sta die toe op de startpagina en start opnieuw.'); return null; }
  const stukken = [], t0 = Date.now(), r = new MediaRecorder(micro, { audioBitsPerSecond: 24000 });
  r.ondataavailable = e => stukken.push(e.data);
  r.onstop = () => {
    const duur = Math.round((Date.now() - t0) / 100) / 10; if (duur < 0.7) { status('Te kort: houd de trekker vast terwijl je praat.'); return; }
    const lezer = new FileReader();
    lezer.onload = () => {
      onthoud(); const v = nieuw({ type: 'notitie', p: arr(p), nr: S.vormen.filter(x => x.type === 'notitie').length + 1, duur });
      v.t = t0; v.bij = dichtstbij(p, 40)?.id || null; S.audio[v.id] = lezer.result; S.vormen.push(v); bewaar(); teken(); status('Notitie ' + v.nr + ' opgenomen.');
    };
    lezer.readAsDataURL(new Blob(stukken, { type: r.mimeType }));
  };
  r.start(); recorder = r; status('● Opname loopt… laat de trekker los om te stoppen.'); return r;
}
const speler = new Audio();
function speel(id) { if (S.audio[id]) { speler.src = S.audio[id]; speler.play().catch(() => {}); } }

// ---------- ontwerp van Claude: een vaste laag om overheen te tekenen ----------
const ontwerpLaag = new THREE.Group(); tekening.add(ontwerpLaag);
let ontwerpHoeken = [], vragenBord = null, chatOntwerp, animaties = [], beweegAan = true;
let onderdelen = new Map(), gekozenDeel = null, uitElkaar = false, uitPlan = null;   // uitPlan: eigen plek per onderdeel (o.uit)
const P4 = new THREE.Matrix4(), EEN = V(1, 1, 1);
function werkBewegingBij(tijd) { // op en neer in 4 s tussen de twee standen van de webpagina
  if (!beweegAan) return;
  const f = (1 - Math.cos(tijd * Math.PI / 2)) / 2;
  for (const x of animaties) { P4.compose(x.pa.clone().lerp(x.pb, f), x.qa.clone().slerp(x.qb, f), EEN); x.g.matrix.multiplyMatrices(P4, x.terug); x.g.matrixWorldNeedsUpdate = true; }
}
function stlGeometrie(b64) { // binaire STL in mm
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), d = new DataView(bytes.buffer), n = d.getUint32(80, true), p = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) p[i * 9 + k] = d.getFloat32(84 + i * 50 + 12 + k * 4, true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
function regels(g, tekst, breed) { const uit = []; let r = ''; for (const w of tekst.split(' ')) { if (r && g.measureText(r + ' ' + w).width > breed) { uit.push(r); r = w; } else r = r ? r + ' ' + w : w; } uit.push(r); return uit; }
function toonOntwerp(o) {
  leegmaken(ontwerpLaag); ontwerpHoeken = []; animaties = []; onderdelen = new Map(); gekozenDeel = null; uitElkaar = false; uitPlan = o.uit || null; if (vragenBord) { blad.remove(vragenBord); vragenBord.geometry.dispose(); vragenBord.material.map.dispose(); vragenBord = null; }
  const mat = () => new THREE.MeshStandardMaterial({ color: '#2dd4bf', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
  const voegToe = (geo, plaats) => {
    const m = new THREE.Mesh(geo, mat()), rand = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: '#ccfbf1' }));
    for (const x of [m, rand]) { if (plaats) plaats(x); ontwerpLaag.add(x); }
    rand.updateMatrix(); const pos = rand.geometry.attributes.position;
    for (let i = 0; i < pos.count && ontwerpHoeken.length < 3000; i++) ontwerpHoeken.push(V().fromBufferAttribute(pos, i).applyMatrix4(rand.matrix));
  };
  if (o.stl) voegToe(stlGeometrie(o.stl));
  for (const d of o.delen || []) { // uit de bibliotheek: gehele getallen x stap = mm
    const q = new Int16Array(Uint8Array.from(atob(d.pos), c => c.charCodeAt(0)).buffer), p = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) p[i] = q[i] * o.stap;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.computeVertexNormals();
    const dicht = d.dekking >= 1, m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: d.kleur, transparent: !dicht, opacity: dicht ? 1 : d.dekking * 0.85, side: THREE.DoubleSide, depthWrite: dicht, flatShading: true }));
    const nr = d.o ?? 0;
    let deel = onderdelen.get(nr);
    if (!deel) { deel = { nr, g: new THREE.Group(), doos: new THREE.Box3() }; ontwerpLaag.add(deel.g); onderdelen.set(nr, deel); }
    geo.computeBoundingBox(); deel.doos.union(geo.boundingBox);
    let ouder = deel.g;
    if (d.beweeg) {
      ouder = new THREE.Group(); ouder.matrixAutoUpdate = false; deel.g.add(ouder);
      const { a, b } = d.beweeg, pa = V(...a.p), qa = new THREE.Quaternion(...a.q);
      animaties.push({ g: ouder, pa, pb: V(...b.p), qa, qb: new THREE.Quaternion(...b.q), terug: new THREE.Matrix4().compose(pa, qa, EEN).invert() });
    }
    ouder.add(m);
    if (p.length < 360000) { const rand = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: '#0f172a', transparent: true, opacity: 0.45 })); ouder.add(rand);
      const pos = rand.geometry.attributes.position; for (let i = 0; i < pos.count && ontwerpHoeken.length < 3000; i++) ontwerpHoeken.push(V().fromBufferAttribute(pos, i)); }
  }
  for (const v of o.vormen || []) {
    if (v.type === 'doos') voegToe(new THREE.BoxGeometry(...v.s.map(x => x || 0.4)), x => x.position.set(...v.c));
    else if (v.type === 'cilinder') { const as = AS[v.as || 'y']; voegToe(new THREE.CylinderGeometry(v.r, v.r, v.h, 48), x => { x.position.set(...v.c).addScaledVector(as, v.h / 2); x.quaternion.setFromUnitVectors(AS.y, as); }); }
  }
  const vragen = o.vragen || [];
  vragen.forEach((q, i) => { if (!q.p) return; const k = kaartje(String(i + 1), '#fde047'); k.position.set(...q.p); k.scale.setScalar(1000); ontwerpLaag.add(k); });
  vragenBord = canvasVlak(0.46, 0.2875, 1024, 640); const { g, t } = vragenBord.userData;
  box(g, 2, 2, 1020, 636, 28, 'rgba(8,14,28,.9)', '#2dd4bf'); g.textBaseline = 'alphabetic';
  g.fillStyle = '#5eead4'; g.font = '700 42px system-ui, sans-serif'; g.fillText((o.titel || o.naam) + (o.delen ? ' · ' + o.maten.join(' × ') + ' mm' : ' · versie ' + o.versie), 30, 62, 960);
  g.fillStyle = '#e8eef7'; g.font = '32px system-ui, sans-serif'; let y = 120;
  const teksten = vragen.length ? vragen.map((q, i) => (i + 1) + '. ' + q.tekst) : ['Teken of spreek in wat er anders moet. Rol "gat" = weghalen, "onderdeel" = toevoegen.'];
  for (const q of teksten) { for (const r of regels(g, q, 960)) { g.fillText(r, 30, y); y += 42; } y += 12; }
  t.needsUpdate = true; vragenBord.position.set(0, 0.34, -0.24); blad.add(vragenBord);
}
async function haalJson(url) { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('fout ' + r.status); return r.json(); }
async function vraagOntwerp(id) {
  if (id === 'index') return haalJson('api/ontwerpen');
  if (!id) { const l = (await haalJson('api/ontwerpen')).find(p => p.id === 'gesprek')?.items; if (!l?.length) throw new Error('nog geen ontwerp van Claude'); id = l[l.length - 1].id; }
  return { naam: id, ...await haalJson('api/ontwerp/' + encodeURIComponent(id)) };
}
async function haalOntwerp(stil, id) {
  try {
    if (!stil) status('Ontwerp laden…');
    const o = await vraagOntwerp(id);
    toonOntwerp(o); beweegAan = true; ontwerpLaag.visible = true; S.ontwerp = { naam: o.naam, versie: o.versie }; S.bib = id || null; bewaar(); status('"' + (o.titel || o.naam) + '" geladen.' + (o.delen ? ' Met "Beeld" vergroot je kleine onderdelen.' : ''));
  } catch (e) { if (!stil) status('Geen ontwerp: ' + e.message); }
}

// Claude zet zelf een ontwerp op tafel: tools/toon.py --ontwerp <id> schrijft web/ontwerp-nu.json; elk verzoek werkt een keer
async function kijkNaarVerzoek() {
  try {
    const r = await fetch('ontwerp-nu.json', { cache: 'no-store' }); if (!r.ok) return;
    const v = await r.json(); if (!v.id || localStorage.getItem('vr-ontwerp-gezien') === String(v.tijd)) return;
    localStorage.setItem('vr-ontwerp-gezien', String(v.tijd)); zetMenu(false); await haalOntwerp(false, v.id); zetTab('ontwerp'); M.meld('Claude zet een ontwerp op tafel');
  } catch (e) {}
}
function ontwerpAanUit() { if (!ontwerpLaag.children.length) return haalOntwerp(); ontwerpLaag.visible = !ontwerpLaag.visible; if (vragenBord) vragenBord.visible = ontwerpLaag.visible; tekenPaneel(); }

const schetsData = () => ({ versie: 1, eenheid: 'mm', assen: 'x rechts, y omhoog, z naar de tekenaar toe; nulpunt = midden van het werkblad', verstuurd: new Date().toISOString(), ontwerp: S.ontwerp, onderdelen: standOnderdelen(), vormen: S.vormen });

// ---------- uit elkaar halen: onderdelen van een ontwerp pakken, verbergen en terugzetten ----------
const kader = new THREE.Box3Helper(new THREE.Box3(), '#fde047'); kader.visible = false; tekening.add(kader);
let deelKaartje = null;
const vakVan = d => d.doos.clone().applyMatrix4(new THREE.Matrix4().compose(d.g.position, d.g.quaternion, EEN));   // omhullende zoals hij nu staat
// stand q met het midden van het onderdeel op punt m
function zetStand(d, q, m) { d.g.quaternion.copy(q); d.g.position.copy(m).sub(d.doos.getCenter(V()).applyQuaternion(q)); }
const middenNu = d => d.doos.getCenter(V()).applyQuaternion(d.g.quaternion).add(d.g.position);
function toonKader(d) { kader.box.copy(vakVan(d)); }
const maatVan = d => d.doos.getSize(V()).toArray().map(x => Math.round(x)).join(' × ') + ' mm';
function kiesDeel(d) {
  gekozenDeel = d; if (deelKaartje) { tekening.remove(deelKaartje); leegmaken(deelKaartje); deelKaartje = null; }
  kader.visible = !!d; if (!d) return;
  toonKader(d);
  deelKaartje = new THREE.Group(); const k = kaartje(maatVan(d), '#fde047'); k.scale.setScalar(1000 / vergroting); k.position.copy(kader.box.getCenter(V())); k.position.y = kader.box.max.y + 14 / vergroting; deelKaartje.add(k); tekening.add(deelKaartje);
}
// wat zit er bij de punt van de pen (anders: waar wijst de controller naar)
function deelBij(h, q) {
  let best = null, bd = 12 / vergroting + 4, vol = 1e18;
  const doos = new THREE.Box3();
  for (const d of onderdelen.values()) {
    if (!d.g.visible) continue;
    doos.copy(vakVan(d)); const a = doos.distanceToPoint(q), s = doos.getSize(V()), v = Math.max(s.x, 1) * Math.max(s.y, 1) * Math.max(s.z, 1);
    if (a < bd - 0.01 || (a <= bd + 0.01 && v < vol)) { best = d; bd = a; vol = v; }
  }
  if (best) return best;
  h.c.updateMatrixWorld(); tm.extractRotation(h.c.matrixWorld); ray.ray.origin.setFromMatrixPosition(h.c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(tm);
  const zichtbaar = [...onderdelen.values()].filter(d => d.g.visible);
  const t = ray.intersectObjects(zichtbaar.map(d => d.g), true).find(x => x.object.isMesh);
  return t ? zichtbaar.find(d => { for (let o = t.object; o; o = o.parent) if (o === d.g) return true; return false; }) : null;
}
function zetUitElkaar() {
  if (onderdelen.size < 2) return status('Dit ontwerp heeft geen losse onderdelen.');
  uitElkaar = !uitElkaar; kiesDeel(null);
  const alles = new THREE.Box3(); for (const d of onderdelen.values()) alles.union(d.doos);
  const midden = alles.getCenter(V());
  for (const d of onderdelen.values()) { const c = d.doos.getCenter(V()).sub(midden); d.g.visible = true; d.g.quaternion.identity(); d.g.position.set(...(uitPlan ? uitPlan[d.nr] || [0, 0, 0] : [c.x * 0.9, Math.max(c.y * 1.8, -d.doos.min.y), c.z * 0.9])).multiplyScalar(uitElkaar ? 1 : 0); }
  status(uitElkaar ? 'Uit elkaar. Kies "Pak onderdeel" om ze los te verplaatsen.' : 'Weer in elkaar.');
}
function allesTerug() { uitElkaar = false; kiesDeel(null); for (const d of onderdelen.values()) { d.g.position.set(0, 0, 0); d.g.quaternion.identity(); d.g.visible = true; } status('Alle onderdelen staan weer op hun plek.'); }
const standOnderdelen = () => [...onderdelen.values()].filter(d => !d.g.visible || d.g.position.length() > 2 || Math.abs(d.g.quaternion.w) < 0.999).map(d => ({ maten: maatVan(d), plaats: d.doos.getCenter(V()).toArray().map(Math.round), ...(d.g.visible ? { verschoven: middenNu(d).sub(d.doos.getCenter(V())).toArray().map(Math.round), gedraaid_graden: new THREE.Euler().setFromQuaternion(d.g.quaternion).toArray().slice(0, 3).map(r => Math.round(THREE.MathUtils.radToDeg(r))) } : { verwijderd: true }) }));

// ---------- magneet: een gepakt onderdeel klikt vlak tegen vlak op een ander onderdeel, een getekende vorm of het werkblad ----------
let magneet = localStorage.getItem('vr-magneet') !== 'uit';
const VLAKKE = ['x', 'y', 'z'], STANDEN = [];     // de 24 rechte standen
for (const f of [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 3, 0], [1, 0, 0], [3, 0, 0]]) for (let r = 0; r < 4; r++) STANDEN.push(new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.map(k => k * Math.PI / 2))).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), r * Math.PI / 2)));
// alle vlakken haaks op een as: { as, kant (richting naar buiten), w (plaats), doos, opp, stukken: dozen van de driehoeken }
function vlakkenVan(d, plaats) {
  const uit = new Map(), a = V(), b = V(), c = V(), n = V(), m = new THREE.Matrix4();
  d.g.traverse(o => {
    if (!o.isMesh) return;
    m.identity(); for (let x = o; x !== d.g; x = x.parent) { if (x.matrixAutoUpdate) x.updateMatrix(); m.premultiply(x.matrix); } if (plaats) m.premultiply(plaats);
    const p = o.geometry.attributes.position;
    for (let i = 0; i + 2 < p.count; i += 3) {
      a.fromBufferAttribute(p, i).applyMatrix4(m); b.fromBufferAttribute(p, i + 1).applyMatrix4(m); c.fromBufferAttribute(p, i + 2).applyMatrix4(m);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)); const l = n.length(); if (l < 1) continue;
      const as = VLAKKE.find(k => Math.abs(n[k]) > 0.9995 * l); if (!as) continue;
      const kant = Math.sign(n[as]), id = as + kant + Math.round(a[as] * 5); let v = uit.get(id);
      if (!v) uit.set(id, v = { as, kant, w: a[as], doos: new THREE.Box3(), opp: 0, stukken: [] });
      const s = new THREE.Box3().setFromPoints([a, b, c]); v.doos.union(s); v.opp += l / 2; v.stukken.push(s);
    }
  });
  return [...uit.values()];
}
const doosVlakken = doos => VLAKKE.flatMap(as => [-1, 1].map(kant => { const d = doos.clone(); d.min[as] = d.max[as] = kant < 0 ? doos.min[as] : doos.max[as]; return { as, kant, w: d.min[as], doos: d, opp: 0, stukken: [d], grof: true }; }));
// van het gepakte onderdeel per richting het buitenste vlak dat ertoe doet (niet de punt van een antenne, niet de printplaat binnenin)
function buitenVlakken(d) {
  const alle = vlakkenVan(d), grof = doosVlakken(d.doos);
  return grof.map(g => { const l = alle.filter(v => v.as === g.as && v.kant === g.kant), top = Math.max(0, ...l.map(v => v.opp)); return l.filter(v => v.opp >= top * 0.25).sort((p, q) => (q.w - p.w) * g.kant)[0] || g; });
}
function magneetDoelen(zonder) {
  const uit = [{ as: 'y', kant: 1, w: 0, doos: new THREE.Box3(V(-1e4, 0, -1e4), V(1e4, 0, 1e4)), stukken: [new THREE.Box3(V(-1e4, 0, -1e4), V(1e4, 0, 1e4))], blad: true }];
  for (const d of onderdelen.values()) if (d !== zonder && d.g.visible) {
    const echt = vlakkenVan(d, new THREE.Matrix4().compose(d.g.position, d.g.quaternion, EEN));
    uit.push(...echt, ...doosVlakken(vakVan(d)).filter(g => !echt.some(v => v.as === g.as && v.kant === g.kant && Math.abs(v.w - g.w) < 2)));   // rond of schuin: de omhullende
  }
  for (const v of S.vormen) {
    if (v.type === 'doos') uit.push(...doosVlakken(new THREE.Box3().setFromCenterAndSize(V(...v.c), V(...v.s))));
    else if (v.type === 'cilinder') { const as = v.as || 'y', h = V(v.r, v.r, v.r), c = V(...v.c); h[as] = v.h / 2; c[as] += v.h / 2; uit.push(...doosVlakken(new THREE.Box3(c.clone().sub(h), c.clone().add(h)))); }
  }
  return uit;
}
// stand q en midden m volgens de hand -> de vastgeklikte stand, of null als er niets dichtbij is
function klikVast(a, q, m) {
  let recht = null, hoek = 0.38;                   // tot ongeveer 20 graden scheef
  for (const s of STANDEN) { const h = s.angleTo(q); if (h < hoek) { hoek = h; recht = s; } }
  if (!recht) return null;
  const bereik = 18 / vergroting, midden = a.d.doos.getCenter(V()), mm = m.clone(), klaar = new Set(); let tegen = null;
  const eigen = a.vlakken.map(v => { const n = V(); n[v.as] = v.kant; n.applyQuaternion(recht); const as = VLAKKE.find(k => Math.abs(n[k]) > 0.9); return { as, kant: Math.sign(n[as]), doos: v.doos.clone().translate(midden.clone().negate()).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(recht)) }; });
  const raakt = (s, e, as) => VLAKKE.every(k => k === as || Math.min(s.max[k], e.doos.max[k] + mm[k]) - Math.max(s.min[k], e.doos.min[k] + mm[k]) > 3);
  for (let ronde = 0; ronde < 3; ronde++) {
    let best = null;
    for (const e of eigen) if (!klaar.has(e.as)) for (const v of a.doelen) {
      if (v.as !== e.as || v.kant !== -e.kant) continue;
      const gat = v.w - (e.doos.min[e.as] + e.doos.max[e.as]) / 2 - mm[e.as]; if (Math.abs(gat) > bereik || (best && Math.abs(gat) >= Math.abs(best.gat))) continue;
      if (v.stukken.some(s => raakt(s, e, e.as))) best = { gat, e, v };
    }
    if (!best) break;
    mm[best.e.as] += best.gat; klaar.add(best.e.as); tegen ||= best;
  }
  if (!tegen) return null;
  if (!tegen.v.blad) for (const k of VLAKKE) if (!klaar.has(k)) {   // bijna gelijk met een rand van dat vlak: gelijk leggen
    const r = ['min', 'max'].map(z => tegen.v.doos[z][k] - tegen.e.doos[z][k] - mm[k]).sort((p, z) => Math.abs(p) - Math.abs(z))[0]; if (Math.abs(r) < 5 / vergroting) mm[k] += r;
  }
  return { q: recht, m: mm, blad: tegen.v.blad };
}

// ---------- foto van wat je ziet ----------
// De camerabeelden van de Quest zijn niet toegankelijk voor een webpagina: op de foto staat je tekening vanuit jouw kijkpunt, niet de kamer.
let fotoGevraagd = false;
const FB = 1024, FH = 768;
function maakFoto() {
  const vraag = fotoGevraagd, klaar = vraag && vraag.klaar; fotoGevraagd = false; // met klaar: alleen voor een gesproken bericht
  if (!klaar && S.fotos.length >= 8) return status('Er zijn al 8 foto\'s. Verstuur eerst of wis alles.');
  const kop = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  const oog = new THREE.PerspectiveCamera(70, FB / FH, 0.02, 30);
  kop.matrixWorld.decompose(oog.position, oog.quaternion, oog.scale); oog.scale.set(1, 1, 1); oog.updateMatrixWorld();
  const doel = new THREE.WebGLRenderTarget(FB, FH, { samples: 4 }), pixels = new Uint8Array(FB * FH * 4);
  const xr = renderer.xr.enabled, vorig = renderer.getRenderTarget(), paneelAan = paneel.visible;
  renderer.xr.enabled = false; paneel.visible = false;
  renderer.setRenderTarget(doel); renderer.render(M.scene, oog); renderer.readRenderTargetPixels(doel, 0, 0, FB, FH, pixels);
  renderer.setRenderTarget(vorig); renderer.xr.enabled = xr; paneel.visible = paneelAan; doel.dispose();
  const c = document.createElement('canvas'); c.width = FB; c.height = FH; const g = c.getContext('2d'), beeld = g.createImageData(FB, FH);
  const gamma = Array.from({ length: 256 }, (_, i) => { const l = i / 255; return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); });
  for (let y = 0; y < FH; y++) for (let x = 0; x < FB; x++) { const i = ((FH - 1 - y) * FB + x) * 4, j = (y * FB + x) * 4; for (let k = 0; k < 3; k++) beeld.data[j + k] = gamma[pixels[i + k]]; beeld.data[j + 3] = 255; }
  g.putImageData(beeld, 0, 0);
  if (klaar) return klaar(c.toDataURL('image/jpeg', 0.7));
  S.fotos.push({ nr: S.fotos.length + 1, t: Date.now(), data: c.toDataURL('image/jpeg', 0.8) }); bewaar(); status('Foto ' + S.fotos.length + ' gemaakt.');
}

// ---------- kiezen ----------
function afstandTot(v, p) {
  if (v.type === 'doos') { const d = [0, 1, 2].map(i => Math.abs(p.getComponent(i) - v.c[i]) - v.s[i] / 2); const buiten = Math.hypot(...d.map(x => Math.max(x, 0))); return buiten > 0 ? buiten : -Math.max(...d) * 0.3 + Math.min(...v.s.map(x => x || 1)) * 0.01; }
  if (v.type === 'cilinder') { const as = AS[v.as], rel = p.clone().sub(V(...v.c)), h = rel.dot(as), r = rel.addScaledVector(as, -h).length(); return Math.hypot(Math.max(r - v.r, 0), Math.max(-h, h - v.h, 0)); }
  if (v.type === 'lijn' || v.type === 'maat') { const l = new THREE.Line3(V(...v.a), V(...v.b)); return l.closestPointToPoint(p, true, V()).distanceTo(p); }
  if (v.type === 'pen') return Math.min(...v.punten.map(q => V(...q).distanceTo(p)));
  return V(...v.p).distanceTo(p);
}
function dichtstbij(p, max = 15) {
  let best = null, bd = max, maat = 1e12;
  for (const v of S.vormen) { const d = Math.max(0, afstandTot(v, p)); const vol = v.type === 'doos' ? v.s[0] * v.s[1] * v.s[2] : v.type === 'cilinder' ? v.r * v.r * v.h * 3 : 0; if (d < bd - 0.01 || (d <= bd + 0.01 && vol < maat)) { best = v; bd = d; maat = vol; } }
  return best;
}
function verschuif(v, d) {
  const plus = p => [p[0] + d.x, p[1] + d.y, p[2] + d.z].map(n => Math.round(n * 10) / 10);
  if (v.c) v.c = plus(v.c); if (v.a) { v.a = plus(v.a); v.b = plus(v.b); } if (v.p) v.p = plus(v.p); if (v.punten) v.punten = v.punten.map(plus);
}
const huidig = () => S.vormen.find(v => v.id === gekozen);

// ---------- acties ----------
function verwijder() { if (tool === 'deel') { const d = gekozenDeel; if (!d) return status('Pak eerst een onderdeel.'); d.g.visible = false; kiesDeel(null); return status('Onderdeel weggehaald. "Alles terug" zet het weer neer.'); }
  if (!huidig()) return status('Kies eerst iets.'); onthoud(); delete S.audio[gekozen]; S.vormen = S.vormen.filter(v => v.id !== gekozen); gekozen = null; bewaar(); teken(); }
function herstel() { const s = ongedaan.pop(); if (!s) return status('Niets om ongedaan te maken.'); S.vormen = JSON.parse(s); if (!huidig()) gekozen = null; bewaar(); teken(); }
function dupliceer() { const v = huidig(); if (!v || v.type === 'notitie') return status('Kies eerst een vorm.'); onthoud(); const k = nieuw(JSON.parse(JSON.stringify(v))); k.rol = v.rol; verschuif(k, V(20, 0, 20)); S.vormen.push(k); gekozen = k.id; bewaar(); teken(); }
function wisAlles() { if (!S.vormen.length && !S.fotos.length) return; onthoud(); S.fotos = []; S.vormen = []; gekozen = null; bewaar(); teken(); status('Gewist. "Ongedaan" haalt het terug.'); }
function zetRol() { const ks = Object.keys(ROLLEN); const v = huidig(); if (v && tool === 'kies') { onthoud(); v.rol = ks[(ks.indexOf(v.rol) + 1) % 3]; bewaar(); } else rol = ks[(ks.indexOf(rol) + 1) % 3]; teken(); }
function draaiAs() {   // wat geselecteerd is: een onderdeel 45 graden, een vorm een kwartslag (cilinder: andere as)
  if (tool === 'deel') { const d = gekozenDeel; if (!d) return status('Pak eerst een onderdeel.'); zetStand(d, new THREE.Quaternion().setFromAxisAngle(AS.y, Math.PI / 4).multiply(d.g.quaternion), middenNu(d)); kiesDeel(d); return status('Onderdeel 45° gedraaid.'); }
  const v = huidig(); if (!v || v.type === 'notitie') return status('Kies eerst iets (Kies / verplaats of Pak onderdeel).'); onthoud();
  if (v.type === 'cilinder') v.as = { y: 'x', x: 'z', z: 'y' }[v.as];
  else if (v.type === 'doos') v.s = [v.s[2], v.s[1], v.s[0]];
  else { const p = v.type === 'pen' ? v.punten : [v.a, v.b], m = p.reduce((t, q) => t.add(V(...q)), V()).divideScalar(p.length), uit = p.map(q => arr(V(...q).sub(m).applyAxisAngle(AS.y, Math.PI / 2).add(m))); if (v.type === 'pen') v.punten = uit; else [v.a, v.b] = uit; }
  bewaar(); teken();
}
function pasMaat(richting) {
  const v = huidig(); if (!v) return; const m = maten(v); if (!m.length) return;
  const k = m[maatIndex % m.length]; onthoud(); zetMaat(v, k, maatWaarde(v, k) + richting * stap); bewaar(); teken();
}
function volgendeMaat(r) { const v = huidig(); if (!v) return; const n = maten(v).length; if (n) { maatIndex = (maatIndex + r + n) % n; tekenPaneel(); } }

let herhaling = null;
function herhaal() {
  if (!S.vormen.length) return status('Er is nog niets getekend.');
  gekozen = null; const volgorde = S.vormen.slice().sort((a, b) => a.t - b.t);
  herhaling = { volgorde, i: 0, wacht: 0 }; zichtbaarTot = -1; teken(); status('Herhaling…');
}
function werkHerhalingBij(dt) {
  if (!herhaling) return;
  herhaling.wacht -= dt; if (herhaling.wacht > 0) return;
  const v = herhaling.volgorde[herhaling.i++];
  if (!v) { herhaling = null; zichtbaarTot = Infinity; teken(); status('Herhaling klaar.'); return; }
  zichtbaarTot = v.t; teken(); herhaling.wacht = 1.1;
  if (v.type === 'notitie') { speel(v.id); herhaling.wacht = v.duur + 0.5; }
}

let bezig = false;
async function verstuur() {
  if (bezig) return; if (!S.vormen.length && !S.fotos.length) return status('Er is nog niets om te versturen.');
  bezig = true; status('Versturen…');
  try {
    const r = await fetch('api/schets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ schets: schetsData(), audio: S.audio, fotos: S.fotos }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.fout || 'fout ' + r.status);
    status('Verstuurd naar Claude als ' + j.naam + '.');
  } catch (e) { status('Versturen mislukt: ' + e.message + '. Je schets blijft bewaard.'); }
  bezig = false;
}

// ---------- paneel op de linkerhand ----------
const paneel = new THREE.Group(); scene.add(paneel);
paneel.position.set(-0.36, 1.2, -0.42); paneel.rotation.set(-0.35, 0.6, 0);
const knoppen = [];
const bovenop = (m, laag) => { m.material.depthTest = false; m.renderOrder = laag; };   // je bediening zakt niet weg achter een ontwerp (zelfde lagen als het handmenu in praat.js)
function knop(x, y, w, tekstFn, actie, actiefFn, ouder = paneel) {
  const m = canvasVlak(w, 0.034, Math.round(w * 2000), 68); m.position.set(x, y, 0.002); ouder.add(m); if (ouder === paneel) bovenop(m, 39);
  const k = { m, actie, teken: hot => { const { c, g, t } = m.userData; g.clearRect(0, 0, c.width, 68); box(g, 2, 2, c.width - 4, 64, 16, actiefFn?.() ? '#1d4ed8' : hot ? '#334e80' : '#16233d', '#5b7fc0'); g.fillStyle = '#fff'; g.font = '600 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tekstFn(), c.width / 2, 35, c.width - 16); t.needsUpdate = true; }, hot: false };
  knoppen.push(k); return k;
}
const achter = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.41), new THREE.MeshBasicMaterial({ color: '#0b1220', transparent: true, opacity: 0.86, depthWrite: false })); achter.position.y = 0.005; bovenop(achter, 38); paneel.add(achter);
// drie tabbladen; wat je altijd nodig hebt (ongedaan, beeld, foto, versturen) staat vast onderaan
const TABS = [['teken', 'Tekenen'], ['pasaan', 'Aanpassen'], ['ontwerp', 'Ontwerp']];
let tab = localStorage.getItem('vr-schets-tab'); if (!TABS.some(([id]) => id === tab)) tab = 'teken';
const tabKnoppen = [];
function zetTab(id) { tab = id; localStorage.setItem('vr-schets-tab', id); toonTab(); tekenPaneel(); }
function toonTab() { for (const { k, bij, als } of tabKnoppen) k.m.visible = bij === tab && (!als || als()); }
const opTab = (bij, k, als) => { tabKnoppen.push({ k, bij, als }); return k; };
const RIJ = [0.128, 0.09, 0.052, 0.014], K3 = [-0.11, 0, 0.11], K2 = [-0.082, 0.082];
TABS.forEach(([id, naam], i) => knop(K3[i], 0.18, 0.105, () => naam, () => zetTab(id), () => tab === id));
TOOLS.filter(([id]) => id !== 'kies').forEach(([id, naam], i) => opTab('teken', knop(K3[i % 3], RIJ[Math.floor(i / 3)], 0.105, () => naam, () => { tool = id; gekozen = null; teken(); }, () => tool === id)));
opTab('teken', knop(K2[0], RIJ[2], 0.16, () => raster3d ? '3D-raster aan' : '3D-raster uit', zetRaster3d, () => raster3d)); opTab('teken', knop(K2[1], RIJ[2], 0.16, () => 'Raster ' + stap + ' mm ▸', zetStap));
opTab('teken', knop(0, RIJ[3], 0.325, () => 'Teken als: ' + ROLLEN[rol].naam, zetRol));
opTab('pasaan', knop(0, RIJ[0], 0.325, () => 'Kies / verplaats', () => { tool = 'kies'; teken(); }, () => tool === 'kies'));
opTab('pasaan', knop(K3[0], RIJ[1], 0.105, () => 'maat ▸', () => volgendeMaat(1))); opTab('pasaan', knop(K3[1], RIJ[1], 0.105, () => '−' + stap, () => pasMaat(-1))); opTab('pasaan', knop(K3[2], RIJ[1], 0.105, () => '+' + stap, () => pasMaat(1)));
opTab('pasaan', knop(K3[0], RIJ[2], 0.105, () => 'Kopieer', dupliceer)); opTab('pasaan', knop(K3[1], RIJ[2], 0.105, () => 'Draai', draaiAs)); opTab('pasaan', knop(K3[2], RIJ[2], 0.105, () => 'Verwijder', verwijder));
opTab('pasaan', knop(K3[0], RIJ[3], 0.105, () => 'Raster ' + stap, zetStap)); opTab('pasaan', knop(K3[1], RIJ[3], 0.105, () => 'Herhaal', herhaal)); opTab('pasaan', knop(K3[2], RIJ[3], 0.105, () => 'Alles wissen', wisAlles));
opTab('ontwerp', knop(K2[0], RIJ[0], 0.16, () => 'Kies ontwerp ▸', () => zetMenu(!menu.visible), () => menu.visible));
opTab('ontwerp', knop(K2[1], RIJ[0], 0.16, () => ontwerpLaag.visible && ontwerpLaag.children.length ? 'Ontwerp verbergen' : 'Ontwerp tonen', ontwerpAanUit));
opTab('ontwerp', knop(0, RIJ[1], 0.325, () => 'Pak onderdeel', () => { tool = tool === 'deel' ? 'doos' : 'deel'; gekozen = null; kiesDeel(null); teken(); status(tool === 'deel' ? 'Wijs een onderdeel aan en houd de trekker vast om het te verplaatsen.' : 'Weer tekenen.'); }, () => tool === 'deel'));
opTab('ontwerp', knop(K3[0], RIJ[2], 0.105, () => uitElkaar ? 'In elkaar' : 'Uit elkaar', () => { zetUitElkaar(); tekenPaneel(); }));
opTab('ontwerp', knop(K3[1], RIJ[2], 0.105, () => 'Alles terug', () => { allesTerug(); tekenPaneel(); }));
opTab('ontwerp', knop(K3[2], RIJ[2], 0.105, () => 'Magneet', () => { magneet = !magneet; localStorage.setItem('vr-magneet', magneet ? 'aan' : 'uit'); status(magneet ? 'Magneet aan: onderdelen klikken vlak tegen vlak.' : 'Magneet uit: vrij verplaatsen.'); }, () => magneet));
opTab('ontwerp', knop(0, RIJ[3], 0.325, () => beweegAan ? '⏸ Beweging stoppen' : '▶ Beweging afspelen', () => { beweegAan = !beweegAan; tekenPaneel(); }), () => animaties.length > 0);   // alleen als het ontwerp beweegt
const info = canvasVlak(0.324, 0.09, 648, 180); info.position.set(0, -0.054, 0.002); bovenop(info, 39); paneel.add(info);
knop(K3[0], -0.122, 0.105, () => 'Ongedaan', herstel); knop(K3[1], -0.122, 0.105, () => beeldTekst(), () => volgendBeeld()); knop(K3[2], -0.122, 0.105, () => 'Foto (' + S.fotos.length + ')', () => { fotoGevraagd = true; });
knop(0, -0.162, 0.325, () => 'VERSTUUR NAAR CLAUDE ➤', verstuur);
let melding = 'Houd de trekker vast en sleep om te tekenen.';
function status(t) { melding = t; tekenPaneel(); const s = $('status'); if (s) s.textContent = t; }
function tekenPaneel() {
  if (!info) return;
  const { g, t } = info.userData; g.clearRect(0, 0, 648, 180); box(g, 2, 2, 644, 176, 18, '#060b16', '#31456b'); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const v = huidig();
  if (v) {
    g.fillStyle = ROLLEN[v.rol].kleur; g.font = '700 30px system-ui, sans-serif'; g.fillText((v.type === 'notitie' ? 'Spraaknotitie' : v.type) + ' · ' + ROLLEN[v.rol].naam, 18, 40);
    let x = 18; maten(v).forEach((m, i) => { const aan = i === maatIndex % maten(v).length; g.font = (aan ? '800 ' : '') + '30px system-ui, sans-serif'; g.fillStyle = aan ? '#fde047' : '#cbd5e1'; const s = m[0] + ' ' + Math.round(maatWaarde(v, m)); g.fillText(s, x, 84); x += g.measureText(s).width + 26; });
  } else { g.fillStyle = '#cbd5e1'; g.font = '30px system-ui, sans-serif'; g.fillText(S.vormen.length + ' onderdelen · raster ' + stap + ' mm', 18, 40); }
  g.fillStyle = '#93c5fd'; g.font = '26px system-ui, sans-serif';
  const w = melding.split(' '); let r = '', y = v ? 122 : 80;
  for (const x of w) { if (r && g.measureText(r + ' ' + x).width > 610) { g.fillText(r, 18, y); y += 32; r = x; } else r = r ? r + ' ' + x : x; }
  g.fillText(r, 18, y); t.needsUpdate = true;
  toonTab();
  for (const k of knoppen) k.teken(k.hot);
}

// ---------- menu "Ontwerpen": project kiezen, dan een ontwerp ----------
const menu = new THREE.Group(); menu.position.set(0.52, 0.24, 0.02); menu.rotation.y = -0.65; menu.visible = false; blad.add(menu);   // rechts naast het werkblad, niet achter het model
const menuAchter = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.38), new THREE.MeshBasicMaterial({ color: '#0b1220', transparent: true, opacity: 0.94, depthWrite: false })); menuAchter.renderOrder = -1; menu.add(menuAchter);
const menuKop = canvasVlak(0.44, 0.036, 880, 72); menuKop.position.set(0, 0.163, 0.002); menu.add(menuKop);
let index = null, menuProject = null, menuBlad = 0;
const PER_BLAD = 12, menuKnoppen = [];
const rijen = () => menuProject ? menuProject.items : [{ id: null, titel: '★ Laatste van Claude' }, ...(index || [])];
for (let i = 0; i < PER_BLAD; i++) menuKnoppen.push(knop(i % 2 ? 0.112 : -0.112, 0.12 - Math.floor(i / 2) * 0.04, 0.214, () => { const r = rijen()[menuBlad * PER_BLAD + i]; return !r ? '' : r.items ? r.naam + ' (' + r.items.length + ') ▸' : (r.soort === 'print' ? '🖨 ' : '') + r.titel; }, () => kiesRij(menuBlad * PER_BLAD + i), null, menu));
knop(-0.15, -0.155, 0.13, () => menuProject ? '◂ Projecten' : 'Sluit', () => { if (menuProject) { menuProject = null; menuBlad = 0; tekenMenu(); } else zetMenu(false); }, null, menu);
knop(0, -0.155, 0.13, () => '◂ vorige', () => blader(-1), null, menu);
knop(0.15, -0.155, 0.13, () => 'volgende ▸', () => blader(1), null, menu);
// klein draaiend model naast elke regel (bij een project: het eerste ontwerp)
const modellen = new Map(), minis = [];
function miniModel(o) {
  const g = new THREE.Group(), mat = k => new THREE.MeshStandardMaterial({ color: k || '#2dd4bf', side: THREE.DoubleSide, flatShading: true, fog: false });
  for (const d of o.delen || []) {
    const q = new Int16Array(Uint8Array.from(atob(d.pos), c => c.charCodeAt(0)).buffer), p = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) p[i] = q[i] * o.stap;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, mat(d.kleur)));
  }
  if (o.stl) g.add(new THREE.Mesh(stlGeometrie(o.stl), mat()));
  for (const x of o.vormen || []) {
    if (x.type !== 'doos' && x.type !== 'cilinder') continue;
    const m = new THREE.Mesh(x.type === 'doos' ? new THREE.BoxGeometry(...x.s.map(n => n || 0.4)) : new THREE.CylinderGeometry(x.r, x.r, x.h, 24), mat());
    m.position.set(...x.c); if (x.type === 'cilinder') { const as = AS[x.as || 'y']; m.position.addScaledVector(as, x.h / 2); m.quaternion.setFromUnitVectors(AS.y, as); }
    g.add(m);
  }
  if (!g.children.length) return null;
  const doos = new THREE.Box3().setFromObject(g), midden = doos.getCenter(V()), maat = doos.getSize(V()).length() || 1;
  for (const m of g.children) m.position.sub(midden);
  const draai = new THREE.Group(), kantel = new THREE.Group(); draai.add(g); kantel.add(draai); kantel.rotation.x = 0.45; kantel.scale.setScalar(0.042 / maat);
  return kantel;
}
function haalModel(id) {
  if (!modellen.has(id)) modellen.set(id, vraagOntwerp(id).then(miniModel).catch(() => { modellen.delete(id); return null; }));
  return modellen.get(id);
}
function zetMinis() {
  for (const m of minis.splice(0)) m.parent?.remove(m);
  menuKnoppen.forEach((k, i) => {
    const r = rijen()[menuBlad * PER_BLAD + i], id = r?.items ? r.items[0]?.id : r?.id; k.id = id;
    if (!id) return;
    haalModel(id).then(model => {
      if (!model || k.id !== id) return;
      const m = model.clone(); m.userData = { draai: m.children[0] };
      m.position.set(i % 2 ? 0.245 : -0.245, k.m.position.y, 0.025); menu.add(m); minis.push(m);
    });
  });
}
function blader(r) { const n = Math.max(1, Math.ceil(rijen().length / PER_BLAD)); menuBlad = (menuBlad + r + n) % n; tekenMenu(); }
function tekenMenu() {
  const { g, t } = menuKop.userData; g.clearRect(0, 0, 880, 72); g.fillStyle = '#5eead4'; g.font = '700 40px system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
  const n = Math.max(1, Math.ceil(rijen().length / PER_BLAD));
  g.fillText((menuProject ? menuProject.naam : 'Ontwerpen') + (n > 1 ? '  ·  ' + (menuBlad + 1) + '/' + n : '') + (index ? '' : '  ·  laden…'), 12, 38, 850); t.needsUpdate = true;
  menuKnoppen.forEach((k, i) => { k.m.visible = !!rijen()[menuBlad * PER_BLAD + i]; k.teken(k.hot); });
  zetMinis();
}
function kiesRij(i) {
  const r = rijen()[i]; if (!r) return;
  if (r.items) { menuProject = r; menuBlad = 0; return tekenMenu(); }
  zetMenu(false); haalOntwerp(false, r.id || undefined);
}
async function laadIndex() {
  if (index) return;
  try { index = await vraagOntwerp('index'); tekenMenu(); } catch (e) { status('Lijst niet geladen: ' + e.message); }
}
function zetMenu(open) { menu.visible = open; if (vragenBord) vragenBord.visible = !open && ontwerpLaag.visible; if (open) { tekenMenu(); laadIndex(); } }
// ---------- invoer ----------
const ray = new THREE.Raycaster(), tm = new THREE.Matrix4();
let actie = null; // wat de rechterhand nu doet
const voorbeeld = new THREE.Group(); tekening.add(voorbeeld);
const naarTekening = p => tekening.worldToLocal(p.clone());
const handen = {}, hulp = [];
const hand = M.test.controllers.map(c => {
  const punt = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const lijf = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.06, 12), new THREE.MeshStandardMaterial({ color: '#cbd5e1' })); lijf.rotation.x = -Math.PI / 2; lijf.position.z = 0.034;
  hulp.push([c, punt, lijf]);
  const h = { c, punt, straal: c.userData.straal, bron: null, kant: null, knop: {}, as: [0, 0] };
  c.addEventListener('squeezestart', () => { if (aanwezig) knijp(h, true); });
  c.addEventListener('squeezeend', () => { if (aanwezig) knijp(h, false); });
  return h;
});
function werkHandenLijst() {
  delete handen.links; delete handen.rechts;
  for (const h of hand) { h.bron = h.c.userData.bron; if (!h.bron) continue; h.kant = h.bron.handedness === 'left' ? 'links' : 'rechts'; handen[h.kant] = h; }
}
function paneelKnop(h) {
  h.c.updateMatrixWorld(); tm.extractRotation(h.c.matrixWorld); ray.ray.origin.setFromMatrixPosition(h.c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(tm);
  const zichtbaar = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const t = ray.intersectObjects([...knoppen.map(k => k.m), achter, menuAchter].filter(zichtbaar), false)[0];
  return t ? { k: knoppen.find(k => k.m === t.object) || null, afstand: t.distance } : null;
}
const penPunt = h => naarTekening(h.c.getWorldPosition(V()));
function trekker(h, aan) {
  if (h.kant === 'links') { M.praat?.[aan ? 'start' : 'stop'](h.c); return; }   // praten
  if (aan) {
    if (herhaling) { herhaling = null; zichtbaarTot = Infinity; teken(); return; }
    const p = paneelKnop(h); if (p) { if (p.k) { p.k.actie(); puls(h, 0.3, 30); } return; }
    const q = penPunt(h);
    if (tool === 'deel') { const d = deelBij(h, q); kiesDeel(d); if (d) { actie = { soort: 'onderdeel', h, d, vanaf: q, midden: middenNu(d), stand: d.g.quaternion.clone(), pols: h.c.getWorldQuaternion(new THREE.Quaternion()), vlakken: buitenVlakken(d), doelen: magneetDoelen(d) }; status('Onderdeel ' + maatVan(d) + '. Sleep het weg, of druk op Verwijder.'); puls(h, 0.4, 40); } return; }
    if (tool === 'kies') {
      const v = dichtstbij(q, 25 / vergroting + 5); gekozen = v ? v.id : null; maatIndex = 0; teken();
      if (v) { onthoud(); actie = { soort: 'sleep', h, v, vanaf: q, oud: JSON.stringify(v) }; if (v.type === 'notitie') speel(v.id); puls(h, 0.4, 40); }
    } else if (tool === 'notitie') { const r = neemOp(q); if (r) actie = { soort: 'spraak', h, r }; }
    else if (tool === 'pen') { actie = { soort: 'pen', h, punten: [arr(q)], t: Date.now() }; }
    else actie = { soort: 'vorm', h, a: klik(q) };
  } else if (actie && actie.h === h) {
    const a = actie; actie = null; leegmaken(voorbeeld);
    if (a.soort === 'onderdeel') { kader.material.color.set('#fde047'); if (a.vast) status(a.vast.blad ? 'Staat op het werkblad.' : 'Vastgeklikt, vlak tegen vlak.'); return; }
    if (a.soort === 'spraak') { a.r.state !== 'inactive' && a.r.stop(); return; }
    if (a.soort === 'sleep') { if (JSON.stringify(a.v) === a.oud) ongedaan.pop(); bewaar(); return; }
    if (a.soort === 'pen') { if (a.punten.length < 3) return; onthoud(); const v = nieuw({ type: 'pen', punten: a.punten }); v.t = a.t; S.vormen.push(v); gekozen = null; }
    else { const v = uitSleep(a.a, klik(penPunt(h))); if (!groot(v)) return status('Te klein: houd de trekker vast en beweeg verder.'); onthoud(); const n = nieuw(v); S.vormen.push(n); gekozen = n.type === 'maat' ? null : n.id; maatIndex = 0; status(omschrijving(n) + ' · stel bij met de rechter joystick.'); }
    puls(h, 0.4, 40); bewaar(); teken();
  }
}
// zoomen: alles op het werkblad groter of kleiner, rond een punt in de ruimte
let zoomt = null, labelsVerouderd = 0;
function zoom(f, rond) {
  const nieuw = Math.max(0.25, Math.min(12, vergroting * f)), r = nieuw / vergroting; if (Math.abs(r - 1) < 1e-4) return;
  vergroting = nieuw; blad.updateMatrixWorld();
  const m = blad.worldToLocal(rond.clone()); tekening.position.sub(m).multiplyScalar(r).add(m); tekening.scale.setScalar(0.001 * vergroting);
  labelsVerouderd = 0.25;
}
const beeldTekst = () => 'Beeld ' + (Math.round(vergroting * 10) / 10) + '×';
function volgendBeeld() {
  const n = vergroting < 1.5 ? 2 : vergroting < 3 ? 4 : vergroting < 6 ? 8 : 1;
  if (n === 1) { vergroting = 1; tekening.position.set(0, 0, 0); tekening.scale.setScalar(0.001); } else zoom(n / vergroting, blad.position.clone().add(V(0, 0.05, 0)));
  teken(); kiesDeel(gekozenDeel);
}
// knijpen: het hele werkblad vastpakken en neerzetten waar je wilt; met twee handen uit elkaar trekken = zoomen
function knijp(h, aan) {
  if (!aan) { h.knijpt = false; h.pak = null; if (zoomt) { zoomt = null; for (const x of Object.values(handen)) x.pak = null; } return; }
  h.knijpt = true;
  const ander = Object.values(handen).find(x => x !== h && x.knijpt);
  if (ander) { h.pak = ander.pak = null; zoomt = { a: h, b: ander, d: h.c.getWorldPosition(V()).distanceTo(ander.c.getWorldPosition(V())) }; return; }
  const p = h.c.getWorldPosition(V()), q = h.c.getWorldQuaternion(new THREE.Quaternion());
  h.pak = { off: blad.position.clone().sub(p), hoek: new THREE.Euler().setFromQuaternion(q, 'YXZ').y, p, draai: blad.rotation.y };
}
function puls(h, s, ms) { h.bron?.gamepad?.hapticActuators?.[0]?.pulse(s, ms)?.catch?.(() => {}); }

function werkHandenBij(dt = 0.016) {
  werkHandenLijst();
  // het paneel zit vast aan je linkercontroller, haaks op de richting waarin die wijst (stand: web/live/_handstand.js)
  const l = handen.links;
  if (l) { l.c.updateMatrixWorld(); const s = window.HANDSTAND || { helling: 0, hoogte: 0.04, diep: -0.05 }; paneel.quaternion.setFromAxisAngle(AS.x, s.helling); paneel.position.set(0.15, s.hoogte, s.diep).add(V(0, 0.2, 0).applyQuaternion(paneel.quaternion)); l.c.localToWorld(paneel.position); paneel.quaternion.premultiply(l.c.getWorldQuaternion(new THREE.Quaternion())); l.straal.visible = false; }
  let hot = null;
  for (const h of Object.values(handen)) {
    if (h.pak) {
      const p = h.c.getWorldPosition(V()), hoek = new THREE.Euler().setFromQuaternion(h.c.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y - h.pak.hoek;
      const rel = h.pak.off.clone().add(h.pak.p).sub(h.pak.p).applyAxisAngle(AS.y, hoek);
      blad.position.copy(p).add(rel); blad.rotation.y = h.pak.draai + hoek;
    }
    const pk = paneelKnop(h);
    if (h.kant === 'rechts' || !l) { h.straal.visible = !!pk; if (pk) h.straal.scale.z = pk.afstand; if (pk?.k) hot = pk.k; }
    const pad = h.bron?.gamepad; if (!pad) continue;
    if (h.kant === 'rechts') {
      const x = pad.axes[2] || 0, y = pad.axes[3] || 0, ax = [Math.abs(x) > 0.7 ? Math.sign(x) : 0, Math.abs(y) > 0.7 ? Math.sign(y) : 0];
      if (ax[1] && !h.as[1]) pasMaat(-ax[1]); if (ax[0] && !h.as[0]) volgendeMaat(ax[0]); h.as = ax;
    } else {
      const y = pad.axes[3] || 0; // linker joystick: in- en uitzoomen
      if (Math.abs(y) > 0.3) { zoom(Math.exp(-y * dt * 1.2), blad.position.clone().add(V(0, 0.05, 0))); h.zoomde = true; tekenPaneel(); } else h.zoomde = false;
    }
    const b = !!pad.buttons[5]?.pressed;
    if (b && !h.knop.b) { if (h.kant === 'rechts') herstel(); else zetRol(); }
    h.knop = { b };
  }
  if (zoomt) {
    const a = zoomt.a.c.getWorldPosition(V()), b = zoomt.b.c.getWorldPosition(V()), d = a.distanceTo(b);
    if (zoomt.d > 0.02 && d > 0.02) { zoom(d / zoomt.d, a.add(b).multiplyScalar(0.5)); zoomt.d = d; tekenPaneel(); }
  }
  { const h = actie?.h || handen.rechts; werkRasterBij(h, h && !actie && paneelKnop(h)); }
  for (const k of knoppen) { const nu = k === hot; if (k.hot !== nu) { k.hot = nu; k.teken(nu); } }
  if (actie) {
    const q = penPunt(actie.h);
    if (actie.soort === 'pen') { const laatste = V(...actie.punten[actie.punten.length - 1]); if (laatste.distanceTo(q) > 3 / vergroting) { actie.punten.push(arr(q)); leegmaken(voorbeeld); voorbeeld.add(maakObject({ type: 'pen', rol, punten: actie.punten })); } }
    else if (actie.soort === 'vorm') { const v = uitSleep(actie.a, klik(q)); const sleutel = JSON.stringify(v); if (sleutel !== actie.laatst) { actie.laatst = sleutel; leegmaken(voorbeeld); v.rol = rol; voorbeeld.add(maakObject(v, true)); } }
    else if (actie.soort === 'onderdeel') { const blad_ = tekening.getWorldQuaternion(new THREE.Quaternion()), draai = actie.h.c.getWorldQuaternion(new THREE.Quaternion()).multiply(actie.pols.clone().invert());
      const vrij = blad_.clone().invert().multiply(draai).multiply(blad_).multiply(actie.stand), m = actie.midden.clone().add(q).sub(actie.vanaf), was = !!actie.vast;
      actie.vast = magneet ? klikVast(actie, vrij, m) : null; zetStand(actie.d, actie.vast?.q || vrij, actie.vast?.m || m);
      if (!!actie.vast !== was) { kader.material.color.set(actie.vast ? '#4ade80' : '#fde047'); if (actie.vast) puls(actie.h, 0.7, 40); }   // groen = vast
      toonKader(actie.d); if (deelKaartje) deelKaartje.visible = false; }
    else if (actie.soort === 'sleep') {
      const d = q.clone().sub(actie.vanaf); d.set(Math.round(d.x / stap) * stap, Math.round(d.y / stap) * stap, Math.round(d.z / stap) * stap);
      const v = JSON.parse(actie.oud); verschuif(v, d); const sleutel = JSON.stringify(v); if (sleutel !== actie.laatst) { actie.laatst = sleutel; Object.assign(actie.v, v); teken(); }
    }
  }
}

// ---------- foto's van de telefoon (web/foto.html): links achter het werkblad ----------
const fotoBord = new THREE.Group(); fotoBord.position.set(-0.4, 0.52, -0.22); fotoBord.rotation.y = 0.45; fotoBord.visible = false; blad.add(fotoBord);
const fotoVlak = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, side: THREE.DoubleSide })); fotoBord.add(fotoVlak);
let fotos = [], fotoNr = 0, fotoNaam = '', fotoVersie = null, fotoKlok = 9, fotoBezig = false;
function toonFoto() {
  const f = fotos[fotoNr]; if (!f) { fotoBord.visible = false; return; }
  fotoVlak.userData.wat = f.tag;       // zo heet hij als je ernaar wijst en praat
  if (f.beeld === fotoNaam) return;
  fotoNaam = f.beeld;
  new THREE.TextureLoader().load('api/studio/bestand/' + f.beeld, t => {
    if (fotoNaam !== f.beeld) return t.dispose();
    t.colorSpace = THREE.SRGBColorSpace; fotoVlak.material.map?.dispose(); fotoVlak.material.map = t; fotoVlak.material.needsUpdate = true;
    const k = 0.36 / Math.max(t.image.width, t.image.height); fotoVlak.scale.set(t.image.width * k, t.image.height * k, 1); fotoBord.visible = true;
  });
}
function bladerFoto(r) { if (!fotos.length) return; fotoNr = (fotoNr + r + fotos.length) % fotos.length; toonFoto(); tekenPaneel(); }
knop(-0.085, -0.215, 0.16, () => '◂ vorige foto', () => bladerFoto(-1), null, fotoBord);
knop(0.085, -0.215, 0.16, () => 'volgende foto ▸', () => bladerFoto(1), null, fotoBord);
knop(0, -0.255, 0.16, () => 'Foto weg', () => { fotoBord.visible = false; }, null, fotoBord);
async function haalFotos() {
  if (fotoBezig) return; fotoBezig = true;
  try {
    const j = await haalJson('api/studio' + (fotoVersie ? '?v=' + fotoVersie : ''));
    if (j.objecten) {
      fotoVersie = j.versie;
      const nieuw = Object.entries(j.objecten).filter(([tag, o]) => /^foto\d+$/.test(tag) && o.inhoud?.beeld)
        .map(([tag, o]) => ({ tag, beeld: o.inhoud.beeld })).sort((a, b) => b.beeld.localeCompare(a.beeld));   // nieuwste eerst
      if (nieuw[0]?.beeld !== fotos[0]?.beeld) { fotos = nieuw; fotoNr = 0; fotoNaam = ''; toonFoto(); } else fotos = nieuw;
    }
  } catch (e) {}
  fotoBezig = false;
}

// ---------- aan, uit en de lus ----------
let aanwezig = false, geplaatst = false;
function zetNeer() {   // het werkblad voor je, op een prettige hoogte onder je ogen
  const cam = renderer.xr.getCamera(), p = cam.getWorldPosition(V()), k = cam.getWorldDirection(V()).setY(0).normalize();
  if (p.y < 0.5) return;
  geplaatst = true; scene.worldToLocal(p);
  blad.position.copy(p).addScaledVector(k, 0.45); blad.position.y = p.y - 0.45; blad.rotation.y = Math.atan2(-k.x, -k.z);
  paneel.position.copy(blad.position).add(V(-0.36, 0.2, 0.05).applyAxisAngle(AS.y, blad.rotation.y)); paneel.lookAt(p);
}
const gereedschap = {
  begin(c, t, straal) {
    if (t && !t.k.vloer) return false;                 // andere knoppen (balk, handmenu) gaan voor
    if (!c) { ray.ray.copy(straal); const p = ray.intersectObjects(knoppen.map(k => k.m).filter(m => m.parent === paneel ? m.visible : (m.parent === fotoBord ? fotoBord.visible : menu.visible)), false)[0]; if (!p) return false; knoppen.find(k => k.m === p.object).actie(); tekenPaneel(); return true; }
    werkHandenLijst(); const h = hand.find(x => x.c === c); if (!h?.bron) return false; trekker(h, true); return true;
  },
  beweeg() {},
  eind(c) { const h = hand.find(x => x.c === c); if (!h) return false; trekker(h, false); return true; }
};
teken(); laadIndex(); haalOntwerp(true, S.bib || undefined);
return {
  scene, voorTest: { tekening, kader, blok, zetTab, volgendBeeld, get bezig() { return !!actie; }, zetStap, zetRaster3d, get vormen() { return S.vormen; }, get stap() { return stap; }, get onderdelen() { return onderdelen; }, zetTool: t => { tool = t; teken(); } },
  aan() {
    aanwezig = true; geplaatst = false; M.scene.add(scene); M.gereedschap = gereedschap; M.eigenPaneel = paneel;
    for (const [c, ...x] of hulp) c.add(...x);
    microAan(); laadIndex();
  },
  uit() {
    if (actie) { const a = actie; actie = null; if (a.soort === 'spraak' && a.r.state !== 'inactive') a.r.stop(); leegmaken(voorbeeld); }
    aanwezig = false; zoomt = null; bewaar(); M.scene.remove(scene); M.gereedschap = null; M.eigenPaneel = null;
    for (const [c, ...x] of hulp) { c.remove(...x); for (const o of c.children) if (o.isSprite && o !== c.userData.punt) o.material.opacity = 0.8; }
  },
  update(dt) {
    const xr = renderer.xr.isPresenting;
    if (xr) { if (!geplaatst) zetNeer(); werkHandenBij(dt); } else geplaatst = false;
    if (labelsVerouderd > 0 && (labelsVerouderd -= dt) <= 0) { teken(); kiesDeel(gekozenDeel); }
    if ((fotoKlok += dt) > 2) { fotoKlok = 0; haalFotos(); kijkNaarVerzoek(); }
    if (menu.visible) for (const m of minis) m.userData.draai.rotation.y += dt * 0.8;
    werkHerhalingBij(dt);
    werkBewegingBij(performance.now() / 1000);
    const oog = (xr ? renderer.xr.getCamera() : camera).getWorldPosition(V());
    for (const k of kaartjes) if (k.parent) k.lookAt(oog);
    if (fotoGevraagd) maakFoto();
  }
};
}

let schets = null;
window.WERELDEN.ontwerp = { naam: 'Ontwerpen', kleur: '#2dd4bf', maak(g, M) {
  M.sfeer('#0a1220', '#1b2a44', 0.01);
  schets ||= bouw(M); schets.aan();
  M.weggaan = () => schets.uit();
  window.SCHETS_WERELD = schets;
  return { ruimte: schets.scene, eigenKnoppen: true, update: dt => schets.update(dt) };
} };
})();
