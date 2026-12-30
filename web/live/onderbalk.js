/* De onderbalk (tijd, Plein, Studio, ...) staat standaard uit: alle ruimtes en de tijd staan in het handmenu. Aanzetten met
   "Onderbalk" in het handmenu, of toets B op de pc. Zonder controller in de linkerhand (pc) blijft hij altijd
   in beeld, anders kun je niet wisselen. */
(function () {
'use strict';
const aan = () => localStorage.getItem('vr-onderbalk') === 'aan';
const wissel = () => localStorage.setItem('vr-onderbalk', aan() ? 'uit' : 'aan');
LIVE.zet('onderbalk', ({ M, id }) => {
  const balk = M.toneel.children.find(o => o.isGroup && Math.abs(o.position.y - 0.82) < 0.001);   // het dock uit motor.js
  if (!balk) return null;
  const hand = () => M.renderer.xr.isPresenting && LIVE.handmenu && M.test.controllers.some(c => c.userData.bron?.handedness === 'left');
  return { update() { balk.visible = aan() || !hand(); } };
});
LIVE.menu('onderbalk', 'Onderbalk', wissel, { aan });
if (!window.BALKTOETS) { window.BALKTOETS = true; addEventListener('keydown', e => { if (e.key === 'b' && !e.repeat && e.target.tagName !== 'INPUT') wissel(); }); }
})();
