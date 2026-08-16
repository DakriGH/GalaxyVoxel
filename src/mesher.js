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

  const face_ = [], dir_ = [], col_ = [], occ_ = [], omb_ = [];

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
  geo.instanceCount = n;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), world.R + world.maxK + 8);
  geo.userData.count = n;
  return geo;
}
