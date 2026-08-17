// shader.js — la gemella GLSL di planet.js.
//
// QUESTA È LA FUNZIONE DI DEFORMAZIONE CONDIVISA. Voxel, prop, cursore:
// tutto passa da `gvxDir`. Se qualcosa la aggira, galleggia rispetto al
// terreno o sfarfalla quando il pianeta cambia taglia.
//
// Non si disegnano cubi ma SINGOLE FACCE: il mesher emette un quad solo
// dove il voxel confina col vuoto. Un cubo pieno di terra al centro del
// pianeta non costa niente, e nemmeno le sue cinque facce nascoste.

import * as THREE from 'three';
import { FACES, mappa, coefficienti } from './planet.js';

// Le sei facce del voxel, in coordinate locali destrorse (x = tangente u,
// y = radiale, z = -bitangente). Vedi la nota sulla MANO più sotto.
export const DIR = [
  { nome: '+u', passo: [1, 0, 0], e1: [0, 0, 1], e2: [0, -1, 0], ombra: 0.86 },
  { nome: '-u', passo: [-1, 0, 0], e1: [0, -1, 0], e2: [0, 0, 1], ombra: 0.86 },
  { nome: 'su', passo: [0, 0, 1], e1: [0, -1, 0], e2: [1, 0, 0], ombra: 1.0 },
  { nome: 'giù', passo: [0, 0, -1], e1: [1, 0, 0], e2: [0, -1, 0], ombra: 0.5 },
  { nome: '-v', passo: [0, -1, 0], e1: [1, 0, 0], e2: [0, 0, 1], ombra: 0.76 },
  { nome: '+v', passo: [0, 1, 0], e1: [0, 0, 1], e2: [1, 0, 0], ombra: 0.76 },
];

// ------------------------------------------------------------ GLSL comune

const BASE = /* glsl */`
  uniform float uN;
  uniform float uR;
  uniform float uMappa;   // 0 = tangente, 1 = sinh, 2 = conforme
  uniform float uQ[10];
  uniform vec3  uFaceR[6];
  uniform vec3  uFaceU[6];
  uniform vec3  uFaceN[6];

  // Un asse della mappatura conforme. Dipende da ENTRAMBE le coordinate:
  // è quello che le permette di raddrizzare gli angoli, cosa che nessuna
  // deformazione separata sui due assi può fare.
  float gvxAsse(float u, float v) {
    float s = u * u, t = v * v;
    float Q = uQ[0] + t * (uQ[1] + t * (uQ[2] + t * uQ[3]))
            + s * (uQ[4] + uQ[5] * t + uQ[6] * t * t)
            + s * s * (uQ[7] + uQ[8] * t) + s * s * s * uQ[9];
    return u * (1.0 + (1.0 - s) * Q);
  }

  // La gemella di MAPPE in planet.js: se le due divergono, il puntamento
  // smette di corrispondere a quello che si vede.
  vec2 gvxWarp(vec2 uv) {
    if (uMappa < 0.5) return tan(uv * 0.78539816339);
    if (uMappa < 1.5) { vec2 e = exp(uv * 0.88137358702); return 0.5 * (e - 1.0 / e); }
    return vec2(gvxAsse(uv.x, uv.y), gvxAsse(uv.y, uv.x));
  }

  // Indici COSTANTI: l'accesso dinamico a un array di uniform non è
  // garantito in GLSL ES 1.00 e su qualche GPU compila e disegna storto.
  void gvxBase(float f, out vec3 br, out vec3 bu, out vec3 bn) {
    if (f < 0.5)      { br = uFaceR[0]; bu = uFaceU[0]; bn = uFaceN[0]; }
    else if (f < 1.5) { br = uFaceR[1]; bu = uFaceU[1]; bn = uFaceN[1]; }
    else if (f < 2.5) { br = uFaceR[2]; bu = uFaceU[2]; bn = uFaceN[2]; }
    else if (f < 3.5) { br = uFaceR[3]; bu = uFaceU[3]; bn = uFaceN[3]; }
    else if (f < 4.5) { br = uFaceR[4]; bu = uFaceU[4]; bn = uFaceN[4]; }
    else              { br = uFaceR[5]; bu = uFaceU[5]; bn = uFaceN[5]; }
  }

  // g = coordinate di griglia continue sulla faccia, in [0, N]
  vec3 gvxDir(float f, vec2 g) {
    vec3 br, bu, bn; gvxBase(f, br, bu, bn);
    vec2 w = gvxWarp(2.0 * g / uN - 1.0);
    return normalize(bn + w.x * br + w.y * bu);
  }

  // Terna locale in un punto della griglia: tangente, radiale, bitangente.
  void gvxFrame(float f, vec2 g, out vec3 T, out vec3 D, out vec3 B) {
    D = gvxDir(f, g);
    T = normalize(gvxDir(f, g + vec2(0.03, 0.0)) - D);
    B = normalize(gvxDir(f, g + vec2(0.0, 0.03)) - D);
  }
`;

// ATTENZIONE ALLA MANO. La terna (tangente, radiale, bitangente) è
// destrorsa come (u, su, v), mentre lo spazio locale del voxel vuole
// x × y = z. Mappare z su +bitangente rende la trasformazione mancina: il
// winding si inverte, il backface culling butta via le facce esterne e si
// vede l'INTERNO del pianeta. Da qui il meno su z, che deve comparire
// identico su posizione e normale.
const QUAD = /* glsl */`
  void gvxQuad(float d, vec2 q, out vec3 L, out vec3 Nl) {
    if (d < 0.5)      { L = vec3( 0.5, q.x, q.y); Nl = vec3( 1.0, 0.0, 0.0); }
    else if (d < 1.5) { L = vec3(-0.5, q.y, q.x); Nl = vec3(-1.0, 0.0, 0.0); }
    else if (d < 2.5) { L = vec3( q.y, 0.5, q.x); Nl = vec3( 0.0, 1.0, 0.0); }
    else if (d < 3.5) { L = vec3( q.x,-0.5, q.y); Nl = vec3( 0.0,-1.0, 0.0); }
    else if (d < 4.5) { L = vec3( q.x, q.y, 0.5); Nl = vec3( 0.0, 0.0, 1.0); }
    else              { L = vec3( q.y, q.x,-0.5); Nl = vec3( 0.0, 0.0,-1.0); }
  }
`;

function uniformiBase(N, R) {
  return {
    uN: { value: N },
    uR: { value: R },
    uMappa: { value: mappa() === 'tangente' ? 0 : mappa() === 'sinh' ? 1 : 2 },
    uQ: { value: Float32Array.from(coefficienti()) },
    uFaceR: { value: FACES.map((f) => new THREE.Vector3(...f.r)) },
    uFaceU: { value: FACES.map((f) => new THREE.Vector3(...f.u)) },
    uFaceN: { value: FACES.map((f) => new THREE.Vector3(...f.n)) },
  };
}

// ------------------------------------------------------------ voxel

// Nel materiale dei voxel N non è più un uniform ma un ATTRIBUTO d'istanza:
// nel mondo a gusci convivono celle di livelli diversi (N, 2N, 4N…) nello
// stesso draw call. `float uN;` globale viene riempito da aN in testa al
// vertex shader, così tutto il GLSL condiviso resta identico.
const BASE_ISTANZA = BASE.replace('uniform float uN;', 'attribute float aN;\nfloat uN;');

/** Materiale delle facce dei voxel: Lambert standard, deformato nel vertex shader. */
export function creaMaterialeVoxel(N, R) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    ...uniformiBase(N, R),
    uGap: { value: 0 },
    uAO: { value: 1 },
    uVista: { value: 0 },   // 0 = normale, 1 = aspetto, 2 = angolo
  };
  delete uniforms.uN;
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4  aCell;    // face, i, j, k
        attribute float aDir;     // quale delle sei facce del voxel
        attribute vec3  aColor;
        attribute vec4  aOcc;     // occlusione ai quattro angoli
        attribute float aOmbra;
        uniform float uGap;
        uniform float uAO;
        uniform float uVista;
        varying vec3 vGvxCol;
        ${BASE_ISTANZA}
        ${QUAD}

        // verde -> giallo -> rosso
        vec3 gvxRampa(float t) {
          t = clamp(t, 0.0, 1.0);
          return t < 0.5 ? mix(vec3(0.13,0.58,0.28), vec3(0.92,0.78,0.18), t * 2.0)
                         : mix(vec3(0.92,0.78,0.18), vec3(0.86,0.17,0.14), (t - 0.5) * 2.0);
        }`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        uN = aN;
        vec2 gvxC = aCell.yz + 0.5;
        vec3 gvxL, gvxNl; gvxQuad(aDir, position.xy, gvxL, gvxNl);
        gvxL *= 1.0 - uGap;
        vec3 gvxT, gvxD, gvxB; gvxFrame(aCell.x, gvxC, gvxT, gvxD, gvxB);
        vec3 objectNormal = normalize(gvxNl.x * gvxT + gvxNl.y * gvxD - gvxNl.z * gvxB);
      `)
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = gvxDir(aCell.x, gvxC + vec2(gvxL.x, -gvxL.z))
                         * (uR + aCell.w + 0.5 + gvxL.y);

        // occlusione ambientale d'angolo: senza, con i blocchi attaccati la
        // griglia sparisce e una pianura diventa una macchia di colore
        float occ = position.x < 0.0
          ? (position.y < 0.0 ? aOcc.x : aOcc.w)
          : (position.y < 0.0 ? aOcc.y : aOcc.z);
        vGvxCol = aColor * aOmbra * mix(1.0, occ, uAO);

        if (uVista > 0.5) {
          // lati reali della cella, in unità voxel
          float lu = length(gvxDir(aCell.x, gvxC + vec2(0.5, 0.0))
                          - gvxDir(aCell.x, gvxC - vec2(0.5, 0.0))) * uR;
          float lv = length(gvxDir(aCell.x, gvxC + vec2(0.0, 0.5))
                          - gvxDir(aCell.x, gvxC - vec2(0.0, 0.5))) * uR;
          float t;
          if (uVista < 1.5) {
            t = (max(lu / lv, lv / lu) - 1.0) / 0.45;                               // rettangolarità
          } else if (uVista < 2.5) {
            t = (degrees(acos(clamp(dot(gvxT, gvxB), -1.0, 1.0))) - 90.0) / 30.0;    // sbieco
          } else {
            // Quanto di striscio stai guardando questa faccia. È il termine
            // che domina lo sbieco CHE SI VEDE, e non dipende dalla
            // mappatura: un quadrato perfetto inclinato di 60° si proietta
            // comunque in un parallelogramma.
            t = 1.0 - abs(dot(normalize(objectNormal), normalize(cameraPosition - transformed)));
          }
          vGvxCol = gvxRampa(t) * (0.55 + 0.45 * aOmbra);
        }
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGvxCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vGvxCol;');
  };
  return mat;
}

/**
 * Materiale del pianeta cartesiano: nessuna deformazione, i cubi sono cubi.
 * Il vertex shader qui non fa altro che spostare il quad sulla cella giusta —
 * ed è esattamente il punto: zero matematica, zero distorsione.
 */
export function creaMaterialeCubo() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = { uGap: { value: 0 }, uAO: { value: 1 } };
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3  aPos;
        attribute float aDir;
        attribute vec3  aColor;
        attribute vec4  aOcc;
        uniform float uGap;
        uniform float uAO;
        varying vec3 vGvxCol;
        ${QUAD}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 gvxL, gvxNl; gvxQuad(aDir, position.xy, gvxL, gvxNl);
        gvxL *= 1.0 - uGap;
        vec3 objectNormal = gvxNl;
      `)
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = aPos + 0.5 + gvxL;
        float occ = position.x < 0.0
          ? (position.y < 0.0 ? aOcc.x : aOcc.w)
          : (position.y < 0.0 ? aOcc.y : aOcc.z);
        vGvxCol = aColor * mix(1.0, occ, uAO);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGvxCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vGvxCol;');
  };
  return mat;
}

/** Il quad unitario che viene istanziato una volta per faccia esposta. */
export function geometriaQuad() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(
    [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// ------------------------------------------------------------ prop 3D

/**
 * Materiale dei modelli 3D. Stessa deformazione dei voxel, con
 * `uPiega` che passa da rigido (0) a piegato sulla curvatura (1):
 * è la differenza fra un prop piccolo, che si può appoggiare e basta, e
 * uno largo, che se non lo pieghi affonda o galleggia agli estremi.
 */
export function creaMaterialeProp(N, R) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uniforms = { ...uniformiBase(N, R), uPiega: { value: 1 } };
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4  aCell;   // face, i, j, k dell'ancoraggio
        attribute float aYaw;
        uniform float uPiega;
        ${BASE}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        float cy = cos(aYaw), sy = sin(aYaw);
        vec3 gvxP = vec3(position.x * cy - position.z * sy, position.y,
                         position.x * sy + position.z * cy);
        vec3 gvxNr = vec3(normal.x * cy - normal.z * sy, normal.y,
                          normal.x * sy + normal.z * cy);

        vec2 gvxA = aCell.yz + 0.5;                       // ancoraggio
        vec2 gvxG = gvxA + vec2(gvxP.x, -gvxP.z);         // griglia del vertice
        // rigido: la terna dell'ancoraggio. Piegato: quella del vertice.
        vec3 tA, dA, bA; gvxFrame(aCell.x, gvxA, tA, dA, bA);
        vec3 tV, dV, bV; gvxFrame(aCell.x, gvxG, tV, dV, bV);
        vec3 gvxT = mix(tA, tV, uPiega);
        vec3 gvxD = mix(dA, dV, uPiega);
        vec3 gvxB = mix(bA, bV, uPiega);
        vec3 objectNormal = normalize(gvxNr.x * gvxT + gvxNr.y * gvxD - gvxNr.z * gvxB);
      `)
      .replace('#include <begin_vertex>', /* glsl */`
        float gvxRad = uR + aCell.w + gvxP.y;
        vec3 gvxRigido = dA * (uR + aCell.w) + tA * gvxP.x - bA * gvxP.z + dA * gvxP.y;
        vec3 gvxPiegato = gvxDir(aCell.x, gvxG) * gvxRad;
        vec3 transformed = mix(gvxRigido, gvxPiegato, uPiega);
      `);
  };
  return mat;
}

// ------------------------------------------------------------ cursore

export function creaMaterialeCursore(N, R) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...uniformiBase(N, R),
      uCell: { value: new THREE.Vector4(0, 0, 0, 0) },
      uColore: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: /* glsl */`
      uniform vec4 uCell;
      ${BASE}
      void main() {
        vec2 g = uCell.yz + 0.5 + vec2(position.x, -position.z) * 1.04;
        float r = uR + uCell.w + 0.5 + position.y * 1.04;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(gvxDir(uCell.x, g) * r, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColore;
      void main() { gl_FragColor = vec4(uColore, 1.0); }`,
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

// ------------------------------------------------------------ mondo piatto
//
// LA PIEGATURA È PER CAMERA. Il mondo è piatto (x, y, z) con wrap; ogni
// vertice viene prima riportato nella COPIA più vicina al centro di vista
// (così il toro sembra infinito senza cuciture), poi arrotolato attorno a
// quel centro: la distanza orizzontale d dal centro diventa un angolo
// d/R sulla sfera di raggio R, e la quota y diventa raggio R+y.
//
//   locale  = (x−cx, z−cz)  con wrap in [−W/2, W/2]
//   d       = |locale|,  θ = d / R
//   sfera   = up·(R+y)·cos θ + dir·(R+y)·sin θ     (dir = locale/d)
//
// È una mappa azimutale-equidistante attorno al giocatore: esatta sulle
// distanze radiali, storta in quelle tangenziali lontano (l'orizzonte si
// stringe). Ma questo è il punto: la distorsione è graficamente LONTANO da
// dove si costruisce, e la logica non la vede mai.
// La piegatura è una funzione della CAMERA, non di un punto fisso: è quello
// che fa Animal Crossing, ed è quello che tiene la distorsione dove non
// guardi. Tre ingredienti, ciascuno scelto per quello che NON distorce:
//
//   1. spazio-camera: il centro è la proiezione della camera sul suolo,
//      quindi il mondo si ripiega attorno a chi guarda, sempre;
//   2. ZONA PIATTA di raggio uPiatto attorno al centro: lì è Minecraft puro,
//      niente da spiegare, niente da compensare;
//   3. oltre, la CADUTA è una parabola smussata  y −= k·(d−p)²  (non una
//      sfera): la parabola sposta i vertici solo in giù e NON restringe le
//      larghezze tangenziali — i cubi restano cubi a schermo, e quello che
//      cambia è l'inclinazione del suolo, che è prospettiva vera. La sfera
//      (azimutale) invece li schiaccia di sin(d/R)/(d/R): a d=30 il 15%,
//      ed è il rombo che si vedeva.
//   4. i cubi lontani vengono RUOTATI con la pendenza locale della caduta,
//      così le torri lontane puntano «al centro» come su un pianeta vero.
//
// Il wrap: ogni vertice sta nella copia del toro più vicina al centro.
const PIEGA = /* glsl */`
  uniform vec3  uCentro;     // (cx, 0, cz): proiezione della camera sul suolo, in coordinate piatte
  uniform float uRaggio;     // «raggio» apparente: regola quanto in fretta l'orizzonte cade
  uniform vec2  uPeriodo;    // (W, H) del toro
  uniform float uPiega;      // 0 = piatto, 1 = piena
  uniform float uPiatto;     // raggio della zona piatta attorno alla camera
  uniform float uRotondo;    // 1 = pianeta pieno (tangenziale si stringe di sin φ/φ), 0 = solo caduta (cubi esatti, ma da lontano è una collina)
  uniform float uRadiale;    // 1 = la quota va lungo la normale locale (torri che puntano al centro, ma strati che si SOVRAPPONGONO oltre ~30°); 0 = quota verticale (Animal Crossing / Eco: mai sovrapposizioni, torri lontane che pendono un po')

  // Il suolo cade lungo un ARCO parametrizzato per lunghezza: dentro la
  // zona piatta è piano; oltre, la distanza d percorsa sul suolo diventa
  // un angolo φ = (d − p)/R su un cerchio di raggio R tangente al piano.
  // La quota y va lungo la normale locale. Così i tre lati di ogni cubo
  // restano esattamente 1: radiale (è un arco lungo 1), tangenziale (z non
  // viene toccato — è QUI che l'azimutale schiacciava), verticale.
  void gvxSuolo(float d, out float rad, out float ver, out vec2 up2) {
    float e = max(0.0, d - uPiatto);
    float phi = e / uRaggio;
    float s = sin(phi), c = cos(phi);
    // Theorema Egregium: se il suolo si arrotola in TUTTE le direzioni, la
    // circonferenza a distanza d diventa 2π·R·sin φ < 2π·d — i cubi
    // tangenziali si stringono. È il prezzo di «rotondo». uRotondo dosa
    // quanto pianeta vuoi contro quanto cubi esatti: a 1 è un pianeta, a 0
    // il suolo cade ma la circonferenza continua a crescere come piatta.
    rad = min(d, uPiatto) + mix(e, uRaggio * s, uRotondo);
    ver = -uRaggio * (1.0 - c);
    up2 = vec2(-s, c);      // normale locale: (radiale, verticale)
  }

  vec3 gvxPiega(vec3 p) {
    vec2 loc = p.xz - uCentro.xz;
    loc -= uPeriodo * floor(loc / uPeriodo + 0.5);          // copia più vicina
    float d = length(loc);
    vec3 piatto = vec3(loc.x, p.y, loc.y);
    if (d < 1e-5) return piatto;
    vec2 dir = loc / d;
    float rad0, ver0; vec2 up2; gvxSuolo(d, rad0, ver0, up2);
    // La quota: verticale (sicura, iniettiva ovunque) o lungo la normale
    // locale (torri «al centro», ma con sovrapposizioni fra strati oltre
    // φ≈30°: misurato, due blocchi a quote diverse finiscono nello stesso
    // pixel). Default: verticale, come Animal Crossing ed Eco.
    vec2 up = mix(vec2(0.0, 1.0), up2, uRadiale);
    float rad = rad0 + p.y * up.x;
    float ver = ver0 + p.y * up.y;
    vec3 sfera = vec3(dir.x * rad, ver, dir.y * rad);
    return mix(piatto, sfera, uPiega);
  }
`;

/** Materiale dei voxel del mondo piatto: cubi perfetti, piegati solo a schermo. */
export function creaMaterialePiatto() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    uGap: { value: 0 }, uAO: { value: 1 },
    uCentro: { value: new THREE.Vector3() }, uRaggio: { value: 40 },
    uPeriodo: { value: new THREE.Vector2(256, 256) }, uPiega: { value: 1 }, uPiatto: { value: 12 },
    uRotondo: { value: 1 }, uRadiale: { value: 0 },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3  aPos;
        attribute float aDir;
        attribute vec3  aColor;
        attribute vec4  aOcc;
        uniform float uGap;
        uniform float uAO;
        varying vec3 vGvxCol;
        ${QUAD}
        ${PIEGA}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 gvxL, gvxNl; gvxQuad(aDir, position.xy, gvxL, gvxNl);
        gvxL *= 1.0 - uGap;
        // la normale piegata: differenza finita lungo la normale piatta
        vec3 gvxP0 = aPos + 0.5 + gvxL;
        vec3 objectNormal = normalize(gvxPiega(gvxP0 + gvxNl * 0.05) - gvxPiega(gvxP0));
      `)
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = gvxPiega(aPos + 0.5 + gvxL);
        float occ = position.x < 0.0
          ? (position.y < 0.0 ? aOcc.x : aOcc.w)
          : (position.y < 0.0 ? aOcc.y : aOcc.z);
        vGvxCol = aColor * mix(1.0, occ, uAO);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGvxCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vGvxCol;');
  };
  return mat;
}

/** Cursore del mondo piatto: le 12 linee del cubo, piegate come i voxel. */
export function creaMaterialeCursorePiatto() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCella: { value: new THREE.Vector3() }, uColore: { value: new THREE.Color(0xffffff) },
      uCentro: { value: new THREE.Vector3() }, uRaggio: { value: 40 },
      uPeriodo: { value: new THREE.Vector2(256, 256) }, uPiega: { value: 1 }, uPiatto: { value: 12 },
      uRotondo: { value: 1 }, uRadiale: { value: 0 },
    },
    vertexShader: /* glsl */`
      uniform vec3 uCella;
      ${PIEGA}
      void main() {
        vec3 p = uCella + 0.5 + position * 1.04;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(gvxPiega(p), 1.0);
      }`,
    fragmentShader: /* glsl */`uniform vec3 uColore; void main() { gl_FragColor = vec4(uColore, 1.0); }`,
  });
}
