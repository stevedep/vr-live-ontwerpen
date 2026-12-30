/* Plaatjes van Claude in VR: tools/toon.py zet er een klaar (web/claude-beeld.png), dan verschijnt hij voor je neus,
   in elke wereld. "Sluit" haalt hem weg; in het handmenu staat "Plaatje" om hem terug te halen. */
(function () {
'use strict';
const M = window.M, T = window.THREE;
const ST = window.PLAATJE_STAND ||= { versie: null, open: false, foto: null };   // foto: telefoonfoto in plaats van het plaatje van Claude
LIVE.zet('plaatje', ({ groep }) => {
  const bord = new T.Group(); bord.visible = false; groep.add(bord);
  const vlak = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: '#ffffff', fog: false, side: T.DoubleSide, depthTest: false }));
  vlak.renderOrder = 45; vlak.userData.door = true; bord.add(vlak);   // vastpakken: zie pak()
  const sluit = M.knop('Sluit plaatje', 0.22, 0.05, () => { if (bord.visible) { ST.open = false; bord.visible = false; } });
  sluit.material.depthTest = false; sluit.renderOrder = 46; bord.add(sluit);
  let klok = 9, geladen = null, bezig = false, vast = null;
  // trekker vasthouden op het plaatje = verslepen: het hangt dan aan je straal, op de afstand waar je het pakte
  function pak() {
    const c = M.test.controllers.find(x => x.userData.bron?.gamepad?.buttons[0]?.pressed); if (!c) return;
    vast = { c, afstand: Math.max(0.3, c.getWorldPosition(M.V()).distanceTo(bord.getWorldPosition(M.V()))) };
  }
  function sleep() {
    if (!vast.c.userData.bron?.gamepad?.buttons[0]?.pressed) { vast = null; return; }
    const o = vast.c.getWorldPosition(M.V()), r = M.V(0, 0, -1).applyQuaternion(vast.c.getWorldQuaternion(new T.Quaternion()));
    groep.updateWorldMatrix(true, false); bord.position.copy(groep.worldToLocal(o.addScaledVector(r, vast.afstand)));
    bord.lookAt((M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera).getWorldPosition(M.V()));
  }
  M.klik(vlak, () => { if (bord.visible) pak(); });
  function zetNeer() {   // 90 cm voor je, iets naar rechts, op ooghoogte
    const kop = M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera;
    const p = kop.getWorldPosition(M.V()), k = kop.getWorldDirection(M.V()).setY(0).normalize();
    const doel = p.clone().addScaledVector(k, 0.9).add(M.V(-k.z, 0, k.x).multiplyScalar(0.3));
    groep.updateWorldMatrix(true, false); bord.position.copy(groep.worldToLocal(doel)); bord.lookAt(p);
  }
  const gewenst = () => ST.foto || ST.versie;
  function laad() {
    if (bezig) return; bezig = true; const versie = gewenst();
    new T.TextureLoader().load(ST.foto ? 'api/studio/bestand/' + ST.foto : 'claude-beeld.png?v=' + encodeURIComponent(versie), t => {
      t.colorSpace = T.SRGBColorSpace; vlak.material.map?.dispose(); vlak.material.map = t; vlak.material.needsUpdate = true;
      const b = 0.7, h = b * t.image.height / t.image.width; vlak.scale.set(b, h, 1); sluit.position.set(0, -h / 2 - 0.045, 0);
      geladen = versie; bezig = false; zetNeer(); bord.visible = ST.open;
    }, undefined, () => { bezig = false; });
  }
  return { async update(dt) {
    if (vast) sleep();
    if ((klok += dt) > 1.5) {
      klok = 0;
      try {
        const r = await fetch('claude-beeld.png', { method: 'HEAD', cache: 'no-store' });
        const v = r.ok ? r.headers.get('last-modified') + r.headers.get('content-length') : null;
        if (v && v !== ST.versie) { ST.versie = v; ST.foto = null; ST.open = true; M.meld('Claude laat een plaatje zien'); }
      } catch (e) {}
    }
    if (!ST.open) bord.visible = false;
    else if (gewenst() && geladen !== gewenst()) laad();
    else if (geladen && !bord.visible) { zetNeer(); bord.visible = true; }
  } };
});
// terughalen: verbergen en opnieuw openen zet hem weer voor je neus
const toon = foto => { ST.open = false; setTimeout(() => { ST.foto = foto; ST.open = true; }, 100); };
LIVE.menu('plaatje', 'Plaatje', () => { if (ST.versie) toon(null); else M.meld('Nog geen plaatje'); });
LIVE.menu('telefoonfoto', 'Telefoonfoto', async () => {
  const o = (await (await fetch('api/studio', { cache: 'no-store' })).json()).objecten || {};
  const f = Object.entries(o).filter(([tag, x]) => /^foto\d+$/.test(tag) && x.inhoud?.beeld).map(([, x]) => x.inhoud.beeld).sort().pop();
  if (f) toon(f); else M.meld('Nog geen foto van je telefoon');
});
})();
