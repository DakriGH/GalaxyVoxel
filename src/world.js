// world.js — i dati del mondo: memoria dei voxel + generazione del terreno.
//
// I voxel stanno in una Map<chiave numerica, idBlocco>. La chiave impacchetta
// (face,i,j,k) in un intero: niente stringhe, niente oggetti per cella.

import { cellDir, neighbor, radiusForN } from './planet.js';

export const BLOCKS = [
  { id: 1, nome: 'Erba', col: 0x5aa84f },
  { id: 2, nome: 'Terra', col: 0x7d5a3c },
  { id: 3, nome: 'Pietra', col: 0x8b929b },
  { id: 4, nome: 'Sabbia', col: 0xd9c88f },
  { id: 5, nome: 'Neve', col: 0xecf1f6 },
  { id: 6, nome: 'Legno', col: 0x8a5a2b },
  { id: 7, nome: 'Foglie', col: 0x3f7f46 },
  { id: 8, nome: 'Rosso', col: 0xd6503c },
  { id: 9, nome: 'Blu', col: 0x3f7fd6 },
  { id: 10, nome: 'Giallo', col: 0xe8c53f },
];
export const BLOCK_COL = (() => {
  const m = new Map();
  for (const b of BLOCKS) m.set(b.id, b.col);
  return m;
})();

const K_BIAS = 64; // gli strati k vanno da -64 a +63

// ---------------------------------------------------------------- rumore

function hash3(i, j, k, seed) {
  let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1442695041) + Math.imul(seed, 1013904223);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177) | 0;
  n = (n ^ (n >>> 16)) | 0;
  return (n >>> 0) / 4294967295;
}

const smooth = (t) => t * t * (3 - 2 * t);

function valueNoise(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  let acc = 0;
  for (let dz = 0; dz < 2; dz++) {
    const wz = dz ? zf : 1 - zf;
    for (let dy = 0; dy < 2; dy++) {
      const wy = dy ? yf : 1 - yf;
      for (let dx = 0; dx < 2; dx++) {
        const wx = dx ? xf : 1 - xf;
        acc += wx * wy * wz * hash3(xi + dx, yi + dy, zi + dz, seed);
      }
    }
  }
  return acc * 2 - 1;
}

/**
 * Il guadagno 3.1 non è arbitrario: il value noise interpolato ha uno
 * scarto molto minore del suo intervallo teorico [-1,1], e senza
 * riscalarlo il pianeta veniva piatto (altezze tutte fra -1 e +1).
 */
export function fbm(x, y, z, seed, ott = 4, gain = 3.1) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < ott; o++) {
    sum += amp * valueNoise(x * freq, y * freq, z * freq, seed + o * 7919);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  const v = (sum / norm) * gain;
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

// ---------------------------------------------------------------- mondo

export class World {
  constructor(N, seed = 1) {
    this.N = N;
    this.R = radiusForN(N);
    this.seed = seed;
    this.voxels = new Map();

    // Altezza costruibile legata alla taglia del pianeta: così la svasatura
    // in cima a una torre è SEMPRE la stessa frazione, su ogni pianeta.
    this.flareTarget = 0.25;
    this.maxK = Math.max(2, Math.round(this.R * this.flareTarget));

    this.minK = -32;
    this.genera();
  }

  key(face, i, j, k) {
    return (((face * this.N + i) * this.N + j) * 128) + (k + K_BIAS);
  }

  get(face, i, j, k) {
    return this.voxels.get(this.key(face, i, j, k)) || 0;
  }
  has(face, i, j, k) {
    return this.voxels.has(this.key(face, i, j, k));
  }
  set(face, i, j, k, id) {
    const key = this.key(face, i, j, k);
    if (id) this.voxels.set(key, id);
    else this.voxels.delete(key);
  }

  get ampiezza() {
    return Math.max(2, this.R * 0.11);
  }

  /** Quota del suolo (indice dello strato solido più alto) in una colonna. */
  altezzaTerreno(face, i, j) {
    const d = cellDir(face, i, j, this.N, this._d || (this._d = [0, 0, 0]));
    const s = 1.45;
    const x = d[0] * s, y = d[1] * s, z = d[2] * s;

    // continenti: rumore ampio, il segno separa terre e conche
    const cont = fbm(x, y, z, this.seed, 5);
    // catene: rumore "ridged", e solo sulle terre emerse — così le conche
    // restano lisce e si vede la differenza fra pianura e montagna
    const r = 1 - Math.abs(fbm(x * 3.3, y * 3.3, z * 3.3, this.seed + 101, 4));
    const catene = Math.max(0, cont) * r * r;

    return Math.round((cont * 0.66 + catene * 0.9) * this.ampiezza);
  }

  idx(face, i, j) {
    return (face * this.N + i) * this.N + j;
  }

  genera() {
    this.voxels.clear();
    const N = this.N;
    const amp = this.ampiezza;
    const nb = { face: 0, i: 0, j: 0 };

    // 1) mappa delle quote
    this.h = new Int16Array(6 * N * N);
    for (let face = 0; face < 6; face++) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          this.h[this.idx(face, i, j)] = this.altezzaTerreno(face, i, j);
        }
      }
    }

    // 2) fondo della colonna: due strati sotto il vicino più basso.
    //    Serve a non lasciare buchi sulle scarpate — con uno spessore fisso,
    //    dove il dislivello supera lo spessore si vede attraverso il pianeta.
    this.fondo = new Int16Array(6 * N * N);
    let fondoMin = 0;
    for (let face = 0; face < 6; face++) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const h = this.h[this.idx(face, i, j)];
          let basso = h;
          for (let d = 0; d < 4; d++) {
            const n = neighbor(face, i, j, d === 0 ? 1 : d === 1 ? -1 : 0, d === 2 ? 1 : d === 3 ? -1 : 0, N, nb);
            const hn = this.h[this.idx(n.face, n.i, n.j)];
            if (hn < basso) basso = hn;
          }
          const f = basso - 2;
          this.fondo[this.idx(face, i, j)] = f;
          if (f < fondoMin) fondoMin = f;
        }
      }
    }

    // 3) riempimento
    for (let face = 0; face < 6; face++) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const id0 = this.idx(face, i, j);
          const h = this.h[id0];
          const rel = h / amp;
          for (let k = this.fondo[id0]; k <= h; k++) {
            let id;
            if (k === h) {
              if (rel > 0.62) id = 5;        // neve sulle vette
              else if (rel > 0.3) id = 3;    // roccia esposta
              else if (rel < -0.35) id = 4;  // sabbia nelle conche
              else id = 1;                   // erba
            } else if (k >= h - 2) id = 2;   // terra
            else id = 3;                     // pietra
            this.voxels.set(this.key(face, i, j, k), id);
          }
        }
      }
    }

    this.minK = fondoMin;
    this.coreR = this.R + fondoMin - 0.5;
  }

  /** Sotto il fondo della colonna c'è roccia madre: non si scava, non si disegna. */
  solido(face, i, j, k) {
    if (this.voxels.has(this.key(face, i, j, k))) return true;
    return k < this.fondo[this.idx(face, i, j)];
  }

  /** Un voxel è visibile se almeno uno dei sei vicini è vuoto. */
  esposto(face, i, j, k, tmp) {
    if (!this.solido(face, i, j, k + 1)) return true;
    if (!this.solido(face, i, j, k - 1)) return true;
    const N = this.N;
    for (let d = 0; d < 4; d++) {
      const di = d === 0 ? 1 : d === 1 ? -1 : 0;
      const dj = d === 2 ? 1 : d === 3 ? -1 : 0;
      const nb = neighbor(face, i, j, di, dj, N, tmp);
      if (!this.solido(nb.face, nb.i, nb.j, k)) return true;
    }
    return false;
  }

  /** Elenco dei voxel da disegnare: {face,i,j,k,id}. */
  visibili() {
    const out = [];
    const tmp = { face: 0, i: 0, j: 0 };
    const N = this.N;
    for (const [key, id] of this.voxels) {
      const k = (key % 128) - K_BIAS;
      let rest = (key - (key % 128)) / 128;
      const j = rest % N; rest = (rest - j) / N;
      const i = rest % N;
      const face = (rest - i) / N;
      if (this.esposto(face, i, j, k, tmp)) out.push({ face, i, j, k, id });
    }
    return out;
  }

  /** Statistiche per il pannello. */
  stats() {
    const perBlocco = 1 / this.R;
    return {
      N: this.N,
      R: this.R,
      celle: 6 * this.N * this.N,
      voxel: this.voxels.size,
      maxK: this.maxK,
      distorsionePerBlocco: perBlocco,
      svasaturaTotale: this.maxK / this.R,
    };
  }
}
