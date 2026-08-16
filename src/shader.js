// shader.js — la gemella GLSL di planet.js.
//
// QUESTA È LA FUNZIONE DI DEFORMAZIONE CONDIVISA. Voxel, prop grandi,
// vegetazione, cursore: tutto deve passare da `gvxDir`. Se qualcosa la
// aggira, galleggia o sfarfalla rispetto al terreno.
//
// Il voxel non esiste come geometria: è un cubo unitario che il vertex
// shader trasforma in tronco di piramide sferico. Un solo draw call per
// tutto il pianeta, memoria quasi zero.

import * as THREE from 'three';
import { FACES } from './planet.js';

const COMUNE = /* glsl */`
  uniform float uN;
  uniform float uR;
  uniform float uGap;
  uniform vec3  uFaceR[6];
  uniform vec3  uFaceU[6];
  uniform vec3  uFaceN[6];

  // g = coordinate di griglia continue sulla faccia, in [0, N]
  vec3 gvxDir(int f, vec2 g) {
    vec2 uv = 2.0 * g / uN - 1.0;
    vec2 w  = tan(uv * 0.78539816339);      // tangent warp
    return normalize(uFaceN[f] + w.x * uFaceR[f] + w.y * uFaceU[f]);
  }
`;

// ATTENZIONE ALLA MANO. La terna (tangente, radiale, bitangente) è
// DESTRORSA come (u, su, v), mentre il cubo unitario vuole x × y = z.
// Mappare z su +bitangente rende la trasformazione mancina: il winding si
// inverte, il backface culling butta via le facce esterne e si vede
// l'interno del pianeta. Il segno meno su z è quello che rimette a posto
// l'orientamento — e deve comparire IDENTICO su posizione e normale.
const NORMALE = /* glsl */`
  int   gvxF = int(aCell.x + 0.5);
  vec2  gvxC = aCell.yz + 0.5;
  vec3  gvxD = gvxDir(gvxF, gvxC);
  vec3  gvxT = normalize(gvxDir(gvxF, gvxC + vec2(0.03, 0.0)) - gvxD);
  vec3  gvxB = normalize(gvxDir(gvxF, gvxC + vec2(0.0, 0.03)) - gvxD);
  vec3  objectNormal = normalize(normal.x * gvxT + normal.y * gvxD - normal.z * gvxB);
`;

const POSIZIONE = /* glsl */`
  float gvxS = 1.0 - uGap;
  vec2  gvxG = gvxC + vec2(position.x, -position.z) * gvxS;
  float gvxRad = uR + aCell.w + 0.5 + position.y * gvxS;
  vec3  transformed = gvxDir(gvxF, gvxG) * gvxRad;

  // Ombreggiatura per faccia del cubo: senza, i blocchi in ombra si
  // impastano fra loro e la griglia sparisce.
  float gvxSh = 1.0;
  if (normal.y > 0.5)       gvxSh = 1.0;
  else if (normal.y < -0.5) gvxSh = 0.55;
  else                      gvxSh = 0.78 + 0.08 * abs(normal.x);
  vGvxCol = aColor * gvxSh;
`;

/** Materiale dei voxel: Lambert standard, deformato nel vertex shader. */
export function creaMaterialeVoxel(N, R) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    uN: { value: N },
    uR: { value: R },
    uGap: { value: 0.03 },
    uFaceR: { value: FACES.map((f) => new THREE.Vector3(...f.r)) },
    uFaceU: { value: FACES.map((f) => new THREE.Vector3(...f.u)) },
    uFaceN: { value: FACES.map((f) => new THREE.Vector3(...f.n)) },
  };
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aCell;
        attribute vec3 aColor;
        varying vec3 vGvxCol;
        ${COMUNE}`)
      .replace('#include <beginnormal_vertex>', NORMALE)
      .replace('#include <begin_vertex>', POSIZIONE);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGvxCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vGvxCol;');
  };
  return mat;
}

/** Materiale del cursore: stessa deformazione, una sola cella, via uniform. */
export function creaMaterialeCursore(N, R) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uN: { value: N },
      uR: { value: R },
      uGap: { value: -0.06 },
      uCell: { value: new THREE.Vector4(0, 0, 0, 0) },
      uColore: { value: new THREE.Color(0xffffff) },
      uFaceR: { value: FACES.map((f) => new THREE.Vector3(...f.r)) },
      uFaceU: { value: FACES.map((f) => new THREE.Vector3(...f.u)) },
      uFaceN: { value: FACES.map((f) => new THREE.Vector3(...f.n)) },
    },
    vertexShader: /* glsl */`
      uniform vec4 uCell;
      ${COMUNE}
      void main() {
        int f = int(uCell.x + 0.5);
        float s = 1.0 - uGap;
        vec2 g  = uCell.yz + 0.5 + vec2(position.x, -position.z) * s;
        float r = uR + uCell.w + 0.5 + position.y * s;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(gvxDir(f, g) * r, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColore;
      void main() { gl_FragColor = vec4(uColore, 1.0); }`,
    depthTest: true,
    transparent: false,
  });
}

/** Le 12 linee di un cubo unitario, per il cursore. */
export function geometriaBordiCubo() {
  const g = new THREE.BufferGeometry();
  const c = [
    [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5],
    [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
  ];
  const e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const pos = [];
  for (const [a, b] of e) pos.push(...c[a], ...c[b]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
