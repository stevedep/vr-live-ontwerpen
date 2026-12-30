/* Waar zit mijn wens? Een stappenlijst boven op het handmenu (linkerhand): de huidige stap licht op, met de
   seconden per stap. Start zodra een wens binnenkomt (api/versie: wachtend), de stappen komen uit api/stream, en
   opnieuw opbouwen van de wereld betekent dat de aanpassing in de headset staat. Aan of uit: "Voortgang aan/uit". */
(function () {
'use strict';
const STAPPEN = ['Uitschrijven', 'Foto bekijken', 'Onderdeel zoeken', 'Aanpassen', 'Laden in headset'];
const zichtbaar = () => localStorage.getItem('vr-voortgang') !== 'uit';
// in window: blijft staan als de wereld of dit bestand opnieuw geladen wordt
const S = window.VOORTGANG_STAND ||= { stap: -1, begin: 0, sinds: 0, duur: [], klaar: true, totaal: 0, voor: '', wachtte: 0 };
const nu = () => performance.now() / 1000;

function start() { Object.assign(S, { stap: 0, begin: nu(), sinds: nu(), duur: [], klaar: false, totaal: 0 }); }
function naar(i) { if (S.klaar || i <= S.stap) return; S.duur[S.stap] = nu() - S.sinds; S.stap = i; S.sinds = nu(); }
function af() { if (S.klaar) return; S.duur[S.stap] = nu() - S.sinds; S.totaal = nu() - S.begin; S.klaar = true; }
// welke stap hoort bij deze regel van het gespreksbord
function soort(r) {
  const t = `${r.tekst} ${(r.cmd || []).join(' ')}`;
  if (/studio\.py|^Past aan|^Schrijft|\b(add|remove|fix|update|move|shift|recolou?r|hide|change|restore)\b/i.test(t)) return 3;
  if (/praat\.py zeg|headset/i.test(t)) return 'klaar';
  if (/\.(jpg|png)\b/i.test(t)) return 1;
  return 2;
}
function verwerk(versie, stream) {
  const regels = stream.regels || [], i = regels.map(r => r.wie).lastIndexOf('jij'), wens = i < 0 ? '' : regels[i].tekst;
  if (versie.wachtend && !S.wachtte) { start(); S.voor = wens; S.bestanden = JSON.stringify(versie.bestanden); }
  S.wachtte = versie.wachtend;
  if (S.klaar || versie.wachtend) return;
  if (S.stap === 0) { if (wens === S.voor) return; naar(1); }          // de wens is uitgeschreven en bij Claude
  for (const r of regels.slice(i + 1)) {
    if (r.wie !== 'stap') continue;
    const s = soort(r);
    if (s === 'klaar') { if (S.stap >= 1 && S.stap !== 4) af(); } else naar(s);
    if (S.stap === 3 && JSON.stringify(versie.bestanden) !== S.bestanden) naar(4);    // bestand staat klaar: de headset is aan zet
  }
}

function teken(g, b, h, d) {
  if (!d) return;
  const M = window.M;
  M.kaart(g, b, h, 'rgba(168,85,247,.8)');
  M.tekst(g, d.kop, 22, 44, 28, '#c4b5fd', 700, 'left', b - 40);
  STAPPEN.forEach((naam, i) => {
    const y = 66 + i * 46, bezig = !d.klaar && i === d.stap, geweest = i < d.stap || (d.klaar && i <= d.stap);
    if (bezig) M.vak(g, 12, y, b - 24, 40, 10, '#ffd166', '#ffd166');
    const kleur = bezig ? '#111827' : geweest ? '#e8eef7' : '#64748b';
    M.tekst(g, geweest && !bezig ? '✓' : bezig ? '●' : '○', 26, y + 29, 24, bezig ? '#111827' : geweest ? '#86efac' : '#64748b', 700);
    M.tekst(g, naam, 62, y + 29, 24, kleur, bezig ? 700 : 500, 'left', b - 130);
    if (d.duur[i] != null) M.tekst(g, `${d.duur[i]} s`, b - 24, y + 29, 22, kleur, 600, 'right');
  });
}

LIVE.zet('voortgang', ({ M }) => {
  if (!S.klaar && S.stap >= 3) { naar(4); af(); }   // herbouwd: de aanpassing staat er
  const oud = window.VOORTGANGBORD;
  if (oud) { oud.parent?.remove(oud); oud.geometry.dispose(); oud.material.map.dispose(); oud.material.dispose(); }
  const bord = window.VOORTGANGBORD = M.paneel(0.2, 0.19, teken, { ppm: 1800, leeg: true });
  bord.material.depthTest = false; bord.renderOrder = 41; bord.userData.door = true;
  let klok = 9, loopt = false;
  const haal = u => fetch(u, { cache: 'no-store' }).then(r => r.ok ? r.json() : {});
  return {
    update(dt) {
      const menu = LIVE.handmenu; if (!menu) return;                  // boven op het handmenu
      if (bord.parent !== menu) menu.add(bord);
      const boven = Math.max(...menu.children.filter(o => o !== bord).map(o => o.position.y + (o.geometry.parameters.height * o.scale.y) / 2));
      bord.position.set(-0.05, boven + 0.105, 0);
      bord.visible = zichtbaar();
      if ((klok += dt) < 0.5 || loopt) return;
      klok = 0; loopt = true;
      Promise.all([haal('api/versie'), haal('api/stream')]).then(([v, s]) => {
        verwerk(v, s);
        if (!S.klaar && nu() - S.begin > 180) af();                    // geen aanpassing gevolgd: niet eindeloos tellen
        const duur = STAPPEN.map((_, i) => i < S.stap || S.klaar && i <= S.stap ? Math.round(S.duur[i] || 0) : !S.klaar && i === S.stap ? Math.round(nu() - S.sinds) : null);
        const kop = S.stap < 0 ? 'Wacht op je wens' : S.klaar ? `Klaar in ${Math.round(S.totaal)} s` : `Bezig… ${Math.round(nu() - S.begin)} s`;
        bord.zet({ kop, stap: S.stap, klaar: S.klaar, duur });
      }).catch(() => {}).finally(() => { loopt = false; });
    }
  };
});
LIVE.menu('voortgang', 'Voortgang', () => localStorage.setItem('vr-voortgang', zichtbaar() ? 'uit' : 'aan'), { aan: zichtbaar });
})();
