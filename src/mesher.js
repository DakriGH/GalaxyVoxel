// mesher.js — dai voxel del mondo ai buffer d'istanza.
//
// Niente greedy meshing: unire due voxel adiacenti darebbe una superficie
// curva, non un quad, e andrebbe risuddivisa comunque. Con l'instancing
// siamo già a un draw call per pianeta.

import * as THREE from 'three';
import { BLOCK_COL } from './world.js';

let boxRef = null;
function box() {
  if (!boxRef) boxRef = new THREE.BoxGeometry(1, 1, 1);
  return boxRef;
}

const cache = new Map();
function colore(id) {
  let c = cache.get(id);
  if (!c) {
    c = new THREE.Color(BLOCK_COL.get(id) ?? 0xff00ff);
    cache.set(id, c);
  }
  return c;
}

export function costruisciGeometria(world) {
  const lista = world.visibili();
  const n = lista.length;

  const aCell = new Float32Array(n * 4);
  const aColor = new Float32Array(n * 3);
  for (let x = 0; x < n; x++) {
    const v = lista[x];
    aCell[x * 4 + 0] = v.face;
    aCell[x * 4 + 1] = v.i;
    aCell[x * 4 + 2] = v.j;
    aCell[x * 4 + 3] = v.k;
    const c = colore(v.id);
    aColor[x * 3 + 0] = c.r;
    aColor[x * 3 + 1] = c.g;
    aColor[x * 3 + 2] = c.b;
  }

  const b = box();
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = b.index;
  geo.setAttribute('position', b.attributes.position);
  geo.setAttribute('normal', b.attributes.normal);
  geo.setAttribute('uv', b.attributes.uv);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(aCell, 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(aColor, 3));
  geo.instanceCount = n;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), world.R + world.maxK + 4);
  geo.userData.count = n;
  return geo;
}
