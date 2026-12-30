/* Praten met Claude vanuit de headset, een menu aan je linkerhand en live bijwerken zonder uit VR te gaan.

   Rechtertrigger ingedrukt houden (op de vloer of in het niets) = praten; loslaten = versturen, met een screenshot van
   wat je ziet en de plek waar je naar wees. Kort indrukken doet wat het altijd deed. Op de pc: toets P vasthouden.
   Linkerhand: menu (knop X verbergt het).

   Nieuwe functies komen als los bestand in web/live/ en worden bijgeladen:
     LIVE.zet('naam', ({ THREE, M, id, groep, wereld, ruimte }) => ({ update(dt, t) {} }));   // id = wereld
     LIVE.menu('naam', 'Tekst op de knop', () => {}, { aan: () => true, alleen: 'studio' });   // knop in het handmenu; opties mogen weg
   Gaat een nieuwe versie stuk, dan komt de vorige terug en krijgt Claude de fout. */
(function () {
'use strict';
const M = window.M, T = window.THREE;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

// ── uitbreidingen ───────────────────────────────────────────────────────
const delen = new Map(), knoppenExtra = new Map();
let actief = [], nu = null;
const LIVE = window.LIVE = {
  zet(naam, bouw) { delen.set(naam, bouw); },
  menu(naam, tekst, actie, o = {}) { knoppenExtra.set(naam, { tekst, actie, ...o }); ronde++; vulMenu(); },   // o: aan() = knop blauw, alleen = wereld
  bouw(id, groep, wereld) {
    nu = { id, groep, wereld }; actief = [];
    for (const [naam, f] of delen) {
      try { const r = f({ THREE: T, M, id, groep, wereld, ruimte: wereld?.ruimte }); if (r) actief.push([naam, r]); }
      catch (e) { meldFout(naam, e); }
    }
    vulMenu();
  },
  update(dt, t) {
    for (const [naam, r] of actief) { try { r.update?.(dt, t); } catch (e) { meldFout(naam, e); actief = actief.filter(a => a[0] !== naam); } }
    werk(); volgKeuze(dt);
  }
};
const gemeld = new Set();
function meldFout(naam, e) {
  const tekst = `FOUT in ${naam}: ${e.message || e}`; console.error(e);
  if (!gemeld.has(tekst)) { gemeld.add(tekst); stuur({ tekst }); }
}

// ── versturen ───────────────────────────────────────────────────────────
async function stuur(wat) {
  try {
    const r = await fetch('api/vraag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wat) });
    if (!r.ok) throw new Error((await r.json()).fout);
    return true;
  } catch (e) { M.meld('Versturen lukte niet: ' + e.message); return false; }
}

// foto van wat je ziet, met een rode ring op de plek waar je wees
const FB = 1024, FH = 768;
function foto(doel) {
  const r = M.renderer, kop = r.xr.isPresenting ? r.xr.getCamera() : M.camera;
  const cam = new T.PerspectiveCamera(80, FB / FH, 0.05, 200);
  kop.getWorldPosition(cam.position); kop.getWorldQuaternion(cam.quaternion); cam.updateMatrixWorld();
  let ring = null;
  if (doel) { ring = new T.Mesh(new T.RingGeometry(0.05, 0.08, 32), new T.MeshBasicMaterial({ color: '#ff2d55', depthTest: false, transparent: true, side: T.DoubleSide })); ring.position.copy(doel); ring.lookAt(cam.position); ring.renderOrder = 99; M.scene.add(ring); }
  const rt = new T.WebGLRenderTarget(FB, FH); rt.texture.colorSpace = T.SRGBColorSpace;
  const xr = r.xr.enabled; r.xr.enabled = false; const oud = r.getRenderTarget();
  r.setRenderTarget(rt); r.render(M.scene, cam);
  const px = new Uint8Array(FB * FH * 4); r.readRenderTargetPixels(rt, 0, 0, FB, FH, px);
  r.setRenderTarget(oud); r.xr.enabled = xr; rt.dispose();
  if (ring) { M.scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); }
  const c = document.createElement('canvas'); c.width = FB; c.height = FH; const g = c.getContext('2d'), d = g.createImageData(FB, FH);
  for (let y = 0; y < FH; y++) d.data.set(px.subarray((FH - 1 - y) * FB * 4, (FH - y) * FB * 4), y * FB * 4);
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/jpeg', 0.82);
}

// de naam van wat je aanwijst: userData.wat op het object of een van zijn ouders. Bij een samengevoegde mesh kan
// userData.delen = [[laatste hoekpunt, naam], ...] de naam per driehoek geven.
function watIs(h) {
  const delen = h.object.userData.delen;
  if (delen) return delen.find(d => h.faceIndex * 3 < d[0])?.[1];
  for (let o = h.object; o; o = o.parent) if (o.userData.wat) return o.userData.wat;
  return 'iets zonder naam';
}

// waar wijs je naar, in meters van de ruimte, en wat is dat
const kopNu = () => M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera;
const vlakNaam = n => (n || '').split(/ \[| of /)[0];
function raakvlakken() {
  const ruimte = nu?.wereld?.ruimte; if (!ruimte) return null;
  ruimte.updateWorldMatrix(true, true);
  const meshes = []; ruimte.traverse(o => { if (o.isMesh && o.visible && !o.userData.door && !(o.material.transparent && o.material.opacity < 0.3)) meshes.push(o); });   // geen sprites
  return { ruimte, meshes };
}
function raak(straal, r = raakvlakken()) {
  if (!r || !straal) return null;
  const h = new T.Raycaster(straal.origin.clone(), straal.direction.clone(), 0.05, 20).intersectObjects(r.meshes, false)[0];
  if (!h) return null;
  const plek = r.ruimte.worldToLocal(h.point.clone()).toArray().map(n => +n.toFixed(2));
  return { ruimte: r.ruimte, meshes: r.meshes, h, plek, naam: watIs(h) };
}
function wijs(straal) {
  const r = raakvlakken(); if (!r || !straal) return {};
  const x = raak(straal, r), sta = r.ruimte.worldToLocal(kopNu().getWorldPosition(V())).toArray().map(n => +n.toFixed(2));
  return { punt: x?.h.point, context: { sta, wijst: x?.plek || null, op: x?.naam || null } };
}

// ── kiezen: het object oplichten, of een cirkel als een zaklamp ──────────
// rechterknuppel tijdens het praten: indrukken = object of gebied, voor/achter = cirkel groter of kleiner (pc: O, [ en ])
let modus = 'object', straalM = 0.4, kies = null, knopOud = false;
const geel = o => new T.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: o, depthWrite: false, depthTest: false, side: T.DoubleSide, fog: false });

// omhullende (modelmeters) van alles met dezelfde naam
function vakVan(x) {
  const box = new T.Box3(), inv = x.ruimte.matrixWorld.clone().invert(), m = new T.Matrix4(), p = V(), naam = vlakNaam(x.naam);
  for (const o of x.meshes) {
    m.multiplyMatrices(inv, o.matrixWorld);
    const delen = o.userData.delen, pos = o.geometry.attributes.position;
    if (delen) {
      let van = 0;
      for (const [tot, n] of delen) { if (vlakNaam(n) === naam) for (let i = van; i < tot; i++) box.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(m)); van = tot; }
    } else {
      let q = o; while (q && !q.userData.wat) q = q.parent;
      if (q && vlakNaam(q.userData.wat) === naam) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(m)); }
    }
  }
  return box.isEmpty() ? null : box;
}
// normaal van het geraakte vlak in modelmaten, altijd naar de kijker toe
function normaalVan(x, straal) {
  const n = x.h.face.normal.clone().transformDirection(x.h.object.matrixWorld);
  if (n.dot(straal.direction) > 0) n.negate();
  return n.transformDirection(x.ruimte.matrixWorld.clone().invert());
}
function wisKeuze() {
  if (!kies?.teken) return;
  kies.teken.parent?.remove(kies.teken); kies.teken.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); kies.teken = null;
}
function tekenKeuze(x, straal) {
  const sleutel = !x ? '' : modus === 'object' ? vlakNaam(x.naam) : `${x.plek}|${straalM.toFixed(2)}`;
  if (kies.teken && (sleutel === kies.sleutel && !kies.punt || kies.punt && String(x?.plek) === kies.punt)) return;
  wisKeuze(); kies.sleutel = sleutel; kies.punt = null; if (!x) return;
  const g = new T.Group();
  if (modus === 'object') {
    let box = vakVan(x);
    if (!box) {             // los vlak zonder eigen onderdeel: een stip op de plek zelf
      const p = V(...x.plek); box = new T.Box3(p.clone().subScalar(0.06), p.clone().addScalar(0.06)); kies.punt = String(x.plek);
    }
    box.expandByScalar(0.02);
    const maat = box.getSize(V()), vul = new T.Mesh(new T.BoxGeometry(maat.x, maat.y, maat.z), geel(0.16)); box.getCenter(vul.position);
    const rand = new T.Box3Helper(box, '#ffd166'); rand.material.depthTest = false;
    g.add(vul, rand);
  } else {
    g.add(new T.Mesh(new T.CircleGeometry(straalM, 40), geel(0.18)), new T.Mesh(new T.RingGeometry(straalM - 0.02, straalM, 48), geel(0.95)));
    const n = normaalVan(x, straal);
    g.position.set(...x.plek).addScaledVector(n, 0.015); g.quaternion.setFromUnitVectors(V(0, 0, 1), n);
  }
  g.traverse(o => { o.userData.door = true; o.renderOrder = 35; });
  x.ruimte.add(g); kies.teken = g;
}
// wat ligt er binnen de cirkel: een bundeltje stralen over de schijf
function inCirkel(x, straal) {
  const n = x.h.face.normal.clone().transformDirection(x.h.object.matrixWorld).normalize();
  const u = V().crossVectors(n, Math.abs(n.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), v = V().crossVectors(n, u);
  const schaal = x.ruimte.getWorldScale(V()).x, tel = new Map();
  const punten = [[0, 0]];
  for (const [deel, aantal] of [[0.5, 8], [0.95, 16]]) for (let i = 0; i < aantal; i++) punten.push([deel, i / aantal * Math.PI * 2]);
  for (const [deel, a] of punten) {
    const doel = x.h.point.clone().addScaledVector(u, Math.cos(a) * deel * straalM * schaal).addScaledVector(v, Math.sin(a) * deel * straalM * schaal);
    const t = raak(new T.Ray(straal.origin.clone(), doel.sub(straal.origin).normalize()), x);
    if (t?.naam) { const k = tel.get(t.naam) || 0; tel.set(t.naam, k + 1); }
  }
  return [...tel].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([naam]) => naam);
}
// elke keer tijdens het praten: knuppel lezen en de markering bijwerken
function volgKeuze(dt) {
  if (!opname || !kies) return;
  const pad = kies.c?.userData.bron?.gamepad;
  if (pad) {
    const druk = !!pad.buttons[3]?.pressed;
    if (druk && !knopOud) { wisselModus(); M.tril?.(0.4, 40); }
    knopOud = druk;
    const y = pad.axes[3] || 0;
    if (modus === 'gebied' && Math.abs(y) > 0.25) straalM = T.MathUtils.clamp(straalM - y * dt * 0.9, 0.1, 2);
  }
  if ((kies.klok += dt) < 0.12) return;
  kies.klok = 0;
  const straal = kies.straal(), x = raak(straal);
  tekenKeuze(x, straal);
  const tekst = modus === 'gebied' ? `● Gebied, straal ${Math.round(straalM * 100)} cm (knuppel voor/achter)` : `● ${x?.naam ? vlakNaam(x.naam) : 'Ik luister'}  ·  knuppel indrukken = gebied`;
  if (tekst !== kies.tekst || (kies.herhaal += 0.12) > 2.5) { kies.tekst = tekst; kies.herhaal = 0; M.meld(tekst); }
}
function wisselModus() { modus = modus === 'object' ? 'gebied' : 'object'; if (kies) { wisKeuze(); kies.klok = 9; } }
// wat er bij de wens meegaat
function keuzeContext(straal) {
  const w = wijs(straal);
  if (modus === 'gebied' && w.punt) {
    const x = raak(straal);
    Object.assign(w.context, { modus: 'gebied', straal_cm: Math.round(straalM * 100), in_cirkel: inCirkel(x, straal) });
  }
  return w;
}

// ── opnemen ─────────────────────────────────────────────────────────────
let micro = null, opname = null, stand = { bericht: null, wachtend: 0, luistert: false };
async function neemOp(straal, c) {    // straal: functie die de wijsstraal van nu geeft
  // een microfoon die even is afgepakt (bv. door de video-opname van de Quest) blijft stil: dan opnieuw vragen
  if (micro?.getAudioTracks().some(x => x.readyState !== 'live' || x.muted)) vergeetMicro();
  // meteen iets laten zien: een toestemmingsvraag van de browser zie je in VR niet
  if (!micro) M.meld('Microfoon openen… (gebeurt er niets: haal de headset uit VR en sta de microfoon toe)');
  try { micro = micro || await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { M.meld('Geen microfoon: ' + e.name); stuur({ tekst: `Microfoon werkt niet: ${e.name} ${e.message}` }); return null; }
  const stukken = [], t0 = Date.now(), r = new MediaRecorder(micro, { audioBitsPerSecond: 24000 });
  const max = setTimeout(() => r.state !== 'inactive' && r.stop(), 60000);
  r.ondataavailable = e => stukken.push(e.data);
  kies = { straal, c, klok: 9, herhaal: 0 }; knopOud = !!c?.userData.bron?.gamepad?.buttons[3]?.pressed;
  r.onstop = () => {
    clearTimeout(max); opname = null; vulMenu();
    // wat nu oplicht gaat mee, ook op de foto
    const laatste = kies.straal(), w = keuzeContext(laatste);
    tekenKeuze(raak(laatste), laatste);
    const beeld = foto(w.punt);
    wisKeuze(); kies = null;
    if (Date.now() - t0 < 600) return M.meld('Te kort: houd de trekker vast terwijl je praat');
    const geluid = new Blob(stukken, { type: r.mimeType });
    if (geluid.size < 200) { vergeetMicro(); return M.meld('Geen geluid van de microfoon. Neemt de Quest op met microfoon? Probeer opnieuw'); }
    const l = new FileReader();
    l.onload = async () => { if (await stuur({ audio: l.result, foto: beeld, context: { wereld: nu?.id, ...w.context } })) { M.meld('Verstuurd aan Claude'); peil(); } };
    l.readAsDataURL(geluid);
  };
  try { r.start(); } catch (e) { clearTimeout(max); kies = null; vergeetMicro(); M.meld('Opname start niet: ' + e.name + '. Probeer opnieuw'); stuur({ tekst: `Opname start niet: ${e.name} ${e.message}` }); return null; }
  opname = r; M.tril?.(0.5, 60); M.meld('● Ik luister… laat los om te versturen'); vulMenu();
  return r;
}
// toestemming meteen bij het openen van de pagina, vóór VR
navigator.mediaDevices?.getUserMedia({ audio: true }).then(x => x.getTracks().forEach(t => t.stop())).catch(() => {});
function vergeetMicro() { micro?.getTracks().forEach(x => x.stop()); micro = null; }
const stop = () => { if (opname && opname.state !== 'inactive') opname.stop(); };

const tm = new T.Matrix4();
const straalVan = c => { c.updateMatrixWorld(); tm.extractRotation(c.matrixWorld); return new T.Ray(V().setFromMatrixPosition(c.matrixWorld), V(0, 0, -1).applyMatrix4(tm)); };
let wacht = null;
M.praat = {
  wijs,                      // ook voor tests
  start(c) { if (!opname) neemOp(() => straalVan(c), c); },   // meteen opnemen (linkertrekker in Ontwerpen)
  stop() { stop(); },
  proef(straal, m, r) { modus = m; if (r) straalM = r; kies = { straal: () => straal, klok: 0 }; tekenKeuze(raak(straal), straal); return keuzeContext(straal).context; },
  kiest: () => !!opname,     // motor.js: de rechterknuppel is dan van ons
  /* motor.js vraagt bij elke trekker: neem ik hem over? Alleen rechts, en niet boven een knop. */
  begin(c, doel) {
    if (c.userData.bron?.handedness !== 'right' || (doel && !doel.k.vloer && !doel.k.praat)) return false;
    const w = wacht = { c, doel, lang: false };
    w.klok = setTimeout(() => { w.lang = true; neemOp(() => straalVan(c), c).then(() => { if (wacht !== w) stop(); }); }, 450);
    return true;
  },
  eind(c) {
    if (!wacht || wacht.c !== c) return false;
    const w = wacht; wacht = null; clearTimeout(w.klok);
    if (w.lang) stop(); else M.druk(w.doel);
    return true;
  }
};
let toets = false;
addEventListener('keydown', e => { if (e.key === 'p' && !e.repeat && e.target.tagName !== 'INPUT') { toets = true; const k = M.camera; neemOp(() => { k.updateMatrixWorld(); return new T.Ray(k.position.clone(), k.getWorldDirection(V())); }).then(() => { if (!toets) stop(); }); } });
addEventListener('keydown', e => {
  if (!opname) return;
  if (e.key === 'o') wisselModus();
  if (e.key === '[' || e.key === ']') straalM = T.MathUtils.clamp(straalM + (e.key === ']' ? 0.1 : -0.1), 0.1, 2);
});
addEventListener('keyup', e => { if (e.key === 'p') { toets = false; stop(); } });

// ── menu aan de linkerhand ──────────────────────────────────────────────
// Een paneel met kopjes en knoppen in drie kolommen, in de stijl van het tekenpaneel (schets.js). In Ontwerpen klikt het
// links aan dat paneel vast, zodat het samen een groot paneel is.
const MB = 0.3, MIN_H = 0.41;
const menu = LIVE.handmenu = new T.Group(); let toon = true, items = [], sleutel = '', ronde = 0, menuH = MIN_H;
const opHand = (m, x, y, z, laag) => { m.material.depthTest = false; m.renderOrder = 38 + laag; m.userData.door = true; m.position.set(x, y, z); menu.add(m); return m; };
const achter = opHand(new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: '#0b1220', transparent: true, opacity: 0.86, depthWrite: false, fog: false })), 0, 0, 0, 0);
M.klik(achter, () => {}, undefined, true);   // naast een knop drukken is geen tekenen of praten
const wikkel = (g, s, breed) => { const uit = []; let r = ''; for (const w of s.split(/\s+/)) { const n = r ? r + ' ' + w : w; if (r && g.measureText(n).width > breed) { uit.push(r); r = w; } else r = n; } return uit.concat(r); };
const regel = opHand(M.paneel(MB - 0.016, 0.062, (g, b, h, s) => {
  if (!s) return; M.vak(g, 2, 2, b - 4, h - 4, 18, '#060b16', '#31456b', 4);
  g.font = '500 25px system-ui, sans-serif'; wikkel(g, s, b - 36).slice(0, 3).forEach((x, i) => M.tekst(g, x, 18, 37 + i * 32, 25, '#93c5fd', 500));
}, { leeg: true, ppm: 2000 }), 0, 0, 0.002, 1);
function menuKnop(tekst, x, y, actie, aan) {
  let hot = false;
  const m = M.paneel(0.0905, 0.034, (g, b, h, d) => { if (!d) return; M.vak(g, 2, 2, b - 4, h - 4, 16, d.aan ? '#1d4ed8' : d.hot ? '#334e80' : '#16233d', '#5b7fc0', 4); g.font = '600 30px system-ui, sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tekst, b / 2, h / 2 + 1, b - 16); g.textBaseline = 'alphabetic'; }, { leeg: true, ppm: 2000 });
  const teken = () => m.zet({ hot, aan }); teken();
  m.userData.hot = v => { hot = v; teken(); };
  M.klik(m, () => { try { actie(); } catch (e) { meldFout(tekst, e); } setTimeout(vulMenu, 0); }, undefined, true);
  items.push(opHand(m, x, y, 0.002, 1));
}
function menuKop(tekst, y, rechts = '') { items.push(opHand(M.paneel(MB - 0.016, 0.022, (g, b, h) => { M.tekst(g, tekst, 6, h * 0.75, 25, '#93c5fd', 700); M.tekst(g, rechts, b - 6, h * 0.75, 25, '#e8eef7', 600, 'right'); }, { ppm: 2000 }), 0, y, 0.002, 1)); }
function zoek(naam) { let o = null; M.toneel.traverse(x => { if (x.userData.naam === naam) o = x; }); return o; }
function vulMenu() {
  const groepen = new Map([['Vensters', []], ['Ga naar', []]]), V1 = groepen.get('Vensters');
  V1.push(['Geluid', () => zoek('geluid')?.userData.k.klik()]);
  for (const id of M.VOLGORDE) if (window.WERELDEN[id]) groepen.get('Ga naar').push([window.WERELDEN[id].naam, () => M.ga(id), nu?.id === id]);   // vaste plek per ruimte, blauw = hier ben je
  const klok = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  for (const k of knoppenExtra.values()) if (!k.alleen || k.alleen === nu?.id) (groepen.get(k.groep) || V1).push([k.tekst, k.actie, !!k.aan?.()]);
  // alleen opnieuw opbouwen als er iets veranderd is (dit draait elke seconde)
  const nieuw = JSON.stringify([ronde, klok, ...groepen]);
  if (nieuw !== sleutel) {
    sleutel = nieuw;
    for (const m of items) { menu.remove(m); M.weg(m); m.userData.k = null; m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }
    items = [];
    const vol = [...groepen].filter(([, l]) => l.length), rijen = vol.reduce((n, [, l]) => n + Math.ceil(l.length / 3), 0);
    menuH = Math.max(MIN_H, rijen * 0.038 + vol.length * 0.028 + 0.086);
    let y = menuH / 2 - 0.008;
    for (const [naam, l] of vol) {
      menuKop(naam, y - 0.012, naam === vol[0][0] ? klok : ''); y -= 0.026;
      l.forEach(([tekst, actie, aan], i) => menuKnop(tekst, (i % 3 - 1) * 0.0968, y - 0.018 - Math.floor(i / 3) * 0.038, actie, aan));
      y -= Math.ceil(l.length / 3) * 0.038 + 0.002;
    }
    achter.scale.set(MB, menuH, 1); regel.position.y = -menuH / 2 + 0.039;
  }
  const b = stand.bericht;
  regel.zet(opname ? '● Ik luister… laat de trekker los om te versturen' : stand.wachtend ? 'Verstuurd, Claude is ermee bezig…' : b ? (b.wie === 'claude' ? 'Claude: ' : 'Jij: ') + b.tekst : stand.luistert ? 'Houd de rechtertrekker vast en praat met Claude' : 'Claude luistert nu niet');
}
let xKnop = false, aKnop = false;
function werk() {
  // A rechts ingedrukt houden = praten, ook als de trekker iets anders doet (studio)
  const rechts = M.test.controllers.find(c => c.userData.bron?.handedness === 'right');
  const a = !!rechts?.userData.bron?.gamepad?.buttons[4]?.pressed;
  if (a && !aKnop && !opname) neemOp(() => straalVan(rechts), rechts).then(() => { if (!aKnop) stop(); });
  if (!a && aKnop) stop();
  aKnop = a;
  const links = M.test.controllers.find(c => c.userData.bron?.handedness === 'left');
  const vastAan = M.eigenPaneel || links;            // Ontwerpen: links aan het tekenpaneel, bovenkanten gelijk
  if (links && menu.parent !== vastAan) vastAan.add(menu);
  if (M.eigenPaneel) { menu.position.set(-0.17 - MB / 2, 0.21 - menuH / 2, 0); menu.rotation.set(0, 0, 0); }
  else {                                             // elders: zelf vast aan de controller, zelfde stand als in Ontwerpen
    const s = window.HANDSTAND || { helling: 0, hoogte: 0.04, diep: -0.05 };
    menu.position.set(nu?.id === 'studio' ? 0.045 : 0, s.hoogte + Math.cos(s.helling) * menuH / 2, s.diep + Math.sin(s.helling) * menuH / 2); menu.rotation.set(s.helling, 0, 0);
  }
  menu.visible = !!links && toon;
  const x = !!links?.userData.bron?.gamepad?.buttons[4]?.pressed;
  if (x && !xKnop) toon = !toon;
  xKnop = x;
}

// ── live bijwerken ──────────────────────────────────────────────────────
let versie = null, bezig = false;
function laadScript(src) {
  return new Promise((ok, mis) => {
    const fouten = window.FOUTEN.length, s = document.createElement('script');
    s.src = src; s.onload = () => { s.remove(); window.FOUTEN.length > fouten ? mis(new Error(window.FOUTEN[window.FOUTEN.length - 1])) : ok(); };
    s.onerror = () => { s.remove(); mis(new Error('niet geladen: ' + src)); };
    document.head.append(s);
  });
}
async function werkBij(namen) {
  const oud = { werelden: { ...window.WERELDEN }, delen: new Map(delen), knoppen: new Map(knoppenExtra) };
  const terug = () => { Object.assign(window.WERELDEN, oud.werelden); delen.clear(); oud.delen.forEach((v, k) => delen.set(k, v)); knoppenExtra.clear(); oud.knoppen.forEach((v, k) => knoppenExtra.set(k, v)); };
  try {
    for (const n of namen) await laadScript(n + '?t=' + Date.now());
    const fouten = window.FOUTEN.length;
    M.herbouw();
    if (window.FOUTEN.length > fouten) throw new Error(window.FOUTEN[window.FOUTEN.length - 1]);
    M.meld('Bijgewerkt');
  } catch (e) {
    terug(); try { M.herbouw(); } catch (e2) {}
    M.meld('Nieuwe versie werkt niet, vorige terug'); meldFout(namen.join(', '), e);
  }
}
async function peil() {
  if (bezig || !M.test.huidig()) return; bezig = true;   // pas als de eerste wereld er staat: eerder herbouwen kan niet
  try {
    const r = await fetch('api/versie', { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json(), b = d.bericht;
      if (b && stand.bericht && b.id !== stand.bericht.id && b.wie === 'claude') { M.meld('Claude: ' + b.tekst.slice(0, 80)); M.toon?.(660, 0.2, 0.1, 990); }
      stand = d;
      const eerste = !versie, anders = Object.keys(d.bestanden).filter(n => versie?.[n] !== d.bestanden[n]);
      versie = d.bestanden;
      const laden = anders.filter(n => !eerste || n.startsWith('live/'));
      if (laden.length) await werkBij(laden);
      else vulMenu();
    }
  } catch (e) {}
  bezig = false;
}
setInterval(() => { if (!document.hidden || M.renderer.xr.isPresenting) peil(); }, 1000);
})();
