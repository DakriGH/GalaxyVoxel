// main.js — scena, camera orbitale, interazione, pannello.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { World, BLOCKS } from './world.js';
import { MondoCartesiano } from './cartesiano.js';
import { MondoGusci } from './gusci.js';
import { MondoLiscio } from './liscio.js';
import { MondoPiatto } from './piatto.js';
import { PROPS } from './props.js';
import * as planet from './planet.js';
import { cellFromWorld, faccaDIngresso, neighbor, impostaMappa, MAPPE, radiusForN } from './planet.js';
import {
  costruisciGeometria, costruisciGeometriaCartesiana, costruisciGeometriaGusci, costruisciProps,
} from './mesher.js';
import {
  creaMaterialeVoxel, creaMaterialeCubo, creaMaterialeProp, creaMaterialeCursore, geometriaBordiCubo,
  creaMaterialePiatto, creaMaterialeCursorePiatto,
} from './shader.js';

export const VERSIONE = 'v16 · 17-08-2026';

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
let meshFacce = [];        // gusci: una mesh per faccia del cubo
let meshNucleo = null;     // gusci: il nucleo cartesiano scavabile
let matNucleo = null;
let cursoreCart = null;    // cursore per le celle del nucleo
let matProp = null;
const meshProps = new Map();  // tipo -> Mesh
let nucleo = null;
let alone = null;
let cursore = null;
let matCursore = null;
let spigoli = null;

let pennello = { tipo: 'blocco', id: 1 };  // blocco | prop
let modo = 'costruisci';
let gap = 0;
let piega = 1;
let vista = 0;
let tipoMondo = 'gusci';   // gusci | sfera | cartesiano
const cart = () => tipoMondo === 'cartesiano';
const gusci = () => tipoMondo === 'gusci';
const liscio = () => tipoMondo === 'liscio';
const piatto = () => tipoMondo === 'piatto';
// centro di vista nel mondo piatto (in coordinate piatte) e uniform condivisi
const vistaPiatta = { cx: 0, cz: 0, R: 40, piega: 1, piatto: 12, rotondo: 1, radiale: 0 };
// Il giocatore vive nel mondo piatto: (gx, gz). La camera gli orbita
// attorno; il centro di piega è la proiezione della CAMERA sul suolo — così
// la distorsione sta sempre dietro/lontano rispetto a dove guardi.
const giocatore = { x: 0, z: 0 };
let matCursPiatto = null;
let meshLiscio = null, matLiscio = null, pennelloR = 2.5;

// Nel mondo a gusci la taglia scelta si traduce nel livello della banda.
const TAGLIE_GUSCI = {
  16: { m: 0 }, 32: { m: 1 }, 48: { m: 2 }, 64: { m: 3 },
  96: { m: 2, alRaddoppio: true },
};
let bersaglio = null; // { hit, place }

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const cella = { face: 0, i: 0, j: 0, k: 0 };

// ------------------------------------------------------------ pianeta

function caricaPianeta(N, seed, nomeMappa) {
  // Prima la mappatura: il raggio del pianeta dipende da quale si usa
  // (R = 0.6366·N con la tangente, 0.5673·N con sinh).
  if (nomeMappa) impostaMappa(nomeMappa);
  const t0 = performance.now();
  // Stesso raggio nei due casi, così il confronto è onesto: cambia solo
  // COME la griglia è disposta, non quanto è grande il pianeta.
  world = cart() ? new MondoCartesiano(radiusForN(N), seed)
    : gusci() ? new MondoGusci({ ...TAGLIE_GUSCI[N], seed })
    : liscio() ? new MondoLiscio(radiusForN(N) * 0.75, seed, N >= 64 ? 1.25 : 1)
    : piatto() ? new MondoPiatto(N * 4, N * 4, seed)
    : new World(N, seed);
  const tGen = performance.now() - t0;

  if (meshVoxel) { scene.remove(meshVoxel); meshVoxel.geometry.dispose(); }
  if (meshLiscio) { scene.remove(meshLiscio); meshLiscio.geometry.dispose(); meshLiscio = null; }
  for (const mf of meshFacce) { scene.remove(mf); mf.geometry.dispose(); }
  meshFacce = [];
  if (meshNucleo) { scene.remove(meshNucleo); meshNucleo.geometry.dispose(); meshNucleo = null; }
  if (matNucleo) { matNucleo.dispose(); matNucleo = null; }
  if (cursoreCart) { scene.remove(cursoreCart); cursoreCart.material.dispose(); cursoreCart = null; }
  if (matVoxel) matVoxel.dispose();
  for (const m of meshProps.values()) { scene.remove(m); m.geometry.dispose(); }
  meshProps.clear();
  if (matProp) matProp.dispose();
  if (nucleo) { scene.remove(nucleo); nucleo.geometry.dispose(); nucleo.material.dispose(); }
  if (alone) { scene.remove(alone); alone.geometry.dispose(); alone.material.dispose(); }
  if (cursore) { scene.remove(cursore); cursore.material.dispose(); }

  matVoxel = cart() ? creaMaterialeCubo()
    : piatto() ? creaMaterialePiatto()
    : creaMaterialeVoxel(world.N ?? 16, world.uRShader ?? world.R);
  matVoxel.userData.uniforms.uGap.value = gap;
  matVoxel.userData.uniforms.uAO.value = $('ao').checked ? 1 : 0;
  if (matVoxel.userData.uniforms.uVista) matVoxel.userData.uniforms.uVista.value = vista;

  if (piatto()) {
    vistaPiatta.R = world.R;
    giocatore.x = world.W / 2; giocatore.z = world.H / 2;
    vistaPiatta.cx = giocatore.x; vistaPiatta.cz = giocatore.z;
    const u = matVoxel.userData.uniforms;
    u.uRaggio.value = vistaPiatta.R; u.uPeriodo.value.set(world.W, world.H);
    u.uCentro.value.set(vistaPiatta.cx, 0, vistaPiatta.cz); u.uPiega.value = vistaPiatta.piega;
    u.uPiatto.value = vistaPiatta.piatto; u.uRotondo.value = vistaPiatta.rotondo; u.uRadiale.value = vistaPiatta.radiale;
  }
  if (liscio()) {
    meshVoxel = null;
    if (!matLiscio) matLiscio = new THREE.MeshLambertMaterial({ vertexColors: true });
    meshLiscio = new THREE.Mesh(world.colora(world.mesh()), matLiscio);
    meshLiscio.frustumCulled = false;
    scene.add(meshLiscio);
    if (!cursoreCart) {
      cursoreCart = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 }));
      cursoreCart.visible = false;
      scene.add(cursoreCart);
    }
  } else if (gusci()) {
    // una mesh per faccia: un blocco piazzato ricostruisce 1/6 del pianeta,
    // non tutto — e il nucleo scavabile vive in una mesh sua
    meshVoxel = null;
    for (let f = 0; f < 6; f++) {
      const mf = new THREE.Mesh(costruisciGeometriaGusci(world, f), matVoxel);
      mf.frustumCulled = false;
      meshFacce.push(mf);
      scene.add(mf);
    }
    matNucleo = creaMaterialeCubo();
    meshNucleo = new THREE.Mesh(costruisciGeometriaCartesiana(adattatoreNucleo()), matNucleo);
    meshNucleo.frustumCulled = false;
    scene.add(meshNucleo);
    cursoreCart = new THREE.LineSegments(geometriaBordiCubo(),
      new THREE.LineBasicMaterial({ color: 0xffffff }));
    cursoreCart.visible = false;
    scene.add(cursoreCart);
  } else {
    meshVoxel = new THREE.Mesh(geometriaMondo(), matVoxel);
    meshVoxel.frustumCulled = false;
    scene.add(meshVoxel);
  }

  matProp = creaMaterialeProp(world.N, world.R);
  matProp.userData.uniforms.uPiega.value = piega;

  // La sfera scura di cortesia serve solo ai mondi senza roccia implicita:
  // nel mondo a gusci coprirebbe lo scavo verso il cuore.
  nucleo = null;
  if (!gusci() && !piatto()) {
    nucleo = new THREE.Mesh(
      new THREE.SphereGeometry(world.coreR, 64, 48),
      new THREE.MeshLambertMaterial({ color: 0x3a3038 }),
    );
    scene.add(nucleo);
  }

  alone = new THREE.Mesh(
    new THREE.SphereGeometry(piatto() ? vistaPiatta.R * 1.12 : world.R * 1.11 + world.maxK, 48, 36),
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
  // nel mondo piatto l'alone sferico non ha senso (la sfera è per-camera): via
  if (piatto()) alone.visible = false;
  else alone.position.set(0, 0, 0);
  scene.add(alone);

  if (spigoli) { scene.remove(spigoli); spigoli.geometry.dispose(); spigoli.material.dispose(); }
  spigoli = segnaSpigoli();
  spigoli.visible = $('spigoli').checked && !cart() && !liscio() && !piatto();
  scene.add(spigoli);

  if (matCursPiatto) { matCursPiatto.dispose(); matCursPiatto = null; }
  if (piatto()) {
    matCursPiatto = creaMaterialeCursorePiatto();
    matCursPiatto.uniforms.uRaggio.value = vistaPiatta.R;
    matCursPiatto.uniforms.uPeriodo.value.set(world.W, world.H);
    matCursPiatto.uniforms.uCentro.value.set(vistaPiatta.cx, 0, vistaPiatta.cz);
    matCursPiatto.uniforms.uPiega.value = vistaPiatta.piega;
    matCursPiatto.uniforms.uPiatto.value = vistaPiatta.piatto;
    matCursPiatto.uniforms.uRotondo.value = vistaPiatta.rotondo;
    matCursPiatto.uniforms.uRadiale.value = vistaPiatta.radiale;
    cursoreCart = new THREE.LineSegments(geometriaBordiCubo(), matCursPiatto);
    cursoreCart.frustumCulled = false; cursoreCart.visible = false;
    scene.add(cursoreCart);
  }
  matCursore = creaMaterialeCursore(world.N, world.uRShader ?? world.R);
  cursore = new THREE.LineSegments(geometriaBordiCubo(), matCursore);
  cursore.frustumCulled = false;
  cursore.visible = false;
  scene.add(cursore);

  if (piatto()) {
    // camera DENTRO la scena, dietro e sopra il giocatore, alla Animal
    // Crossing: orbita libera attorno a lui, ma mai da fuori il mondo
    const hs = world.h[world.wx(Math.floor(giocatore.x)) * world.H + world.wz(Math.floor(giocatore.z))];
    camera.position.set(0, hs + 9, 16);
    controls.minDistance = 3;
    controls.maxDistance = 60;
    controls.maxPolarAngle = Math.PI * 0.49;    // mai sotto il suolo
    controls.target.set(0, hs + 2, 0);
    controls.enablePan = false;
  } else {
    controls.maxPolarAngle = Math.PI;
    const d = world.R * 2.6;
    camera.position.set(d * 0.55, d * 0.5, d * 0.65);
    controls.minDistance = world.R + Math.min(world.maxK, 12) + 3;
    controls.maxDistance = world.R * 9;
    controls.target.set(0, 0, 0);
  }
  controls.update();

  aggiornaPannello(tGen);
}

/**
 * Gli otto spigoli del cubo, marcati.
 *
 * Sono i vertici di grado 3: lì si incontrano TRE celle invece di quattro e
 * la griglia fa un mulinello. È l'unico difetto rimasto, vale 120° per
 * vincolo topologico, e sono esattamente otto punti su tutto il pianeta —
 * quindi conviene sapere dove sono, per metterci sopra qualcosa.
 */
function segnaSpigoli() {
  const g = new THREE.BufferGeometry();
  const pos = [];
  const rad = world.R + Math.min(world.maxK, 12) + 1;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const d = new THREE.Vector3(sx, sy, sz).normalize().multiplyScalar(rad);
    // una crocetta 3D, visibile da qualunque angolo
    for (const a of [[6,0,0],[0,6,0],[0,0,6]]) {
      pos.push(d.x - a[0], d.y - a[1], d.z - a[2], d.x + a[0], d.y + a[1], d.z + a[2]);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.LineBasicMaterial({ color: 0xff3b6e, depthTest: false, transparent: true, opacity: 0.95 });
  const l = new THREE.LineSegments(g, m);
  l.frustumCulled = false;
  l.renderOrder = 5;
  return l;
}

/** Il nucleo visto dal mesher cartesiano di v8: stessa interfaccia. */
function adattatoreNucleo() {
  return {
    voxels: world.nucleo,
    decodifica: (k, o) => world.decodificaCart(k, o),
    solido: (x, y, z) => world.solidoCart(x, y, z),
    R: world.R0, maxK: 2,
  };
}

function contaFacce() {
  if (!gusci()) return meshVoxel?.geometry.userData.count ?? 0;
  let n = meshNucleo?.geometry.userData.count ?? 0;
  for (const mf of meshFacce) n += mf.geometry.userData.count;
  return n;
}

/** Ricostruisce solo le facce toccate (null = tutte); -1 è il nucleo. */
function ricostruisciGusci(facce) {
  const lista = facce ? [...facce] : [0, 1, 2, 3, 4, 5, -1];
  for (const f of lista) {
    if (f === -1) {
      const v = meshNucleo.geometry;
      meshNucleo.geometry = costruisciGeometriaCartesiana(adattatoreNucleo());
      v.dispose();
    } else {
      const v = meshFacce[f].geometry;
      meshFacce[f].geometry = costruisciGeometriaGusci(world, f);
      v.dispose();
    }
  }
  aggiornaPannello();
}

/**
 * Un ritocco vicino al bordo di una faccia cambia l'occlusione anche sulla
 * faccia adiacente: in quel caso si ricostruisce tutto.
 */
function spandiBordo(c, facce) {
  if (c.cart) return facce;
  const N = world.Ndi(c.t);
  if (c.i <= 1 || c.j <= 1 || c.i >= N - 2 || c.j >= N - 2) return null;
  return facce;
}

/** Il mondo piatto visto dal mesher cartesiano: stesse chiavi (x,y,z), vicini con wrap. */
function adattatorePiatto() {
  return {
    voxels: world.voxels,
    decodifica: (k, o) => world.decodifica(k, o),
    solido: (x, y, z) => world.solido(x, y, z),
    R: world.R, maxK: 4,
  };
}

function geometriaMondo() {
  if (piatto()) return costruisciGeometriaCartesiana(adattatorePiatto());
  if (cart()) return costruisciGeometriaCartesiana(world);
  if (gusci()) return costruisciGeometriaGusci(world);
  return costruisciGeometria(world);
}

function ricostruisci(facce) {
  if (liscio()) {
    const v = meshLiscio.geometry;
    meshLiscio.geometry = world.colora(world.mesh());
    v.dispose();
    aggiornaPannello();
    return;
  }
  if (gusci()) { ricostruisciGusci(facce === undefined ? null : facce); return; }
  const vecchia = meshVoxel.geometry;
  meshVoxel.geometry = geometriaMondo();
  vecchia.dispose();
  ricostruisciProps();
  aggiornaPannello();
}

function ricostruisciProps() {
  if (cart() || gusci() || liscio() || piatto()) return;   // i prop restano al mondo sfera, per ora
  for (const p of PROPS) {
    const geo = costruisciProps(world, p.id);
    const vecchia = meshProps.get(p.id);
    if (!geo) {
      if (vecchia) { scene.remove(vecchia); vecchia.geometry.dispose(); meshProps.delete(p.id); }
      continue;
    }
    if (vecchia) { vecchia.geometry.dispose(); vecchia.geometry = geo; }
    else {
      const m = new THREE.Mesh(geo, matProp);
      m.frustumCulled = false;
      meshProps.set(p.id, m);
      scene.add(m);
    }
  }
}

function contaProps() {
  let n = 0;
  for (const m of meshProps.values()) n += m.geometry.userData.count;
  return n;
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
  if (piatto()) return puntaPiatto(clientX, clientY);
  if (liscio()) return puntaLiscio(clientX, clientY);
  if (cart()) return puntaCartesiano(clientX, clientY);
  if (gusci()) return puntaGusci(clientX, clientY);
  return puntaSfera(clientX, clientY);
}

/**
 * Puntamento nel mondo a gusci. La marcia è la stessa; la differenza è che
 * il livello (e quindi N) cambia col raggio, e la cella d'appoggio si trova
 * per BISEZIONE fra l'ultimo campione vuoto e il primo pieno: converge sul
 * punto d'ingresso vero, quindi funziona identica anche attraverso un
 * raddoppio, dove "la cella accanto" cambia risoluzione.
 */
function puntaGusci(clientX, clientY) {
  const raggio = preparaRaggio(clientX, clientY);
  if (!raggio) return null;
  const { o, d, t0, t1 } = raggio;
  const cel = { face: 0, i: 0, j: 0, t: 0, m: 0, cart: false, x: 0, y: 0, z: 0 };
  const solida = (c) => (c.cart ? world.solidoCart(c.x, c.y, c.z) : world.solido(c.face, c.i, c.j, c.t));
  const copia = (c) => (c.cart
    ? { cart: true, x: c.x, y: c.y, z: c.z }
    : { cart: false, face: c.face, i: c.i, j: c.j, t: c.t });
  const pienaIn = (s) => {
    const c = world.cellaDaMondo(o.x + d.x * s, o.y + d.y * s, o.z + d.z * s, cel);
    return c ? solida(c) : true;
  };
  let prevS = -1;
  for (let s = t0; s <= t1; s += 0.08) {
    const c = world.cellaDaMondo(o.x + d.x * s, o.y + d.y * s, o.z + d.z * s, cel);
    if (!c) break;
    if (solida(c)) {
      const colpita = copia(c);
      if (prevS < 0) return { hit: colpita, place: null };
      // bisezione fra l'ultimo campione vuoto e il primo pieno: converge
      // sul punto d'ingresso, qualunque sia il livello (o il nucleo)
      let lo = prevS, hi = s;
      for (let n = 0; n < 18; n++) {
        const mid = (lo + hi) / 2;
        if (pienaIn(mid)) hi = mid; else lo = mid;
      }
      const p = world.cellaDaMondo(o.x + d.x * lo, o.y + d.y * lo, o.z + d.z * lo, cel);
      const place = p && !solida(p) ? copia(p) : null;
      return { hit: colpita, place };
    }
    prevS = s;
  }
  return null;
}

/** La piegatura, in JS: identica al GLSL, per il puntamento e il cursore. */
/** Il suolo caduto a distanza d: (raggio orizzontale, quota, normale locale). */
function suolo(d) {
  const e = Math.max(0, d - vistaPiatta.piatto), phi = e / vistaPiatta.R;
  const s = Math.sin(phi), c = Math.cos(phi), w = vistaPiatta.rotondo, q = vistaPiatta.radiale;
  // [raggio orizzontale, quota, direzione della quota (radiale, verticale)]
  return [Math.min(d, vistaPiatta.piatto) + e * (1 - w) + vistaPiatta.R * s * w, -vistaPiatta.R * (1 - c), -s * q, 1 - q + c * q];
}
function piegaPunto(px, py, pz) {
  const W = world.W, H = world.H;
  let lx = px - vistaPiatta.cx, lz = pz - vistaPiatta.cz;
  lx -= W * Math.floor(lx / W + 0.5); lz -= H * Math.floor(lz / H + 0.5);
  const d = Math.hypot(lx, lz);
  if (d < 1e-5) return [lx, py, lz];
  const [r0, v0, ur, uv] = suolo(d);
  const rad = r0 + py * ur, ver = v0 + py * uv;
  const sf = [(lx / d) * rad, ver, (lz / d) * rad];
  const t = vistaPiatta.piega;
  return [lx * (1 - t) + sf[0] * t, py * (1 - t) + sf[1] * t, lz * (1 - t) + sf[2] * t];
}

/**
 * Inversa della piegatura per un punto DELLO SCHERMO. Il raggio della camera
 * vive nello spazio piegato; il mondo nello spazio piatto. Si marcia lungo il
 * raggio piegato e, per ogni punto, si «spiega» invertendo la mappa
 * azimutale (è invertibile finché th < π): la cella piatta si legge lì.
 */
function spiegaPunto(qx, qy, qz) {
  if (vistaPiatta.piega < 0.5) return [qx + vistaPiatta.cx, qy, qz + vistaPiatta.cz];
  const h = Math.hypot(qx, qz) || 1e-9;
  const D = vistaPiatta.piatto + vistaPiatta.R * 1.309;   // φ ≤ 75°
  if (vistaPiatta.radiale < 0.5) {
    // quota verticale: h = r0(d) è monotona in d (fino a φ = 90°) → bisezione esatta
    let lo = 0, hi = D;
    for (let n = 0; n < 48; n++) { const d = (lo + hi) / 2; if (suolo(d)[0] < h) lo = d; else hi = d; }
    const d = (lo + hi) / 2, [, v0] = suolo(d);
    return [vistaPiatta.cx + (qx / h) * d, qy - v0, vistaPiatta.cz + (qz / h) * d];
  }
  // quota radiale: distanza minima dalla normale locale, con y nel range fisico
  const valuta = (d) => {
    const [r0, v0, ur, uv] = suolo(d);
    const dx = h - r0, dy = qy - v0;
    return [Math.abs(dx * uv - dy * ur), dx * ur + dy * uv];
  };
  const yMin = -vistaPiatta.R / 2, yMax = world.maxK + 2;
  let best = -1, bestE = Infinity;
  for (let n = 0; n <= 256; n++) {
    const d = (D * n) / 256, [e, y] = valuta(d);
    if (y < yMin || y > yMax) continue;
    if (e < bestE) { bestE = e; best = d; }
  }
  if (best < 0) return [vistaPiatta.cx + (qx / h) * D, 0, vistaPiatta.cz + (qz / h) * D];
  let lo = Math.max(0, best - D / 256), hi = Math.min(D, best + D / 256);
  for (let n = 0; n < 40; n++) {
    const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618;
    if (valuta(m1)[0] < valuta(m2)[0]) hi = m2; else lo = m1;
  }
  const d = (lo + hi) / 2, y = valuta(d)[1];
  return [vistaPiatta.cx + (qx / h) * d, y, vistaPiatta.cz + (qz / h) * d];
}

function puntaPiatto(clientX, clientY) {
  const rect = tela.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  // marcia nello spazio piegato, campiona il mondo piatto
  let prev = null, pk = null;
  const lim = Math.min(world.W, world.H) / 2;   // la copia più vicina
  for (let t = 0; t < 400; t += 0.12) {
    const q = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t];
    const p = spiegaPunto(q[0], q[1], q[2]);
    if (Math.hypot(p[0] - vistaPiatta.cx, p[2] - vistaPiatta.cz) > lim) break;
    if (p[1] < world.minK - 1) break;
    const x = Math.floor(p[0]), y = Math.floor(p[1]), z = Math.floor(p[2]);
    const k = world.key(x, y, z);
    if (k === pk) continue;
    if (world.voxels.has(k)) {
      // faccia d'ingresso in spazio piatto: asse col massimo scostamento dal centro
      const fx = p[0] - (x + 0.5), fy = p[1] - (y + 0.5), fz = p[2] - (z + 0.5);
      const ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
      let place;
      if (ax >= ay && ax >= az) place = { x: x + Math.sign(fx), y, z };
      else if (ay >= az) place = { x, y: y + Math.sign(fy), z };
      else place = { x, y, z: z + Math.sign(fz) };
      if (world.solido(place.x, place.y, place.z)) place = prev;
      return { hit: { x, y, z }, place };
    }
    if (world.solido(x, y, z)) return { hit: null, place: prev };
    pk = k; prev = { x, y, z };
  }
  return null;
}

/** Sulla mesh liscia il raycaster di three funziona: è geometria vera. */
function puntaLiscio(clientX, clientY) {
  const rect = tela.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObject(meshLiscio, false);
  if (!hits.length) return null;
  const p = hits[0].point, n = hits[0].face.normal;
  return { hit: { liscio: true, p: [p.x, p.y, p.z], n: [n.x, n.y, n.z] }, place: { liscio: true, p: [p.x, p.y, p.z], n: [n.x, n.y, n.z] } };
}

/** Nel reticolo cartesiano il puntamento è quello di sempre: floor(). */
function puntaCartesiano(clientX, clientY) {
  const raggio = preparaRaggio(clientX, clientY);
  if (!raggio) return null;
  const { o, d, t0, t1 } = raggio;
  let prev = null, px = 0, py = 0, pz = 0;
  for (let t = t0; t <= t1; t += 0.08) {
    const x = Math.floor(o.x + d.x * t), y = Math.floor(o.y + d.y * t), z = Math.floor(o.z + d.z * t);
    if (x === px && y === py && z === pz && prev) continue;
    px = x; py = y; pz = z;
    if (world.voxels.has(world.key(x, y, z))) {
      // faccia d'ingresso: l'asse su cui lo scostamento dal centro è massimo
      const fx = o.x + d.x * t - (x + 0.5), fy = o.y + d.y * t - (y + 0.5), fz = o.z + d.z * t - (z + 0.5);
      const ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
      let place;
      if (ax >= ay && ax >= az) place = { x: x + Math.sign(fx), y, z };
      else if (ay >= az) place = { x, y: y + Math.sign(fy), z };
      else place = { x, y, z: z + Math.sign(fz) };
      if (world.solido(place.x, place.y, place.z)) place = prev;
      return { hit: { x, y, z }, place };
    }
    if (world.solido(x, y, z)) return { hit: null, place: prev };
    prev = { x, y, z };
  }
  return null;
}

function preparaRaggio(clientX, clientY) {
  const rect = tela.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  // nel mondo a gusci il tetto teorico è altissimo: si marcia solo fin
  // dove qualcuno ha COSTRUITO davvero
  const Rout = gusci() ? world.R0 + world.maxCostruito + 2 : world.R + world.maxK + 3;
  const b = o.dot(d), c = o.dot(o) - Rout * Rout;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t0 = -b - sq;
  const t1 = -b + sq;
  if (t1 < 0) return null;
  if (t0 < 0) t0 = 0;
  return { o, d, t0, t1 };
}

function puntaSfera(clientX, clientY) {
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
  if (liscio()) return bersaglio.hit;
  if (rimuovi) return bersaglio.hit;
  const p = bersaglio.place;
  if (!p) return null;
  if (cart()) return Math.hypot(p.x + 0.5, p.y + 0.5, p.z + 0.5) > world.R + world.maxK ? null : p;
  if (piatto()) return p.y > world.maxK ? null : p;
  if (gusci()) return !p.cart && p.t > world.maxT ? null : p;
  return p.k > world.maxK ? null : p;
}

function aggiornaCursore() {
  if (!cursore) return;
  const rimuovi = modo === 'rimuovi';
  const c = cellaBersaglio(rimuovi);
  if (!c) { cursore.visible = false; if (cursoreCart) cursoreCart.visible = false; return; }
  cursore.visible = true;
  if (liscio()) {
    cursore.visible = false;
    cursoreCart.visible = true;
    cursoreCart.position.set(c.p[0], c.p[1], c.p[2]);
    cursoreCart.scale.setScalar(pennelloR);
    cursoreCart.material.color.set(rimuovi ? 0xff5a4a : 0xffffff);
    return;
  }
  if (piatto()) {
    cursore.visible = false;
    cursoreCart.visible = true;
    matCursPiatto.uniforms.uCella.value.set(c.x, c.y, c.z);
    matCursPiatto.uniforms.uColore.value.set(rimuovi ? 0xff5a4a : 0xffffff);
    return;
  }
  if (cart()) {
    cursore.position.set(c.x + 0.5, c.y + 0.5, c.z + 0.5);
    cursore.scale.setScalar(1.04);
  } else if (gusci()) {
    if (c.cart) {
      cursore.visible = false;
      cursoreCart.visible = true;
      cursoreCart.position.set(c.x + 0.5, c.y + 0.5, c.z + 0.5);
      cursoreCart.scale.setScalar(1.04);
      cursoreCart.material.color.set(rimuovi ? 0xff5a4a : 0xffffff);
      return;
    }
    if (cursoreCart) cursoreCart.visible = false;
    cursore.position.set(0, 0, 0);
    cursore.scale.setScalar(1);
    matCursore.uniforms.uN.value = world.Ndi(c.t);
    matCursore.uniforms.uCell.value.set(c.face, c.i, c.j, c.t);
  } else {
    cursore.position.set(0, 0, 0);
    cursore.scale.setScalar(1);
    matCursore.uniforms.uCell.value.set(c.face, c.i, c.j, c.k);
  }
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

  if (liscio()) {
    const c = cellaBersaglio(rimuovi);
    if (!c) return;
    // scavo: centro sotto la superficie; costruzione: centro sopra
    const s = rimuovi ? -1 : 1;
    const off = pennelloR * 0.55 * s;
    world.pennello(c.p[0] + c.n[0] * off, c.p[1] + c.n[1] * off, c.p[2] + c.n[2] * off, pennelloR, s);
    ricostruisci();
    bersaglio = punta(e.clientX, e.clientY);
    aggiornaCursore();
    return;
  }
  const chiave = (c) => (cart() || piatto()) ? world.key(c.x, c.y, c.z)
    : gusci() ? world.key(c.face, c.i, c.j, c.t)
    : world.key(c.face, c.i, c.j, c.k);

  if (rimuovi) {
    // I prop stanno nella cella vuota sopra il terreno, cioè proprio dove
    // finirebbe un blocco nuovo: si tolgono prima loro, poi il voxel.
    const p = bersaglio && bersaglio.place;
    if (p && !cart() && !gusci() && !piatto() && world.props.delete(chiave(p))) ricostruisci();
    else {
      const c = cellaBersaglio(true);
      if (!c) return;
      if (gusci()) ricostruisci(spandiBordo(c, world.scava(c)));
      else { world.voxels.delete(chiave(c)); ricostruisci(); }
    }
  } else {
    const c = cellaBersaglio(false);
    if (!c) return;
    if (pennello.tipo === 'prop' && !cart() && !gusci() && !piatto()) {
      world.props.set(chiave(c), { tipo: pennello.id, yaw: Math.random() * Math.PI * 2 });
      ricostruisci();
    } else if (gusci()) {
      ricostruisci(spandiBordo(c, world.metti(c, pennello.id)));
    } else {
      world.voxels.set(chiave(c), pennello.tipo === 'prop' ? 1 : pennello.id);
      ricostruisci();
    }
  }

  bersaglio = punta(e.clientX, e.clientY);
  aggiornaCursore();
});

tela.addEventListener('pointerleave', () => { cursore.visible = false; if (cursoreCart) cursoreCart.visible = false; });
tela.addEventListener('wheel', (e) => {
  if (!liscio() || !e.shiftKey) return;
  e.preventDefault();
  pennelloR = Math.max(1, Math.min(8, pennelloR + (e.deltaY < 0 ? 0.5 : -0.5)));
  $('pennelloR').value = String(pennelloR); $('vPennello').textContent = pennelloR.toFixed(1);
  aggiornaCursore();
}, { passive: false });
tela.addEventListener('contextmenu', (e) => e.preventDefault());

/** Sparge vegetazione sul verde, per giudicare a colpo d'occhio. */
function seminaProps() {
  if (cart() || gusci() || liscio() || piatto()) { avviso('I modelli 3D arrivano dopo, qui: prima la griglia.'); return; }
  const N = world.N;
  const quanti = Math.round(6 * N * N * 0.012);
  const scelte = ['albero', 'albero', 'cespuglio', 'roccia'];
  for (let t = 0; t < quanti * 4 && world.props.size < quanti; t++) {
    const face = Math.floor(Math.random() * 6);
    const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
    const h = world.h[world.idx(face, i, j)];
    if (world.get(face, i, j, h) !== 1) continue;      // solo sull'erba
    const key = world.key(face, i, j, h + 1);
    if (world.props.has(key)) continue;
    world.props.set(key, {
      tipo: scelte[Math.floor(Math.random() * scelte.length)],
      yaw: Math.random() * Math.PI * 2,
    });
  }
  ricostruisciProps();
  aggiornaPannello();
  avviso(`${world.props.size} modelli sparsi sul pianeta`);
}

/** La dimostrazione: una colonna a due colori fino al tetto costruibile. */
function dirDaCella(face, i, j, N) {
  return planet.cellDir(face, i, j, N, [0, 0, 0]);
}

function colonnaDiProva() {
  const c = cellaBersaglio(false) || cellaBersaglio(true);
  if (!c) { avviso('Punta prima un punto del pianeta.'); return; }
  if (liscio()) {
    // pilastro liscio: unione di sfere lungo la normale
    for (let k = 0; k < 14; k++) world.pennello(c.p[0] + c.n[0] * k * 1.4, c.p[1] + c.n[1] * k * 1.4, c.p[2] + c.n[2] * k * 1.4, 1.6, 1);
    ricostruisci();
    return;
  }
  if (gusci()) {
    if (c.cart) { avviso('Nel nucleo non si alzano torri: siamo al centro.'); return; }
    // La torre DA GIOCATORE: un blocco per strato, quello che contiene il
    // raggio della cella di partenza. Resta larga fra ~1 e ~2 PER SEMPRE:
    // a ogni raddoppio si restringe a metà e riparte — una pagoda. (Il
    // muro «a filo» si fa riempiendo i 2×2 figli: continuo, ma svasa
    // come r, perché è un settore angolare.)
    const Nc = world.Ndi(c.t);
    const dirT = dirDaCella(c.face, c.i, c.j, Nc);
    for (let t = c.t; t <= world.maxT; t++) {
      const q = world.cellaDaMondo(
        dirT[0] * (world.R0 + t + 0.5), dirT[1] * (world.R0 + t + 0.5), dirT[2] * (world.R0 + t + 0.5));
      if (!q || q.cart) continue;
      world.voxels.set(world.key(q.face, q.i, q.j, q.t), (t - c.t) % 2 === 0 ? 8 : 10);
    }
    world.maxCostruito = Math.max(world.maxCostruito, world.maxT);
    ricostruisci(spandiBordo(c, new Set([c.face])));
    return;
  }
  if (piatto()) {
    for (let y = c.y; y <= Math.min(world.maxK, c.y + 40); y++) world.set(c.x, y, c.z, (y - c.y) % 2 === 0 ? 8 : 10);
    ricostruisci();
    return;
  }
  if (cart()) {
    // Nel reticolo cartesiano "su" non è un asse: la colonna sale verso
    // l'esterno e viene per forza una scala. È esattamente il costo di
    // questa scelta, quindi vale la pena vederlo.
    const d = new THREE.Vector3(c.x + 0.5, c.y + 0.5, c.z + 0.5).normalize();
    for (let t = 0; t <= world.maxK; t++) {
      const x = Math.floor(c.x + 0.5 + d.x * t), y = Math.floor(c.y + 0.5 + d.y * t), z = Math.floor(c.z + 0.5 + d.z * t);
      world.voxels.set(world.key(x, y, z), t % 2 === 0 ? 8 : 10);
    }
    ricostruisci();
    return;
  }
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

/**
 * Ogni mondo descrive se stesso: nota, taglie, quali sezioni del pannello
 * gli servono, e le SUE statistiche con i SUOI nomi. Il pannello si
 * ricompone da qui, così non ci sono più etichette generiche riempite con
 * significati diversi a seconda del mondo.
 */
const MONDI = {
  gusci: {
    nota: 'Cubi veri. La griglia raddoppia col raggio (una cella larga 2 si divide in 2×2), '
      + 'così la cella resta sempre fra ~0.6 e ~2 e le torri salgono dritte per sempre. Le '
      + 'giunzioni sono gusci interi, quasi tutti sottoterra. Si scava fino al cuore del pianeta.',
    taglie: { 16: 'Luna — r≈13', 32: 'Piccolo — r≈25', 48: 'Medio — r≈50', 64: 'Grande — r≈100', 96: 'Al raddoppio — r≈77' },
    sezioni: ['sezCubi', 'sezVista'],
    comandi: '<b>Trascina</b> orbita · <b>rotella</b> zoom · <b>clic</b> piazza · <b>Shift+clic</b> scava',
    stat: (w) => {
      const st = w.stats(), facce = contaFacce();
      return [
        ['Raggio', st.R.toFixed(1)],
        ['Griglia al suolo', `${st.N} celle/faccia · livello ${st.m}`],
        ['Facce disegnate', `${facce.toLocaleString('it-IT')} (${(facce * 2).toLocaleString('it-IT')} △)`],
        ['Larghezza cella', `${st.larghezzaMin.toFixed(2)} – ${st.larghezzaMax.toFixed(2)}`],
        ['Prossimo raddoppio', `fra ${st.alRaddoppio} strati`],
        ['Tetto costruzione', `${st.maxK} strati`],
        ['Nucleo scavato', `${w.nucleo.size} celle`],
      ];
    },
  },
  liscio: {
    nota: 'Niente griglia visibile: il terreno è un campo di densità e la superficie la sua '
      + 'isosuperficie. Scavi e costruisci col pennello. Distorsione visibile zero per costruzione '
      + '— il prezzo è che non ci sono più cubi.',
    taglie: { 16: 'Luna — r≈8', 32: 'Piccolo — r≈15', 48: 'Medio — r≈23', 64: 'Grande — r≈30 (lento)', 96: 'Enorme — r≈45 (molto lento)' },
    sezioni: ['sezPennello'],
    comandi: '<b>Trascina</b> orbita · <b>rotella</b> zoom · <b>clic</b> scava · <b>Shift+clic</b> aggiunge',
    stat: (w) => [
      ['Raggio', w.R.toFixed(1)],
      ['Campo', `${w.n}³ = ${(w.n ** 3).toLocaleString('it-IT')} campioni`],
      ['Triangoli', (meshLiscio?.geometry.userData.count ?? 0).toLocaleString('it-IT')],
      ['Distorsione visibile', '0 — nessuna griglia'],
    ],
  },
  cartesiano: {
    nota: 'Ogni voxel è un cubo perfetto (distorsione zero) ma le facce restano parallele agli assi '
      + 'mentre la gravità punta al centro: la superficie è una scalinata ovunque tranne nei sei '
      + 'punti dove un asse buca la sfera.',
    taglie: { 16: 'Luna — r≈10', 32: 'Piccolo — r≈20', 48: 'Medio — r≈30', 64: 'Grande — r≈40', 96: 'Enorme — r≈60' },
    sezioni: ['sezCubi', 'sezVista'],
    comandi: '<b>Trascina</b> orbita · <b>rotella</b> zoom · <b>clic</b> piazza · <b>Shift+clic</b> scava',
    stat: (w) => {
      const st = w.stats(), facce = meshVoxel?.geometry.userData.count ?? 0;
      return [
        ['Raggio', st.R.toFixed(1)],
        ['Facce disegnate', `${facce.toLocaleString('it-IT')} (${(facce * 2).toLocaleString('it-IT')} △)`],
        ['Distorsione dei cubi', '0 — perfetti'],
        ['Griglia vs gravità', `${st.disallineamentoMedio.toFixed(1)}° medio · ${st.disallineamentoMax}° max`],
      ];
    },
  },
  piatto: {
    nota: 'Il mondo è una griglia PIATTA che si richiude su se stessa (un toro) — cubi perfetti, '
      + 'zero singolarità. La curvatura è solo nella vista, come in Animal Crossing: attorno alla '
      + 'camera una zona è piatta al 100%, oltre il suolo cade con una parabola che NON schiaccia i '
      + 'cubi (li abbassa e li inclina: prospettiva, non deformazione). La distorsione segue la '
      + 'camera e sta sempre lontano da dove guardi. Vista da fuori non esiste: è un mondo da abitare.',
    taglie: { 16: 'Luna — 64×64', 32: 'Piccolo — 128×128', 48: 'Medio — 192×192', 64: 'Grande — 256×256', 96: 'Enorme — 384×384' },
    sezioni: ['sezCubi', 'sezVista', 'sezPiatto'],
    comandi: '<b>WASD</b> cammina · <b>trascina</b> gira la camera · <b>rotella</b> avvicina · <b>clic</b> piazza · <b>Shift+clic</b> scava',
    stat: (w) => {
      const facce = meshVoxel?.geometry.userData.count ?? 0;
      return [
        ['Griglia', `${w.W} × ${w.H}, toro`],
        ['Raggio apparente', vistaPiatta.R.toFixed(1)],
        ['Facce disegnate', `${facce.toLocaleString('it-IT')} (${(facce * 2).toLocaleString('it-IT')} △)`],
        ['Distorsione dei cubi', '0 — perfetti, per costruzione'],
        ['Singolarità', '0 — il toro ha χ = 0'],
        ['Giocatore', `${giocatore.x.toFixed(1)}, ${giocatore.z.toFixed(1)}`],
        ['Zona piatta', `${vistaPiatta.piatto} celle attorno alla camera`],
        ['Tetto costruzione', `${w.maxK} strati`],
      ];
    },
  },
  sfera: {
    nota: 'Il primo prototipo: cubed sphere a risoluzione fissa. La griglia segue la gravità, ma le '
      + 'celle si allargano salendo senza limite e restano gli otto vertici a 120°. Tenuto per '
      + 'confronto e per i modelli 3D.',
    taglie: { 16: 'Luna — N=16', 32: 'Piccolo — N=32', 48: 'Medio — N=48', 64: 'Grande — N=64', 96: 'Enorme — N=96' },
    sezioni: ['sezCubi', 'sezProps', 'sezVista', 'sezMappa'],
    comandi: '<b>Trascina</b> orbita · <b>rotella</b> zoom · <b>clic</b> piazza · <b>Shift+clic</b> rimuove',
    stat: (w) => {
      const st = w.stats(), facce = meshVoxel?.geometry.userData.count ?? 0;
      return [
        ['Raggio', st.R.toFixed(1)],
        ['Griglia', `${st.N} celle/faccia · ${st.celle.toLocaleString('it-IT')} per guscio`],
        ['Facce disegnate', `${facce.toLocaleString('it-IT')} (${(facce * 2).toLocaleString('it-IT')} △)`],
        ['Modelli 3D', `${w.props.size} · ${contaProps()} istanze`],
        ['Tetto costruzione', `${st.maxK} strati`],
        ['Svasatura per strato', pct(st.distorsionePerBlocco)],
        ['Svasatura in cima', `+${pct(st.svasaturaTotale)}`],
      ];
    },
  },
};

let ultimoGen = null;
function aggiornaPannello(tGen) {
  if (tGen != null) ultimoGen = tGen;
  const m = MONDI[tipoMondo];
  const righe = m.stat(world);
  if (ultimoGen != null) righe.push(['Generazione', `${ultimoGen.toFixed(0)} ms`]);
  righe.push(['FPS', `<span id="vFps">–</span>`]);
  $('statistiche').innerHTML = righe.map(([l, v]) =>
    `<div><span class="lab">${l}</span><span class="val">${v}</span></div>`).join('');
}

/** Accende solo le sezioni del mondo attivo, e ne aggiorna testi ed etichette. */
function componiPannello() {
  const m = MONDI[tipoMondo];
  for (const id of ['sezCubi', 'sezProps', 'sezPennello', 'sezVista', 'sezMappa', 'sezPiatto']) {
    $(id).style.display = m.sezioni.includes(id) ? '' : 'none';
  }
  $('notaTipo').textContent = m.nota;
  $('aiutoComandi').innerHTML = m.comandi;
  for (const o of $('taglia').options) o.textContent = m.taglie[+o.value];
  // le viste della distorsione parlano del cubed sphere: nel cartesiano restano solo AO e stacco
  const senzaViste = cart() || piatto();
  $('vista').parentElement.querySelector('label[for=vista]').style.display = senzaViste ? 'none' : '';
  $('vista').style.display = senzaViste ? 'none' : '';
  $('spigoli').parentElement.style.display = senzaViste ? 'none' : '';
  if (senzaViste) { $('vista').value = '0'; vista = 0; $('legenda').style.display = 'none'; }
}

function costruisciUI() {
  const selT = $('taglia'), selM = $('mappa');
  TAGLIE.forEach((t, x) => {
    const o = document.createElement('option');
    o.value = String(t.N);
    if (x === 2) o.selected = true;
    selT.appendChild(o);
  });
  for (const [id, m] of Object.entries(MAPPE)) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = m.etichetta;
    if (id === 'conforme') o.selected = true;
    selM.appendChild(o);
  }
  const ricarica = () => caricaPianeta(+selT.value, +$('seme').value, selM.value);
  selT.addEventListener('change', ricarica);
  selM.addEventListener('change', ricarica);

  $('tipo').addEventListener('change', (e) => {
    tipoMondo = e.target.value;
    modo = liscio() ? 'rimuovi' : 'costruisci';
    componiPannello();
    ricarica();
    sincronizzaModo();
  });

  $('vista').addEventListener('change', (e) => {
    vista = +e.target.value;
    if (matVoxel.userData.uniforms.uVista) matVoxel.userData.uniforms.uVista.value = vista;
    $('legenda').style.display = e.target.value === '0' ? 'none' : 'block';
    $('legendaTxt').textContent = {
      1: 'verde = quadrata · rosso = rettangolare 1.45:1 o peggio',
      2: 'verde = angolo retto · rosso = 120°: sono gli otto vertici del cubo, dove tre celle '
        + 'si incontrano. Nessuna griglia di quadrilateri su una sfera li evita.',
      3: 'verde = la guardi in faccia · rosso = di striscio. Se le zone che ti sembrano storte '
        + 'coincidono con queste, è prospettiva, non la griglia.',
    }[e.target.value] || '';
  });

  // mondo piatto: piega e raggio apparente
  $('piegaPiatto').addEventListener('input', (e) => {
    vistaPiatta.piega = +e.target.value;
    $('vPiegaPiatto').textContent = vistaPiatta.piega.toFixed(2);
    aggiornaUniformPiatto();
  });
  $('torriRadiali').addEventListener('change', (e) => {
    vistaPiatta.radiale = e.target.checked ? 1 : 0;
    aggiornaUniformPiatto();
  });
  $('rotondo').addEventListener('input', (e) => {
    vistaPiatta.rotondo = +e.target.value;
    $('vRotondo').textContent = vistaPiatta.rotondo.toFixed(2);
    aggiornaUniformPiatto();
  });
  $('zonaPiatta').addEventListener('input', (e) => {
    vistaPiatta.piatto = +e.target.value;
    $('vZonaPiatta').textContent = vistaPiatta.piatto.toFixed(0);
    aggiornaUniformPiatto();
  });
  $('raggioPiatto').addEventListener('input', (e) => {
    vistaPiatta.R = world.R * (+e.target.value);
    $('vRaggioPiatto').textContent = '×' + (+e.target.value).toFixed(2);
    aggiornaUniformPiatto(); aggiornaPannello();
  });

  // pennello della mesh dinamica: cursore + modalità
  $('pennelloR').addEventListener('input', (e) => {
    pennelloR = +e.target.value;
    $('vPennello').textContent = pennelloR.toFixed(1);
    aggiornaCursore();
  });
  $('modoScava').addEventListener('click', () => { modo = 'rimuovi'; sincronizzaModo(); });
  $('modoAggiungi').addEventListener('click', () => { modo = 'costruisci'; sincronizzaModo(); });

  const tav = $('tavolozza'), tavP = $('tavolozzaProps');
  const scegli = (el, tipo, id) => {
    pennello = { tipo, id };
    modo = 'costruisci';
    sincronizzaModo();
    document.querySelectorAll('.blocco, .prop').forEach((n) => n.classList.remove('attivo'));
    el.classList.add('attivo');
  };

  for (const b of BLOCKS) {
    const el = document.createElement('button');
    el.className = 'blocco' + (b.id === pennello.id ? ' attivo' : '');
    el.style.background = '#' + b.col.toString(16).padStart(6, '0');
    el.title = b.nome;
    el.addEventListener('click', () => scegli(el, 'blocco', b.id));
    tav.appendChild(el);
  }

  for (const p of PROPS) {
    const el = document.createElement('button');
    el.className = 'prop';
    el.innerHTML = `<i style="background:#${p.col.toString(16).padStart(6, '0')}"></i>${p.nome}`;
    el.title = `impronta ${p.impronta} celle`;
    el.addEventListener('click', () => scegli(el, 'prop', p.id));
    tavP.appendChild(el);
  }

  $('modoCostruisci').addEventListener('click', () => { modo = 'costruisci'; sincronizzaModo(); });
  $('modoRimuovi').addEventListener('click', () => { modo = 'rimuovi'; sincronizzaModo(); });

  $('gap').addEventListener('input', (e) => {
    gap = +e.target.value;
    matVoxel.userData.uniforms.uGap.value = gap;
    $('vGap').textContent = gap.toFixed(2);
  });

  $('piegaModelli').addEventListener('change', (e) => {
    piega = e.target.checked ? 1 : 0;
    matProp.userData.uniforms.uPiega.value = piega;
  });

  $('semina').addEventListener('click', seminaProps);
  $('versione').textContent = VERSIONE;
  $('spigoli').addEventListener('change', (e) => { spigoli.visible = e.target.checked; });

  $('ao').addEventListener('change', (e) => {
    matVoxel.userData.uniforms.uAO.value = e.target.checked ? 1 : 0;
  });

  $('seme').addEventListener('change', ricarica);
  $('rigenera').addEventListener('click', () => {
    $('seme').value = String(Math.floor(Math.random() * 9999) + 1);
    ricarica();
  });
  $('torre').addEventListener('click', colonnaDiProva);
  $('autoRuota').addEventListener('change', (e) => { controls.autoRotate = e.target.checked; });
  controls.autoRotateSpeed = 0.45;

  $('piega').addEventListener('click', () => {
    document.body.classList.toggle('chiuso');
    $('piega').textContent = document.body.classList.contains('chiuso') ? '☰' : '×';
  });
}

function aggiornaUniformPiatto() {
  if (!piatto()) return;
  const u = matVoxel.userData.uniforms;
  u.uCentro.value.set(vistaPiatta.cx, 0, vistaPiatta.cz);
  u.uRaggio.value = vistaPiatta.R; u.uPiega.value = vistaPiatta.piega; u.uPiatto.value = vistaPiatta.piatto;
  u.uRotondo.value = vistaPiatta.rotondo; u.uRadiale.value = vistaPiatta.radiale;
  if (matCursPiatto) {
    const c = matCursPiatto.uniforms;
    c.uCentro.value.set(vistaPiatta.cx, 0, vistaPiatta.cz);
    c.uRaggio.value = vistaPiatta.R; c.uPiega.value = vistaPiatta.piega;
    c.uPiatto.value = vistaPiatta.piatto; c.uRotondo.value = vistaPiatta.rotondo; c.uRadiale.value = vistaPiatta.radiale;
  }
}

// WASD: il centro di vista cammina nel mondo piatto. Il pianeta «gira
// sotto i piedi»: la camera resta dov'è, è il mondo a scorrere — ed è
// esattamente il motivo per cui questa via non ha singolarità: non c'è mai
// un «bordo» da raggiungere, il toro non finisce.
const tasti = new Set();
addEventListener('keydown', (e) => { if (['w','a','s','d','W','A','S','D'].includes(e.key)) { tasti.add(e.key.toLowerCase()); e.preventDefault(); } });
addEventListener('keyup', (e) => tasti.delete(e.key.toLowerCase()));
let tPrec = performance.now();
function cammina() {
  const ora = performance.now(), dt = Math.min(0.05, (ora - tPrec) / 1000); tPrec = ora;
  if (!piatto() || !tasti.size) return;
  // avanti = direzione della camera proiettata sul piano, in coordinate piatte
  const av = new THREE.Vector3(); camera.getWorldDirection(av); av.y = 0; av.normalize();
  const dx = new THREE.Vector3(-av.z, 0, av.x);
  let mx = 0, mz = 0;
  if (tasti.has('w')) { mx += av.x; mz += av.z; }
  if (tasti.has('s')) { mx -= av.x; mz -= av.z; }
  if (tasti.has('d')) { mx += dx.x; mz += dx.z; }
  if (tasti.has('a')) { mx -= dx.x; mz -= dx.z; }
  const v = 14 * dt;
  giocatore.x = world.wx(giocatore.x + mx * v);
  giocatore.z = world.wz(giocatore.z + mz * v);
  aggiornaPannello();
}

/**
 * Il centro di piega è la proiezione della camera sul suolo. La camera
 * three vive nello spazio PIEGATO con l'origine sul giocatore; la sua
 * posizione piatta è giocatore + offset (piatto vicino al centro).
 */
function aggiornaCentroPiega() {
  if (!piatto()) return;
  const cx = world.wx(giocatore.x + camera.position.x);
  const cz = world.wz(giocatore.z + camera.position.z);
  if (Math.abs(cx - vistaPiatta.cx) < 1e-6 && Math.abs(cz - vistaPiatta.cz) < 1e-6) return;
  vistaPiatta.cx = cx; vistaPiatta.cz = cz;
  aggiornaUniformPiatto();
}

function sincronizzaModo() {
  $('modoCostruisci').classList.toggle('attivo', modo === 'costruisci');
  $('modoRimuovi').classList.toggle('attivo', modo === 'rimuovi');
  $('modoAggiungi').classList.toggle('attivo', modo === 'costruisci');
  $('modoScava').classList.toggle('attivo', modo === 'rimuovi');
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
  cammina();
  controls.update();
  aggiornaCentroPiega();
  renderer.render(scene, camera);
  const ora = performance.now();
  acc += ora - ultimo; ultimo = ora; frame++;
  if (acc >= 500) { const f = $('vFps'); if (f) f.textContent = Math.round((frame * 1000) / acc); acc = 0; frame = 0; }
}

// Se un modulo non arriva (tipico subito dopo una pubblicazione, con la
// cache di GitHub Pages che serve un index nuovo e un file vecchio) senza
// questo la pagina resta nera e muta.
addEventListener('error', (e) => {
  const el = document.getElementById('crash');
  if (!el) return;
  // Solo i fallimenti che contano: una risorsa che non arriva, o l'app che
  // non è mai partita. Un errore isolato a scena avviata non merita un
  // riquadro rosso in faccia.
  const risorsa = e.target && e.target !== window;
  if (!risorsa && window.gvx) return;
  el.style.display = 'block';
  el.textContent = `Errore: ${e.message || e}\n\nSe è appena stata pubblicata una versione nuova, ricarica con Ctrl+Shift+R.`;
});

costruisciUI();
componiPannello();
ridimensiona();
caricaPianeta(48, 1337, 'conforme');
loop();

// Gancio di ispezione: comodo dalla console del browser per frugare nello
// stato senza ricompilare niente.
window.gvx = {
  THREE, renderer, scene, camera, controls, caricaPianeta, punta, planet, ricostruisci,
  get world() { return world; },
  get mesh() { return meshVoxel; },
  disegna() { renderer.render(scene, camera); },
};
