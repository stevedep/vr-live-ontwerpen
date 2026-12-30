/* De Regenhut: een houten kamer met glazen wanden aan een bergmeer, op een grijze regenmiddag. Warme lampen, een
   houtkachel, planten, een slapende kat en lofi die ter plekke gemaakt wordt. Alles is zelf opgebouwd, geen bestanden.
   Klik: een lamp (aan/uit), de platenbak (muziek), de kat (spinnen), de toetsen van de synth (spelen). */
(function () {
'use strict';
window.WERELDEN.hut = { naam: 'Regenhut', kleur: '#ff9d6c', maak(g, M) {
  const T = M.THREE, V = M.V, R = M.R;
  const buiten = new T.Group(); buiten.userData.decor = true; g.add(buiten);
  M.sfeer('#4f6a7a', '#a9bcc0', 0.004);
  M.hemi.intensity = 0.75; M.zonlicht.intensity = 0.45;

  const stof = (kleur, o) => new T.MeshLambertMaterial(Object.assign({ color: kleur, flatShading: true }, o));
  const vlak = (kleur, o) => M.flat(kleur, Object.assign({ fog: false }, o));
  const zet = (geo, mat, x, y, z, ouder = g) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); ouder.add(m); return m; };
  const blok = (b, h, d, kleur, x, y, z, ouder) => zet(new T.BoxGeometry(b, h, d), typeof kleur === 'string' ? stof(kleur) : kleur, x, y, z, ouder);
  const rol = (r1, r2, h, kleur, x, y, z, ouder, n = 16) => zet(new T.CylinderGeometry(r1, r2, h, n), typeof kleur === 'string' ? stof(kleur) : kleur, x, y, z, ouder);
  const bol = (r, kleur, x, y, z, ouder) => zet(new T.SphereGeometry(r, 20, 14), typeof kleur === 'string' ? stof(kleur) : kleur, x, y, z, ouder);
  const groep = (x, y, z, draai = 0, ouder = g) => { const p = new T.Group(); p.position.set(x, y, z); p.rotation.y = draai; ouder.add(p); return p; };
  const naarMidden = (x, z) => Math.atan2(-x, -z);

  // ── buiten: water, oever, bergen, sparren, regen ───────────────────────
  const water = zet(new T.CircleGeometry(95, 64), vlak('#5f7f8a'), 0, -0.7, 0, buiten); water.rotation.x = -Math.PI / 2;
  const oever = zet(new T.CylinderGeometry(7.5, 9, 0.6, 40), vlak('#1e3338'), 0, -0.62, 1.5, buiten);
  oever.scale.z = 0.75;
  const glans = Array.from({ length: 90 }, () => {
    const a = R() * Math.PI * 2, r = 9 + R() * 26;
    const s = zet(new T.PlaneGeometry(0.5 + R() * 2.2, 0.05), vlak('#b9cdd0', { transparent: true, opacity: 0.25, depthWrite: false }), Math.sin(a) * r, -0.68, Math.cos(a) * r, buiten);
    s.rotation.x = -Math.PI / 2; return s;
  });
  // een bergrug: een ring met een grillige bovenrand
  function rug(straal, laag, hoog, kleur, zaad) {
    const n = 240, p = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, voor = Math.max(0, Math.cos(a - Math.PI)), links = Math.max(0, Math.sin(-a));   // voor je laag (het meer), links hoger
      const golf = 0.55 + 0.25 * Math.sin(a * 5 + zaad) + 0.14 * Math.sin(a * 13 + zaad * 3) + 0.06 * Math.sin(a * 37 + zaad * 7);
      const h = (laag + (hoog - laag) * golf) * (1 - voor * voor * 0.3 + links * 0.45);
      p.push(Math.sin(a) * straal, -0.9, Math.cos(a) * straal, Math.sin(a) * straal, h, Math.cos(a) * straal);
      if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setIndex(idx);
    zet(geo, vlak(kleur, { side: T.DoubleSide }), 0, 0, 0, buiten);
  }
  rug(84, 9, 23, '#8aa3ac', 1.3); rug(64, 4, 13, '#668592', 4.1); rug(45, 0.6, 5, '#44646f', 2.2);
  // sparren: drie gestapelde kegels
  function bos(aantal, kleur, plaats) {
    const lagen = [[0.62, 1.3, 0.9], [0.48, 1.1, 1.6], [0.32, 1.0, 2.3]].map(([r, h, y]) => ({ y, m: new T.InstancedMesh(new T.ConeGeometry(r, h, 7), vlak(kleur), aantal) }));
    const mx = new T.Matrix4();
    for (let i = 0; i < aantal; i++) {
      const [x, z, s] = plaats(i);
      for (const l of lagen) { mx.makeScale(s, s, s).setPosition(x, l.y * s - 0.6, z); l.m.setMatrixAt(i, mx); }
    }
    for (const l of lagen) buiten.add(l.m);
  }
  const hoek = (a, r, s) => [Math.sin(a) * r, -Math.cos(a) * r, s];
  bos(420, '#3a5761', () => hoek(R() * Math.PI * 2, 40 + R() * 4, 0.8 + R() * 0.9));
  bos(70, '#21404a', () => hoek(-0.95 - R() * 1.5, 11 + R() * 10, 1.1 + R() * 1.4));   // links dichtbij
  bos(50, '#21404a', () => hoek(1.0 + R() * 1.3, 12 + R() * 11, 0.9 + R() * 1.2));
  bos(40, '#1c343c', () => hoek(2.2 + R() * 1.9, 8 + R() * 7, 1 + R() * 1.3));
  for (let i = 0; i < 9; i++) {   // wolkensluiers
    const a = R() * Math.PI * 2, w = M.gloed('#c3d2d4', 1, 0.16);
    w.material.blending = T.NormalBlending; w.position.set(Math.sin(a) * 55, 11 + R() * 14, Math.cos(a) * 55); w.scale.set(28 + R() * 20, 4 + R() * 4, 1); buiten.add(w);
  }
  // regen, alleen buiten de kamer
  const N = 1100, val = new Float32Array(N * 6);
  const zaad = Array.from({ length: N }, () => { let x, z; do { x = (R() - 0.5) * 22; z = (R() - 0.5) * 22; } while (Math.abs(x) < 3.9 && z > -4.3 && z < 3.4); return [x, R() * 6.5, z]; });
  const regenGeo = new T.BufferGeometry(); regenGeo.setAttribute('position', new T.BufferAttribute(val, 3));
  const regen = new T.LineSegments(regenGeo, new T.LineBasicMaterial({ color: '#cfe0e6', transparent: true, opacity: 0.4 })); regen.frustumCulled = false; buiten.add(regen);

  // ── de kamer ───────────────────────────────────────────────────────────
  function hout(basis, naad, rx, ry) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const k = c.getContext('2d');
    k.fillStyle = basis; k.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 8; i++) {
      k.fillStyle = `rgba(${R() < 0.5 ? '255,210,170' : '0,0,0'},${R() * 0.07})`; k.fillRect(i * 64, 0, 64, 512);
      k.fillStyle = naad; k.fillRect(i * 64, 0, 3, 512); k.fillRect(i * 64, R() * 480, 64, 3);
      for (let j = 0; j < 14; j++) { k.fillStyle = 'rgba(0,0,0,.12)'; k.fillRect(i * 64 + 6 + R() * 52, R() * 512, 1.5, 20 + R() * 90); }
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
    return t;
  }
  const vloer = zet(new T.PlaneGeometry(7.2, 7.2), new T.MeshLambertMaterial({ map: hout('#6a3f30', '#2c1812', 3, 2) }), 0, 0, -0.4); vloer.rotation.x = -Math.PI / 2;
  const plafond = zet(new T.PlaneGeometry(7.6, 7.6), new T.MeshLambertMaterial({ map: hout('#57332a', '#22120e', 4, 2), emissive: '#1d0f0b' }), 0, 3.15, -0.4); plafond.rotation.x = Math.PI / 2; plafond.rotation.z = Math.PI / 4 * 0;
  const balk = '#4a2a22';
  for (const x of [-3.55, -1.2, 1.25, 3.55]) blok(0.09, 3.15, 0.09, balk, x, 1.575, -3.95);       // voorraam
  for (const z of [-2.0, 0.1]) for (const x of [-3.55, 3.55]) blok(0.09, 3.15, 0.09, balk, x, 1.575, z);
  for (const y of [0.04, 3.08]) { blok(7.2, 0.1, 0.12, balk, 0, y, -3.95); for (const x of [-3.55, 3.55]) blok(0.12, 0.1, 6.1, balk, x, y, -0.95); }
  zet(new T.PlaneGeometry(7.2, 3.15), new T.MeshLambertMaterial({ map: hout('#5b362b', '#26150f', 3, 1) }), 0, 1.575, 3.15).rotation.y = Math.PI;
  for (const x of [-3.55, 3.55]) { const w = zet(new T.PlaneGeometry(1.95, 3.15), new T.MeshLambertMaterial({ map: hout('#5b362b', '#26150f', 1, 1) }), x, 1.575, 2.15); w.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; }
  const kleed = blok(3.4, 0.012, 2.5, '#1d3b44', -0.1, 0.007, -1.5);
  blok(3.1, 0.004, 2.2, '#244750', 0, 0.008, 0, kleed);

  // ── lampen ─────────────────────────────────────────────────────────────
  let lampAan = true;
  const lampen = [[-1.15, 2.4, -2.3, 0.24], [0.25, 2.62, -2.0, 0.3], [-1.9, 2.75, -1.1, 0.2]].map(([x, y, z, r]) => {
    rol(0.006, 0.006, 3.15 - y - r, '#20140f', x, (3.15 + y + r) / 2, z, g, 6);
    const b = bol(r, M.flat('#ffb183', { fog: false }), x, y, z), gl = M.gloed('#ff9a66', r * 4.5, 0.45); b.add(gl);
    M.klik(b, () => { lampAan = !lampAan; schakel(); });
    b.userData.hot = v => b.scale.setScalar(v ? 1.08 : 1);
    return { b, gl };
  });
  const lampLicht = new T.PointLight('#ffad72', 7, 9, 1.6); lampLicht.position.set(-0.5, 2.25, -2.0); g.add(lampLicht);
  function schakel() { lampen.forEach(l => { l.b.material.color.set(lampAan ? '#ffb183' : '#7d6a63'); l.gl.visible = lampAan; }); lampLicht.intensity = lampAan ? 7 : 0.6; }

  // ── houtkachel ─────────────────────────────────────────────────────────
  const KX = 2.6, KZ = -2.35, kachel = groep(KX, 0, KZ, naarMidden(KX, KZ));
  const zwart = stof('#1c1b20');
  rol(0.07, 0.07, 1.85, zwart, 0, 2.22, 0, kachel);
  rol(0.34, 0.3, 0.72, zwart, 0, 0.92, 0, kachel, 24);
  zet(new T.SphereGeometry(0.34, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), zwart, 0, 1.28, 0, kachel).scale.y = 0.45;
  rol(0.05, 0.05, 0.55, zwart, 0, 0.28, 0, kachel); rol(0.3, 0.32, 0.04, zwart, 0, 0.02, 0, kachel, 24);
  blok(0.4, 0.4, 0.03, M.flat('#4a1710', { fog: false }), 0, 0.93, 0.325, kachel);
  const vlammen = Array.from({ length: 7 }, (_, i) => {
    const v = zet(new T.ConeGeometry(0.035 + R() * 0.02, 0.17 + R() * 0.09, 7), M.flat(['#ffdd7a', '#ff9a3c', '#ff6a2a'][i % 3], { fog: false }), -0.14 + i * 0.047, 0.85, 0.345, kachel);
    v.scale.z = 0.3; return v;
  });
  const vuurGloed = M.gloed('#ff7a30', 1.1, 0.4); vuurGloed.position.set(0, 0.93, 0.42); kachel.add(vuurGloed);
  const vuurLicht = new T.PointLight('#ff7a30', 3.5, 6, 1.6); vuurLicht.position.set(KX - 0.45, 0.8, KZ + 0.45); g.add(vuurLicht);
  for (let rij = 0, n = 0; rij < 3; rij++) for (let i = 0; i < 4 - rij; i++, n++) {   // houtstapel
    const p = groep(3.05 - (i + rij / 2) * 0.0, 0.08 + rij * 0.14, -1.55 + (i + rij / 2) * 0.16);
    const stam = rol(0.075, 0.075, 0.5, '#8a5a38', 0, 0, 0, p, 10); stam.rotation.z = Math.PI / 2;
    for (const k of [-0.251, 0.251]) { const kop = zet(new T.CircleGeometry(0.062, 10), stof('#d9a06a'), k, 0, 0, p); kop.rotation.y = Math.sign(k) * Math.PI / 2; }
  }

  // ── planten ────────────────────────────────────────────────────────────
  const bladVorm = new T.Shape();
  bladVorm.moveTo(0, 0); bladVorm.bezierCurveTo(0.75, 0.05, 0.7, 0.85, 0, 1.15); bladVorm.bezierCurveTo(-0.7, 0.85, -0.75, 0.05, 0, 0);
  for (const s of [-1, 1]) for (const y of [0.34, 0.6, 0.84]) { const gat = new T.Path(); gat.absellipse(s * 0.27, y, 0.15, 0.035, 0, Math.PI * 2, false, s * 0.45); bladVorm.holes.push(gat); }
  const bladGeo = new T.ShapeGeometry(bladVorm, 10);
  const planten = [];
  function plant(x, z, hoog, n, kleuren, grootte, pot = true) {
    const p = groep(x, 0, z);
    if (pot) rol(0.19, 0.14, 0.34, '#a35b3f', 0, 0.17, 0, p, 18);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R() * 0.4, uit = 0.08 + R() * 0.3, y = 0.45 + (i / n) * hoog + R() * 0.15;
      const punt = V(Math.sin(a) * uit, y, Math.cos(a) * uit), van = V(0, 0.3, 0), lang = punt.distanceTo(van);
      const steel = rol(0.008, 0.012, lang, '#2c4a3a', 0, 0, 0, p, 5);
      steel.position.copy(van).add(punt).multiplyScalar(0.5); steel.quaternion.setFromUnitVectors(V(0, 1, 0), punt.clone().sub(van).normalize());
      const blad = zet(bladGeo, stof(kleuren[i % kleuren.length], { side: T.DoubleSide }), punt.x, punt.y, punt.z, p);
      blad.scale.setScalar(grootte * (0.75 + R() * 0.45)); blad.rotation.set(-0.5 - R() * 0.6, a, (R() - 0.5) * 0.7, 'YXZ');
    }
    planten.push(p); return p;
  }
  plant(2.05, -3.45, 1.2, 17, ['#1f4a44', '#27574c', '#c4574a'], 0.3);
  plant(-3.05, -3.3, 1.5, 11, ['#1c3f3d', '#24504a'], 0.42);
  // hangplant
  const hang = groep(1.05, 2.15, -3.1);
  for (const [x, z] of [[-0.12, 0], [0.12, 0], [0, 0.12]]) { const t = rol(0.004, 0.004, 1.0, '#d8c9b0', x / 2, 0.55, z / 2, hang, 4); t.rotation.z = x * 0.95; t.rotation.x = -z * 0.95; }
  rol(0.14, 0.09, 0.17, '#b4674a', 0, 0, 0, hang, 14);
  for (let i = 0; i < 26; i++) { const a = i * 2.4, b = zet(bladGeo, stof(i % 2 ? '#3a6b55' : '#2b5546', { side: T.DoubleSide }), 0, 0.07, 0, hang); b.scale.set(0.05, 0.24 + R() * 0.12, 1); b.rotation.set(0.5 + R() * 1.6, a, 0, 'YXZ'); }

  // ── meubels ────────────────────────────────────────────────────────────
  const eik = '#8a5636';
  const bank = groep(-0.15, 0, -3.4);                                 // ligbank voor het raam
  blok(1.9, 0.08, 0.62, eik, 0, 0.36, 0, bank); for (const x of [-0.85, 0.85]) for (const z of [-0.25, 0.25]) rol(0.025, 0.035, 0.34, eik, x, 0.17, z, bank, 8);
  blok(1.84, 0.13, 0.6, '#7a3d2c', 0, 0.47, 0, bank); blok(0.5, 0.11, 0.45, '#9c4f36', -0.6, 0.58, 0, bank).rotation.z = 0.12;
  for (const x of [-1.75, 1.3]) {                                     // boxen op kubussen
    const p = groep(x, 0, -3.4, naarMidden(x, -3.4) * 0.6);
    blok(0.5, 0.5, 0.4, '#4a3a36', 0, 0.25, 0, p); blok(0.38, 0.36, 0.01, '#2a1f1d', 0, 0.25, 0.2, p);
    for (let i = 0; i < 4; i++) blok(0.04, 0.3 - R() * 0.06, 0.02, ['#c96b4b', '#3f7a86', '#d9b36a', '#5a4a6a'][i], -0.12 + i * 0.05, 0.22, 0.21, p);
    blok(0.27, 0.4, 0.24, '#232127', 0, 0.71, 0, p);
    for (const [y, r] of [[0.64, 0.085], [0.82, 0.04]]) { zet(new T.CircleGeometry(r, 24), stof('#0d0c10'), 0, y, 0.122, p); zet(new T.RingGeometry(r, r + 0.012, 24), stof('#56525c'), 0, y, 0.123, p); }
  }
  // lavalamp en wierook op de boxen
  const lava = groep(1.45, 0.91, -3.34);
  rol(0.035, 0.06, 0.09, '#9aa0ac', 0, 0.045, 0, lava); rol(0.028, 0.05, 0.28, M.flat('#ff8a3c', { transparent: true, opacity: 0.55, fog: false }), 0, 0.23, 0, lava); rol(0.02, 0.028, 0.05, '#9aa0ac', 0, 0.395, 0, lava);
  const klodders = [0, 1, 2].map(i => bol(0.022 + i * 0.003, M.flat('#ffd06a', { fog: false }), 0, 0.2, 0, lava));
  const lg = M.gloed('#ff7a40', 0.5, 0.5); lg.position.y = 0.23; lava.add(lg);
  // tafeltje met laptop en mok
  const tafel = groep(-0.55, 0, -1.55, 0.28);
  blok(0.9, 0.045, 0.55, eik, 0, 0.36, 0, tafel); for (const x of [-0.38, 0.38]) for (const z of [-0.2, 0.2]) rol(0.022, 0.028, 0.34, eik, x, 0.17, z, tafel, 8);
  const lap = groep(-0.1, 0.39, 0, 0, tafel);
  blok(0.34, 0.016, 0.23, '#8ea6b0', 0, 0, 0, lap);
  const deksel = groep(0, 0.008, -0.115, 0, lap); deksel.rotation.x = -0.3;
  blok(0.34, 0.23, 0.012, '#8ea6b0', 0, 0.115, 0, deksel); zet(new T.PlaneGeometry(0.31, 0.2), M.flat('#2c5361', { fog: false }), 0, 0.115, 0.0065, deksel);
  for (let i = 0; i < 7; i++) zet(new T.PlaneGeometry(0.06 + R() * 0.16, 0.008), M.flat(['#ffb183', '#9fd4c8', '#e8dcc8'][i % 3], { fog: false }), -0.05 + R() * 0.04, 0.19 - i * 0.024, 0.007, deksel);
  const mok = groep(0.27, 0.385, 0.03, 0, tafel);
  rol(0.045, 0.04, 0.1, '#e9dfcf', 0, 0.05, 0, mok); zet(new T.CircleGeometry(0.038, 20), stof('#4a2a18'), 0, 0.101, 0, mok).rotation.x = -Math.PI / 2;
  zet(new T.TorusGeometry(0.028, 0.008, 8, 16), stof('#e9dfcf'), 0.052, 0.05, 0, mok);
  // synth: elke witte toets speelt
  const synth = groep(0.62, 0, -1.3, -0.42);
  blok(1.0, 0.03, 0.4, '#3a2a26', 0, 0.4, 0, synth); for (const x of [-0.42, 0.42]) blok(0.04, 0.39, 0.3, '#3a2a26', x, 0.195, 0, synth);
  blok(0.94, 0.07, 0.36, '#1e1c22', 0, 0.45, 0, synth); blok(0.94, 0.012, 0.012, '#d98a4a', 0, 0.491, -0.02, synth);
  const TOON = [261.6, 293.7, 329.6, 349.2, 392, 440, 493.9, 523.3, 587.3, 659.3, 698.5, 784, 880, 987.8];
  const toetsen = TOON.map((f, i) => {
    const k = blok(0.058, 0.022, 0.17, M.flat('#d9d3c6'), -0.4 + i * 0.0615, 0.497, 0.085, synth);
    k.userData.hot = v => k.material.color.set(v ? '#ffb183' : '#d9d3c6');
    M.klik(k, () => { speel(f, 0, 1.2, 0.16); k.position.y = 0.488; setTimeout(() => { k.position.y = 0.497; }, 160); });
    if (![2, 6, 9, 13].includes(i)) blok(0.033, 0.03, 0.1, '#131217', -0.4 + i * 0.0615 + 0.031, 0.512, 0.05, synth);
    return k;
  });
  for (let i = 0; i < 9; i++) { rol(0.014, 0.014, 0.02, '#c9c2b6', -0.38 + i * 0.06, 0.495, -0.1, synth, 10); blok(0.016, 0.004, 0.016, M.flat(i % 3 ? '#5a8fa0' : '#e0604a'), -0.38 + i * 0.06, 0.488, -0.055, synth); }
  // platenbak: muziek aan/uit
  const bak = groep(-1.55, 0, -1.55, 0.6);
  for (const [b, h, d, x, z] of [[0.46, 0.22, 0.025, 0, 0.19], [0.46, 0.22, 0.025, 0, -0.19], [0.025, 0.22, 0.38, 0.23, 0], [0.025, 0.22, 0.38, -0.23, 0]]) blok(b, h, d, '#70452c', x, h / 2, z, bak);
  const hoezen = ['#c96b4b', '#3f7a86', '#d9b36a', '#5a4a6a', '#8aa088', '#b9584a', '#2f4858', '#e0c9a0'];
  for (let i = 0; i < 13; i++) blok(0.34, 0.34, 0.012, hoezen[i % 8], (R() - 0.5) * 0.03, 0.22, -0.16 + i * 0.026, bak).rotation.x = -0.12 - R() * 0.06;
  const raakBak = blok(0.56, 0.48, 0.48, M.flat('#fff', { transparent: true, opacity: 0, depthWrite: false }), 0, 0.24, 0, bak);
  const muziekBord = M.label('♪ muziek', 0.06, '#ffd9bd'); muziekBord.position.set(0, 0.55, 0); bak.add(muziekBord);
  let muziek = true; try { muziek = localStorage.getItem('vr-hut-muziek') !== '0'; } catch (e) {}
  M.klik(raakBak, () => { muziek = !muziek; try { localStorage.setItem('vr-hut-muziek', muziek ? '1' : '0'); } catch (e) {} M.meld(muziek ? 'Plaat loopt' : 'Alleen de regen'); });
  raakBak.userData.hot = v => muziekBord.scale.setScalar(v ? 1.25 : 1);
  // kist met de slapende kat
  const kist = groep(-2.45, 0, -2.0, naarMidden(-2.45, -2.0));
  blok(1.05, 0.2, 0.45, '#28242b', 0, 0.72, 0, kist); blok(0.3, 0.03, 0.02, '#9aa0ac', 0, 0.72, 0.235, kist);
  for (const x of [-0.45, 0.45]) for (const z of [-0.16, 0.16]) rol(0.015, 0.02, 0.63, '#8b93a5', x, 0.31, z, kist, 8).rotation.z = x * 0.18;
  blok(0.7, 0.012, 0.47, '#c9652e', -0.1, 0.826, 0, kist);
  const kat = groep(-0.12, 0.84, 0, 0, kist), vacht = stof('#d9772f'), streep = stof('#a9511f');
  const lijf = bol(0.15, vacht, 0, 0.075, 0, kat); lijf.scale.set(1.25, 0.62, 0.95);
  for (let i = -1; i <= 1; i++) { const s = zet(new T.TorusGeometry(0.093, 0.008, 6, 20, Math.PI), streep, i * 0.065, 0.075, 0, kat); s.rotation.y = Math.PI / 2; s.scale.set(1.53, 1.03 - Math.abs(i) * 0.1, 1); }
  const snoet = groep(0.19, 0.07, 0.07, 0.35, kat);
  bol(0.075, vacht, 0, 0, 0, snoet);
  for (const s of [-1, 1]) { zet(new T.ConeGeometry(0.028, 0.05, 4), streep, s * 0.043, 0.07, 0, snoet).rotation.z = -s * 0.35; blok(0.022, 0.004, 0.004, '#3a1d10', s * 0.028, 0.008, 0.073, snoet); }
  bol(0.03, '#f0c79a', 0, -0.025, 0.055, snoet);
  const staart = zet(new T.TorusGeometry(0.16, 0.028, 8, 24, Math.PI * 1.05), streep, 0.0, 0.035, 0.05, kat); staart.rotation.x = Math.PI / 2;
  const raakKat = blok(0.55, 0.3, 0.42, M.flat('#fff', { transparent: true, opacity: 0, depthWrite: false }), 0, 0.1, 0, kat);
  const prr = M.label('prrr…', 0.07, '#ffd9bd'); prr.position.set(0.1, 0.36, 0); prr.visible = false; kat.add(prr);
  let spint = 0;
  M.klik(raakKat, () => { spint = 4; spin(); });
  // gitaar tegen de wand en sloffen
  const gitaar = groep(2.7, 0, -0.75, -1.25); gitaar.rotation.z = -0.12;
  for (const [r, y] of [[0.21, 0.24], [0.15, 0.52]]) rol(r, r, 0.09, '#c98a4a', 0, y, 0, gitaar, 24).rotation.x = Math.PI / 2;
  zet(new T.CircleGeometry(0.055, 20), stof('#2a170e'), 0, 0.4, 0.047, gitaar); blok(0.06, 0.55, 0.03, '#4a2c1c', 0, 0.9, 0.02, gitaar); blok(0.09, 0.14, 0.03, '#2a170e', 0, 1.23, 0.02, gitaar);
  for (const x of [-1.95, -1.78]) { const s = bol(0.07, '#2a2430', x, 0.035, -0.95); s.scale.set(0.9, 0.5, 1.7); s.rotation.y = 0.5; }

  // ── rook, stoom en stofjes ─────────────────────────────────────────────
  function pluim(n, x, y, z, hoog, wijd) {
    const s = M.stof(g, n, '#e8eef0', 0.035, () => [x, y, z], { opacity: 0.25, blending: T.NormalBlending });
    return t => { for (let i = 0; i < n; i++) { const f = (t * 0.18 + i / n) % 1; s.p[i * 3] = x + Math.sin(f * 9 + t + i) * wijd * f; s.p[i * 3 + 1] = y + f * hoog; s.p[i * 3 + 2] = z + Math.cos(f * 7 + i) * wijd * f * 0.6; } s.ververs(); };
  }
  const stoom = pluim(26, -0.55 + Math.cos(0.28) * 0.27, 0.5, -1.55 - Math.sin(0.28) * 0.27, 0.32, 0.045);
  const wierook = pluim(34, -1.75, 0.95, -3.34, 0.75, 0.09);
  const pluis = Array.from({ length: 70 }, () => [(R() - 0.5) * 6, 0.4 + R() * 2.4, -3.6 + R() * 5]);
  const zwevend = M.stof(g, 70, '#ffc9a0', 0.018, i => pluis[i], { opacity: 0.55 });

  // ── geluid: lofi, regendruppels, vuur ──────────────────────────────────
  let ac = null, uit = null, muis = null, ruis = null;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); ac.resume().catch(() => {});
    uit = ac.createGain(); uit.gain.value = 0.9; uit.connect(ac.destination);
    muis = ac.createBiquadFilter(); muis.type = 'lowpass'; muis.frequency.value = 2200; muis.connect(uit);   // warm, als een oude plaat
    ruis = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = ruis.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  } catch (e) { ac = null; }
  function speel(f, op, duur, vol, o = {}) {
    if (!ac) return;
    const t = ac.currentTime + op, os = ac.createOscillator(), gn = ac.createGain();
    os.type = o.type || 'triangle'; os.frequency.setValueAtTime(f, t); if (o.naar) os.frequency.exponentialRampToValueAtTime(o.naar, t + duur);
    os.detune.value = (R() - 0.5) * 12;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + (o.aan || 0.012)); gn.gain.exponentialRampToValueAtTime(0.0001, t + duur);
    os.connect(gn); gn.connect(o.helder ? uit : muis); os.start(t); os.stop(t + duur + 0.05);
  }
  function tik(op, duur, vol, hz, soort = 'bandpass') {   // kort stukje ruis: brush, druppel, houtknap
    if (!ac) return;
    const t = ac.currentTime + op, b = ac.createBufferSource(), f = ac.createBiquadFilter(), gn = ac.createGain();
    b.buffer = ruis; f.type = soort; f.frequency.value = hz; gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + duur);
    b.connect(f); f.connect(gn); gn.connect(uit); b.start(t, R() * 0.5, duur + 0.02);
  }
  function spin() { for (let i = 0; i < 44; i++) speel(48 + (i % 2) * 6, i * 0.075, 0.07, 0.2, { helder: true, type: 'sawtooth' }); }
  const mtof = n => 440 * Math.pow(2, (n - 69) / 12);
  const AKKOORDEN = [[38, 53, 57, 60, 64], [43, 53, 59, 64, 69], [36, 52, 55, 59, 62], [45, 55, 60, 64, 71]];   // Dm9 G13 Cmaj9 Am9
  const TEL = 60 / 74;
  let maat = 0, volgende = 0.3, drup = 0, knap = 0, klok = 0;
  function speelMaat(op) {
    const [bas, ...hoog] = AKKOORDEN[maat % 4];
    hoog.forEach((n, i) => { speel(mtof(n), op + i * 0.025, TEL * 3.6, 0.045); speel(mtof(n), op + TEL * 2.5 + i * 0.02, TEL * 1.3, 0.022); });
    for (const [b, n] of [[0, bas], [1.75, bas], [2.5, bas + 7]]) speel(mtof(n), op + TEL * b, TEL * 0.9, 0.16, { type: 'sine' });
    for (const b of [0, 2.5]) speel(105, op + TEL * b, 0.22, 0.3, { type: 'sine', naar: 42, aan: 0.004 });   // kick
    for (const b of [1, 3]) tik(op + TEL * b, 0.16, 0.07, 1900);                                            // brush
    for (let i = 0; i < 8; i++) tik(op + TEL * (i / 2 + (i % 2) * 0.08), 0.035, i % 2 ? 0.012 : 0.022, 7000, 'highpass');
    if (maat % 2) { const p = [69, 72, 74, 76, 79]; let b = R() < 0.5 ? 0.5 : 1; while (b < 3.6) { speel(mtof(p[Math.floor(R() * p.length)]), op + TEL * b, TEL * 1.2, 0.035, { type: 'sine' }); b += R() < 0.5 ? 0.5 : 1; } }
    for (let i = 0; i < 5; i++) tik(op + R() * TEL * 4, 0.006, 0.02 + R() * 0.03, 3500);                    // kraakjes van de plaat
    maat++;
  }
  M.weggaan = () => { ac?.close().catch(() => {}); ac = null; };

  function samen(wortel, los) {
    wortel.updateMatrixWorld(true);
    const terug = wortel.matrixWorld.clone().invert(), per = new Map();
    (function loop(o) {
      if (los.has(o)) return;
      o.children.forEach(loop);
      const m = o.material;
      if (!o.isMesh || o.isInstancedMesh || o.children.length || o.userData.k || m.map || (m.transparent && !o.userData.glans) || !o.visible) return;
      const sleutel = o.userData.glans ? 'glans' : [m.type, m.color.getHexString(), m.side, m.fog, m.emissive?.getHexString()].join();
      (per.get(sleutel) || per.set(sleutel, []).get(sleutel)).push(o);
    })(wortel);
    const uit = new Map();
    for (const [sleutel, lijst] of per) {
      const pos = [], nor = [];
      for (const o of lijst) {
        const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(terug.clone().multiply(o.matrixWorld));
        if (!geo.attributes.normal) geo.computeVertexNormals();
        for (const v of geo.attributes.position.array) pos.push(v);
        for (const v of geo.attributes.normal.array) nor.push(v);
        geo.dispose();
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      uit.set(sleutel, zet(geo, lijst[0].material, 0, 0, 0, wortel));
      for (const o of lijst) o.removeFromParent();
    }
    return uit;
  }
  glans.forEach(x => { x.userData.glans = true; });
  water.userData.glans = glans[0].material;
  samen(buiten, new Set([regen]));
  planten.forEach(p => samen(p, new Set()));
  samen(hang, new Set()); samen(kat, new Set([lijf]));
  samen(g, new Set([buiten, ...planten, hang, kat, lava, ...vlammen, ...toetsen, ...lampen.map(l => l.b)]));

  return {
    update(dt, t) {
      // regen buiten en druppels op het dak
      for (let i = 0; i < N; i++) { const z = zaad[i], y = 5.6 - ((t * 5.5 + z[1]) % 6.5), x = z[0] + y * 0.12; val.set([x, y, z[2], x + 0.03, y + 0.26, z[2]], i * 6); }
      regenGeo.attributes.position.needsUpdate = true;
      water.userData.glans.opacity = 0.2 + 0.08 * Math.sin(t * 0.7);
      vlammen.forEach((v, i) => { const f = 0.75 + 0.3 * Math.sin(t * (7 + i) + i * 2) + 0.12 * Math.sin(t * 19 + i); v.scale.set(1, Math.max(0.35, f), 0.3); v.position.y = 0.76 + v.scale.y * 0.11; });
      vuurLicht.intensity = 3.3 + Math.sin(t * 9) * 0.5 + Math.sin(t * 23) * 0.3; vuurGloed.material.opacity = 0.36 + 0.08 * Math.sin(t * 11);
      klodders.forEach((k, i) => { k.position.y = 0.23 + Math.sin(t * (0.35 + i * 0.13) + i * 2.1) * 0.1; });
      lijf.scale.y = 0.62 * (1 + Math.sin(t * 1.7) * 0.05);
      if ((spint -= dt) > 0) kat.position.y = 0.84 + Math.sin(t * 60) * 0.0015;
      prr.visible = spint > 0;
      planten.forEach((p, i) => { p.rotation.z = Math.sin(t * 0.7 + i * 2) * 0.012; });
      hang.rotation.y = Math.sin(t * 0.25) * 0.25;
      stoom(t); wierook(t * 0.7);
      for (let i = 0; i < zwevend.n; i++) { zwevend.p[i * 3 + 1] = pluis[i][1] + Math.sin(t * 0.3 + i) * 0.2; zwevend.p[i * 3] = pluis[i][0] + Math.sin(t * 0.17 + i * 3) * 0.25; }
      zwevend.ververs();
      if (!ac) return;
      if (ac.state !== 'running') { if ((klok += dt) > 1) { klok = 0; ac.resume().catch(() => {}); } return; }
      if ((drup -= dt) <= 0) { drup = 0.03 + R() * 0.09; tik(0, 0.012 + R() * 0.02, 0.008 + R() * R() * 0.05, 1200 + R() * 3500); }
      if ((knap -= dt) <= 0) { knap = 0.15 + R() * 0.9; tik(0, 0.008 + R() * 0.03, 0.03 + R() * R() * 0.14, 500 + R() * 1800); }
      if (!muziek) { volgende = ac.currentTime + 0.1; return; }
      if (ac.currentTime >= volgende - 0.2) { const op = Math.max(0.02, volgende - ac.currentTime); speelMaat(op); volgende = ac.currentTime + op + TEL * 4; }
    }
  };
} };
})();
