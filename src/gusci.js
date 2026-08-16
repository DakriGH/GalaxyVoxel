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
//
// TRE MIGLIORIE rispetto a Blocky Planet (il prior art più vicino):
//
// 1. PIANETA PIENO E SCAVABILE FINO AL CENTRO (loro hanno il nucleo cavo).
//    Il mantello non viene generato: è ROCCIA IMPLICITA — solida finché
//    nessuno la tocca, materializzata in voxel veri solo quando uno scavo
//    la espone. Memoria zero finché non scavi, scavo O(1) per blocco.
//    Sotto r = R₀ i gusci degenererebbero: lì il mondo passa a un piccolo
//    RETICOLO CARTESIANO (~4200 celle), cucito ai gusci a una profondità
//    dove la cucitura non si vede. Al centro esatto: il cuore del pianeta.
//
// 2. GLI 8 VERTICI DEL CUBO DIVENTANO LAGHI. Il difetto topologico
//    (3 celle a 120°, obbligatorie per Eulero) non si elimina: si copre.
//    Il terreno viene abbassato sotto il livello del mare esattamente
//    sugli otto vertici, e l'acqua nasconde il mulinello. Blocky Planet
//    lì ha "strutture che si avvolgono su sé stesse"; noi un lago.
//
// 3. La mappatura è la quasi-conforme ottimizzata (sbieco medio 0.9°),
//    non una pre-distorsione equal-area: le celle sono quadrate, non
//    solo di pari area.

import { radiusForN, cellDir, contFromWorld, neighbor, impostaMappa, dirFromFaceUV } from './planet.js';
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

    // Tetto di costruzione: DUE raddoppi sopra la banda del suolo — le
    // torri li attraversano entrambi, ed è il collaudo che conta.
    this.maxT = Math.min(this.T[Math.min(m + 3, MAX_M)] - 2, 4090);
    this.maxK = this.maxT - this.tSuolo;

    // Il tetto delle cose COSTRUITE finora: il puntamento parte da qui,
    // non dal tetto teorico, o ogni mossa del mouse marcerebbe nel vuoto.
    this.maxCostruito = this.tSuolo + Math.ceil(this.ampiezzaDi(this.R)) + 3;

    this.voxels = new Map();
    this.props = new Map();                 // i prop restano al mondo sfera
    this.scavati = new Set();               // roccia implicita già rimossa
    this.nucleo = new Map();                // voxel cartesiani materializzati (r < R₀)
    this.scavatiCart = new Set();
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

  /** La roccia che esiste senza essere mai stata generata. */
  implicito(face, i, j, t) {
    if (t < 0) return false;                 // sotto R₀ c'è il nucleo cartesiano
    if (t < this.T[this.m]) return true;     // mantello: roccia ovunque
    if (this.livelloDi(t) === this.m && t <= this.tSuolo) {
      // dentro la banda del terreno: sotto il fondo della colonna è roccia
      return t < this.tSuolo + this.fondo[this.idx(face, i, j)];
    }
    return false;
  }

  solido(face, i, j, t) {
    const k = this.key(face, i, j, t);
    if (this.voxels.has(k)) return true;
    return this.implicito(face, i, j, t) && !this.scavati.has(k);
  }

  // ---------------------------------------------- il nucleo cartesiano
  keyCart(x, y, z) {
    return ((x + 64) * 128 + (y + 64)) * 128 + (z + 64);
  }
  decodificaCart(key, out = { x: 0, y: 0, z: 0 }) {
    out.z = (key % 128) - 64;
    let r = (key - (key % 128)) / 128;
    out.y = (r % 128) - 64;
    out.x = ((r - (r % 128)) / 128) - 64;
    return out;
  }
  implicitoCart(x, y, z) {
    return Math.hypot(x + 0.5, y + 0.5, z + 0.5) <= this.R0 + 0.2;
  }
  solidoCart(x, y, z) {
    const k = this.keyCart(x, y, z);
    if (this.nucleo.has(k)) return true;
    return this.implicitoCart(x, y, z) && !this.scavatiCart.has(k);
  }

  /** Il colore della roccia materializzata: magma vicino al centro. */
  idRoccia(t) {
    return t < this.T[1] ? 8 : 3;
  }
  idNucleo(x, y, z) {
    // il cuore del pianeta: le otto celle centrali
    return Math.max(Math.abs(x + 0.5), Math.abs(y + 0.5), Math.abs(z + 0.5)) <= 1 ? 10 : 8;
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

  /**
   * Rimuove una cella (esplicita o roccia implicita) e MATERIALIZZA i
   * vicini implicitamente solidi che lo scavo espone: è quello che rende
   * il pianeta pieno senza doverlo generare. Restituisce l'insieme delle
   * facce del cubo toccate (per ricostruire solo i pezzi giusti).
   */
  scava(c) {
    const facce = new Set();
    if (c.cart) {
      const k = this.keyCart(c.x, c.y, c.z);
      const cera = this.nucleo.has(k);
      if (cera) this.nucleo.delete(k);
      // ATTENZIONE: anche se il blocco era esplicito, la cella può essere
      // implicitamente solida (roccia materializzata da uno scavo): senza
      // marcarla scavata resterebbe solida-invisibile — un muro fantasma.
      if (this.implicitoCart(c.x, c.y, c.z)) this.scavatiCart.add(k);
      else if (!cera) return facce;
      facce.add(-1);                                  // -1 = il nucleo
      this.materializzaVicinato(c, facce);
      return facce;
    }
    const k = this.key(c.face, c.i, c.j, c.t);
    const cera = this.voxels.has(k);
    if (cera) this.voxels.delete(k);
    if (this.implicito(c.face, c.i, c.j, c.t)) this.scavati.add(k);
    else if (!cera) return facce;
    facce.add(c.face);
    this.materializzaVicinato(c, facce);
    return facce;
  }

  materializzaVicinato(c, facce) {
    const mat = (f, i, j, t) => {
      const k = this.key(f, i, j, t);
      if (this.voxels.has(k) || this.scavati.has(k) || !this.implicito(f, i, j, t)) return;
      this.voxels.set(k, this.idRoccia(t));
      facce.add(f);
    };
    const matCart = (x, y, z) => {
      const k = this.keyCart(x, y, z);
      if (this.nucleo.has(k) || this.scavatiCart.has(k) || !this.implicitoCart(x, y, z)) return;
      this.nucleo.set(k, this.idNucleo(x, y, z));
      facce.add(-1);
    };

    if (c.cart) {
      for (const [dx, dy, dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
        const x = c.x + dx, y = c.y + dy, z = c.z + dz;
        const cx = x + 0.5, cy = y + 0.5, cz = z + 0.5;
        if (Math.hypot(cx, cy, cz) <= this.R0 + 0.2) matCart(x, y, z);
        else {
          // oltre la cucitura: il vicino sta nei gusci
          const g = this.cellaDaMondo(cx, cy, cz);
          if (g) mat(g.face, g.i, g.j, g.t);
        }
      }
      return;
    }

    const N = this.Ndi(c.t), nb = { face: 0, i: 0, j: 0 };
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = neighbor(c.face, c.i, c.j, di, dj, N, nb);
      mat(q.face, q.i, q.j, c.t);
    }
    for (const su of this.sopra(c.face, c.i, c.j, c.t)) mat(su.face, su.i, su.j, su.t);
    const giu = this.sotto(c.face, c.i, c.j, c.t);
    if (giu) mat(giu.face, giu.i, giu.j, giu.t);
    if (c.t === 0) {
      // la cucitura con il nucleo: campiona il pavimento della cella e
      // materializza le celle cartesiane che ci stanno sotto
      for (const du of [-0.32, 0, 0.32]) {
        for (const dv of [-0.32, 0, 0.32]) {
          const d = dirFromFaceUV(c.face,
            (2 * (c.i + 0.5 + du)) / N - 1, (2 * (c.j + 0.5 + dv)) / N - 1, this._d3 || (this._d3 = [0, 0, 0]));
          const r = this.R0 - 0.5;
          matCart(Math.floor(d[0] * r), Math.floor(d[1] * r), Math.floor(d[2] * r));
        }
      }
    }
  }

  /** Piazza un blocco, nei gusci o nel nucleo scavato. */
  metti(c, id) {
    if (c.cart) {
      this.nucleo.set(this.keyCart(c.x, c.y, c.z), id);
      this.scavatiCart.delete(this.keyCart(c.x, c.y, c.z));
      return new Set([-1]);
    }
    this.voxels.set(this.key(c.face, c.i, c.j, c.t), id);
    this.scavati.delete(this.key(c.face, c.i, c.j, c.t));
    if (c.t > this.maxCostruito) this.maxCostruito = c.t;
    return new Set([c.face]);
  }

  /** Da un punto del mondo alla cella che lo contiene, livello incluso. */
  cellaDaMondo(x, y, z, out = { face: 0, i: 0, j: 0, t: 0, m: 0 }) {
    const len = Math.hypot(x, y, z);
    const t = Math.floor(len - this.R0);
    if (t < 0) {
      out.cart = true;
      out.x = Math.floor(x); out.y = Math.floor(y); out.z = Math.floor(z);
      return out;
    }
    out.cart = false;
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

  ampiezzaDi(R) {
    return Math.max(2, R * 0.08);
  }
  get ampiezza() {
    return this.ampiezzaDi(this.R);
  }

  altezzaTerreno(face, i, j) {
    const d = cellDir(face, i, j, this.N, this._d || (this._d = [0, 0, 0]));
    const s = 1.45;
    const cont = fbm(d[0] * s, d[1] * s, d[2] * s, this.seed, 5);
    const r = 1 - Math.abs(fbm(d[0] * s * 3.3, d[1] * s * 3.3, d[2] * s * 3.3, this.seed + 101, 4));
    let h = (cont * 0.66 + Math.max(0, cont) * r * r * 0.9) * this.ampiezza;

    // GLI 8 VERTICI DIVENTANO LAGHI. Il mulinello topologico sta sulle
    // diagonali (±1,±1,±1)/√3: lì il terreno viene abbassato sotto il
    // livello del mare, e l'acqua copre il difetto. La conca è più larga
    // del mulinello, così la riva (dove la griglia torna leggibile) è già
    // quasi regolare.
    const S = 0.5773502691896258;
    const vicinanza = (Math.abs(d[0]) * S + Math.abs(d[1]) * S + Math.abs(d[2]) * S);
    // vicinanza = cos dell'angolo dal vertice più vicino (per simmetria)
    const w = Math.min(1, Math.max(0, (vicinanza - 0.955) / 0.035));
    const liscio = w * w * (3 - 2 * w);
    h = h * (1 - liscio) + (this.MARE - 3.5) * liscio;
    return Math.round(h);
  }

  genera() {
    this.voxels.clear();
    this.MARE = -2;                     // quota dell'acqua, in strati dal suolo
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
          else if (h < this.MARE || rel < -0.35) id = 4;   // fondale di sabbia
          else id = 1;
        } else if (k >= h - 2) id = 2;
        else id = 3;
        this.voxels.set(this.key(f, i, j, this.tSuolo + k), id);
      }
      // acqua fino al livello del mare: copre i mulinelli degli 8 vertici
      for (let k = h + 1; k <= this.MARE; k++) {
        this.voxels.set(this.key(f, i, j, this.tSuolo + k), 9);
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
