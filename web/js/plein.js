/* Het plein: hier begin je. Poorten naar de andere ruimtes, een klok, en een lucht die met de tijd van de dag meekleurt. */
(function () {
'use strict';
const WERELDEN = window.WERELDEN;
const ONDERSCHRIFT = { studio: ['Leeg', 'bouw je eigen ruimte'], hut: ['Regen', 'kom even zitten'], ontwerp: ['3D', 'productontwerpen'] };

function poort(M, g, id, hoek, straal) {
  const W = WERELDEN[id], p = new M.THREE.Group();
  p.position.set(Math.sin(hoek) * straal, 1.5, -Math.cos(hoek) * straal); p.rotation.y = -hoek; g.add(p);
  const ring = new M.THREE.Mesh(new M.THREE.TorusGeometry(0.34, 0.022, 12, 64), M.flat(W.kleur)); p.add(ring);
  const u = { t: { value: 0 }, k: { value: M.C(W.kleur) }, hot: { value: 0 } };
  const vlies = new M.THREE.Mesh(new M.THREE.CircleGeometry(0.33, 48), new M.THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float t,hot; uniform vec3 k; varying vec2 v; void main(){ float r = length(v), a = atan(v.y,v.x); float s = .5+.5*sin(a*3. + r*11. - t*2.4); float kern = smoothstep(1.,0.,r); vec3 c = mix(k*.25, k*1.2+.15, s*kern + hot*.35); gl_FragColor = vec4(c, .35 + .55*kern + hot*.1);\n#include <colorspace_fragment>\n}'
  })); p.add(vlies);
  const naam = M.label(W.naam, 0.1); naam.position.y = 0.48; p.add(naam);
  const kern = M.paneel(0.82, 0.2, (c, w, h, s) => { if (!s) return; M.tekst(c, s[0], w / 2, h * 0.52, h * 0.46, '#fff', 750, 'center', w); M.tekst(c, s[1] || '', w / 2, h * 0.9, h * 0.24, '#c3d2f2', 500, 'center', w); }, { leeg: true });
  kern.position.y = -0.5; p.add(kern);
  let hot = 0;
  vlies.userData.hot = v => { hot = v ? 1 : 0; };
  M.klik(vlies, () => M.ga(id));
  return { kern, update(dt, t) { u.t.value = t + hoek * 7; u.hot.value += (hot - u.hot.value) * Math.min(1, dt * 8); p.scale.setScalar(1 + u.hot.value * 0.1); ring.rotation.z = t * 0.3; } };
}

WERELDEN.plein = { naam: 'Plein', kleur: '#8fb4ff', maak(g, M) {
  const T = M.THREE, eiland = new T.Group(); eiland.userData.decor = true; g.add(eiland);
  const vloer = new T.Mesh(new T.CircleGeometry(5.2, 72), M.mat('#1b2744', { roughness: 0.9 })); vloer.rotation.x = -Math.PI / 2; eiland.add(vloer);
  for (const [r, o] of [[1.5, 0.5], [3.1, 0.3], [5.15, 0.9]]) { const ring = new T.Mesh(new T.RingGeometry(r, r + 0.025, 96), M.flat('#7ea2ff', { transparent: true, opacity: o })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; eiland.add(ring); }
  const rots = new T.Mesh(new T.ConeGeometry(5.2, 3.4, 40, 3, true), M.mat('#2a2438', { flatShading: true })); rots.rotation.x = Math.PI; rots.position.y = -1.71; eiland.add(rots);
  const sterren = M.stof(eiland, 900, '#cfe0ff', 0.55, () => { const v = M.V(M.R() - 0.5, M.R() * 0.6 - 0.05, M.R() - 0.5).normalize().multiplyScalar(70); return [v.x, v.y, v.z]; });
  const vuurvlieg = Array.from({ length: 140 }, () => M.rondom(1.2, 7, 0.2, 3.5));
  const vv = M.stof(g, 140, '#ffe9a8', 0.035, i => vuurvlieg[i]);

  const klok = M.paneel(3.6, 1.15, (c, w, h, s) => {
    if (!s) return;
    M.tekst(c, s[0], w / 2, h * 0.64, h * 0.66, '#fff', 250, 'center');
    M.tekst(c, s[1], w / 2, h * 0.9, h * 0.15, '#ffffff', 600, 'center', w);
  }, { leeg: true, ppm: 400 });
  klok.position.set(0, 3.25, -5.2); klok.rotation.x = 0.22; g.add(klok);

  const ids = M.VOLGORDE.filter(id => id !== 'plein' && WERELDEN[id]);
  const poorten = ids.map((id, i) => { const p = poort(M, g, id, (i - (ids.length - 1) / 2) * 0.43, 2.7); p.kern.zet(ONDERSCHRIFT[id] || ['', '']); return p; });

  return {
    data(d) {
      const nu = new Date(d.tijd * 1000), uur = nu.getHours(), dag = uur >= 8 && uur < 18, schemer = !dag && uur >= 6 && uur < 21;
      const [top, bot] = dag ? ['#2f74d0', '#b9def7'] : schemer ? ['#3b4f93', '#f0a06a'] : ['#04061a', '#141d3c'];
      M.sfeer(top, bot, 0.004); sterren.punten.visible = !dag && !schemer; M.hemi.intensity = dag ? 1.7 : 1.15;
      const groet = uur < 6 ? 'Goedenacht' : uur < 12 ? 'Goedemorgen' : uur < 18 ? 'Goedemiddag' : 'Goedenavond';
      klok.zet([nu.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }), `${groet} · ${nu.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}`]);
    },
    update(dt, t) {
      poorten.forEach(p => p.update(dt, t));
      for (let i = 0; i < vv.n; i++) { vv.p[i * 3 + 1] = vuurvlieg[i][1] + Math.sin(t * 0.5 + i) * 0.25; vv.p[i * 3] = vuurvlieg[i][0] + Math.sin(t * 0.23 + i * 3) * 0.3; }
      vv.ververs();
    }
  };
} };
})();
