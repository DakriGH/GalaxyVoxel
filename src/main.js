// main.js — scena, camera orbitale, interazione, pannello.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { World, BLOCKS } from './world.js';
import { cellFromWorld, faccaDIngresso, neighbor } from './planet.js';
import { costruisciGeometria } from './mesher.js';
import { creaMaterialeVoxel, creaMaterialeCursore, geometriaBordiCubo } from './shader.js';

const TAGLIE = [
  { nome: 'Luna', N: 16 },
  { nome: 'Piccolo', N: 32 },
  { nome: 'Medio', N: 48 },
  { nome: 'Grande', N: 64 },
  { nome: 'Enorme', N: 96 },
];

// ------------------------------------------------------------ tre.js base

const tela = document.getElementById('tela');
const renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060d);

const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 4000);
const controls = new OrbitControls(camera, tela);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.6;
controls.enablePan = false;

const sole = new THREE.DirectionalLight(0xfff3e0, 2.1);
sole.position.set(1, 0.75, 0.55).normalize().multiplyScalar(500);
scene.add(sole);
scene.add(new THREE.HemisphereLight(0x8fb6ff, 0x2a2230, 1.15));
const controluce = new THREE.DirectionalLight(0x6f8fff, 0.5);
controluce.position.set(-1, -0.4, -0.7).normalize().multiplyScalar(500);
scene.add(controluce);

// stelle
{
  const n = 2500, p = new Float32Array(n * 3);
  for (let x = 0; x < n; x++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u), rad = 1200 + Math.random() * 900;
    p[x * 3] = Math.cos(th) * s * rad;
    p[x * 3 + 1] = u * rad;
    p[x * 3 + 2] = Math.sin(th) * s * rad;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 2.4, sizeAttenuation: false })));
}

// ------------------------------------------------------------ stato

let world = null;
let matVoxel = null;
let meshVoxel = null;
let nucleo = null;
let alone = null;
let cursore = null;
let matCursore = null;

let bloccoAttivo = 1;
let modo = 'costruisci';
let gap = 0.03;
let bersaglio = null; // { hit, place }

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const cella = { face: 0, i: 0, j: 0, k: 0 };

// ------------------------------------------------------------ pianeta

function caricaPianeta(N, seed) {
  const t0 = performance.now();
  world = new World(N, seed);
  const tGen = performance.now() - t0;

  if (meshVoxel) { scene.remove(meshVoxel); meshVoxel.geometry.dispose(); }
  if (matVoxel) matVoxel.dispose();
  if (nucleo) { scene.remove(nucleo); nucleo.geometry.dispose(); nucleo.material.dispose(); }
  if (alone) { scene.remove(alone); alone.geometry.dispose(); alone.material.dispose(); }
  if (cursore) { scene.remove(cursore); cursore.material.dispose(); }

  matVoxel = creaMaterialeVoxel(world.N, world.R);
  matVoxel.userData.uniforms.uGap.value = gap;
  meshVoxel = new THREE.Mesh(costruisciGeometria(world), matVoxel);
  meshVoxel.frustumCulled = false;
  scene.add(meshVoxel);

  nucleo = new THREE.Mesh(
    new THREE.SphereGeometry(world.coreR, 64, 48),
    new THREE.MeshLambertMaterial({ color: 0x3a3038 }),
  );
  scene.add(nucleo);

  alone = new THREE.Mesh(
    new THREE.SphereGeometry(world.R * 1.11 + world.maxK, 48, 36),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vN; varying vec3 vP;
        void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0);
        vP = mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vP;
        void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(-vP))), 3.2);
        gl_FragColor = vec4(vec3(0.30,0.52,0.95) * f * 0.9, f * 0.75); }`,
    }),
  );
  scene.add(alone);

  matCursore = creaMaterialeCursore(world.N, world.R);
  cursore = new THREE.LineSegments(geometriaBordiCubo(), matCursore);
  cursore.frustumCulled = false;
  cursore.visible = false;
  scene.add(cursore);

  const d = world.R * 2.6;
  camera.position.set(d * 0.55, d * 0.5, d * 0.65);
  controls.minDistance = world.R + world.maxK + 3;
  controls.maxDistance = world.R * 9;
  controls.target.set(0, 0, 0);
  controls.update();

  aggiornaPannello(tGen);
}

function ricostruisci() {
  const vecchia = meshVoxel.geometry;
  meshVoxel.geometry = costruisciGeometria(world);
  vecchia.dispose();
  aggiornaPannello();
}

// ------------------------------------------------------------ puntamento

/**
 * Raycast per campionamento in spazio-pianeta.
 *
 * Il raycaster di three.js NON può funzionare qui: vede la geometria sulla
 * CPU (cubi unitari), non quella deformata dal vertex shader. Quindi si
 * marcia lungo il raggio e a ogni passo si chiede "in che cella sono?" —
 * cellFromWorld è esatta, quindi il risultato è corretto per costruzione
 * e resta valido qualunque deformazione si aggiunga in futuro.
 */
function punta(clientX, clientY) {
  const rect = tela.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);

  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  const Rout = world.R + world.maxK + 2;
  const b = o.dot(d), c = o.dot(o) - Rout * Rout;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t0 = -b - sq;
  const t1 = -b + sq;
  if (t1 < 0) return null;
  if (t0 < 0) t0 = 0;

  // 0.08 = ~12 campioni per voxel. Con passi più lunghi, sulle inquadrature
  // radenti il raggio scavalca una cella e il blocco finisce in diagonale.
  const passo = 0.08;
  let prev = null, prevKey = -1;
  for (let t = t0; t <= t1; t += passo) {
    const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
    const c2 = cellFromWorld(px, py, pz, world.N, world.R, cella);
    if (!c2 || c2.k < world.minK) break;
    const key = world.key(c2.face, c2.i, c2.j, c2.k);
    if (key === prevKey) continue;
    const pieno = world.voxels.has(key);
    if (pieno || world.solido(c2.face, c2.i, c2.j, c2.k)) {
      const hit = { face: c2.face, i: c2.i, j: c2.j, k: c2.k };
      return { hit: pieno ? hit : null, place: appoggio(px, py, pz, hit) || prev };
    }
    prevKey = key;
    prev = { face: c2.face, i: c2.i, j: c2.j, k: c2.k };
  }
  return null;
}

/** Cella vuota adiacente alla faccia da cui il raggio è entrato nel blocco. */
function appoggio(px, py, pz, hit) {
  const p = faccaDIngresso(px, py, pz, hit, world.N, world.R);
  if (!p) return null;
  let c;
  if (p.dk) c = { face: hit.face, i: hit.i, j: hit.j, k: hit.k + p.dk };
  else {
    const n = neighbor(hit.face, hit.i, hit.j, p.di, p.dj, world.N, {});
    c = { face: n.face, i: n.i, j: n.j, k: hit.k };
  }
  return world.solido(c.face, c.i, c.j, c.k) ? null : c;
}

function cellaBersaglio(rimuovi) {
  if (!bersaglio) return null;
  if (rimuovi) return bersaglio.hit;
  const p = bersaglio.place;
  if (!p || p.k > world.maxK) return null;
  return p;
}

function aggiornaCursore() {
  const rimuovi = modo === 'rimuovi';
  const c = cellaBersaglio(rimuovi);
  if (!c) { cursore.visible = false; return; }
  cursore.visible = true;
  matCursore.uniforms.uCell.value.set(c.face, c.i, c.j, c.k);
  matCursore.uniforms.uColore.value.set(rimuovi ? 0xff5a4a : 0xffffff);
}

// ------------------------------------------------------------ interazione

let giu = null, mosso = false;

tela.addEventListener('pointerdown', (e) => {
  giu = { x: e.clientX, y: e.clientY, btn: e.button };
  mosso = false;
});

tela.addEventListener('pointermove', (e) => {
  if (giu && (Math.abs(e.clientX - giu.x) > 4 || Math.abs(e.clientY - giu.y) > 4)) mosso = true;
  if (mosso) { cursore.visible = false; return; }
  bersaglio = punta(e.clientX, e.clientY);
  aggiornaCursore();
});

tela.addEventListener('pointerup', (e) => {
  const eraClick = giu && !mosso;
  giu = null;
  if (!eraClick || e.button !== 0) return;
  bersaglio = punta(e.clientX, e.clientY);
  const rimuovi = e.shiftKey ? modo !== 'rimuovi' : modo === 'rimuovi';
  const c = cellaBersaglio(rimuovi);
  if (!c) return;
  world.set(c.face, c.i, c.j, c.k, rimuovi ? 0 : bloccoAttivo);
  ricostruisci();
  bersaglio = punta(e.clientX, e.clientY);
  aggiornaCursore();
});

tela.addEventListener('pointerleave', () => { cursore.visible = false; });
tela.addEventListener('contextmenu', (e) => e.preventDefault());

/** La dimostrazione: una colonna a due colori fino al tetto costruibile. */
function colonnaDiProva() {
  const c = cellaBersaglio(false) || cellaBersaglio(true);
  if (!c) { avviso('Punta prima un punto del pianeta.'); return; }
  const base = world.has(c.face, c.i, c.j, c.k) ? c.k + 1 : c.k;
  for (let k = base; k <= world.maxK; k++) {
    world.set(c.face, c.i, c.j, k, (k - base) % 2 === 0 ? 8 : 10);
  }
  ricostruisci();
}

// ------------------------------------------------------------ pannello

const $ = (id) => document.getElementById(id);
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function avviso(t) {
  const el = $('avviso');
  el.textContent = t;
  el.classList.add('mostra');
  clearTimeout(avviso._t);
  avviso._t = setTimeout(() => el.classList.remove('mostra'), 2200);
}

function aggiornaPannello(tGen) {
  const s = world.stats();
  $('vN').textContent = s.N;
  $('vR').textContent = s.R.toFixed(1);
  $('vCelle').textContent = s.celle.toLocaleString('it-IT');
  $('vVoxel').textContent = (meshVoxel?.geometry.userData.count ?? 0).toLocaleString('it-IT');
  $('vAltezza').textContent = s.maxK;
  $('vDist').textContent = pct(s.distorsionePerBlocco);
  $('vSvas').textContent = `+${pct(s.svasaturaTotale)}`;
  $('vDist').className = s.distorsionePerBlocco > 0.045 ? 'val alto' : 'val';
  if (tGen != null) $('vGen').textContent = `${tGen.toFixed(0)} ms`;
}

function costruisciUI() {
  const selT = $('taglia');
  TAGLIE.forEach((t, x) => {
    const o = document.createElement('option');
    o.value = String(t.N);
    o.textContent = `${t.nome} — N=${t.N}`;
    if (x === 2) o.selected = true;
    selT.appendChild(o);
  });
  selT.addEventListener('change', () => caricaPianeta(+selT.value, +$('seme').value));

  const tav = $('tavolozza');
  for (const b of BLOCKS) {
    const el = document.createElement('button');
    el.className = 'blocco' + (b.id === bloccoAttivo ? ' attivo' : '');
    el.style.background = '#' + b.col.toString(16).padStart(6, '0');
    el.title = b.nome;
    el.addEventListener('click', () => {
      bloccoAttivo = b.id;
      modo = 'costruisci';
      sincronizzaModo();
      tav.querySelectorAll('.blocco').forEach((n) => n.classList.remove('attivo'));
      el.classList.add('attivo');
    });
    tav.appendChild(el);
  }

  $('modoCostruisci').addEventListener('click', () => { modo = 'costruisci'; sincronizzaModo(); });
  $('modoRimuovi').addEventListener('click', () => { modo = 'rimuovi'; sincronizzaModo(); });

  $('gap').addEventListener('input', (e) => {
    gap = +e.target.value;
    matVoxel.userData.uniforms.uGap.value = gap;
    $('vGap').textContent = gap.toFixed(2);
  });

  $('seme').addEventListener('change', () => caricaPianeta(+selT.value, +$('seme').value));
  $('rigenera').addEventListener('click', () => {
    $('seme').value = String(Math.floor(Math.random() * 9999) + 1);
    caricaPianeta(+selT.value, +$('seme').value);
  });
  $('torre').addEventListener('click', colonnaDiProva);
  $('autoRuota').addEventListener('change', (e) => { controls.autoRotate = e.target.checked; });
  controls.autoRotateSpeed = 0.45;

  $('piega').addEventListener('click', () => {
    document.body.classList.toggle('chiuso');
    $('piega').textContent = document.body.classList.contains('chiuso') ? '☰' : '×';
  });
}

function sincronizzaModo() {
  $('modoCostruisci').classList.toggle('attivo', modo === 'costruisci');
  $('modoRimuovi').classList.toggle('attivo', modo === 'rimuovi');
  aggiornaCursore();
}

// ------------------------------------------------------------ avvio

function ridimensiona() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', ridimensiona);

let ultimo = performance.now(), acc = 0, frame = 0;
function loop() {
  requestAnimationFrame(loop);
  controls.update();
  renderer.render(scene, camera);
  const ora = performance.now();
  acc += ora - ultimo; ultimo = ora; frame++;
  if (acc >= 500) { $('vFps').textContent = Math.round((frame * 1000) / acc); acc = 0; frame = 0; }
}

costruisciUI();
ridimensiona();
caricaPianeta(48, 1337);
loop();

// Gancio di ispezione: comodo dalla console del browser per frugare nello
// stato senza ricompilare niente.
window.gvx = {
  THREE, renderer, scene, camera, controls, caricaPianeta, punta,
  get world() { return world; },
  get mesh() { return meshVoxel; },
  disegna() { renderer.render(scene, camera); },
};
