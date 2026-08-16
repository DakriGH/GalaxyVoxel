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

// ---------------------------------------------------------------- mappature
//
// IL VINCOLO, prima di tutto. Su una sfera, per una griglia di soli
// quadrilateri vale sempre  Σ (4 − grado(vertice)) = 8  (Eulero). Se tutti i
// vertici avessero grado ≥ 4 la somma sarebbe ≤ 0: quindi da qualche parte
// DEVONO esserci vertici di grado 3, dove tre celle si dividono 360° e ognuna
// prende 120°. Non è un difetto della proiezione, è topologia, e il cubo con
// i suoi otto spigoli è la configurazione col numero minimo di questi punti.
//
// L'unica leva è QUANTO IN FRETTA la distorsione svanisce allontanandosi da
// quegli otto punti:
//
//   tangente/sinh — mappature SEPARATE sui due assi. Una deformazione
//     applicata a u e a v separatamente allunga i tangenti ma non ne cambia
//     la direzione: l'angolo resta quello della gnomonica, quindi lo sbieco
//     è sparso su due terzi della superficie. sinh almeno rende uguali i due
//     lati, la tangente lascia anche celle rettangolari fino a 1.41:1.
//
//   conforme — mappatura 2-D vera: X dipende da entrambi. Ricavata
//     numericamente da tools/ottimizza-mappa.mjs minimizzando la dilatazione
//     quasi-conforme (quanto la cella si allontana dal quadrato) a parità di
//     variazione di dimensione. La superficie non quadra scende dal 69% al
//     10%, e senza pagare niente sulla dimensione.
//
//   conforme-spinta — la stessa cosa lasciando che le celle vicino agli
//     spigoli rimpiccioliscano di più (0.45 invece di 0.62 del massimo):
//     la superficie non quadra scende al 4%. È il compromesso che il conforme
//     puro porta all'estremo, dove le celle agli spigoli collassano del tutto.

const K_CONF = Math.asinh(1);

// Q(s,t) nell'ordine  s⁰t⁰ s⁰t¹ s⁰t² s⁰t³ s¹t⁰ s¹t¹ s¹t² s²t⁰ s²t¹ s³t⁰
function conforme(q) {
  const Q = (s, t) => q[0] + t * (q[1] + t * (q[2] + t * q[3]))
    + s * (q[4] + q[5] * t + q[6] * t * t) + s * s * (q[7] + q[8] * t) + s * s * s * q[9];
  const Qs = (s, t) => q[4] + q[5] * t + q[6] * t * t + 2 * s * (q[7] + q[8] * t) + 3 * s * s * q[9];
  const Qt = (s, t) => q[1] + t * (2 * q[2] + 3 * t * q[3]) + s * (q[5] + 2 * q[6] * t) + s * s * q[8];

  // Il fattore (1−s) garantisce X(±1,v) = ±1: il bordo della faccia resta sul
  // bordo del cubo, quindi le facce continuano a combaciare cella per cella.
  const asse = (u, v) => {
    const s = u * u, t = v * v;
    const Qv = Q(s, t);
    const P = 1 + (1 - s) * Qv;
    return {
      X: u * P,
      Xu: P + 2 * s * (-Qv + (1 - s) * Qs(s, t)),
      Xv: 2 * u * v * (1 - s) * Qt(s, t),
    };
  };

  return {
    proietta(u, v, out) {
      out[0] = asse(u, v).X;
      out[1] = asse(v, u).X;
      return out;
    },
    /** Newton 2×2, innescato dalla sinh: converge in tre passi. */
    antiproietta(X, Y, out) {
      let u = Math.max(-1, Math.min(1, Math.asinh(X) / K_CONF));
      let v = Math.max(-1, Math.min(1, Math.asinh(Y) / K_CONF));
      for (let n = 0; n < 4; n++) {
        const a = asse(u, v), b = asse(v, u);
        const rx = a.X - X, ry = b.X - Y;
        if (rx * rx + ry * ry < 1e-24) break;
        const det = a.Xu * b.Xu - a.Xv * b.Xv;   // [Xu Xv ; Yu Yv], Yu = b.Xv
        if (Math.abs(det) < 1e-12) break;
        u -= (b.Xu * rx - a.Xv * ry) / det;
        v -= (a.Xu * ry - b.Xv * rx) / det;
        u = Math.max(-1.2, Math.min(1.2, u));
        v = Math.max(-1.2, Math.min(1.2, v));
      }
      out[0] = u; out[1] = v;
      return out;
    },
    // Con una mappa 2-D il massimo della scala non cade più esattamente al
    // centro della faccia, quindi lo si misura invece di assumerlo: così
    // resta vero che NESSUN voxel supera l'unità di mondo.
    fattoreR: 1 / (2 * scalaMassima(asse)),
  };
}

/** Semiasse maggiore della cella, cercato su un ottante della faccia. */
function scalaMassima(asse) {
  let max = 0;
  for (let a = 0; a <= 60; a++) {
    for (let b = 0; b <= a; b++) {
      const u = a / 60, v = b / 60;
      const p = asse(u, v), q2 = asse(v, u);
      const X = p.X, Y = q2.X;
      const P2 = X * X + Y * Y + 1;
      const Ax = p.Xu, Ay = q2.Xv;      // ∂(X,Y)/∂u
      const Bx = p.Xv, By = q2.Xu;      // ∂(X,Y)/∂v
      const Ap = (Ax * X + Ay * Y) / P2, Bp = (Bx * X + By * Y) / P2;
      const G11 = (Ax * Ax + Ay * Ay - Ap * (Ax * X + Ay * Y)) / P2;
      const G22 = (Bx * Bx + By * By - Bp * (Bx * X + By * Y)) / P2;
      const G12 = (Ax * Bx + Ay * By - Ap * (Bx * X + By * Y)) / P2;
      const disc = Math.sqrt(Math.max(0, (G11 - G22) ** 2 + 4 * G12 * G12));
      max = Math.max(max, Math.sqrt((G11 + G22 + disc) / 2));
    }
  }
  return max;
}

/** Mappature separate sui due assi, nella stessa forma di quelle 2-D. */
function separabile(f, inv, fattoreR) {
  return {
    proietta: (u, v, out) => { out[0] = f(u); out[1] = f(v); return out; },
    antiproietta: (X, Y, out) => { out[0] = inv(X); out[1] = inv(Y); return out; },
    fattoreR,
  };
}

export const MAPPE = {
  tangente: {
    etichetta: 'Tangente — celle rettangolari',
    limiti: { latoMin: 0.70, saltoMax: 0.045 },
    ...separabile((u) => Math.tan(u * PI_4), (x) => Math.atan(x) / PI_4, 2 / Math.PI),
  },
  sinh: {
    etichetta: 'Sinh — lati uguali, ma sbieche',
    limiti: { latoMin: 0.65, saltoMax: 0.075 },
    ...separabile((u) => Math.sinh(K_SINH * u), (x) => Math.asinh(x) / K_SINH, 1 / (2 * K_SINH)),
  },
  conforme: {
    etichetta: 'Conforme — celle quadre',
    limiti: { latoMin: 0.55, saltoMax: 0.10 },
    q: [-0.210526278, 0.223898313, -0.088982529, 0.141761829, -0.042825141,
      -0.026119276, 0.230294821, 0.076632951, -0.291278183, -0.076076056],
  },
  'conforme-spinta': {
    etichetta: 'Conforme spinta — quadre al 97%',
    limiti: { latoMin: 0.48, saltoMax: 0.115 },
    q: [-0.191228576, 0.184396943, -0.028310190, 0.098220734, -0.082065909,
      -0.015994116, 0.275123585, 0.114640287, -0.155719748, -0.101771868],
  },
};

// I `limiti` sono il patto di ogni mappatura: quanto può rimpicciolire una
// cella e quanto può cambiare da una cella alla successiva. Sono la contro-
// partita che si paga per raddrizzare gli angoli, e planet.test.mjs li
// verifica — se una modifica sfora, è una scelta di progetto, non un bug da
// zittire alzando la soglia.
for (const m of Object.values(MAPPE)) if (m.q) Object.assign(m, conforme(m.q));

let mappaAttiva = 'conforme';
export function impostaMappa(nome) {
  if (MAPPE[nome]) mappaAttiva = nome;
}
export function mappa() {
  return mappaAttiva;
}
/** I coefficienti da passare allo shader (zeri per le separabili). */
export function coefficienti() {
  return MAPPE[mappaAttiva].q || new Array(10).fill(0);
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

const _w = [0, 0];

/** Dalle coordinate di griglia (u,v) al punto sul cubo (X,Y). */
export function proietta(u, v, out = [0, 0]) {
  return MAPPE[mappaAttiva].proietta(u, v, out);
}
export function antiproietta(X, Y, out = [0, 0]) {
  return MAPPE[mappaAttiva].antiproietta(X, Y, out);
}

/** Direzione unitaria dal centro del pianeta, date coordinate di faccia u,v ∈ [-1,1]. */
export function dirFromFaceUV(face, u, v, out = [0, 0, 0]) {
  const f = FACES[face];
  const w = proietta(u, v, _w);
  const wu = w[0], wv = w[1];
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

  const w = antiproietta(
    qx * f.r[0] + qy * f.r[1] + qz * f.r[2],
    qx * f.u[0] + qy * f.u[1] + qz * f.u[2], _w);

  out.face = face;
  out.gu = ((w[0] + 1) * N) / 2;   // coordinate di griglia continue, in [0, N]
  out.gv = ((w[1] + 1) * N) / 2;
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
