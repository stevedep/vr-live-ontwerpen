/* Ruimtelijk geluid, live gemaakt met WebAudio (geen bestanden).
   Een zwevend akkoord met vijf stemmen die elk om je heen draaien (HRTF), een grote galm,
   en losse geluiden (vogel, druppel, klokje, hartslag) op een plek in de ruimte. */
window.KLANK = (function () {
  'use strict';
  let ac, uit, galm, droog, meter, stemmen = [], aan = true, sfeer = null, tijd = 0, volgende = 0;
  const R = Math.random;
  const ACHTERGROND = false;          // zwevend akkoord en losse geluiden: uit, klonk als suis
  const SFEER = {
    plein:   { akkoord: [65.4, 98, 164.8, 246.9, 392], helder: 1100, los: { klokje: 0.3 } }
  };
  function galmBuffer(sec) {
    const n = ac.sampleRate * sec, b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, 2.8); }
    return b;
  }
  function plek(x, y, z) {
    const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.rolloffFactor = 0.6;
    zet(p, x, y, z); p.connect(droog); const s = ac.createGain(); s.gain.value = 0.7; p.connect(s); s.connect(galm); return p;
  }
  function zet(p, x, y, z) { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }
  function start() {
    if (ac) { ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor(); uit = ac.createGain(); uit.gain.value = aan ? 0.8 : 0; comp.connect(uit);
    meter = ac.createAnalyser(); meter.fftSize = 2048; uit.connect(meter); meter.connect(ac.destination);
    droog = ac.createGain(); droog.connect(comp);
    galm = ac.createConvolver(); galm.buffer = galmBuffer(5); const g = ac.createGain(); g.gain.value = 0.5; galm.connect(g); g.connect(comp);
    for (let i = 0; ACHTERGROND && i < 5; i++) {
      const o1 = ac.createOscillator(), o2 = ac.createOscillator(), filter = ac.createBiquadFilter(), sterkte = ac.createGain(), p = plek(0, 1.6, -3);
      o1.type = 'sine'; o2.type = 'triangle'; o2.detune.value = 7 - i * 3; filter.type = 'lowpass'; filter.frequency.value = 800; sterkte.gain.value = 0.0001;
      o1.connect(filter); o2.connect(filter); filter.connect(sterkte); sterkte.connect(p); o1.start(); o2.start();
      stemmen.push({ o1, o2, filter, sterkte, p, fase: i / 5 * Math.PI * 2, snel: 0.03 + i * 0.008 });
    }
    if (sfeer) kies(sfeer);
  }
  function kies(naam) {
    sfeer = naam; if (!ac) return;
    const s = SFEER[naam], t = ac.currentTime;
    stemmen.forEach((v, i) => {
      v.o1.frequency.setTargetAtTime(s.akkoord[i], t, 1.8); v.o2.frequency.setTargetAtTime(s.akkoord[i] * (i < 2 ? 1 : 2), t, 1.8);
      v.filter.frequency.setTargetAtTime(s.helder, t, 2); v.sterkte.gain.setTargetAtTime(0.085 / (1 + i * 0.3), t, 2);
    });
  }
  function toon(f, naar, duur, vol, p, type = 'sine', wacht = 0) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + wacht;
    o.type = type; o.frequency.setValueAtTime(f, t); if (naar) o.frequency.exponentialRampToValueAtTime(naar, t + duur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, duur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + duur);
    o.connect(g); g.connect(p); o.start(t); o.stop(t + duur + 0.1);
  }
  function geluid(soort, x, y, z) {
    if (!ac || !aan) return;
    const p = plek(x, y, z), s = SFEER[sfeer] || SFEER.plein;
    if (soort === 'vogel') { const f = 2200 + R() * 1800, n = 2 + Math.floor(R() * 4); for (let i = 0; i < n; i++) toon(f * (1 + R() * 0.2), f * (0.7 + R() * 0.7), 0.09 + R() * 0.08, 0.09, p, 'sine', i * 0.13); }
    else if (soort === 'druppel') toon(500 + R() * 500, 1500 + R() * 900, 0.11, 0.14, p);
    else if (soort === 'klokje') { const f = s.akkoord[1 + Math.floor(R() * 4)] * 4; toon(f, 0, 2.6, 0.07, p); toon(f * 2.01, 0, 1.6, 0.025, p); }
    else if (soort === 'hart') { toon(70, 45, 0.3, 0.35, p); toon(65, 42, 0.26, 0.22, p, 'sine', 0.28); }
    setTimeout(() => p.disconnect(), 6000);
  }
  const pos = { x: 0, y: 0, z: 0 };
  // elk beeld: luisteraar op je hoofd, stemmen draaien om je heen, losse geluiden op willekeurige plekken
  function werkBij(dt, camera, stemSpreekt) {
    if (!ac) return;
    tijd += dt;
    const m = camera.matrixWorld.elements, l = ac.listener;
    pos.x = m[12]; pos.y = m[13]; pos.z = m[14];
    if (l.positionX) {
      l.positionX.value = m[12]; l.positionY.value = m[13]; l.positionZ.value = m[14];
      l.forwardX.value = -m[8]; l.forwardY.value = -m[9]; l.forwardZ.value = -m[10]; l.upX.value = m[4]; l.upY.value = m[5]; l.upZ.value = m[6];
    } else { l.setPosition(m[12], m[13], m[14]); l.setOrientation(-m[8], -m[9], -m[10], m[4], m[5], m[6]); }
    stemmen.forEach((v, i) => { const a = v.fase + tijd * v.snel * (i % 2 ? -1 : 1) * 2; zet(v.p, Math.sin(a) * 4, 1.6 + Math.sin(a * 0.7 + i) * 1.5, Math.cos(a) * 4); });
    // de muziek zakt als de stem praat
    droog.gain.setTargetAtTime(stemSpreekt ? 0.55 : 1, ac.currentTime, 0.4);
    volgende -= dt;
    if (ACHTERGROND && volgende <= 0 && sfeer) {
      volgende = 0.25;
      for (const [soort, perSec] of Object.entries(SFEER[sfeer].los)) if (R() < perSec * 0.25) { const a = R() * Math.PI * 2, r = 2 + R() * 6; geluid(soort, Math.sin(a) * r, 0.3 + R() * 3.5, Math.cos(a) * r); }
    }
  }
  return {
    start, kies, geluid, werkBij,
    regen() {}, waai() {},          // geen doorlopende ruis (wind, regen): dat klonk als suis
    zetAan(v) { aan = v; if (uit) uit.gain.setTargetAtTime(v ? 0.8 : 0, ac.currentTime, 0.2); },
    isAan: () => aan,
    niveau() { if (!meter) return 0; const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); }
  };
})();
