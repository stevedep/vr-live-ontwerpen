/* Studio: een zwarte ruimte die je zelf inricht, met Claude of met je handen.
   Alles staat in data/studio.json (api/studio) en heeft een tag: muur1, scherm2, bureau1, lijn3. Wijzen + praten geeft
   die tag mee ("op"); Claude past het aan met tools/studio.py en het verschijnt binnen een seconde.

   Soorten:  muur {pos, maat:[b,h], kleur, verf:[{k,d,p:[[x,y]..]}]}   scherm {pos, maat, inhoud, op: muurtag}
             model {pos (vloerpunt), delen:[{vorm, pos, maat, kleur, draai}], naam}
             lijn {kleur, d, punten}                                 grafiek {pos, maat, labels, waarden, titel}
             ontwerp {pos, schaal, bron, onderdelen:{n:{verberg,kleur,pos:mm,maat:factor}}, extra:[delen in mm], rev}
                     een 3D-ontwerp uit ontwerpen/ (api/ontwerpen); onderdeel n heet tag.n bij aanwijzen
   Draaiing: quat [x,y,z,w] of draai (graden om de y-as). */
(function () {
'use strict';
const KLEUREN = ['#f8fafc', '#ef4444', '#f59e0b', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899', '#111827'];
const DIKTES = [0.008, 0.02, 0.05, 0.12];
const GEREEDSCHAP = [['pak', 'Pak'], ['verf', 'Verf los'], ['muurverf', 'Verf muur'], ['vul', 'Vul'], ['muur', 'Muur'], ['scherm', 'Scherm'], ['wis', 'Wis']];
// blijft staan bij live bijwerken: waar je bent, wat je vasthebt aan gereedschap en de stappen terug
const S = window.STUDIO_STAND ||= { pos: null, hoek: 0, tool: 'pak', kleur: 6, dikte: 1, terug: [] };
const rond = v => +v.toFixed(3);

window.WERELDEN.studio = { naam: 'Studio', kleur: '#c084fc', maak: studio };

function studio(g, M) {
  const T = M.THREE, V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  M.sfeer('#000000', '#000000', 0);
  const ruimte = new T.Group(); g.add(ruimte);
  if (S.reset !== 2) { S.reset = 2; S.zoek = true; }   // eenmalig naar je spullen
  if (S.pos) { ruimte.position.fromArray(S.pos); ruimte.rotation.y = S.hoek; }
  const grid = new T.GridHelper(40, 40, '#2a2f45', '#161a28'); grid.userData.door = true; ruimte.add(grid);

  const data = {}, beeld = new Map();   // tag -> gegevens, tag -> groep
  let gekozen = null, versie = null, bezig = false, weg = false;

  // ── opslaan ────────────────────────────────────────────────────────────
  let wachtrij = Promise.resolve(), stempel = 0;   // stempel telt elke eigen wijziging: een ouder antwoord telt dan niet
  const onderweg = new Set();
  function bewaar(tags) {
    const zet = {}, wis = [];
    stempel++;
    for (const t of tags) { onderweg.add(t); if (data[t]) zet[t] = data[t]; else wis.push(t); }
    const lijf = JSON.stringify({ zet, weg: wis });
    wachtrij = wachtrij.then(async () => {
      try {
        const r = await fetch('api/studio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: lijf });
        if (!r.ok) throw new Error((await r.json()).fout);
      } catch (e) { M.meld('Bewaren lukte niet: ' + e.message); }
      tags.forEach(t => onderweg.delete(t));
    });
  }
  const kopie = o => o === undefined ? null : JSON.parse(JSON.stringify(o));
  const onthoud = (...tags) => { S.terug.push(tags.map(t => [t, kopie(data[t])])); if (S.terug.length > 60) S.terug.shift(); };
  function ongedaan() {
    const stap = S.terug.pop(); if (!stap) return M.meld('Niets om terug te zetten');
    for (const [t, o] of stap) { if (o) data[t] = o; else delete data[t]; teken(t); }
    bewaar(stap.map(x => x[0])); kies(null);
  }
  const nieuweTag = soort => { let n = 1; while (data[soort + n]) n++; return soort + n; };

  // ── tekenen ────────────────────────────────────────────────────────────
  function plaats(o, d) {
    o.position.fromArray(d.pos || [0, 0, 0]);
    if (d.quat) o.quaternion.fromArray(d.quat); else o.rotation.set(0, (d.draai || 0) * Math.PI / 180, 0);
    o.scale.setScalar(d.schaal || 1);
  }
  const doek = (b, h, max = 1024, ppm = 384) => {
    const c = document.createElement('canvas'), f = Math.min(ppm, max / Math.max(b, h));
    c.width = Math.max(16, Math.round(b * f)); c.height = Math.max(16, Math.round(h * f));
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    return { c, g: c.getContext('2d'), tex, ppm: f };
  };
  const vlak = (b, h, tex) => new T.Mesh(new T.PlaneGeometry(b, h), new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide, fog: false }));

  // een streek op een muur: punten in meters vanaf het midden
  function streek(dk, b, h, s, vanaf = 0) {
    const c = dk.g, x = p => (p[0] + b / 2) * dk.ppm, y = p => (h / 2 - p[1]) * dk.ppm;
    c.strokeStyle = c.fillStyle = s.k; c.lineWidth = Math.max(1, s.d * dk.ppm); c.lineCap = c.lineJoin = 'round';
    const p = s.p.slice(Math.max(0, vanaf - 1));
    if (p.length === 1) { c.beginPath(); c.arc(x(p[0]), y(p[0]), c.lineWidth / 2, 0, 7); c.fill(); return; }
    c.beginPath(); c.moveTo(x(p[0]), y(p[0])); for (const q of p.slice(1)) c.lineTo(x(q), y(q)); c.stroke();
  }
  const MAAK = {
    muur(o, d, groep) {
      const [b, h] = d.maat, dk = doek(b, h, 2048, 256);
      dk.g.fillStyle = d.kleur || '#3a4054'; dk.g.fillRect(0, 0, dk.c.width, dk.c.height);
      for (const s of d.verf || []) streek(dk, b, h, s);
      const m = vlak(b, h, dk.tex); groep.add(m); groep.userData.doek = dk; groep.userData.vlak = m;
    },
    scherm(o, d, groep) {
      const [b, h] = d.maat, dk = doek(b, h, 2048, 900);
      tekenScherm(o, d, dk);
      const m = vlak(b, h, dk.tex); m.position.z = 0.002; groep.add(m); groep.userData.vlak = m;
      const rand = new T.LineSegments(new T.EdgesGeometry(m.geometry), new T.LineBasicMaterial({ color: '#7ea2ff', fog: false }));
      rand.position.z = 0.003; rand.userData.door = true; groep.add(rand);
      const f = d.inhoud?.beeld;
      if (f) { const img = new Image(); img.onload = () => { if (groep.parent) tekenScherm(o, d, dk, img); }; img.src = 'api/studio/bestand/' + encodeURIComponent(f); }
    },
    model(tag, d, groep) {
      for (const p of d.delen || []) {
        const [a = 0.1, b = a, c = a] = p.maat || [];
        const geo = p.vorm === 'cilinder' ? new T.CylinderGeometry(a / 2, a / 2, b, 24) : p.vorm === 'bol' ? new T.SphereGeometry(a / 2, 24, 16)
          : p.vorm === 'kegel' ? new T.ConeGeometry(a / 2, b, 24) : new T.BoxGeometry(a, b, c);
        const m = new T.Mesh(geo, M.mat(p.kleur || '#94a3b8', p.licht ? { emissive: p.kleur, emissiveIntensity: 0.8 } : undefined));
        m.position.fromArray(p.pos || [0, 0, 0]);
        if (p.draai) m.rotation.set(...p.draai.map(x => x * Math.PI / 180));
        groep.add(m);
      }
    },
    grafiek(tag, d, groep) {
      const [b, h] = d.maat || [1.6, 1], w = (d.waarden || []).map(Number), max = Math.max(1e-9, ...w.map(Math.abs)), n = Math.max(1, w.length), stap = b / n;
      w.forEach((v, i) => {
        const hoog = Math.max(0.005, Math.abs(v) / max * h), x = -b / 2 + (i + 0.5) * stap;
        const m = new T.Mesh(new T.BoxGeometry(stap * 0.7, hoog, stap * 0.7), M.mat(d.kleuren?.[i] || KLEUREN[1 + (i % 8)])); m.position.set(x, hoog / 2, 0); groep.add(m);
        const l = M.label(`${d.labels?.[i] ?? i + 1}: ${v}${d.eenheid || ''}`, Math.min(0.07, stap * 0.22)); l.position.set(x, hoog + 0.08, 0); l.userData.door = true; groep.add(l);
      });
      if (d.titel) { const l = M.label(d.titel, 0.11); l.position.set(0, h + 0.28, 0); l.userData.door = true; groep.add(l); }
    },
    sterren(tag, d, groep) {       // een sterrenhemel: ver weg, niet aanwijsbaar
      for (const [n, maat, kleur] of [[1400, 0.35, '#cfe0ff'], [160, 0.8, '#ffffff'], [60, 0.7, '#ffe9c0']]) {
        const st = M.stof(groep, n, kleur, maat, () => { const a2 = M.R() * Math.PI * 2, y = 0.04 + M.R() * 0.96, r = Math.sqrt(1 - y * y); return [Math.cos(a2) * r * 70, y * 70, Math.sin(a2) * r * 70]; });
        st.punten.userData.door = true;
      }
      const maan = M.gloed('#dfe8ff', 5, 0.85); maan.position.set(-28, 34, -48); maan.userData.door = true; groep.add(maan);
    },
    lijn(tag, d, groep) {
      if (!d.punten?.length) return;
      const p = d.punten.map(x => V(...x)); if (p.length < 2) p.push(p[0].clone().add(V(0.001, 0, 0)));
      const geo = new T.TubeGeometry(new T.CatmullRomCurve3(p), Math.min(600, p.length * 3), (d.d || 0.02) / 2, 6);
      const m = new T.Mesh(geo, M.flat(d.kleur || '#fff', { fog: false })); groep.add(m);
      for (const q of [p[0], p[p.length - 1]]) { const k = new T.Mesh(new T.SphereGeometry((d.d || 0.02) / 2, 8, 6), m.material); k.position.copy(q); groep.add(k); }
    }
  };

  // ── 3D-ontwerpen uit het andere project ────────────────────────────────
  const modellen = new Map();   // id + rev -> belofte van het model
  const haalModel = (id, rev) => {
    const s = id + '|' + (rev || 0);
    if (!modellen.has(s)) modellen.set(s, fetch('api/ontwerp/' + encodeURIComponent(id), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { modellen.delete(s); throw e; }));
    return modellen.get(s);
  };
  function bouwOntwerp(tag, d, groep, m) {
    const naarM = (m.stap || 1) * (m.schaal || 1) / 1000, per = new Map();
    for (const deel of m.delen || []) {
      const e = d.onderdelen?.[deel.o] || {}; if (e.verberg) continue;
      const q = new Int16Array(Uint8Array.from(atob(deel.pos), c => c.charCodeAt(0)).buffer), p = new Float32Array(q.length);
      for (let i = 0; i < q.length; i++) p[i] = q[i] * naarM;
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(p, 3)); geo.computeVertexNormals();
      const dek = +deel.dekking || 1;
      const mesh = new T.Mesh(geo, M.mat(e.kleur || deel.kleur || '#94a3b8', { side: T.DoubleSide, ...(dek < 1 ? { transparent: true, opacity: dek, depthWrite: false } : {}) }));
      if (!per.has(deel.o)) { const g2 = new T.Group(); g2.userData.wat = `${tag}.${deel.o}`; g2.userData.deel = deel.o; per.set(deel.o, g2); groep.add(g2); }
      per.get(deel.o).add(mesh);
    }
    for (const [n, g2] of per) {                       // verschuiven en op maat brengen, om het midden van het onderdeel
      const e = d.onderdelen?.[n]; if (!e?.pos && !e?.maat) continue;
      const vak = new T.Box3(); for (const x of g2.children) { x.geometry.computeBoundingBox(); vak.union(x.geometry.boundingBox); }
      const midden = vak.getCenter(V()), f = V(...(e.maat || [1, 1, 1]));
      g2.scale.copy(f); g2.position.copy(midden).sub(midden.clone().multiply(f)).add(V(...(e.pos || [0, 0, 0])).divideScalar(1000));
    }
  }
  MAAK.ontwerp = (tag, d, groep) => {
    const mm = x => (x || [0, 0, 0]).map(v => v / 1000);
    MAAK.model(tag, { delen: (d.extra || []).map(p => ({ ...p, pos: mm(p.pos), maat: p.maat && mm(p.maat) })) }, groep);
    haalModel(d.bron, d.rev).then(m => {
      if (beeld.get(tag) !== groep || weg) return;
      bouwOntwerp(tag, d, groep, m); if (gekozen === tag) { gekozen = null; kies(tag); }
    }).catch(() => M.meld(`Ontwerp ${d.bron} niet gevonden`));
  };
  // nieuw ontwerp: voor je neus, zo geschaald dat het ongeveer 60 cm groot is
  async function laadOntwerp(id) {
    try {
      const m = await haalModel(id), groot = Math.max(1, ...(m.maten || [100])) / 1000, schaal = rond(Math.max(1, 0.6 / groot));
      const k = kop(), cam = M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera;
      const voor = cam.getWorldDirection(V()).applyAxisAngle(V(0, 1, 0), -ruimte.rotation.y); voor.y = 0; voor.normalize();
      const pos = k.clone().addScaledVector(voor, 1.6); pos.y = Math.max(0, k.y - 0.6);
      const tag = nieuweTag(id.replace(/-v\d+$/, '').slice(0, 30) + '_'); stempel++; onthoud(tag);
      data[tag] = { soort: 'ontwerp', bron: id, naam: m.titel || id, pos: pos.toArray().map(rond), ...(schaal > 1 ? { schaal } : {}) };
      teken(tag); bewaar([tag]); M.meld(`${m.titel || id}: ${(m.maten || []).join(' × ')} mm, ${schaal > 1 ? schaal + '× vergroot' : 'ware grootte'}`);
    } catch (e) { M.meld('Laden lukte niet: ' + e.message); }
  }

  function tekenScherm(tag, d, dk, img) {
    const c = dk.g, W = dk.c.width, H = dk.c.height, i = d.inhoud || {}, e = Math.min(W / 16, H / 11);
    const L = !!d.licht, kl = (donker, licht) => L ? licht : donker;
    c.fillStyle = d.kleur || kl('#0b1020', '#f8fafc'); c.fillRect(0, 0, W, H);
    if (!d.inhoud) { M.tekst(c, tag, W / 2, H / 2, e * 1.3, '#64748b', 700, 'center'); M.tekst(c, 'wijs hier, houd de trekker vast en vraag wat je wilt zien', W / 2, H / 2 + e * 1.2, e * 0.55, '#475569', 500, 'center', W - e); dk.tex.needsUpdate = true; return; }
    const rand = e * 0.7, breed = W - 2 * rand;
    let y = rand;
    if (i.titel) { M.tekst(c, i.titel, rand, y + e, e, kl('#f8fafc', '#0f172a'), 750, 'left', breed); y += e * 1.6; }
    if (img) { const f = Math.min(breed / img.width, (H - y - rand) / img.height); c.drawImage(img, (W - img.width * f) / 2, y, img.width * f, img.height * f); y += img.height * f + e * 0.4; }
    const blokken = i.blokken || [];
    blokken.forEach((b, n) => {
      const over = H - rand - y; if (over < e) return;
      const eerlijk = over / (blokken.length - n);
      if (b.soort === 'cijfer') {
        const items = b.items || [], per = breed / Math.max(1, items.length);
        items.forEach(([naam, w], k) => { M.tekst(c, w, rand + k * per, y + e * 1.6, e * 1.6, kl('#93c5fd', '#1d4ed8'), 800, 'left', per - 12); M.tekst(c, naam, rand + k * per, y + e * 2.4, e * 0.55, kl('#94a3b8', '#475569'), 500, 'left', per - 12); });
        y += e * 3;
      } else if (b.soort === 'tabel') {
        const rijen = [...(b.koppen ? [b.koppen] : []), ...(b.rijen || [])], k = Math.max(1, ...rijen.map(r => r.length)), rh = Math.min(e, over / Math.max(1, rijen.length));
        rijen.forEach((r, ri) => {
          if (y + rh > H - rand * 0.4) return;
          r.forEach((v, ki) => M.tekst(c, v, rand + ki * breed / k, y + rh * 0.75, rh * 0.62, ri === 0 && b.koppen ? kl('#93c5fd', '#1d4ed8') : kl('#e2e8f0', '#1e293b'), ri === 0 && b.koppen ? 700 : 450, 'left', breed / k - 10));
          c.fillStyle = 'rgba(148,163,184,.2)'; c.fillRect(rand, y + rh - 2, breed, 2); y += rh;
        });
        y += e * 0.4;
      } else if (b.soort === 'staven' || b.soort === 'lijn') {
        const w = (b.waarden || []).map(Number), labels = b.labels || [], hoog = Math.max(e * 3, eerlijk) - e * 1.8, max = Math.max(1e-9, ...w, 0), min = Math.min(0, ...w), per = breed / Math.max(1, w.length);
        const yv = v => y + e * 0.7 + hoog - (v - min) / (max - min || 1) * hoog;
        if (b.soort === 'staven') w.forEach((v, k) => { c.fillStyle = '#3b82f6'; c.fillRect(rand + k * per + per * 0.15, Math.min(yv(v), yv(0)), per * 0.7, Math.abs(yv(v) - yv(0)) || 2); });
        else { c.strokeStyle = '#60a5fa'; c.lineWidth = Math.max(3, e * 0.12); c.lineJoin = 'round'; c.beginPath(); w.forEach((v, k) => c[k ? 'lineTo' : 'moveTo'](rand + (k + 0.5) * per, yv(v))); c.stroke(); }
        const elke = Math.ceil(w.length / 10);
        w.forEach((v, k) => { if (k % elke) return; M.tekst(c, `${v}${b.eenheid || ''}`, rand + (k + 0.5) * per, yv(Math.max(v, 0)) - 8, e * 0.45, kl('#e2e8f0', '#1e293b'), 600, 'center', per * elke); M.tekst(c, labels[k] ?? '', rand + (k + 0.5) * per, y + hoog + e * 1.4, e * 0.45, kl('#94a3b8', '#475569'), 500, 'center', per * elke - 6); });
        y += hoog + e * 2;
      } else {
        const px = e * (b.groot ? 0.95 : 0.65);
        c.font = M.font(px, 450);
        for (const alinea of String(b.tekst ?? '').split('\n')) {
          let r = '';
          const regel = () => { if (y + px <= H - rand * 0.4) M.tekst(c, r, rand, y + px, px, kl('#e2e8f0', '#1e293b'), 450); y += px * 1.35; c.font = M.font(px, 450); };
          for (const w of alinea.split(/\s+/)) { const nw = r ? r + ' ' + w : w; if (r && c.measureText(nw).width > breed) { regel(); r = w; } else r = nw; }
          regel();
        }
        y += e * 0.3;
      }
    });
    dk.tex.needsUpdate = true;
  }

  function ruim(o) { o.traverse(x => { x.geometry?.dispose(); if (x.material) { if (x.material.map !== M.gloedTex) x.material.map?.dispose(); x.material.dispose(); } }); }
  function teken(tag) {
    const oud = beeld.get(tag); if (oud) { ruimte.remove(oud); ruim(oud); beeld.delete(tag); }
    const d = data[tag]; if (!d || !MAAK[d.soort]) return;
    const groep = new T.Group(); groep.userData.wat = groep.userData.tag = tag;
    try { MAAK[d.soort](tag, d, groep); plaats(groep, d); } catch (e) { console.error(tag, e); return; }
    ruimte.add(groep); beeld.set(tag, groep);
  }

  // ── gelijk blijven met de server (Claude schrijft mee) ──────────────────
  async function haal() {
    if (bezig || weg) return; bezig = true;
    try {
      await wachtrij;                    // eerst onze eigen wijzigingen wegschrijven
      const voor = stempel;
      const r = await fetch('api/studio' + (versie ? '?v=' + versie : ''), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        if (j.objecten && !weg && stempel === voor && !actief.size) {   // anders volgende ronde opnieuw
          versie = j.versie;
          const bezet = vastgehouden();
          for (const t of new Set([...Object.keys(data), ...Object.keys(j.objecten)])) {
            if (t === 'werkbank' || onderweg.has(t) || bezet.has(t) || JSON.stringify(data[t]) === JSON.stringify(j.objecten[t])) continue;
            if (j.objecten[t]) data[t] = j.objecten[t]; else delete data[t];
            if (data[t]?.nieuw) zetVoorMe(t); else teken(t);
          }
          if (gekozen) kies(data[gekozen] ? gekozen : null);
        }
      }
    } catch (e) {}
    bezig = false;
  }

  // iets nieuws van buiten (een foto van de telefoon): voor je neus zetten, naar je toe
  function zetVoorMe(t) {
    const d = data[t], cam = M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera, k = kop();
    const voor = cam.getWorldDirection(V()).applyAxisAngle(V(0, 1, 0), -ruimte.rotation.y); voor.y = 0; voor.normalize(); voor.applyAxisAngle(V(0, 1, 0), -0.55);   // iets naar rechts, niet voor je werk
    const pos = k.clone().addScaledVector(voor, 1.5);
    delete d.nieuw; d.pos = pos.toArray().map(rond); d.quat = staand(Math.atan2(k.x - pos.x, k.z - pos.z)); delete d.draai;
    teken(t); bewaar([t]); M.meld(t + ' binnengekomen');
  }

  // ── kiezen en hoekpunten ───────────────────────────────────────────────
  const hulp = new T.Group(); hulp.userData.door = true; ruimte.add(hulp);
  const hoeken = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]].map(h => {
    const m = new T.Mesh(new T.SphereGeometry(0.035, 16, 12), M.flat('#ffd166', { depthTest: false, fog: false })); m.userData = { door: true, hoek: h }; m.renderOrder = 36; hulp.add(m); return m;
  });
  const naamBord = new T.Group(); hulp.add(naamBord);
  function kies(tag) {
    const zelfde = tag === gekozen; gekozen = tag;
    const o = tag && beeld.get(tag); hulp.visible = !!o; if (!o) return;
    const d = data[tag], recht = d.soort === 'muur' || d.soort === 'scherm';
    if (!zelfde) { for (const c of [...naamBord.children]) { naamBord.remove(c); ruim(c); } const l = M.label(d.naam ? `${tag} · ${d.naam}` : tag, 0.06, '#ffd166'); l.material.depthTest = false; l.renderOrder = 36; l.userData.door = true; naamBord.add(l); }
    o.updateMatrix();
    const vak = recht ? null : new T.Box3().setFromObject(o);
    if (vak) vak.applyMatrix4(new T.Matrix4().copy(ruimte.matrixWorld).invert());
    hoeken.forEach((m, i) => {
      const [x, y] = m.userData.hoek;
      m.visible = recht || (i < 4 && !vak.isEmpty());
      if (recht) m.position.set(x * d.maat[0] / 2, y * d.maat[1] / 2, 0.01).applyMatrix4(o.matrix);
      else if (m.visible) m.position.set(x < 0 ? vak.min.x : vak.max.x, y < 0 ? vak.min.y : vak.max.y, vak.max.z);
    });
    if (recht) naamBord.position.set(0, d.maat[1] / 2 + 0.08, 0.01).applyMatrix4(o.matrix);
    else if (!vak.isEmpty()) { vak.getCenter(naamBord.position); naamBord.position.y = vak.max.y + 0.08; }
  }

  // ── stralen, alles in de maten van de ruimte ───────────────────────────
  const inv = new T.Matrix4(), rc = new T.Raycaster();
  const naarRuimte = straal => { ruimte.updateWorldMatrix(true, false); return straal.clone().applyMatrix4(inv.copy(ruimte.matrixWorld).invert()); };
  function raakObject(straal) {     // straal in wereldmaten
    ruimte.updateWorldMatrix(true, true);
    rc.set(straal.origin, straal.direction); rc.far = 40; rc.camera = M.camera;   // zonder camera crasht three.js op een tekstlabel (sprite)
    for (const h of rc.intersectObjects([...beeld.values()], true)) {
      if (h.object.userData.door || h.object.isLineSegments || h.object.isPoints || h.object.isSprite) continue;
      let o = h.object, deel = null; while (o && !o.userData.tag) { deel ??= o.userData.deel ?? null; o = o.parent; }
      if (o) return { tag: o.userData.tag, deel, punt: ruimte.worldToLocal(h.point.clone()), afstand: h.distance, obj: o };
    }
    return null;
  }
  const eigenPunt = (o, punt) => o.worldToLocal(ruimte.localToWorld(punt.clone()));
  const kop = () => ruimte.worldToLocal((M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera).getWorldPosition(V()));
  // snijpunt van een straal (ruimtematen) met het vlak van een object
  function opVlak(lr, o) {
    const n = V(0, 0, 1).applyQuaternion(o.quaternion), v = new T.Plane().setFromNormalAndCoplanarPoint(n, o.position);
    return lr.intersectPlane(v, V());
  }
  const naarMij = pos => Math.atan2(kop().x - pos.x, kop().z - pos.z);
  const staand = hoek => new T.Quaternion().setFromAxisAngle(V(0, 1, 0), hoek).toArray().map(rond);

  // schermen op een muur gaan mee als de muur verplaatst
  const kinderen = tag => Object.keys(data).filter(t => data[t].op === tag && beeld.has(t));
  function neemMee(tag, voor) {
    const o = beeld.get(tag); o.updateMatrix();
    const delta = o.matrix.clone().multiply(voor.clone().invert());
    for (const t of kinderen(tag)) { const k = beeld.get(t); k.updateMatrix(); k.matrix.premultiply(delta).decompose(k.position, k.quaternion, k.scale); }
  }
  // een scherm zakt niet in een muur: steekt er een hoek doorheen, dan schuift het naar voren
  function uitDeMuur(tag) {
    const d = data[tag], o = beeld.get(tag); if (d?.soort !== 'scherm' || !o) return;
    for (const [t, m] of beeld) {
      if (data[t]?.soort !== 'muur') continue;
      const q = m.quaternion.clone().invert(), c = o.position.clone().sub(m.position).applyQuaternion(q), [b, h] = data[t].maat;
      if (Math.abs(c.x) > b / 2 || Math.abs(c.y) > h / 2 || Math.abs(c.z) > 0.6) continue;
      const diepst = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => V(x * d.maat[0] / 2, y * d.maat[1] / 2, 0).applyQuaternion(o.quaternion).applyQuaternion(q).z + c.z));
      if (diepst < 0.015) o.position.add(V(0, 0, 0.015 - diepst).applyQuaternion(m.quaternion));
    }
  }
  function leg(tag) {                // stand van de groep terug in de gegevens
    const o = beeld.get(tag), d = data[tag]; if (!o || !d) return;
    d.pos = o.position.toArray().map(rond); d.quat = o.quaternion.toArray().map(rond); delete d.draai;
    if (Math.abs(o.scale.x - 1) > 0.001 || d.schaal) d.schaal = rond(o.scale.x);
  }

  // ── gereedschap met de trekker (of de muis) ─────────────────────────────
  const actief = new Map();   // controller of 'muis' -> handeling
  const vastgehouden = () => { const s = new Set(); for (const a of actief.values()) if (a.tag) { s.add(a.tag); kinderen(a.tag).forEach(t => s.add(t)); } return s; };
  const kleur = () => KLEUREN[S.kleur], dikte = () => DIKTES[S.dikte];

  // een grijpertje van wat gekozen is: rechthoeken veranderen van maat, de rest van grootte
  function pakGrijper(straal, lr) {
    if (!gekozen || !hulp.visible) return null;
    rc.set(straal.origin, straal.direction);
    const h = rc.intersectObjects(hoeken.filter(m => m.visible), false)[0];
    if (!h) return null;
    const o = beeld.get(gekozen), d = data[gekozen], [sx, sy] = h.object.userData.hoek;
    onthoud(gekozen); o.updateMatrix();
    if (d.soort === 'muur' || d.soort === 'scherm') return { soort: 'hoek', tag: gekozen, sx, sy, vast: V(-sx * d.maat[0] / 2, -sy * d.maat[1] / 2, 0).applyMatrix4(o.matrix) };
    const midden = new T.Box3().setFromObject(o).applyMatrix4(new T.Matrix4().copy(ruimte.matrixWorld).invert()).getCenter(V());
    const afstand = lr.origin.distanceTo(h.object.position);
    return { soort: 'schaal', tag: gekozen, midden, afstand, begin: Math.max(0.02, midden.distanceTo(h.object.position)), schaal: o.scale.x };
  }

  const BEGIN = {
    kies(straal, lr) {                 // alleen selecteren; daarna aan de grijpertjes trekken
      const grijper = pakGrijper(straal, lr);
      if (grijper) return grijper;
      const r = raakObject(straal);
      kies(r ? r.tag : null);
      return r ? { soort: 'niets' } : null;
    },
    verplaats(straal, lr, c) { return { soort: 'verplaats', sinds: performance.now(), kant: c !== 'muis' && c.userData.bron?.handedness === 'right' ? 1 : -1 }; },   // links vooruit, rechts achteruit, langs de wijzer
    spring(straal, lr) {               // in een keer naar waar je wijst
      const r = raakObject(straal), grond = lr.intersectPlane(new T.Plane(V(0, 1, 0), 0), V());
      const hoofd = (M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera).getWorldPosition(V());
      if (grond && grond.distanceTo(lr.origin) < 40 && !(r && r.afstand < grond.distanceTo(lr.origin))) {   // de vloer: daar ga je staan
        const d = ruimte.localToWorld(grond).sub(hoofd);
        ruimte.position.x -= d.x; ruimte.position.z -= d.z; ruimte.position.y = 0;
      } else {                           // iets: 1,8 m ervoor; de lucht: 5 m die kant op
        const doel = lr.at(r ? Math.max(0, r.afstand - 1.8) : 5, V());
        ruimte.position.sub(ruimte.localToWorld(doel).sub(hoofd));
      }
      binnenGrens(); M.tril(0.5, 40);
      return { soort: 'niets' };
    },
    praat: () => null,   // niets doen: dan neemt praat.js de trekker over, waar je ook naar wijst
    pak(straal, lr) {
      const grijper = pakGrijper(straal, lr);
      if (grijper) return grijper;
      const r = raakObject(straal);
      if (!r) { kies(null); return null; }   // niets: dan is de trekker om te praten
      kies(r.tag);
      const o = beeld.get(r.tag), mee = [r.tag, ...kinderen(r.tag)];
      return { soort: 'sleep', tag: r.tag, afstand: lr.origin.distanceTo(r.punt), verschil: o.position.clone().sub(r.punt), begin: r.punt.clone(), mee, bewaard: mee.map(t => [t, kopie(data[t])]), los: false, sinds: performance.now(), richting: lr.direction.clone() };
    },
    verf(straal, lr, c) {
      const tag = nieuweTag('lijn'); onthoud(tag);
      data[tag] = { soort: 'lijn', kleur: kleur(), d: dikte(), punten: [] };
      return { soort: 'lijn', tag, klok: 0, c };
    },
    muurverf(straal) {
      const r = raakObject(straal), d = r && data[r.tag];
      if (d?.soort !== 'muur') return r ? null : (M.meld('Richt op een muur'), { soort: 'niets' });
      onthoud(r.tag);
      const s = { k: kleur(), d: dikte() * 3, p: [] }; (d.verf ||= []).push(s);
      return { soort: 'muurverf', tag: r.tag, s };
    },
    vul(straal) {
      const r = raakObject(straal); if (!r) return { soort: 'niets' };
      onthoud(r.tag); const d = data[r.tag];
      if (d.soort === 'ontwerp') { if (r.deel != null) ((d.onderdelen ||= {})[r.deel] ||= {}).kleur = kleur(); }
      else if (d.soort === 'model') d.delen.forEach(p => { p.kleur = kleur(); }); else { d.kleur = kleur(); if (d.verf) d.verf = []; }
      teken(r.tag); bewaar([r.tag]);
      return { soort: 'niets' };
    },
    muur(straal, lr) {
      const p = lr.intersectPlane(new T.Plane(V(0, 1, 0), 0), V());
      if (!p || p.distanceTo(lr.origin) > 25) { M.meld('Richt op de vloer en sleep'); return { soort: 'niets' }; }
      const tag = nieuweTag('muur'); onthoud(tag);
      return { soort: 'muur', tag, a: p };
    },
    scherm(straal, lr) {
      const r = raakObject(straal), o = r && data[r.tag].soort === 'muur' ? r.obj : null;
      const tag = nieuweTag('scherm'); onthoud(tag);
      if (o) return { soort: 'scherm', tag, op: r.tag, muur: o, a: eigenPunt(o, r.punt) };
      // geen muur: een scherm los in de ruimte, 2 m voor je, naar je toe
      const a = lr.at(2, V()), stand = new T.Object3D(); stand.position.copy(a); stand.rotation.y = naarMij(a); stand.updateMatrix();
      return { soort: 'scherm', tag, muur: stand, a: V() };
    },
    wis(straal) {
      const r = raakObject(straal); if (!r) return { soort: 'niets' };
      onthoud(r.tag); delete data[r.tag]; teken(r.tag); bewaar([r.tag]); if (gekozen === r.tag) kies(null);
      return { soort: 'niets' };
    }
  };

  const BEWEEG = {
    verplaats(a, straal) {
      const nu = performance.now(), dt = Math.min(0.1, (nu - a.sinds) / 1000); a.sinds = nu;
      ruimte.position.addScaledVector(straal.direction, a.kant * dt * 3); binnenGrens();
    },
    sleep(a, straal, lr) {
      const punt = lr.at(a.afstand, V());
      // pas slepen bij een echte beweging: 4 graden draaien (een vaste afstand is van ver al een trilling)
      if (!a.los && lr.direction.angleTo(a.richting) < 0.07) return;
      if (!a.los) { a.los = true; S.terug.push(a.bewaard); }
      const o = beeld.get(a.tag); o.updateMatrix(); const voor = o.matrix.clone();
      o.position.copy(punt).add(a.verschil);
      if (['model', 'grafiek', 'ontwerp'].includes(data[a.tag].soort)) o.position.y = Math.max(0, o.position.y);
      uitDeMuur(a.tag); neemMee(a.tag, voor); kies(a.tag);
    },
    hoek(a, straal, lr) {
      const o = beeld.get(a.tag), d = data[a.tag], p = opVlak(lr, o); if (!p) return;
      const q = o.quaternion, lok = p.clone().sub(a.vast).applyQuaternion(q.clone().invert());
      const b = a.sx ? T.MathUtils.clamp(Math.abs(lok.x), 0.15, 12) : d.maat[0], h = a.sy ? T.MathUtils.clamp(Math.abs(lok.y), 0.15, 6) : d.maat[1];
      if (Math.abs(b - d.maat[0]) < 0.02 && Math.abs(h - d.maat[1]) < 0.02) return;
      d.maat = [rond(b), rond(h)];
      d.pos = V(a.sx ? Math.sign(lok.x || 1) * b / 2 : 0, a.sy ? Math.sign(lok.y || 1) * h / 2 : 0, 0).applyQuaternion(q).add(a.vast).toArray().map(rond);
      d.quat = q.toArray().map(rond); delete d.draai; teken(a.tag); kies(a.tag);
    },
    schaal(a, straal, lr) {
      const o = beeld.get(a.tag); if (!o) return;
      o.scale.setScalar(T.MathUtils.clamp(a.schaal * lr.at(a.afstand, V()).distanceTo(a.midden) / a.begin, 0.05, 40));
      data[a.tag].schaal = rond(o.scale.x); kies(a.tag);
    },
    lijn(a, straal, lr) {
      const d = data[a.tag], p = lr.at(a.c === 'muis' ? 1.5 : 0.06, V()), v = d.punten[d.punten.length - 1];
      if (v && p.distanceTo(V(...v)) < Math.max(0.01, d.d * 0.5) || d.punten.length > 1500) return;
      d.punten.push(p.toArray().map(rond));
      if (performance.now() - a.klok > 60) { a.klok = performance.now(); teken(a.tag); }
    },
    muurverf(a, straal) {
      const r = raakObject(straal); if (r?.tag !== a.tag) return;
      const l = eigenPunt(r.obj, r.punt), p = [rond(l.x), rond(l.y)], v = a.s.p[a.s.p.length - 1];
      if (v && Math.hypot(p[0] - v[0], p[1] - v[1]) < 0.01) return;
      a.s.p.push(p);
      const dk = r.obj.userData.doek, d = data[a.tag]; streek(dk, d.maat[0], d.maat[1], a.s, a.s.p.length - 1); dk.tex.needsUpdate = true;
    },
    muur(a, straal, lr) {
      const b = lr.intersectPlane(new T.Plane(V(0, 1, 0), 0), V()); if (!b) return;
      const lang = Math.min(12, Math.hypot(b.x - a.a.x, b.z - a.a.z)); if (lang < 0.2) return;
      let hoek = Math.atan2(-(b.z - a.a.z), b.x - a.a.x);
      const midden = a.a.clone().add(b).multiplyScalar(0.5);
      if (V(Math.sin(hoek), 0, Math.cos(hoek)).dot(kop().sub(midden)) < 0) hoek += Math.PI;   // voorkant naar je toe
      data[a.tag] = { soort: 'muur', maat: [rond(lang), 2.7], pos: [rond(midden.x), 1.35, rond(midden.z)], quat: staand(hoek), kleur: '#3a4054', verf: [] };
      teken(a.tag);
    },
    scherm(a, straal, lr) {
      const m = a.muur; m.updateMatrix();
      const p = opVlak(lr, m); if (!p) return;
      const l = p.applyMatrix4(m.matrix.clone().invert()), b = Math.abs(l.x - a.a.x), h = Math.abs(l.y - a.a.y);
      if (b < 0.1 || h < 0.1) return;
      const midden = V((l.x + a.a.x) / 2, (l.y + a.a.y) / 2, a.op ? 0.015 : 0).applyMatrix4(m.matrix);
      data[a.tag] = { soort: 'scherm', maat: [rond(b), rond(h)], pos: midden.toArray().map(rond), quat: m.quaternion.toArray().map(rond), ...(a.op ? { op: a.op } : {}) };
      teken(a.tag);
    }
  };

  function klaar(a) {
    if (a.soort === 'niets') return;
    if (a.soort === 'sleep') { if (a.los) { a.mee.forEach(leg); delete data[a.tag].op; bewaar(a.mee); } return; }
    if (a.soort === 'lijn') { if (!data[a.tag].punten.length) return void delete data[a.tag]; teken(a.tag); }
    if (!data[a.tag]) return void S.terug.pop();    // te klein getekend
    bewaar([a.tag]); if (a.soort === 'muur' || a.soort === 'scherm') { kies(a.tag); M.meld(a.tag + ' gemaakt'); }
  }

  const tm = new T.Matrix4();
  const straalVan = c => { c.updateMatrixWorld(); tm.extractRotation(c.matrixWorld); return new T.Ray(V().setFromMatrixPosition(c.matrixWorld), V(0, 0, -1).applyMatrix4(tm)); };
  const muis = new T.Ray();

  // motor.js vraagt dit bij elke trekker en muisklik, vóór het praten en de knoppen
  M.gereedschap = {
    begin(c, t, straal) {
      if (t && !t.k.vloer) return false;                 // een knop onder de straal gaat voor
      const bron = c || 'muis'; if (straal) muis.copy(straal);
      const s = c ? straalVan(c) : muis.clone(), a = BEGIN[S.tool](s, naarRuimte(s), bron);
      if (!a) return false;
      stempel++; actief.set(bron, a); M.tril(0.2, 20); return true;
    },
    beweeg(straal) { muis.copy(straal); },
    eind(c) { const bron = c || 'muis', a = actief.get(bron); if (!a) return false; actief.delete(bron); klaar(a); return true; }
  };

  // ── vastpakken met de grijpknop: verplaatsen, kantelen, uitrekken ──────
  const greep = new Map();   // controller -> {tag, verschil}
  let rek = null;            // tweede hand op hetzelfde object
  const inRuimte = c => { c.updateMatrixWorld(); ruimte.updateWorldMatrix(true, false); return new T.Matrix4().copy(ruimte.matrixWorld).invert().multiply(c.matrixWorld); };
  function pakOp(c) {
    let r = raakObject(straalVan(c));
    const ander = [...greep.entries()].find(([k]) => k !== c);
    if (ander) {       // twee handen: uitrekken
      const tag = ander[1].tag, o = beeld.get(tag), d = data[tag];
      o.updateMatrix();
      rek = { tag, a: ander[0], b: c, hand: handen(ander[0], c, o), afstand: ver(ander[0], c), maat: d.maat && [...d.maat], schaal: o.scale.x };
      greep.set(c, { tag }); return;
    }
    if (!r) return;
    const o = beeld.get(r.tag); o.updateMatrix(); kies(r.tag);
    onthoud(r.tag, ...kinderen(r.tag));
    greep.set(c, { tag: r.tag, verschil: inRuimte(c).invert().multiply(o.matrix) });
    stempel++; actief.set('greep', { soort: 'greep', tag: r.tag }); M.tril(0.4, 30);
  }
  const ver = (a, b) => a.getWorldPosition(V()).distanceTo(b.getWorldPosition(V()));
  function handen(a, b, o) {    // afstand tussen de handen langs de eigen breedte en hoogte van het object
    const q = o.quaternion.clone().invert();
    const v = ruimte.worldToLocal(b.getWorldPosition(V())).sub(ruimte.worldToLocal(a.getWorldPosition(V()))).applyQuaternion(q);
    return [Math.abs(v.x), Math.abs(v.y)];
  }
  function laatLos(c) {
    const g0 = greep.get(c); if (!g0) return;
    greep.delete(c);
    if (rek) {                  // beide handen klaar met rekken: de overgebleven hand houdt vast
      rek = null;
      for (const [k, v] of greep) { const o = beeld.get(v.tag); if (o) { o.updateMatrix(); v.verschil = inRuimte(k).invert().multiply(o.matrix); } }
    }
    if (greep.size) return;
    const tag = g0.tag, mee = [tag, ...kinderen(tag)];
    actief.delete('greep');
    mee.forEach(leg); if (data[tag]) delete data[tag].op;
    bewaar(mee);
  }
  function werkGreep(dt) {
    if (rek) {
      const o = beeld.get(rek.tag), d = data[rek.tag];
      if (!o) return;
      if (rek.maat) {
        const h = handen(rek.a, rek.b, o), b = T.MathUtils.clamp(rek.maat[0] + h[0] - rek.hand[0], 0.15, 12), hg = T.MathUtils.clamp(rek.maat[1] + h[1] - rek.hand[1], 0.15, 6);
        if (Math.abs(b - d.maat[0]) > 0.02 || Math.abs(hg - d.maat[1]) > 0.02) { d.maat = [rond(b), rond(hg)]; leg(rek.tag); teken(rek.tag); uitDeMuur(rek.tag); kies(rek.tag); }
      } else { o.scale.setScalar(T.MathUtils.clamp(rek.schaal * ver(rek.a, rek.b) / Math.max(0.05, rek.afstand), 0.05, 20)); kies(rek.tag); }
      return;
    }
    for (const [c, v] of greep) {
      const o = beeld.get(v.tag); if (!o || !v.verschil) continue;
      const y = c.userData.bron?.gamepad?.axes[3] || 0;
      if (Math.abs(y) > 0.2) v.verschil.elements[14] = Math.min(-0.1, v.verschil.elements[14] * (1 - y * dt * 1.5));   // knuppel: verder of dichterbij
      o.updateMatrix(); const voor = o.matrix.clone();
      inRuimte(c).multiply(v.verschil).decompose(o.position, o.quaternion, new T.Vector3());
      uitDeMuur(v.tag); neemMee(v.tag, voor); kies(v.tag);
    }
  }

  // ── vliegen ────────────────────────────────────────────────────────────
  let draaiRust = true;
  const vooruit = V(), rechts = V();
  function schuif(x, y, z, snel) {      // beweeg jezelf: x rechts, y omhoog, z vooruit (in je kijkrichting)
    const cam = M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera;
    cam.getWorldDirection(vooruit); rechts.crossVectors(vooruit, V(0, 1, 0)).normalize();
    ruimte.position.addScaledVector(vooruit, -z * snel).addScaledVector(rechts, -x * snel); ruimte.position.y -= y * snel;
    binnenGrens();
  }
  function binnenGrens() {   // niet verder dan het raster: daarbuiten is alles zwart en ben je de weg kwijt
    ruimte.position.x = T.MathUtils.clamp(ruimte.position.x, -25, 25); ruimte.position.z = T.MathUtils.clamp(ruimte.position.z, -25, 25); ruimte.position.y = T.MathUtils.clamp(ruimte.position.y, -8, 1.5);
  }
  function draai(a) {                   // de wereld draait om je hoofd
    const k = g.worldToLocal((M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera).getWorldPosition(V()));
    ruimte.position.sub(k).applyAxisAngle(V(0, 1, 0), a).add(k); ruimte.rotation.y += a;
  }
  function vlieg(dt, controllers) {
    for (const c of controllers) {
      const pad = c.userData.bron?.gamepad, hand = c.userData.bron?.handedness;
      const knijp = !!pad?.buttons[1]?.pressed;
      if (knijp && !c.userData.kneep) pakOp(c); else if (!knijp && c.userData.kneep) laatLos(c);
      c.userData.kneep = knijp;
      if (!pad || greep.has(c) || (hand === 'right' && M.praat?.kiest?.())) continue;
      const x = pad.axes[2] || 0, y = pad.axes[3] || 0, snel = dt * (pad.buttons[0]?.pressed && !actief.has(c) ? 6 : 2.5);
      if (hand === 'left') { if (Math.hypot(x, y) > 0.15) schuif(x, 0, -y, snel); }
      else {
        if (Math.abs(y) > 0.25 && Math.abs(x) < 0.6) schuif(0, -y, 0, dt * 2);
        if (Math.abs(x) > 0.7 && draaiRust) { draai(Math.sign(x) * Math.PI / 6); draaiRust = false; }
        if (Math.abs(x) < 0.3) draaiRust = true;
      }
    }
  }
  const toetsen = window.STUDIO_TOETSEN ||= new Set();
  if (!window.STUDIO_LUISTERT) {
    window.STUDIO_LUISTERT = true;
    addEventListener('keydown', e => { if (e.target.tagName !== 'INPUT') toetsen.add(e.key.toLowerCase()); });
    addEventListener('keyup', e => toetsen.delete(e.key.toLowerCase()));
  }

  // ── gereedschapsbord (aan de linkerhand, op de pc linksonder) ───────────
  const bord = new T.Group();
  const knoppen = [];
  const knop = (tekst, x, y, b, actie, o) => { const k = M.knop(tekst, b, 0.036, actie, Object.assign({ letter: 0.36 }, o)); k.material.depthTest = false; k.renderOrder = 40; k.position.set(x, y, 0); bord.add(k); knoppen.push(k); return k; };
  const toolKnoppen = GEREEDSCHAP.map(([id, naam], i) => knop(naam, (i % 2) * 0.108 - 0.054, 0.12 - Math.floor(i / 2) * 0.041, 0.104, () => kiesTool(id)));
  knop('Ongedaan', 0.054, 0.12 - 3 * 0.041, 0.104, ongedaan);
  let praatKnop = null, moveKnop = null, kiesKnop = null, springKnop = null;
  function kiesTool(id) { S.tool = id; toolKnoppen.forEach((k, i) => k.userData.aan(GEREEDSCHAP[i][0] === id)); praatKnop?.userData.aan(id === 'praat'); moveKnop?.userData.aan(id === 'verplaats'); kiesKnop?.userData.aan(id === 'kies'); springKnop?.userData.aan(id === 'spring'); if (id !== 'pak' && id !== 'kies') kies(null); }
  const stalen = KLEUREN.map((k, i) => {
    const m = new T.Mesh(new T.CircleGeometry(0.018, 24), M.flat(k, { fog: false, depthTest: false })); m.renderOrder = 41;
    m.position.set((i % 5 - 2) * 0.043, -0.05 - Math.floor(i / 5) * 0.043, 0);
    const ring = new T.Mesh(new T.RingGeometry(0.019, 0.023, 24), M.flat('#fff', { fog: false, depthTest: false })); ring.renderOrder = 41; m.add(ring);
    m.userData.ring = ring; m.userData.hot = v => m.scale.setScalar(v ? 1.25 : 1);
    M.klik(m, () => { S.kleur = i; stalen.forEach((s, j) => { s.userData.ring.visible = j === i; }); dikKnop.material.color.set(k === '#111827' ? '#94a3b8' : k); });
    ring.visible = i === S.kleur; bord.add(m); return m;
  });
  const dikKnop = knop(`Dikte ${S.dikte + 1}`, 0, -0.142, 0.21, () => { S.dikte = (S.dikte + 1) % DIKTES.length; dikKnop.userData.tekst(`Dikte ${S.dikte + 1}`); });
  knop('Ontwerpen', 0, -0.183, 0.21, () => (lade.children.length ? sluitLade() : projecten()));

  knop('Naar het begin', 0, -0.224, 0.21, () => { ruimte.position.set(0, 0, 0); ruimte.rotation.y = 0; M.meld('Je staat weer bij het begin'); });

  // drie meter voor je muur gaan staan (zonder muur: voor het eerste ding)
  function naarSpullen() {
    const tag = Object.keys(data).find(t => data[t].soort === 'muur') || Object.keys(data).find(t => data[t].pos), d = data[tag];
    if (!d) return false;
    const q = d.quat ? new T.Quaternion().fromArray(d.quat) : new T.Quaternion().setFromAxisAngle(V(0, 1, 0), (d.draai || 0) * Math.PI / 180);
    const n = V(0, 0, 1).applyQuaternion(q); n.y = 0; n.normalize();
    const sta = V(d.pos[0], 0, d.pos[2]).addScaledVector(n, 3.2), hoek = -Math.atan2(n.x, n.z);
    ruimte.rotation.y = hoek; ruimte.position.copy(sta).applyAxisAngle(V(0, 1, 0), hoek).negate();
    return true;
  }
  knop('Naar mijn spullen', 0, -0.265, 0.21, () => M.meld(naarSpullen() ? 'Je staat weer bij je spullen' : 'Er staat nog niets'));

  // bovenaan, los van de rest: in deze stand is de rechtertrekker alleen om te praten
  praatKnop = knop('🎤 Praat', -0.054, 0.165, 0.104, () => { kiesTool('praat'); M.meld('Praatstand: houd de rechtertrekker vast'); });

  moveKnop = knop('Verplaats', 0.054, 0.165, 0.104, () => { kiesTool('verplaats'); M.meld('Linkertrekker = vooruit, rechtertrekker = achteruit, langs je wijzer'); });

  kiesKnop = knop('Selecteer', -0.054, 0.206, 0.104, () => { kiesTool('kies'); M.meld('Klik op iets en trek aan de gele grijpers'); });

  springKnop = knop('Spring', 0.054, 0.206, 0.104, () => { kiesTool('spring'); M.meld('Wijs en druk de trekker: je springt erheen'); });

  // ── de ontwerpenlade: project kiezen, dan een model ─────────────────────
  const lade = new T.Group(); lade.position.set(0, 1.55, -1.2); g.add(lade);
  let catalogus = null;
  function sluitLade() { for (const k of [...lade.children]) { lade.remove(k); M.weg(k); k.userData.k = null; ruim(k); } }
  function toonLade(kop2, rijen, terug, blad = 0) {
    sluitLade();
    const perBlad = 14, bladen = Math.max(1, Math.ceil(rijen.length / perBlad));
    const zet = (tekst, x, y, b, actie) => { const k = M.knop(tekst, b, 0.06, actie, { letter: 0.4 }); k.material.depthTest = false; k.renderOrder = 45; k.position.set(x, y, 0); lade.add(k); };
    const titel = M.label(kop2 + (bladen > 1 ? `  (${blad + 1}/${bladen})` : ''), 0.07); titel.material.depthTest = false; titel.renderOrder = 45; titel.position.y = 0.3; lade.add(titel);
    rijen.slice(blad * perBlad, (blad + 1) * perBlad).forEach(([tekst, actie], i) => zet(tekst, (i % 2) * 0.52 - 0.26, 0.21 - Math.floor(i / 2) * 0.068, 0.5, actie));
    if (terug) zet('‹ Projecten', -0.4, -0.29, 0.24, terug);
    if (bladen > 1) zet('Meer ›', 0, -0.29, 0.24, () => toonLade(kop2, rijen, terug, (blad + 1) % bladen));
    zet('Sluiten', 0.4, -0.29, 0.24, sluitLade);
  }
  async function projecten() {
    try { catalogus = await (await fetch('api/ontwerpen', { cache: 'no-store' })).json(); } catch (e) { return M.meld('Geen ontwerpen: ' + e.message); }
    if (!catalogus.length) return M.meld('Geen ontwerpen gevonden op de server');
    toonLade('Ontwerpen', catalogus.map(p => [p.naam, () => toonLade(p.naam, p.items.map(i => [i.titel, () => { sluitLade(); laadOntwerp(i.id); }]), projecten)]), null);
  }
  kiesTool(S.tool);
  g.add(bord);
  function plaatsBord() {
    const links = M.test.controllers.find(c => c.userData.bron?.handedness === 'left');
    if (links && bord.parent !== links) { links.add(bord); bord.position.set(-0.265, 0.24, -0.05); bord.rotation.set(0, 0, 0); }
    else if (!M.renderer.xr.isPresenting) {
      if (bord.parent !== g) g.add(bord);
      const cam = M.camera; bord.position.set(-0.62, -0.08, -1).applyQuaternion(cam.quaternion).add(g.worldToLocal(cam.getWorldPosition(V()))); bord.quaternion.copy(cam.quaternion);
    }
  }
  M.weggaan = () => { weg = true; bord.parent?.remove(bord); ruim(bord); M.gereedschap = null; };

  let klok = 0, meldde = false;
  window.STUDIO_HUIDIG = { data, tool: kiesTool, ongedaan, ruimte, bord, beeld, lade, laadOntwerp };   // voor tests en web/live
  haal();
  return {
    ruimte,                        // praat.js: wijzen, oplichten en namen werken hierbinnen
    vlieg,
    update(dt) {
      if ((klok += dt) > 0.7) { klok = 0; haal(); }
      if (S.zoek && naarSpullen()) S.zoek = false;
      if (!M.renderer.xr.isPresenting) {
        const t = k => toetsen.has(k) ? 1 : 0;
        schuif(t('d') - t('a'), t('e') - t('q'), t('w') - t('s'), dt * 2.5);
      }
      plaatsBord();
      for (const [bron, a] of actief) {
        if (!BEWEEG[a.soort]) continue;
        const s = bron === 'muis' ? muis.clone() : straalVan(bron);
        // rechtertrekker stil op een object houden = praten erover (bewegen = slepen)
        if (a.soort === 'sleep' && !a.los && bron !== 'muis' && bron.userData.bron?.handedness === 'right' && performance.now() - a.sinds > 350 && M.praat?.begin(bron, null)) { actief.delete(bron); continue; }
        BEWEEG[a.soort](a, s, naarRuimte(s));
      }
      werkGreep(dt);
      if (hulp.visible) {             // hoekpunten groeien mee met de afstand, anders zijn ze van ver niet te raken
        const k = kop();
        for (const m of hoeken) m.scale.setScalar(Math.max(1, m.position.distanceTo(k) / 1.2));
      }
      S.pos = ruimte.position.toArray(); S.hoek = ruimte.rotation.y;
      if (!meldde && M.renderer.xr.isPresenting) { meldde = true; M.meld('Links: vliegen · rechts: draaien en omhoog · grijpknop: pakken · A: praten'); }
    }
  };
}
})();
