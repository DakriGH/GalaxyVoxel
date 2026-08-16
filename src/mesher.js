// mesher.js — dai voxel del mondo ai buffer d'istanza.
//
// Si emette UN QUAD PER FACCIA ESPOSTA, non un cubo per voxel: le cinque
// facce nascoste di ogni blocco erano cinque sesti del lavoro buttato.
//
// Niente greedy meshing: unire due facce adiacenti darebbe una superficie
// curva, non un quad, e andrebbe risuddivisa comunque. Con l'instancing
// siamo già a un draw call per pianeta.

import * as THREE from 'three';
import { BLOCK_COL } from './world.js';
import { neighbor } from './planet.js';
import { DIR, geometriaQuad } from './shader.js';
import { geometriaProp } from './props.js';

/** Un'istanza per prop dello stesso tipo: ancoraggio (face,i,j,k) e rotazione. */
export function costruisciProps(world, tipo) {
  const cella = { face: 0, i: 0, j: 0, k: 0 };
  const cell = [], yaw = [];
  for (const [key, p] of world.props) {
    if (p.tipo !== tipo) continue;
    world.decodifica(key, cella);
    cell.push(cella.face, cella.i, cella.j, cella.k);
    yaw.push(p.yaw);
  }
  if (!yaw.length) return null;

  const base = geometriaProp(tipo);
  const geo = new THREE.InstancedBufferGeometry();
  if (base.index) geo.index = base.index;
  for (const nome of ['position', 'normal', 'color']) geo.setAttribute(nome, base.attributes[nome]);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cell), 4));
  geo.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(yaw), 1));
  geo.instanceCount = yaw.length;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), world.R + world.maxK + 12);
  geo.userData.count = yaw.length;
  return geo;
}

let quadRef = null;
const cacheCol = new Map();

function colore(id) {
  let c = cacheCol.get(id);
  if (!c) {
    c = new THREE.Color(BLOCK_COL.get(id) ?? 0xff00ff);
    cacheCol.set(id, c);
  }
  return c;
}

// Occlusione per numero di vicini che chiudono l'angolo.
const OCC = [1.0, 0.82, 0.68, 0.55];
// Angoli nell'ordine dei vertici del quad: (-e1,-e2) (+e1,-e2) (+e1,+e2) (-e1,+e2)
const ANGOLI = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** Variazione di tinta per cella: senza, una pianura è una macchia piatta. */
function tinta(face, i, j, k) {
  let n = Math.imul(face + 1, 374761393) + Math.imul(i, 668265263) + Math.imul(j, 2147483629) + Math.imul(k, 1013904223);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177) | 0;
  return 0.955 + ((n >>> 0) / 4294967295) * 0.09;
}

// Le sei direzioni nel reticolo cartesiano. Stessa tabella di DIR, ma in
// assi del mondo: e1 × e2 = normale, così il winding resta coerente.
const CART = [
  { p: [1, 0, 0], e1: [0, 1, 0], e2: [0, 0, 1] },
  { p: [-1, 0, 0], e1: [0, 0, 1], e2: [0, 1, 0] },
  { p: [0, 1, 0], e1: [0, 0, 1], e2: [1, 0, 0] },
  { p: [0, -1, 0], e1: [1, 0, 0], e2: [0, 0, 1] },
  { p: [0, 0, 1], e1: [1, 0, 0], e2: [0, 1, 0] },
  { p: [0, 0, -1], e1: [0, 1, 0], e2: [1, 0, 0] },
];

/** Il pianeta cartesiano: stesse facce esposte, senza nessuna deformazione. */
export function costruisciGeometriaCartesiana(world) {
  const c = { x: 0, y: 0, z: 0 };
  const pos = [], dir = [], col = [], occ = [];
  const pieno = (x, y, z, s) => world.solido(x + s[0], y + s[1], z + s[2]);

  for (const [key, id] of world.voxels) {
    world.decodifica(key, c);
    for (let d = 0; d < 6; d++) {
      const P = CART[d];
      if (pieno(c.x, c.y, c.z, P.p)) continue;
      const o = [1, 1, 1, 1];
      for (let a = 0; a < 4; a++) {
        const [s1, s2] = ANGOLI[a];
        const l1 = pieno(c.x, c.y, c.z, [P.p[0] + s1 * P.e1[0], P.p[1] + s1 * P.e1[1], P.p[2] + s1 * P.e1[2]]);
        const l2 = pieno(c.x, c.y, c.z, [P.p[0] + s2 * P.e2[0], P.p[1] + s2 * P.e2[1], P.p[2] + s2 * P.e2[2]]);
        const ang = pieno(c.x, c.y, c.z, [
          P.p[0] + s1 * P.e1[0] + s2 * P.e2[0],
          P.p[1] + s1 * P.e1[1] + s2 * P.e2[1],
          P.p[2] + s1 * P.e1[2] + s2 * P.e2[2]]);
        o[a] = OCC[l1 && l2 ? 3 : (l1 ? 1 : 0) + (l2 ? 1 : 0) + (ang ? 1 : 0)];
      }
      pos.push(c.x, c.y, c.z);
      dir.push(d);
      const k = colore(id), t = tinta(0, c.x, c.y, c.z);
      col.push(k.r * t, k.g * t, k.b * t);
      occ.push(o[0], o[1], o[2], o[3]);
    }
  }

  if (!quadRef) quadRef = geometriaQuad();
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quadRef.index;
  for (const n of ['position', 'normal', 'uv']) geo.setAttribute(n, quadRef.attributes[n]);
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(dir), 1));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(col), 3));
  geo.setAttribute('aOcc', new THREE.InstancedBufferAttribute(new Float32Array(occ), 4));
  geo.instanceCount = dir.length;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), world.R + world.maxK + 8);
  geo.userData.count = dir.length;
  return geo;
}

/**
 * Il mesher del mondo a gusci. Come quello a N fisso, con due differenze:
 * ogni istanza porta il SUO N (aN), e l'esposizione radiale attraversa i
 * raddoppi — la faccia superiore di una cella madre è coperta solo se
 * TUTTE e quattro le figlie sono piene; quella inferiore di una figlia è
 * coperta se la madre è piena.
 */
export function costruisciGeometriaGusci(world, faccia = null) {
  const c = { face: 0, i: 0, j: 0, t: 0 };
  const nb = { face: 0, i: 0, j: 0 };
  const figli = [];
  const face_ = [], dir_ = [], col_ = [], occ_ = [], omb_ = [], n_ = [];

  for (const [key, id] of world.voxels) {
    world.decodifica(key, c);
    if (faccia !== null && c.face !== faccia) continue;
    const m = world.livelloDi(c.t);
    const N = 16 << m;

    // vicino "logico" a un passo (di, dj, dk); ai raddoppi usa madre/figlie
    const pieno = (di, dj, dk) => {
      let f = c.face, i = c.i, j = c.j;
      if (di || dj) {
        const q = neighbor(f, i, j, di, dj, N, nb);
        f = q.face; i = q.i; j = q.j;
      }
      if (!dk) return world.solido(f, i, j, c.t);
      const t2 = c.t + dk;
      if (t2 < 0) return true;
      const m2 = world.livelloDi(t2);
      if (m2 === m) return world.solido(f, i, j, t2);
      if (m2 < m) return world.solido(f, i >> 1, j >> 1, t2);
      // guscio più fine sopra: pieno solo se TUTTE le figlie sono piene
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (!world.solido(f, 2 * i + a, 2 * j + b, t2)) return false;
      }
      return true;
    };

    for (let d = 0; d < 6; d++) {
      const P = DIR[d];
      if (pieno(P.passo[0], P.passo[1], P.passo[2])) continue;

      const o = [1, 1, 1, 1];
      for (let a = 0; a < 4; a++) {
        const [s1, s2] = ANGOLI[a];
        const l1 = pieno(P.passo[0] + s1 * P.e1[0], P.passo[1] + s1 * P.e1[1], P.passo[2] + s1 * P.e1[2]);
        const l2 = pieno(P.passo[0] + s2 * P.e2[0], P.passo[1] + s2 * P.e2[1], P.passo[2] + s2 * P.e2[2]);
        const ang = pieno(
          P.passo[0] + s1 * P.e1[0] + s2 * P.e2[0],
          P.passo[1] + s1 * P.e1[1] + s2 * P.e2[1],
          P.passo[2] + s1 * P.e1[2] + s2 * P.e2[2]);
        o[a] = OCC[l1 && l2 ? 3 : (l1 ? 1 : 0) + (l2 ? 1 : 0) + (ang ? 1 : 0)];
      }

      face_.push(c.face, c.i, c.j, c.t);
      dir_.push(d);
      n_.push(N);
      const k = colore(id), tn = tinta(c.face, c.i, c.j, c.t);
      col_.push(k.r * tn, k.g * tn, k.b * tn);
      occ_.push(o[0], o[1], o[2], o[3]);
      omb_.push(P.ombra);
    }
  }
  void figli;

  if (!quadRef) quadRef = geometriaQuad();
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quadRef.index;
  for (const nome of ['position', 'normal', 'uv']) geo.setAttribute(nome, quadRef.attributes[nome]);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(face_), 4));
  geo.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(dir_), 1));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(col_), 3));
  geo.setAttribute('aOcc', new THREE.InstancedBufferAttribute(new Float32Array(occ_), 4));
  geo.setAttribute('aOmbra', new THREE.InstancedBufferAttribute(new Float32Array(omb_), 1));
  geo.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(n_), 1));
  geo.instanceCount = dir_.length;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), world.R0 + world.maxT + 8);
  geo.userData.count = dir_.length;
  return geo;
}

export function costruisciGeometria(world) {
  const N = world.N;
  const tmp = { face: 0, i: 0, j: 0 };
  const cella = { face: 0, i: 0, j: 0, k: 0 };

  /** C'è materia a `passo` di distanza dalla cella corrente? */
  const pieno = (c, di, dj, dk) => {
    if (di || dj) {
      const n = neighbor(c.face, c.i, c.j, di, dj, N, tmp);
      return world.solido(n.face, n.i, n.j, c.k + dk);
    }
    return world.solido(c.face, c.i, c.j, c.k + dk);
  };

  const face_ = [], dir_ = [], col_ = [], occ_ = [], omb_ = [], n_ = [];

  for (const [key, id] of world.voxels) {
    world.decodifica(key, cella);
    for (let d = 0; d < 6; d++) {
      const P = DIR[d];
      if (pieno(cella, P.passo[0], P.passo[1], P.passo[2])) continue;

      const o = [1, 1, 1, 1];
      for (let a = 0; a < 4; a++) {
        const [s1, s2] = ANGOLI[a];
        const l1 = pieno(cella, P.passo[0] + s1 * P.e1[0], P.passo[1] + s1 * P.e1[1], P.passo[2] + s1 * P.e1[2]);
        const l2 = pieno(cella, P.passo[0] + s2 * P.e2[0], P.passo[1] + s2 * P.e2[1], P.passo[2] + s2 * P.e2[2]);
        const ang = pieno(cella,
          P.passo[0] + s1 * P.e1[0] + s2 * P.e2[0],
          P.passo[1] + s1 * P.e1[1] + s2 * P.e2[1],
          P.passo[2] + s1 * P.e1[2] + s2 * P.e2[2]);
        o[a] = OCC[l1 && l2 ? 3 : (l1 ? 1 : 0) + (l2 ? 1 : 0) + (ang ? 1 : 0)];
      }

      face_.push(cella.face, cella.i, cella.j, cella.k);
      dir_.push(d);
      n_.push(N);
      const c = colore(id), t = tinta(cella.face, cella.i, cella.j, cella.k);
      col_.push(c.r * t, c.g * t, c.b * t);
      occ_.push(o[0], o[1], o[2], o[3]);
      omb_.push(P.ombra);
    }
  }

  const n = dir_.length;
  if (!quadRef) quadRef = geometriaQuad();
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quadRef.index;
  geo.setAttribute('position', quadRef.attributes.position);
  geo.setAttribute('normal', quadRef.attributes.normal);
  geo.setAttribute('uv', quadRef.attributes.uv);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(face_), 4));
  geo.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(dir_), 1));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(col_), 3));
  geo.setAttribute('aOcc', new THREE.InstancedBufferAttribute(new Float32Array(occ_), 4));
  geo.setAttribute('aOmbra', new THREE.InstancedBufferAttribute(new Float32Array(omb_), 1));
  geo.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(n_), 1));
  geo.instanceCount = n;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), world.R + world.maxK + 8);
  geo.userData.count = n;
  return geo;
}
