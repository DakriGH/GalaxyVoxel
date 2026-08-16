// props.js — i modelli 3D, generati a codice.
//
// Sono qui per una prova precisa: vedere come si comporta un asset non-voxel
// appoggiato a una griglia curva. Le unità sono VOXEL, e l'origine sta al
// centro della base della cella d'ancoraggio (y = 0 è il pavimento), così un
// modello alto 3 occupa esattamente tre blocchi su qualunque pianeta.
//
// L'impronta conta: sotto R/8 un prop si può appoggiare rigido, sopra va
// piegato sulla curvatura o affonda agli estremi. `arco` serve proprio a
// rendere la differenza evidente a occhio.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function pezzo(geo, colore, [x, y, z] = [0, 0, 0], rot = null) {
  // Tutto non-indicizzato: mergeGeometries rifiuta di mescolare geometrie
  // indicizzate e non, e i primitivi di three sono metà e metà (il cilindro
  // ha l'indice, l'icosaedro no).
  let g = geo.clone();
  if (g.index) g = g.toNonIndexed();
  if (rot) g.rotateX(rot[0]), g.rotateY(rot[1]), g.rotateZ(rot[2]);
  g.translate(x, y, z);
  const c = new THREE.Color(colore);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

const unisci = (parti) => mergeGeometries(parti, false);

function albero() {
  const tronco = new THREE.CylinderGeometry(0.11, 0.16, 1.7, 6);
  const foglia = new THREE.IcosahedronGeometry(0.62, 0);
  return unisci([
    pezzo(tronco, 0x6b4526, [0, 0.85, 0]),
    pezzo(foglia, 0x3f8a45, [0, 1.95, 0]),
    pezzo(new THREE.IcosahedronGeometry(0.46, 0), 0x4a9e50, [0.3, 2.45, -0.12]),
    pezzo(new THREE.IcosahedronGeometry(0.38, 0), 0x357a3c, [-0.28, 2.3, 0.22]),
  ]);
}

function lampione() {
  const palo = new THREE.CylinderGeometry(0.06, 0.09, 2.9, 6);
  return unisci([
    pezzo(new THREE.CylinderGeometry(0.19, 0.24, 0.16, 8), 0x2f3440, [0, 0.08, 0]),
    pezzo(palo, 0x3b4250, [0, 1.5, 0]),
    pezzo(new THREE.BoxGeometry(0.34, 0.1, 0.34), 0x2f3440, [0, 3.0, 0]),
    pezzo(new THREE.SphereGeometry(0.17, 10, 8), 0xffe6a0, [0, 2.82, 0]),
  ]);
}

function cassa() {
  // 1×1×1 esatto: è il campione che mostra se un modello si allinea o no
  // alla cella su cui è appoggiato.
  const p = [pezzo(new THREE.BoxGeometry(0.88, 0.88, 0.88), 0x9a6634, [0, 0.5, 0])];
  for (const [x, z] of [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) {
    p.push(pezzo(new THREE.BoxGeometry(x ? 0.06 : 0.92, 0.12, x ? 0.92 : 0.06), 0x6b4526, [x, 0.5, z]));
  }
  return unisci(p);
}

function roccia() {
  const g = new THREE.IcosahedronGeometry(0.42, 0);
  g.scale(1.25, 0.8, 1.0);
  return unisci([
    pezzo(g, 0x7c848f, [0, 0.32, 0]),
    pezzo(new THREE.IcosahedronGeometry(0.24, 0), 0x8d949e, [0.3, 0.2, 0.22]),
  ]);
}

function cespuglio() {
  return unisci([
    pezzo(new THREE.IcosahedronGeometry(0.34, 0), 0x3d7a3f, [0, 0.3, 0]),
    pezzo(new THREE.IcosahedronGeometry(0.26, 0), 0x4d9150, [0.28, 0.24, 0.1]),
    pezzo(new THREE.IcosahedronGeometry(0.22, 0), 0x35693a, [-0.24, 0.22, -0.14]),
  ]);
}

/** Arco largo 7 celle: l'impronta grande che rende visibile la piegatura. */
function arco() {
  const p = [];
  const conci = 15, luce = 3.4, alt = 2.6;
  for (let s = 0; s <= conci; s++) {
    const a = (s / conci) * Math.PI;
    const x = -Math.cos(a) * luce;
    const y = Math.sin(a) * alt;
    p.push(pezzo(new THREE.BoxGeometry(0.52, 0.46, 0.62), s % 2 ? 0xb9ad96 : 0xa1957f,
      [x, y + 0.2, 0], [0, 0, a - Math.PI / 2]));
  }
  p.push(pezzo(new THREE.BoxGeometry(0.9, 0.4, 0.9), 0x8d8271, [-luce, 0.2, 0]));
  p.push(pezzo(new THREE.BoxGeometry(0.9, 0.4, 0.9), 0x8d8271, [luce, 0.2, 0]));
  return unisci(p);
}

export const PROPS = [
  { id: 'cassa', nome: 'Cassa 1×1×1', impronta: 1, col: 0x9a6634, geo: cassa },
  { id: 'albero', nome: 'Albero', impronta: 1.4, col: 0x3f8a45, geo: albero },
  { id: 'lampione', nome: 'Lampione', impronta: 0.6, col: 0xffe6a0, geo: lampione },
  { id: 'cespuglio', nome: 'Cespuglio', impronta: 0.8, col: 0x3d7a3f, geo: cespuglio },
  { id: 'roccia', nome: 'Roccia', impronta: 1.1, col: 0x7c848f, geo: roccia },
  { id: 'arco', nome: 'Arco (7 celle)', impronta: 7.8, col: 0xb9ad96, geo: arco },
];

const cache = new Map();
export function geometriaProp(id) {
  let g = cache.get(id);
  if (!g) {
    g = PROPS.find((p) => p.id === id).geo();
    cache.set(id, g);
  }
  return g;
}
