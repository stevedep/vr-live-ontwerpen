/* Geluidsmenu: kies een achtergrond (of stilte). Alles wordt live gemaakt uit zuivere tonen en korte tikjes, zonder
   doorlopende ruis. Eigen opnames in data/geluid/ (mp3, ogg, m4a, wav) verschijnen ook in de lijst. */
window.GELUID = (function () {
'use strict';
let ac, uit, galm, klok, volgende = 0, keuze = 'stil', volume = 0.6, speler, eigen = [];
const R = Math.random, kies1 = a => a[Math.floor(R() * a.length)];
try { keuze = localStorage.getItem('vr-geluid') || 'stil'; volume = +(localStorage.getItem('vr-volume') || 0.6); } catch (e) {}

function start() {
  if (ac) { ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  uit = ac.createGain(); uit.gain.value = volume; uit.connect(ac.destination);
  // galm: uitstervende echo's (klinkt alleen mee zolang er een toon is)
  const n = ac.sampleRate * 3.5, b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, 3); }
  galm = ac.createConvolver(); galm.buffer = b; const g = ac.createGain(); g.gain.value = 0.28; galm.connect(g); g.connect(uit);
}
/* een toon: f Hz, na `op` s, duur s, sterkte, links/rechts -1..1 */
function toon(f, op, duur, vol, pan = 0, o = {}) {
  const t = ac.currentTime + op, os = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner();
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.naar) os.frequency.exponentialRampToValueAtTime(o.naar, t + duur);
  const aan = o.aan || 0.012;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + aan); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(duur, aan + 0.01));
  p.pan.value = pan; os.connect(g); g.connect(p); p.connect(uit); if (!o.droog) p.connect(galm);
  os.start(t); os.stop(t + duur + 0.05);
}
const PENTA = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784];
/* elke achtergrond: functie die een stukje plant en teruggeeft na hoeveel seconden het volgende komt */
const SOORTEN = {
  piano: { naam: 'Rustige piano', f() {
    const pan = R() - 0.5, i = Math.floor(R() * 6);
    for (const [j, n] of (R() < 0.3 ? [0, 2, 4] : [0]).entries()) { const f = PENTA[Math.min(8, i + n)]; toon(f, j * 0.09, 3.5, 0.16, pan); toon(f * 2, j * 0.09, 1.6, 0.04, pan); toon(f * 3, j * 0.09, 0.7, 0.015, pan); }
    if (R() < 0.25) toon(kies1(PENTA.slice(0, 4)) / 2, 0, 5, 0.12, 0);
    return 0.7 + R() * 1.8; } },
  schalen: { naam: 'Klankschalen', f() {
    const f = kies1([174.6, 220, 261.6, 329.6]), pan = R() * 1.4 - 0.7;
    for (const [m, v] of [[1, 0.17], [1.004, 0.13], [2.76, 0.05], [5.4, 0.018]]) toon(f * m, 0, 11 / Math.sqrt(m), v, pan, { aan: 0.05 });
    return 4 + R() * 4; } },
  vogels: { naam: 'Vogeltuin', f() {
    const pan = R() * 1.8 - 0.9, soort = Math.floor(R() * 3), v = 0.03 + R() * 0.07;
    if (soort === 0) for (let i = 0; i < 3 + R() * 4; i++) { const f = 3000 + R() * 1500; toon(f, i * 0.12, 0.08, v, pan, { naar: f * (0.7 + R() * 0.6) }); }
    else if (soort === 1) { toon(2300, 0, 0.22, v, pan, { naar: 2500, aan: 0.04 }); toon(1850, 0.3, 0.35, v, pan, { naar: 1750, aan: 0.05 }); }
    else for (let i = 0; i < 9; i++) toon(4200 + (i % 2) * 500, i * 0.06, 0.05, v * 0.7, pan);
    return 0.4 + R() * 2.2; } },
  zomeravond: { naam: 'Zomeravond met krekels', f() {
    for (let s = 0; s < 1.6; s += 0.42) for (let i = 0; i < 4; i++) { toon(4500, s + i * 0.028, 0.02, 0.022, -0.6, { aan: 0.004, droog: true }); toon(3900, s + 0.19 + i * 0.033, 0.022, 0.014, 0.7, { aan: 0.004, droog: true }); }
    if (R() < 0.12) { toon(420, 0.3, 0.45, 0.09, 0.4, { naar: 390, aan: 0.08 }); toon(400, 0.95, 0.8, 0.09, 0.4, { naar: 360, aan: 0.1 }); }
    return 1.7; } },
  haardvuur: { naam: 'Haardvuur', f() {
    for (let i = 0; i < 14; i++) toon(600 + R() * R() * 5000, R() * 1, 0.006 + R() * 0.018, 0.015 + R() * R() * 0.22, R() * 0.6 - 0.3, { type: 'triangle', aan: 0.001, naar: 200 + R() * 400, droog: true });
    if (R() < 0.3) toon(90 + R() * 50, R(), 0.2, 0.2, 0, { naar: 50, droog: true });
    return 1; } },
  speeldoos: { naam: 'Speeldoos', f() {
    let t = 0; const pan = 0.2;
    for (const n of kies1([[4, 6, 7, 6, 4, 3, 2], [7, 8, 7, 4, 6, 4, 2], [2, 4, 6, 7, 8, 6, 4], [0, 2, 4, 2, 3, 1, 0]])) { toon(PENTA[n] * 2, t, 1.4, 0.09, pan); toon(PENTA[n] * 6, t, 0.25, 0.012, pan); t += 0.38; }
    return t + 0.8; } }
};

function stilEigen() { if (speler) { speler.pause(); speler.removeAttribute('src'); } }
function zet(k) {
  keuze = k; try { localStorage.setItem('vr-geluid', k); } catch (e) {}
  start(); stilEigen(); volgende = 0;
  if (k.startsWith('eigen:')) { speler = speler || new Audio(); speler.loop = true; speler.volume = volume; speler.src = 'api/geluid/' + encodeURIComponent(k.slice(6)); speler.play().catch(() => {}); }
}
function zetVolume(v) {
  volume = Math.max(0.05, Math.min(1, v)); try { localStorage.setItem('vr-volume', volume); } catch (e) {}
  if (uit) uit.gain.value = volume; if (speler) speler.volume = volume;
}
function tik() { const s = SOORTEN[keuze]; if (ac && s && ac.currentTime >= volgende) volgende = ac.currentTime + s.f(); }
function begin() { start(); if (!klok) { klok = setInterval(tik, 100); if (keuze.startsWith('eigen:')) zet(keuze); } }

/* het menu in de wereld, met een knop in de balk */
function maak(M, balk, x) {
  const T = M.THREE, menu = new T.Group(); menu.position.set(0, 1.56, -1.05); menu.visible = false; M.toneel.add(menu);
  const boven = m => { m.material.depthTest = false; m.renderOrder = 32; return m; };
  let knoppen = [];
  function vul() {
    for (const k of knoppen) { menu.remove(k); M.weg(k); k.geometry.dispose(); k.material.map.dispose(); k.material.dispose(); }
    knoppen = [];
    const lijst = [['stil', 'Stil'], ...Object.entries(SOORTEN).map(([k, s]) => [k, s.naam]), ...eigen.map(n => ['eigen:' + n, n.replace(/\.\w+$/, '')])];
    const knop = (tekst, b, px, py, actie, aan) => { const k = boven(M.knop(tekst, b, 0.075, actie, { blijvend: true, letter: 0.4, aan })); k.position.set(px, py, 0); menu.add(k); knoppen.push(k); return k; };
    const kop = boven(M.label('Geluid', 0.075, '#ffd166')); kop.position.set(0, 0.11, 0); menu.add(kop); knoppen.push(kop);
    lijst.forEach(([k, naam], i) => knop(naam, 0.52, 0, -i * 0.082, () => { zet(k); vul(); }, k === keuze));
    const y = -lijst.length * 0.082 - 0.02;
    knop('Zachter', 0.17, -0.18, y, () => zetVolume(volume - 0.15));
    knop('Harder', 0.17, 0, y, () => zetVolume(volume + 0.15));
    knop('Sluit', 0.15, 0.18, y, () => { menu.visible = false; });
  }
  const opener = M.knop('♫ Geluid', 0.15, 0.062, async () => {
    begin(); menu.visible = !menu.visible; if (!menu.visible) return;
    try { const r = await fetch('api/geluiden'); if (r.ok) eigen = await r.json(); } catch (e) {}
    vul();
  }, { blijvend: true, letter: 0.34 });
  opener.position.set(x, 0, 0); opener.userData.naam = 'geluid'; balk.add(opener);
}
return { maak, begin, zet, keuze: () => keuze, soorten: SOORTEN };
})();
