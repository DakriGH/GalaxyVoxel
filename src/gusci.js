// gusci.js — il mondo a gusci concentrici: la griglia raddoppia con il raggio.
//
// È L'IDEA DELL'UTENTE («lo strato 5 ha 10 celle, lo strato 10 ne ha 15»),
// resa esatta. La versione ingenua — inserire UNA cella alla volta man mano
// che c'è spazio — è matematicamente la peggiore: su un guscio chiuso di
// quadrilateri ogni inserimento crea una coppia di difetti (un vertice a
// valenza 3 e uno a valenza 5, una "dislocazione"), cioè mulinelli sparsi
// OVUNQUE. La versione senza difetti nuovi è il raddoppio: quando il raggio
// raddoppia, ogni colonna si divide in 2×2. Tutti i vertici nuovi hanno
// valenza 4: zero difetti aggiunti. Restano solo gli 8 del cubo, che Eulero
// impone comunque (Σ(4−grado) = 8 su qualunque sfera di quadrilateri).
//
// Cosa si ottiene:
//   · larghezza della cella limitata PER SEMPRE — dentro una banda la cella
//     cresce al massimo ×2, poi il raddoppio la riporta giù. La svasatura
//     illimitata dei mondi a N fisso sparisce;
//   · una torre resta della stessa larghezza fisica a qualunque quota: al
//     guscio di raddoppio il blocco prosegue come 2×2 blocchi più fini;
//   · le giunzioni sono GUSCI SFERICI INTERI a raggi prestabiliti
//     (R₀·2^m): fitte vicino al centro, sempre più rade verso l'esterno —
//     la distorsione sta verso il centro e si attenua, che è la specifica;
//   · la gravità è radiale: tutto ruota attorno al punto centrale.
//
// Indirizzo di una cella: (face, i, j, t) dove t è il guscio ASSOLUTO
// (raggio r = R₀ + t, spessore 1 sempre) e i,j vivono alla risoluzione
// del livello del guscio: N(m) = N₀·2^m per r ∈ [R₀·2^m, R₀·2^(m+1)).

import { radiusForN, cellDir, contFromWorld, neighbor, impostaMappa } from './planet.js';
import { fbm } from './world.js';

export const N0 = 16;
const MAX_M = 7;

export class MondoGusci {
  constructor({ m = 2, seed = 1, alRaddoppio = false } = {}) {
    // La mappatura conforme è parte del progetto: celle quadre ovunque
    // tranne gli 8 punti. I gusci risolvono la taglia, lei risolve la forma.
    impostaMappa('conforme');
    this.tipo = 'gusci';
    this.m = m;
    this.seed = seed;
    this.R0 = radiusForN(N0);

    // Confini delle bande, in gusci interi: T[m] è il primo guscio del
    // livello m. r(T[m]) = R₀·2^m.
    this.T = [];
    for (let x = 0; x <= MAX_M; x++) this.T.push(Math.round(this.R0 * (2 ** x - 1)));

    // Superficie: a un quarto della banda (celle ~1) — oppure appena sotto
    // il raddoppio, per vedere le torri che si dividono in 4.
    this.tSuolo = alRaddoppio
      ? this.T[m + 1] - 3
      : this.T[m] + Math.round(0.25 * (this.T[m + 1] - this.T[m]));
    this.R = this.R0 + this.tSuolo;
    this.uRShader = this.R0;
    this.N = N0 << m;                       // risoluzione al suolo (per la UI)

    // Tetto di costruzione: ben oltre il prossimo raddoppio, ma senza
    // superare due livelli sopra quello del suolo.
    const maxT = Math.min((this.T[m + 2] ?? 1e9) - 2, this.tSuolo + Math.round(0.5 * this.R));
    this.maxT = maxT;
    this.maxK = maxT - this.tSuolo;

    this.voxels = new Map();
    this.props = new Map();                 // i prop restano al mondo sfera
    this.genera();
  }

  livelloDi(t) {
    let m = 0;
    while (m + 1 <= MAX_M && t >= this.T[m + 1]) m++;
    return m;
  }
  Ndi(t) {
    return N0 << this.livelloDi(t);
  }

  // (face,i,j) fino a 2048, t fino a 4096: 40 bit, dentro i 53 di un double.
  key(face, i, j, t) {
    return ((face * 2048 + i) * 2048 + j) * 4096 + t;
  }
  decodifica(key, out = { face: 0, i: 0, j: 0, t: 0 }) {
    out.t = key % 4096;
    let r = (key - out.t) / 4096;
    out.j = r % 2048; r = (r - out.j) / 2048;
    out.i = r % 2048;
    out.face = (r - out.i) / 2048;
    return out;
  }

  idx(face, i, j) {
    return (face * this.N + i) * this.N + j;
  }

  solido(face, i, j, t) {
    if (t < this.T[this.m]) return true;    // sotto la banda del suolo: roccia
    if (this.voxels.has(this.key(face, i, j, t))) return true;
    if (this.livelloDi(t) === this.m && t <= this.tSuolo) {
      // dentro la banda del terreno: sotto il fondo della colonna è roccia
      return t < this.tSuolo + this.fondo[this.idx(face, i, j)];
    }
    return false;
  }

  /** Le celle sopra (face,i,j,t): una, o le quattro figlie al raddoppio. */
  sopra(face, i, j, t, out = []) {
    out.length = 0;
    const t2 = t + 1;
    if (this.livelloDi(t2) > this.livelloDi(t)) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        out.push({ face, i: 2 * i + a, j: 2 * j + b, t: t2 });
      }
    } else out.push({ face, i, j, t: t2 });
    return out;
  }
  /** La cella sotto: la stessa, o la madre al raddoppio. */
  sotto(face, i, j, t) {
    const t2 = t - 1;
    if (t2 < 0) return null;
    if (this.livelloDi(t2) < this.livelloDi(t)) return { face, i: i >> 1, j: j >> 1, t: t2 };
    return { face, i, j, t: t2 };
  }

  /** Da un punto del mondo alla cella che lo contiene, livello incluso. */
  cellaDaMondo(x, y, z, out = { face: 0, i: 0, j: 0, t: 0, m: 0 }) {
    const len = Math.hypot(x, y, z);
    const t = Math.floor(len - this.R0);
    if (t < 0) return null;
    const m = this.livelloDi(t);
    const N = N0 << m;
    const c = contFromWorld(x, y, z, N, 0, this._cont || (this._cont = { face: 0, gu: 0, gv: 0, rad: 0 }));
    if (!c) return null;
    out.face = c.face;
    out.i = Math.min(N - 1, Math.max(0, Math.floor(c.gu)));
    out.j = Math.min(N - 1, Math.max(0, Math.floor(c.gv)));
    out.t = t;
    out.m = m;
    return out;
  }

  get ampiezza() {
    return Math.max(2, this.R * 0.08);
  }

  altezzaTerreno(face, i, j) {
    const d = cellDir(face, i, j, this.N, this._d || (this._d = [0, 0, 0]));
    const s = 1.45;
    const cont = fbm(d[0] * s, d[1] * s, d[2] * s, this.seed, 5);
    const r = 1 - Math.abs(fbm(d[0] * s * 3.3, d[1] * s * 3.3, d[2] * s * 3.3, this.seed + 101, 4));
    return Math.round((cont * 0.66 + Math.max(0, cont) * r * r * 0.9) * this.ampiezza);
  }

  genera() {
    this.voxels.clear();
    const N = this.N, amp = this.ampiezza;
    const nb = { face: 0, i: 0, j: 0 };

    // La crosta deve stare TUTTA nella banda del suolo: è la garanzia che
    // la generazione non attraversi mai un raddoppio (le giunzioni restano
    // sotto la crosta, nella roccia, dove nessuno le vede).
    const margine = this.tSuolo - this.T[this.m];

    this.h = new Int16Array(6 * N * N);
    for (let f = 0; f < 6; f++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let h = this.altezzaTerreno(f, i, j);
      if (h < -margine + 3) h = -margine + 3;
      this.h[this.idx(f, i, j)] = h;
    }

    this.fondo = new Int16Array(6 * N * N);
    for (let f = 0; f < 6; f++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const h = this.h[this.idx(f, i, j)];
      let basso = h;
      for (let d = 0; d < 4; d++) {
        const n = neighbor(f, i, j, d === 0 ? 1 : d === 1 ? -1 : 0, d === 2 ? 1 : d === 3 ? -1 : 0, N, nb);
        const hn = this.h[this.idx(n.face, n.i, n.j)];
        if (hn < basso) basso = hn;
      }
      this.fondo[this.idx(f, i, j)] = Math.max(basso - 2, -margine + 1);
    }

    for (let f = 0; f < 6; f++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const id0 = this.idx(f, i, j);
      const h = this.h[id0], rel = h / amp;
      for (let k = this.fondo[id0]; k <= h; k++) {
        let id;
        if (k === h) {
          if (rel > 0.62) id = 5;
          else if (rel > 0.3) id = 3;
          else if (rel < -0.35) id = 4;
          else id = 1;
        } else if (k >= h - 2) id = 2;
        else id = 3;
        this.voxels.set(this.key(f, i, j, this.tSuolo + k), id);
      }
    }
    this.coreR = this.R0 + this.T[this.m] - 0.5;
  }

  /** Larghezza (massima sulla faccia) di una cella del guscio t. */
  larghezzaCella(t) {
    return (this.R0 + t + 0.5) / (this.Ndi(t) * (this.R0 / N0));
  }

  stats() {
    return {
      tipo: 'gusci',
      m: this.m,
      N: this.N,
      R: this.R,
      voxel: this.voxels.size,
      maxK: this.maxK,
      alRaddoppio: this.T[this.m + 1] - this.tSuolo,
      larghezzaSuolo: this.larghezzaCella(this.tSuolo),
      larghezzaMin: this.larghezzaCella(this.T[this.m]),
      larghezzaMax: this.larghezzaCella(this.T[this.m + 1] - 1),
    };
  }
}
