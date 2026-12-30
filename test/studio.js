// Studio met de nagebootste Quest: tekenen, verven, pakken, uitrekken, vliegen.
//   VR=1 EVAL="$(cat test/studio.js)" node --experimental-websocket test/shot.mjs nu
(async () => {
  // wachten in beelden, niet in tijd: headless tekent onregelmatig en invoer telt pas bij een nieuw beeld
  const sl = ms => new Promise(r => { let n = Math.ceil(ms / 30); const s = M.renderer.xr.getSession(), f = () => --n <= 0 ? r() : s.requestAnimationFrame(f); s.requestAnimationFrame(f); }), T = M.THREE, R = XRD.controllers.right, L = XRD.controllers.left, uit = [];
  M.test.ga('studio'); await sl(1500);
  const st = () => window.STUDIO_HUIDIG, S = window.STUDIO_STAND;
  const w = p => st().ruimte.localToWorld(new T.Vector3(...p));
  const richt = async (p, c = R, o = [0.2, 1.3, -0.2]) => {
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1), w(p).sub(new T.Vector3(...o)).normalize());
    c.position.set(...o); c.quaternion.set(q.x, q.y, q.z, q.w); await sl(250);
  };
  const knop = async (naam, v, c = R) => { c.updateButtonValue(naam, v); await sl(300); };
  const teken = async (a, b) => { await richt(a); await knop('trigger', 1); await richt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); await richt(b); await knop('trigger', 0); await sl(500); };
  const d = () => st().data, tags = () => Object.keys(d()).join(',');
  st().tool('muur'); await teken([-2.2, 0, -3], [2.2, 0, -3]);
  uit.push('muur: ' + tags() + ' ' + JSON.stringify(d().muur1?.maat));
  st().tool('scherm'); await teken([-1.6, 2.1, -3], [0.1, 1.0, -3]);
  uit.push('scherm: ' + JSON.stringify(d().scherm1?.maat) + ' op ' + d().scherm1?.op);
  st().tool('muurverf'); S.kleur = 1; await teken([0.5, 2.3, -3], [1.8, 1.0, -3]);
  uit.push('muurverf punten: ' + d().muur1?.verf?.[0]?.p.length);
  st().tool('verf'); S.kleur = 3; await teken([0.3, 0.6, -2], [1.4, 1.2, -2]);
  uit.push('losse lijn punten: ' + d().lijn1?.punten.length);
  st().tool('pak');
  await richt([-0.8, 1.55, -3]); const voor = [...d().scherm1.pos];
  await knop('squeeze', 1); await richt([-0.8, 1.9, -3]); await knop('squeeze', 0); await sl(400);
  uit.push('grijpen: ' + voor + ' -> ' + d().scherm1.pos);
  const p = d().scherm1.pos, maat = [...d().scherm1.maat];
  await richt(p, R, [0.2, 1.3, -0.2]); await richt(p, L, [-0.2, 1.3, -0.2]);
  await knop('squeeze', 1, R); await knop('squeeze', 1, L);
  R.position.set(0.5, 1.3, -0.2); await sl(500);
  await knop('squeeze', 0, L); await knop('squeeze', 0, R); await sl(500);
  uit.push('twee handen rekken: ' + maat + ' -> ' + d().scherm1.maat);
  const z = st().ruimte.position.clone();
  L.updateAxes('thumbstick', 0, -1); await sl(500); L.updateAxes('thumbstick', 0, 0);
  R.updateAxes('thumbstick', 0, -1); await sl(500); R.updateAxes('thumbstick', 0, 0); await sl(200);
  uit.push('gevlogen: ' + st().ruimte.position.clone().sub(z).toArray().map(n => n.toFixed(2)) + ' · wereld ' + M.test.huidig());
  S.pos = [0, 0, 0]; S.hoek = 0; st().ruimte.position.set(0, 0, 0);
  await richt([0.9, 1.7, -3]); uit.push('wijzen: ' + JSON.stringify(M.praat.wijs(new T.Ray(new T.Vector3(0.2, 1.3, -0.2), w([0.9, 1.7, -3]).sub(new T.Vector3(0.2, 1.3, -0.2)).normalize())).context));
  R.position.set(0.25, 1.2, -0.3); R.quaternion.set(0, 0, 0, 1); L.position.set(-0.25, 1.2, -0.35); L.quaternion.set(0, 0, 0, 1);
  return uit.join('\n');
})()
