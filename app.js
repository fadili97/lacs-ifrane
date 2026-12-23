import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { Line2 } from './lib/lines/Line2.js';
import { LineMaterial } from './lib/lines/LineMaterial.js';
import { LineGeometry } from './lib/lines/LineGeometry.js';

const $ = id => document.getElementById(id), app = $('app');
const calme = matchMedia('(prefers-reduced-motion:reduce)').matches;
const nb = (v, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
// limites plus basses que la recommandée en bleus, recommandée en jaune, plus hautes en tons chauds
const BAS = ['#4cc9f0', '#8be9c8', '#b8f2ff'], HAUT = ['#ff9f1c', '#ff5d5d', '#e07bff', '#ff8fc7'], REC = '#ffd60a';
const el = (t, props = {}, ...enfants) => { const e = Object.assign(document.createElement(t), props); e.append(...enfants); return e; };

/* ------------------------------------------------------------ mot de passe : en ligne, les fichiers de data/ sont chiffrés (voir SCRIPTS/chiffrer.mjs) */
let cle = null;
const clair = async b => cle ? crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, cle, b.slice(12)) : b;
const json = b => JSON.parse(new TextDecoder().decode(b));
async function deverrouille() {
  const r = await fetch('data/cle.json', { cache: 'no-cache' }), brut = await (await fetch('data/lacs.json', { cache: 'no-cache' })).arrayBuffer();
  if (r.status === 404) return json(brut);
  const { sel, tours } = await r.json(), s = Uint8Array.from(atob(sel), c => c.charCodeAt(0));
  const essaie = async m => {
    const b = await crypto.subtle.importKey('raw', new TextEncoder().encode(m), 'PBKDF2', false, ['deriveKey']);
    cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: s, iterations: tours, hash: 'SHA-256' }, b, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const i = json(await clair(brut)); sessionStorage.setItem('lacs', m); return i;
  };
  try { const m = sessionStorage.getItem('lacs'); if (m) return await essaie(m); } catch { sessionStorage.removeItem('lacs'); }
  $('verrou').hidden = false; $('mdp').focus();
  return new Promise(ok => { $('verrou').onsubmit = async e => {
    e.preventDefault(); $('refus').textContent = ''; $('entrer').disabled = true;
    try { const i = await essaie($('mdp').value.trim()); $('verrou').hidden = true; ok(i); } catch { $('refus').textContent = 'Mot de passe incorrect. Réessayez.'; $('mdp').select(); }
    $('entrer').disabled = false;
  }; });
}
const index = await deverrouille();

/* ------------------------------------------------------------ carte */
const sat = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const plan = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const centre = l => [(l.coins[0][0] + l.coins[2][0]) / 2, (l.coins[0][1] + l.coins[2][1]) / 2];
const bornes = index.lacs.reduce((b, l) => l.coins.reduce((b, c) => b.extend(c), b), new maplibregl.LngLatBounds());
const carte = new maplibregl.Map({
  container: 'carte', bounds: bornes, fitBoundsOptions: { padding: { top: 60, bottom: 90, left: 70, right: 110 } }, attributionControl: { compact: true },
  style: { version: 8, sources: {
    sat: { type: 'raster', tiles: [sat], tileSize: 256, maxzoom: 18, attribution: 'Image © Esri, Maxar, Earthstar Geographics' },
    plan: { type: 'raster', tiles: [plan], tileSize: 256, maxzoom: 19, attribution: '© contributeurs OpenStreetMap' },
    contours: { type: 'geojson', data: index.contours } },
  layers: [{ id: 'nuit', type: 'background', paint: { 'background-color': '#22312f' } }, { id: 'sat', type: 'raster', source: 'sat' }, { id: 'plan', type: 'raster', source: 'plan', layout: { visibility: 'none' } },
    { id: 'fond', type: 'fill', source: 'contours', filter: ['get', 'rec'], paint: { 'fill-color': '#1aa3c7', 'fill-opacity': .45 } },
    { id: 'autres', type: 'line', source: 'contours', filter: ['!', ['get', 'rec']], minzoom: 11.5, paint: { 'line-color': '#fff', 'line-width': 1, 'line-opacity': .7 } },
    { id: 'rec', type: 'line', source: 'contours', filter: ['get', 'rec'], paint: { 'line-color': REC, 'line-width': 2.5 } }] }
});
carte.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
carte.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
for (const [b, f] of [['fSat', 'sat'], ['fPlan', 'plan']]) $(b).onclick = () => {
  for (const [c, g] of [['fSat', 'sat'], ['fPlan', 'plan']]) { $(c).setAttribute('aria-pressed', g === f); carte.setLayoutProperty(g, 'visibility', g === f ? 'visible' : 'none'); }
  $('carte').classList.toggle('plan', f === 'plan');
};
const sur = (id, oui) => document.querySelectorAll(`[data-lac="${id}"]`).forEach(e => e.classList.toggle('sur', oui));
for (const l of index.lacs) {
  const ouvre = () => { location.hash = l.id; };
  const lien = el('button', { type: 'button', onclick: ouvre }, el('span', { className: 'nomLac', textContent: l.titre }), el('small', { textContent: `Commune ${l.commune}, ${l.n} limites` }), el('b', { textContent: `${nb(l.rec.surface)} ha` }));
  // lacs voisins : étiquettes écartées de quelques pixels
  const m = el('button', { type: 'button', className: 'repere' + (l.id === 'hachlef' ? ' gauche' : ''), textContent: l.titre.replace(/^(Aguelmame|Dayat|Lac) /, ''), onclick: ouvre, ariaLabel: `Ouvrir ${l.titre} en 3D` });
  for (const e of [lien, m]) { e.dataset.lac = l.id; e.onmouseenter = () => sur(l.id, true); e.onmouseleave = () => sur(l.id, false); }
  $('liste').append(el('li', {}, lien));
  new maplibregl.Marker({ element: m, anchor: m.classList.contains('gauche') ? 'right' : 'left', offset: { amghas1: [-8, -20], amghas2: [-8, 0], amghas3: [-8, 20], azougagh: [-8, -6], ntaghlouine: [-8, 10] }[l.id] || [m.classList.contains('gauche') ? 8 : -8, 0] }).setLngLat(centre(l)).addTo(carte);
}

/* ------------------------------------------------------------ 3D */
const rendu = new THREE.WebGLRenderer({ canvas: $('c3d'), antialias: true }); rendu.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene(); scene.background = new THREE.Color('#b9cdd3'); scene.fog = new THREE.Fog('#b9cdd3', 2500, 9000);
const cam = new THREE.PerspectiveCamera(42, 1, 5, 20000); cam.up.set(0, 0, 1);
const orb = new OrbitControls(cam, rendu.domElement); orb.enableDamping = !calme; orb.maxPolarAngle = 1.45; orb.screenSpacePanning = false; orb.listenToKeyEvents($('c3d'));
scene.add(new THREE.HemisphereLight('#f4fbff', '#6d6a5c', 2.1)); const soleil = new THREE.DirectionalLight('#fff3dc', 2.2); soleil.position.set(-1, .8, 1.1); scene.add(soleil);
let L = null, monde = null, U = null, anim = null, choix = null, tourne = false;
const cache = new Map();

async function octets(url, avance) {
  const r = await fetch(url); if (!r.ok) throw new Error(url); const lect = r.body.getReader(), m = []; let n = 0;
  for (;;) { const { done, value } = await lect.read(); if (done) break; m.push(value); n += value.length; avance(n); }
  return new Blob(m);
}
async function charge(id) {
  if (cache.has(id)) return cache.get(id);
  const vu = [0, 0], dit = i => n => { vu[i] = n; $('chargement').style.setProperty('--p', Math.min(100, (vu[0] + vu[1]) / 32000) + '%'); };
  const D = json(await clair(await (await fetch(`data/${id}.json`)).arrayBuffer()));
  const [bin, img] = await Promise.all([octets(`data/${id}.bin`, dit(0)), octets(`data/${id}.webp`, dit(1))]);
  D.q = new Uint16Array(await clair(await bin.arrayBuffer())); D.img = await createImageBitmap(new Blob([await clair(await img.arrayBuffer())], { type: 'image/webp' }), { imageOrientation: 'flipY' });
  const r = D.variantes.findIndex(v => v.recommandee), cr = D.variantes[r].cote; let b = 0, h = 0;
  D.variantes.forEach((v, i) => { v.couleur = i === r ? REC : (v.cote < cr || (v.cote === cr && v.surface < D.variantes[r].surface)) ? BAS[b++ % 3] : HAUT[h++ % 4]; });
  cache.set(id, D); return D;
}
const haut = (x, y) => { // altitude du sol affiché, au-dessus de zmin
  const [nx, ny] = L.grille, u = Math.min(Math.max(x / L.taille[0], 0), 1) * (nx - 1), v = Math.min(Math.max(1 - y / L.taille[1], 0), 1) * (ny - 1), i = Math.min(u | 0, nx - 2), j = Math.min(v | 0, ny - 2), a = u - i, b = v - j;
  const z = (i, j) => { const q = L.q[j * nx + i]; return q === 65535 ? 0 : q * L.ech; };
  return (z(i, j) * (1 - a) + z(i + 1, j) * a) * (1 - b) + (z(i, j + 1) * (1 - a) + z(i + 1, j + 1) * a) * b;
};
function masque(v) { // intérieur de la limite choisie (rouge) et de la recommandée (vert)
  const k = 1024 / Math.max(...L.taille), c = el('canvas', { width: Math.round(L.taille[0] * k), height: Math.round(L.taille[1] * k) }), g = c.getContext('2d'); g.globalCompositeOperation = 'lighter';
  for (const [w, col] of [[v, '#f00'], [L.variantes.find(w => w.recommandee), '#0f0']]) { g.fillStyle = col; g.beginPath(); w.contour.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * k, c.height - y * k)); g.fill(); }
  U.uMasque.value?.dispose(); U.uMasque.value = new THREE.CanvasTexture(c); U.uEcart.value = v.recommandee ? 0 : 1;
}
function construit(D) {
  if (monde) { scene.remove(monde); monde.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
  L = D; monde = new THREE.Group(); monde.position.set(-D.taille[0] / 2, -D.taille[1] / 2, 0); scene.add(monde);
  const [nx, ny] = D.grille, n = nx * ny, p = new Float32Array(n * 3), uv = new Float32Array(n * 2), f = new Float32Array(n), ix = [];
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    const q = D.q[k], e = D.q[n + k]; p[3 * k] = i / (nx - 1) * D.taille[0]; p[3 * k + 1] = (1 - j / (ny - 1)) * D.taille[1]; p[3 * k + 2] = q === 65535 ? 0 : q * D.ech; uv[2 * k] = i / (nx - 1); uv[2 * k + 1] = 1 - j / (ny - 1); f[k] = e === 65535 ? 1e5 : e * D.ech;
    if (i && j) { const a = k - nx - 1, b = k - nx, c = k - 1; if (D.q[a] !== 65535 && D.q[b] !== 65535 && D.q[c] !== 65535 && q !== 65535) ix.push(a, c, b, b, c, k); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('atteint', new THREE.BufferAttribute(f, 1)); g.setIndex(ix); g.computeVertexNormals();
  const t = new THREE.Texture(D.img); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = rendu.capabilities.getMaxAnisotropy(); t.needsUpdate = true;
  U = { uNiveau: { value: 0 }, uMasque: { value: null }, uEcart: { value: 0 }, uTemps: { value: 0 } };
  const m = new THREE.MeshLambertMaterial({ map: t });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute float atteint;uniform float uNiveau;varying float vProf;varying vec2 vXY;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'bool mouille=atteint<=uNiveau&&position.z<=uNiveau;vProf=mouille?uNiveau-position.z:-max(max(atteint,position.z)-uNiveau,.02);vec3 objectNormal=mouille?vec3(0.,0.,1.):normal;').replace('#include <begin_vertex>', 'vec3 transformed=position;if(mouille)transformed.z=uNiveau;vXY=position.xy;');
    s.fragmentShader = 'uniform sampler2D uMasque;uniform float uEcart,uTemps;varying float vProf;varying vec2 vXY;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec4 mq=texture2D(uMasque,vMapUv);float ecart=uEcart*abs(step(.5,mq.r)-step(.5,mq.g));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.2,.01),ecart*.5);
      if(vProf>0.){float o=sin(vXY.x*.21+uTemps)*sin(vXY.y*.17-uTemps*.8)*.5+sin((vXY.x+vXY.y)*.09+uTemps*.6)*.5;
        vec3 clair=vec3(.05,.33,.4),fond=vec3(.008,.085,.14);float k=1.-exp(-vProf*.9);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(clair,fond,k)+o*.012,.55+.4*k);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.9,.95),(1.-smoothstep(0.,.07,vProf))*.6);}`);
  };
  monde.add(new THREE.Mesh(g, m));
  const H = Math.max(3, Math.min(9, Math.max(...D.taille) * .005));
  for (const v of D.variantes) { // limite drapée sur le terrain, plus un voile vertical
    const pts = [], C = v.contour; for (let i = 0; i < C.length - 1; i++) { const [a, b] = [C[i], C[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (let s = 0; s < n; s++) pts.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]); } pts.push(C.at(-1));
    const z = pts.map(([x, y]) => Math.max(haut(x, y), v.cote - D.zmin)), lp = [], vp = [], vi = [];
    pts.forEach(([x, y], i) => { lp.push(x, y, z[i] + .5); vp.push(x, y, z[i], x, y, z[i] + H); if (i) { const k = 2 * i; vi.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    const lg = new LineGeometry(); lg.setPositions(lp); v.trait = new Line2(lg, new LineMaterial({ color: v.couleur, linewidth: 3, transparent: true })); v.trait.computeLineDistances();
    const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); vg.setAttribute('h', new THREE.Float32BufferAttribute(vp.map((_, i) => i).filter(i => i % 3 === 0).map((_, i) => i % 2), 1)); vg.setIndex(vi);
    const vm = new THREE.MeshBasicMaterial({ color: v.couleur, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    vm.onBeforeCompile = s => { s.vertexShader = 'attribute float h;varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvH=h;'); s.fragmentShader = 'varying float vH;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a*=.6*(1.-vH)+.06;'); };
    v.voile = new THREE.Mesh(vg, vm); v.voile.renderOrder = 2; v.trait.renderOrder = 3; monde.add(v.trait, v.voile);
  }
  relief(); taille();
}
const relief = () => { const k = +$('relief').value; $('reliefV').textContent = nb(k, k % 1 ? 1 : 0); if (monde) monde.scale.z = k; };
$('relief').oninput = () => { relief(); vise(); };
const vise = () => { orb.target.set(0, 0, (L.variantes.find(v => v.recommandee).cote - L.zmin) * monde.scale.z); };
function vue(dessus) {
  const d = Math.max(L.taille[0] / Math.max(cam.aspect, .8), L.taille[1]) * (dessus ? 1.42 : 1.02); vise();
  const but = dessus ? new THREE.Vector3(0, -d * .02, d) : new THREE.Vector3(-d * .28, -d * .8, d * .58); but.add(orb.target);
  if (calme) { cam.position.copy(but); return; }
  const de = cam.position.clone(), t0 = performance.now(); vol = t => { const k = Math.min((t - t0) / 900, 1), e = 1 - (1 - k) ** 3; cam.position.lerpVectors(de, but, e); if (k === 1) vol = null; };
}
let vol = null;
$('vDessus').onclick = () => { arrete(); vue(true); }; $('vOblique').onclick = () => { arrete(); vue(false); };
const arrete = () => { tourne = false; $('vTour').setAttribute('aria-pressed', false); };
$('vTour').onclick = () => { tourne = !tourne; $('vTour').setAttribute('aria-pressed', tourne); };
orb.addEventListener('start', () => { vol = null; });
function taille() { const r = $('scene').getBoundingClientRect(); rendu.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); L?.variantes.forEach(v => v.trait.material.resolution.set(r.width, r.height)); }
const obs = new ResizeObserver(taille); obs.observe($('scene'));
rendu.setAnimationLoop(t => {
  if (app.dataset.vue !== 'lac' || !L) return;
  vol?.(t); anim?.(t); orb.autoRotate = tourne; orb.autoRotateSpeed = .9; orb.update(); if (!calme) U.uTemps.value = t / 700;
  $('nord').style.transform = `rotate(${orb.getAzimuthalAngle()}rad)`; rendu.render(scene, cam);
});

/* ------------------------------------------------------------ panneau du lac */
const ngm = c => (L.dzQualite === 'borne' || L.dzQualite === 'cale') ? `${nb(c + L.dz, 2)} m` : `≈ ${nb(c + L.dz, 1)} m`;
const surf = c => L.courbe[Math.min(Math.max(Math.floor((c - L.cote0) / .05 + 1e-3), 0), L.courbe.length - 1)];
function niveau(c) { $('niveau').value = c; U.uNiveau.value = c - L.zmin; $('eCote').textContent = ngm(c); const s = surf(c); $('eSurf').textContent = s < .05 ? 'Lac à sec' : `${nb(s)} ha en eau`; }
function vers(c, duree = 1400) {
  const de = +$('niveau').value, t0 = performance.now(); if (calme) return niveau(c);
  anim = t => { const k = Math.min((t - t0) / duree, 1), e = k * k * (3 - 2 * k); niveau(de + (c - de) * e); if (k === 1) { anim = null; $('monter').textContent = "Faire monter l'eau"; } };
}
$('niveau').oninput = e => { anim = null; $('monter').textContent = "Faire monter l'eau"; niveau(+e.target.value); };
$('monter').onclick = () => {
  if (anim) { anim = null; $('monter').textContent = "Faire monter l'eau"; return; }
  const h = +$('niveau').max; niveau(+$('niveau').min); vers(h, 9000); $('monter').textContent = 'Arrêter';
};
function choisit(v, eau = true) {
  choix = v; const r = L.variantes.find(w => w.recommandee);
  $('variantes').childNodes.forEach((b, i) => { const oui = L.variantes[i] === v; b.setAttribute('aria-checked', oui); b.tabIndex = oui ? 0 : -1; });
  for (const w of L.variantes) { const oui = w === v; w.voile.visible = oui || w.recommandee; w.voile.material.opacity = oui ? 1 : .45; w.trait.material.linewidth = oui ? 5 : w.recommandee ? 3.5 : 1.8; w.trait.material.opacity = oui || w.recommandee ? 1 : .75; w.trait.position.z = oui ? .7 : w.recommandee ? .35 : 0; }
  masque(v); const d = v.surface - r.surface, gain = $('detail'); gain.replaceChildren(
    el('strong', { textContent: v.titre }), el('p', { textContent: v.texte }),
    el('dl', {}, el('dt', { textContent: 'Altitude NGM' }), el('dd', { textContent: ngm(v.cote) }), el('dt', { textContent: 'Surface' }), el('dd', { textContent: `${nb(v.surface, 2)} ha` }), el('dt', { textContent: 'Périmètre' }), el('dd', { textContent: `${nb(v.perimetre / 1000, 2)} km` }),
      ...(v === r ? [] : [el('dt', {}, el('span', { className: 'gain' }), 'Écart'), el('dd', { textContent: `${d > 0 ? '+' : '−'}${nb(Math.abs(d), 2)} ha par rapport à la limite recommandée` })])));
  if (eau) vers(v.cote);
}
function panneau() {
  $('lNom').textContent = L.titre; $('lInfo').textContent = `Commune ${L.commune}. Survol du ${L.date}.`; $('lPhrase').textContent = L.phrase;
  const mn = L.eau ? L.eau.niveau : L.cote0 + .1, mx = Math.max(...L.variantes.map(v => v.cote)); Object.assign($('niveau'), { min: mn.toFixed(2), max: mx.toFixed(2) });
  $('reperes').replaceChildren(...L.variantes.map(v => { const i = el('i', { title: v.titre }); i.style.cssText = `left:${(v.cote - mn) / (mx - mn) * 100}%;background:${v.couleur}`; return i; }));
  const grand = Math.max(...L.variantes.map(v => v.surface));
  $('variantes').replaceChildren(...L.variantes.map((v, i) => {
    const p = el('span', { className: 'p' }), b = el('i'), c = el('button', { type: 'button', onclick: () => choisit(v), ariaLabel: `${v.titre}, ${nb(v.surface)} hectares${v.recommandee ? ', recommandée' : ''}` }, p, el('span', { className: 't' }, v.titre, ...(v.recommandee ? [el('em', { textContent: 'Recommandée' })] : [])), el('span', { className: 's', textContent: `${nb(v.surface)} ha` }), el('span', { className: 'b' }, b));
    p.style.background = v.couleur; b.style.width = v.surface / grand * 100 + '%'; c.setAttribute('role', 'radio');
    c.onkeydown = e => { const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!k) return; e.preventDefault(); const w = L.variantes[(i + k + L.variantes.length) % L.variantes.length]; choisit(w); $('variantes').childNodes[L.variantes.indexOf(w)].focus(); };
    return c;
  }));
  const pz = L.precisionZ ? ` Erreur en altitude du modèle : environ ${Math.round(L.precisionZ * 100)} cm.` : '';
  $('lReserve').textContent = { borne: 'Altitudes rattachées au nivellement général.', cale: 'Altitudes rattachées au nivellement général.', environ: 'Altitudes provisoires, à 10 cm près : le rattachement au nivellement reste à confirmer.', estime: "Altitudes provisoires, à 60 cm près : aucun repère officiel n'a encore été mesuré près de ce lac." }[L.dzQualite] + pz + " Limites proposées, à valider par l'Agence du bassin hydraulique du Sebou.";
}
async function ouvre(id) {
  app.dataset.vue = 'lac'; $('pCarte').hidden = true; $('pLac').hidden = false; $('panneau').scrollTop = 0; const e = index.lacs.find(l => l.id === id);
  $('lNom').textContent = e.titre; const ch = $('chargement'); ch.firstElementChild.textContent = `Chargement de ${e.titre}`; if (!cache.has(id)) ch.hidden = false;
  try { const D = await charge(id); if (location.hash.slice(1) !== id) return; anim = null; arrete(); $('monter').textContent = "Faire monter l'eau"; construit(D); panneau(); const r = D.variantes.find(v => v.recommandee), d = Math.max(...D.taille); cam.position.set(-d * .1, -d * 1.5, d * 1.3); niveau(D.eau ? D.eau.niveau : D.cote0 + .1); choisit(r, false); vue(false); vers(r.cote, 2600); ch.hidden = true; }
  catch (x) { ch.hidden = false; ch.firstElementChild.textContent = 'Ce lac ne se charge pas. Vérifiez la connexion, puis rechargez la page.'; console.error(x); }
}
function route() {
  const id = location.hash.slice(1); if (index.lacs.some(l => l.id === id)) return ouvre(id);
  app.dataset.vue = 'carte'; $('pCarte').hidden = false; $('pLac').hidden = true; $('chargement').hidden = true; carte.resize();
}
$('retour').onclick = () => { location.hash = ''; };
addEventListener('hashchange', route); route();
