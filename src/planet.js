// planet.js — la matematica del cubed sphere.
//
// È l'UNICA fonte di verità sulla forma del mondo. Tutto — voxel, prop,
// cursore, personaggio — deve passare da qui (o dalla gemella GLSL in
// shader.js, che calcola esattamente le stesse cose sulla GPU).
//
// Sistema di coordinate "spazio-pianeta": (face, i, j, k)
//   face  0..5   una delle sei facce del cubo
//   i, j  0..N-1 cella sulla griglia della faccia
//   k            strato radiale; lo strato k occupa i raggi [R+k, R+k+1]
//
// L'INVARIANTE DEL PROGETTO: il lato del voxel al suolo vale 1 unità di
// mondo su OGNI pianeta. Non si scala mai il voxel — si cambia N.
// Da cui  N = R * π/2, invertito in  R = 2N/π.

const PI_4 = Math.PI / 4;
const K_SINH = Math.asinh(1);   // 0.881374 — così sinh(K·1) = 1

/**
 * Le due mappature disponibili. Entrambe sono deformazioni SEPARATE sui due
 * assi, quindi nessuna delle due tocca l'angolo fra i lati della cella:
 * quello dipende solo dalla proiezione gnomonica e vale 120° agli otto
 * spigoli del cubo, dove si incontrano TRE celle invece di quattro. È un
 * vincolo topologico, non un difetto da correggere.
 *
 * Quello che cambia è il RAPPORTO fra i due lati:
 *   tangente — rende uniforme il passo lungo i meridiani della faccia, ma
 *              lascia celle rettangolari fino a 1.41:1 su metà superficie
 *   sinh     — rende i due lati uguali OVUNQUE, al prezzo di una variazione
 *              di dimensione un po' più ampia (0.67 invece di 0.71)
 * Per dei voxel vince sinh: una cella che rimpicciolisce piano non si nota,
 * una rettangolare sì.
 */
export const MAPPE = {
  tangente: {
    etichetta: 'Tangente — passo uniforme',
    f: (u) => Math.tan(u * PI_4),
    inv: (x) => Math.atan(x) / PI_4,
    fattoreR: 2 / Math.PI,      // 0.6366
  },
  sinh: {
    etichetta: 'Sinh — celle quadrate',
    f: (u) => Math.sinh(K_SINH * u),
    inv: (x) => Math.asinh(x) / K_SINH,
    fattoreR: 1 / (2 * K_SINH), // 0.5673
  },
};

let mappaAttiva = 'sinh';
export function impostaMappa(nome) {
  if (MAPPE[nome]) mappaAttiva = nome;
}
export function mappa() {
  return mappaAttiva;
}

// Basi ortonormali delle sei facce: (right, up, normal), tutte destrorse
// (right × up === normal), così il winding dei triangoli resta coerente.
export const FACES = [
  { r: [0, 0, -1], u: [0, 1, 0], n: [1, 0, 0] },  // 0  +X
  { r: [0, 0, 1], u: [0, 1, 0], n: [-1, 0, 0] },  // 1  -X
  { r: [1, 0, 0], u: [0, 0, -1], n: [0, 1, 0] },  // 2  +Y
  { r: [1, 0, 0], u: [0, 0, 1], n: [0, -1, 0] },  // 3  -Y
  { r: [1, 0, 0], u: [0, 1, 0], n: [0, 0, 1] },   // 4  +Z
  { r: [-1, 0, 0], u: [0, 1, 0], n: [0, 0, -1] }, // 5  -Z
];

// Assi dominanti -> indice di faccia. [asse][segno<0 ? 1 : 0]
const AXIS_FACE = [[0, 1], [2, 3], [4, 5]];

/** Raggio del pianeta ricavato dal numero di celle per lato di faccia. */
export function radiusForN(N) {
  return N * MAPPE[mappaAttiva].fattoreR;
}

/** Raddrizza la griglia del cubo prima di proiettarla sulla sfera. */
export function warp(x) {
  return MAPPE[mappaAttiva].f(x);
}
export function unwarp(x) {
  return MAPPE[mappaAttiva].inv(x);
}

/** Direzione unitaria dal centro del pianeta, date coordinate di faccia u,v ∈ [-1,1]. */
export function dirFromFaceUV(face, u, v, out = [0, 0, 0]) {
  const f = FACES[face];
  const wu = warp(u), wv = warp(v);
  let x = f.n[0] + wu * f.r[0] + wv * f.u[0];
  let y = f.n[1] + wu * f.r[1] + wv * f.u[1];
  let z = f.n[2] + wu * f.r[2] + wv * f.u[2];
  const inv = 1 / Math.hypot(x, y, z);
  out[0] = x * inv; out[1] = y * inv; out[2] = z * inv;
  return out;
}

/** Direzione del centro della cella (face,i,j). */
export function cellDir(face, i, j, N, out) {
  return dirFromFaceUV(face, (2 * (i + 0.5)) / N - 1, (2 * (j + 0.5)) / N - 1, out);
}

/** Posizione nel mondo del centro del voxel (face,i,j,k). */
export function cellCenter(face, i, j, k, N, R, out = [0, 0, 0]) {
  cellDir(face, i, j, N, out);
  const rad = R + k + 0.5;
  out[0] *= rad; out[1] *= rad; out[2] *= rad;
  return out;
}

/**
 * Inversa esatta: da un punto del mondo alla cella che lo contiene.
 * Restituisce null solo al centro esatto del pianeta.
 *
 * Funziona perché dividere la direzione per la sua componente dominante
 * dà precisamente (warp(u), warp(v)) nella base della faccia.
 */
export function contFromWorld(px, py, pz, N, R, out = { face: 0, gu: 0, gv: 0, rad: 0 }) {
  const len = Math.hypot(px, py, pz);
  if (len < 1e-9) return null;

  const dx = px / len, dy = py / len, dz = pz / len;
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);

  let axis, comp;
  if (ax >= ay && ax >= az) { axis = 0; comp = dx; }
  else if (ay >= az) { axis = 1; comp = dy; }
  else { axis = 2; comp = dz; }

  const face = AXIS_FACE[axis][comp < 0 ? 1 : 0];
  const f = FACES[face];
  const s = 1 / Math.abs(comp);
  const qx = dx * s, qy = dy * s, qz = dz * s;

  const u = unwarp(qx * f.r[0] + qy * f.r[1] + qz * f.r[2]);
  const v = unwarp(qx * f.u[0] + qy * f.u[1] + qz * f.u[2]);

  out.face = face;
  out.gu = ((u + 1) * N) / 2;   // coordinate di griglia continue, in [0, N]
  out.gv = ((v + 1) * N) / 2;
  out.rad = len;
  return out;
}

const _cont = { face: 0, gu: 0, gv: 0, rad: 0 };

export function cellFromWorld(px, py, pz, N, R, out = { face: 0, i: 0, j: 0, k: 0 }) {
  const c = contFromWorld(px, py, pz, N, R, _cont);
  if (!c) return null;
  out.face = c.face;
  out.i = Math.min(N - 1, Math.max(0, Math.floor(c.gu)));
  out.j = Math.min(N - 1, Math.max(0, Math.floor(c.gv)));
  out.k = Math.floor(c.rad - R);
  return out;
}

/**
 * Da quale delle sei facce del voxel è entrato il raggio.
 * Il punto è appena dentro la cella colpita, quindi lo scostamento dal
 * centro è massimo proprio lungo l'asse d'ingresso. Restituisce il passo
 * (di, dj, dk) verso la cella dove va appoggiato il blocco nuovo — che è
 * la sola cosa che rende preciso il piazzamento sulle viste radenti,
 * dove marciare a passi lungo il raggio sbaglia cella di striscio.
 */
export function faccaDIngresso(px, py, pz, cella, N, R) {
  const c = contFromWorld(px, py, pz, N, R, _cont);
  if (!c || c.face !== cella.face) return null;
  const du = c.gu - (cella.i + 0.5);
  const dv = c.gv - (cella.j + 0.5);
  const dk = c.rad - (R + cella.k + 0.5);
  const au = Math.abs(du), av = Math.abs(dv), ak = Math.abs(dk);
  if (ak >= au && ak >= av) return { di: 0, dj: 0, dk: dk < 0 ? -1 : 1 };
  if (au >= av) return { di: du < 0 ? -1 : 1, dj: 0, dk: 0 };
  return { di: 0, dj: dv < 0 ? -1 : 1, dk: 0 };
}

/**
 * Vicino laterale, attraversando i bordi delle facce quando serve.
 *
 * Niente tabella dei 24 casi scritta a mano: si esce dalla faccia in
 * coordinate cubo LINEARI (non deformate — la griglia i,j vive lì), si
 * riclassifica l'asse dominante e si rientra. Robusto e verificabile.
 * I bordi combaciano 1:1 perché entrambe le facce hanno N celle sul lato.
 */
export function neighbor(face, i, j, di, dj, N, out = { face: 0, i: 0, j: 0 }) {
  const ni = i + di, nj = j + dj;
  if (ni >= 0 && ni < N && nj >= 0 && nj < N) {  // caso rapido: stessa faccia
    out.face = face; out.i = ni; out.j = nj;
    return out;
  }

  const f = FACES[face];
  const u = (2 * (ni + 0.5)) / N - 1;
  const v = (2 * (nj + 0.5)) / N - 1;
  const px = f.n[0] + u * f.r[0] + v * f.u[0];
  const py = f.n[1] + u * f.r[1] + v * f.u[1];
  const pz = f.n[2] + u * f.r[2] + v * f.u[2];

  const ax = Math.abs(px), ay = Math.abs(py), az = Math.abs(pz);
  let axis, comp;
  if (ax >= ay && ax >= az) { axis = 0; comp = px; }
  else if (ay >= az) { axis = 1; comp = py; }
  else { axis = 2; comp = pz; }

  const nf = AXIS_FACE[axis][comp < 0 ? 1 : 0];
  const g = FACES[nf];
  const s = 1 / Math.abs(comp);
  const qx = px * s, qy = py * s, qz = pz * s;
  const nu = qx * g.r[0] + qy * g.r[1] + qz * g.r[2];
  const nv = qx * g.u[0] + qy * g.u[1] + qz * g.u[2];

  out.face = nf;
  out.i = Math.min(N - 1, Math.max(0, Math.floor(((nu + 1) * N) / 2)));
  out.j = Math.min(N - 1, Math.max(0, Math.floor(((nv + 1) * N) / 2)));
  return out;
}

/**
 * Frame locale in una cella: tangente, radiale ("su"), bitangente.
 * Serve a orientare qualunque asset non-voxel appoggiato alla superficie.
 */
export function cellFrame(face, i, j, N) {
  const c = cellDir(face, i, j, N, [0, 0, 0]);
  const a = dirFromFaceUV(face, (2 * (i + 0.52)) / N - 1, (2 * (j + 0.5)) / N - 1, [0, 0, 0]);
  const b = dirFromFaceUV(face, (2 * (i + 0.5)) / N - 1, (2 * (j + 0.52)) / N - 1, [0, 0, 0]);
  const sub = (p, q) => {
    const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2];
    const inv = 1 / Math.hypot(x, y, z);
    return [x * inv, y * inv, z * inv];
  };
  return { up: c, tangent: sub(a, c), bitangent: sub(b, c) };
}
