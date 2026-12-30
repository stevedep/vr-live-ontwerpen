/* Een venster verplaatsen in VR: trekker vasthouden op het venster, dan hangt het aan je straal en draait het naar je toe;
   hand naar je toe of van je af = dichterbij of verder. De plek wordt per wereld onthouden (localStorage, sleutel).
   Gebruik: const s = SLEEPBAAR(M, bord, id, 'vr-iets-plek', teken); en in update(): s.update(). s.plek = er was al een plek, s.zetNeer(zij) = voor je neus. */
window.SLEEPBAAR = function (M, bord, id, sleutel, teken = () => {}) {
  const T = M.THREE, V = () => new T.Vector3();
  const plekken = () => { try { return JSON.parse(localStorage.getItem(sleutel)) || {}; } catch (e) { return {}; } };
  const plek = plekken()[id];
  if (plek) { bord.position.fromArray(plek.p); bord.quaternion.fromArray(plek.q); bord.scale.setScalar(plek.s); }
  let vast = null, hot = false;
  const kop = () => (M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera).getWorldPosition(V());
  const ingedrukt = c => !!c.userData.bron?.gamepad?.buttons[0]?.pressed;
  bord.userData.hot = v => { hot = v; teken(); };
  M.klik(bord, () => {
    const c = M.test.controllers.find(x => ingedrukt(x) && x.userData.bron.handedness === 'right') || M.test.controllers.find(ingedrukt);
    if (!c) return;
    c.updateWorldMatrix(true, false);
    const lokaal = c.worldToLocal(bord.getWorldPosition(V()));
    vast = { c, lokaal, afstand: lokaal.length(), arm: Math.max(0.15, c.getWorldPosition(V()).distanceTo(kop())), schaal: bord.scale.x };
    teken();
  });
  return {
    plek: !!plek,
    // de eerste keer: voor je neus, zij = meters naar rechts, ver = afstand
    zetNeer(zij = 0, ver = 1) {
      const p = kop(), k = (M.renderer.xr.isPresenting ? M.renderer.xr.getCamera() : M.camera).getWorldDirection(V()).setY(0).normalize();
      bord.parent.updateWorldMatrix(true, false);
      bord.position.copy(bord.parent.worldToLocal(p.clone().addScaledVector(k, ver).add(new T.Vector3(-k.z, 0, k.x).multiplyScalar(zij)))); bord.lookAt(p);
    },
    get hot() { return hot || !!vast; },
    update() {
      if (!vast) return;
      const { c, lokaal, afstand, arm, schaal } = vast;
      if (!ingedrukt(c)) {
        vast = null; teken();
        localStorage.setItem(sleutel, JSON.stringify({ ...plekken(), [id]: { p: bord.position.toArray(), q: bord.quaternion.toArray(), s: bord.scale.x } }));
        return;
      }
      c.updateWorldMatrix(true, false);
      const k = kop(), rek = Math.max(0.15, c.getWorldPosition(V()).distanceTo(k)) / arm;
      const ver = T.MathUtils.clamp(afstand * rek * rek, 0.5, 6);       // kleine armbeweging, grote verplaatsing
      bord.parent.updateWorldMatrix(true, false);
      bord.position.copy(bord.parent.worldToLocal(c.localToWorld(lokaal.clone().setLength(ver))));
      bord.scale.setScalar(T.MathUtils.clamp(schaal * Math.pow(ver / afstand, 0.6), 0.5, 3));   // dichtbij kleiner, maar wel beter leesbaar
      bord.lookAt(k);
    }
  };
};
