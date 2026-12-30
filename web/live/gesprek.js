/* Het bord met Claude: jouw berichten, mijn antwoorden en per stap wat ik doe (api/stream), nieuwste onderaan.
   Aan of uit met "Gesprek" in het handmenu. Trekker vasthouden op het bord = verplaatsen (zie _sleep.js). */
(function () {
'use strict';
const zichtbaar = () => localStorage.getItem('vr-gesprek') !== 'uit';
LIVE.zet('gesprek', ({ M, id }) => {
  const oud = window.GESPREKBORD;
  if (oud) { oud.parent?.remove(oud); oud.geometry.dispose(); oud.material.map.dispose(); oud.material.dispose(); }
  const bord = window.GESPREKBORD = M.paneel(0.7, 0.9, (g, b, h, d) => {
    if (!d) return;
    M.kaart(g, b, h, d.hot ? '#ffd166' : 'rgba(168,85,247,.8)');
    const regels = (tekst, px) => {
      g.font = M.font(px, 400); const uit = []; let r = '';
      for (const w of String(tekst).split(/\s+/)) { const n = r ? r + ' ' + w : w; if (r && g.measureText(n).width > b - 60) { uit.push(r); r = w; } else r = n; }
      return uit.concat(r);
    };
    let y = h - 70;                                   // van onder naar boven; wat niet past valt bovenaan af
    for (let i = d.regels.length - 1; i >= 0 && y > 100; i--) {
      const m = d.regels[i];
      if (m.wie === 'stap') {                          // een stap: wat, het commando of bestand, en of het lukte
        const cmd = m.cmd || [];
        y -= 30 + cmd.length * 23;
        const [teken, kl] = m.uit === 'fout' ? ['✗', '#fca5a5'] : m.uit === 'bezig' ? ['●', '#fde047'] : ['✓', '#86efac'];
        M.tekst(g, teken, 32, y + 22, 19, kl, 700);
        M.tekst(g, m.tekst, 58, y + 22, 20, '#aab8d0', 600, 'left', b - 88);
        cmd.forEach((x, j) => { g.font = '400 17px Consolas, "Roboto Mono", monospace'; g.fillStyle = '#6ee7b7'; g.textAlign = 'left'; let t = x; while (t.length > 4 && g.measureText(t).width > b - 90) t = t.slice(0, -2); g.fillText(t, 58, y + 45 + j * 23); });
        continue;
      }
      let r = regels(m.tekst, 24);
      const past = Math.floor((y - 80 - 36) / 30);
      if (past < 1) break;
      if (r.length > past) r = r.slice(0, past);
      y -= r.length * 30 + 40;
      M.tekst(g, m.wie === 'claude' ? 'Claude' : 'Jij', 30, y + 26, 21, m.wie === 'claude' ? '#c4b5fd' : '#93c5fd', 700);
      r.forEach((x, j) => M.tekst(g, x, 30, y + 56 + j * 30, 24, '#e8eef7', 400));
    }
    M.tekst(g, 'Claude aan het werk', 30, 46, 30, '#c4b5fd', 700);
    const [status, kleur] = d.wachtend ? ['Verstuurd, komt eraan…', '#fde047'] : d.bezig ? [`${'|/-\\'[d.tik % 4]}  Bezig… laatste stap ${d.stil} s geleden`, '#86efac']
      : d.luistert ? ['Houd de rechtertrekker vast en praat', '#94a3b8'] : ['Claude luistert nu niet', '#94a3b8'];
    M.tekst(g, status, 30, h - 26, 23, kleur, 600);
  }, { leeg: true, ppm: 1066 });
  const opzij = id === 'ontwerp' || id === 'hut';
  bord.position.set(...(opzij ? [2.6, 1.7, 0.35] : [1.5, 1.6, -1.05])); bord.rotation.y = opzij ? -1.45 : -0.8; bord.scale.setScalar(2); bord.visible = zichtbaar();
  M.toneel.add(bord);                                 // op het toneel: blijft bij je als je verspringt
  let laatste = null, sleep = null;
  const teken = () => { if (laatste) bord.zet({ ...laatste, hot: !!sleep?.hot }); };
  sleep = window.SLEEPBAAR(M, bord, id, 'vr-gesprek-plek', teken);

  let klok = 9, vorige = '', loopt = false, tik = 0;
  const haal = u => fetch(u, { cache: 'no-store' }).then(r => r.ok ? r.json() : {});
  return {
    update(dt) {
      bord.visible = zichtbaar();
      sleep.update();
      if ((klok += dt) < 1 || loopt || !bord.visible) return;
      klok = 0; loopt = true;
      Promise.all([haal('api/stream'), haal('api/versie')]).then(([s, v]) => {
        const d = { regels: s.regels?.length ? s.regels : v.gesprek || [], bezig: !!s.bezig, wachtend: v.wachtend, luistert: v.luistert,
          stil: s.bezig ? s.stil : 0, tik: s.bezig ? ++tik : 0 };          // tikt door zolang er gewerkt wordt
        const nu = JSON.stringify(d);
        if (nu !== vorige) { vorige = nu; laatste = d; teken(); }
      }).catch(() => {}).finally(() => { loopt = false; });
    }
  };
});
LIVE.menu('gesprek', 'Gesprek', () => localStorage.setItem('vr-gesprek', zichtbaar() ? 'uit' : 'aan'), { aan: zichtbaar });
})();
