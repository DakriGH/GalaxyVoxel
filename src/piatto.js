// piatto.js — la quarta via: il mondo è PIATTO con wrap-around, la sfera è
// solo il modo in cui lo si vede.
//
// Idea dell'utente («e se non fosse la griglia a distorcersi ma il modo in
// cui la vediamo? come Animal Crossing»). Il mondo è una griglia W×H di
// colonne che si richiude su se stessa (est↔ovest, nord↔sud: un TORO
// piatto, come Pac-Man). Cubi perfetti, zero singolarità — perché il toro
// ha caratteristica di Eulero 0, e su di lui una griglia di quadrilateri
// esiste PERFETTA. Tutta la logica (collisioni, vicinato, scavo) vive qui,
// in coordinate piatte con modulo.
//
// La sfera nasce nel vertex shader: ogni vertice viene «arrotolato»
// attorno al giocatore. È la stessa tecnica di Animal Crossing, Mario Kart
// 8 e del «torisphere» di Eco. La distorsione ESISTE, ma:
//   · sta LONTANO dalla camera, dove nessuno costruisce;
//   · e soprattutto è PER CAMERA: ogni giocatore vede il mondo piegato
//     attorno a sé. Le posizioni sono coerenti perché la verità è lo spazio
//     piatto condiviso; solo il render differisce.
//
// Prezzo, detto per intero (misurato più sotto e nel README): un toro piatto
// non si può arrotolare in una sfera senza allungare qualcosa. Vista da
// fuori (orbita) NON è una sfera vera: è una proiezione con l'orizzonte che
// si stringe. Il pianeta è perfetto da dentro, «finto» da fuori.

import { fbm } from './world.js';

export class MondoPiatto {
  constructor(W, H, seed = 1) {
    this.tipo = 'piatto';
    this.W = W; this.H = H;                    // colonne est-ovest e nord-sud
    this.seed = seed;
    this.maxK = 128;                            // tetto: praticamente illimitato
    this.minK = -24;                            // fondo scavabile
    this.voxels = new Map();
    this.props = new Map();
    // il «raggio» equivalente: la circonferenza del toro vale W celle
    this.R = W / (2 * Math.PI);
    this.genera();
  }

  // Coordinate con wrap: qualunque (x,z) è valida.
  wx(x) { return ((x % this.W) + this.W) % this.W; }
  wz(z) { return ((z % this.H) + this.H) % this.H; }
  key(x, y, z) { return ((this.wx(x) * 512 + (y + 256)) * 2048) + this.wz(z); }
  decodifica(key, out = { x: 0, y: 0, z: 0 }) {
    out.z = key % 2048; let r = (key - out.z) / 2048;
    out.y = (r % 512) - 256; out.x = (r - (r % 512)) / 512;
    return out;
  }
  solido(x, y, z) {
    if (y < this.minK) return true;             // roccia madre
    return this.voxels.has(this.key(x, y, z));
  }
  set(x, y, z, id) {
    const k = this.key(x, y, z);
    if (id) this.voxels.set(k, id); else this.voxels.delete(k);
  }

  get ampiezza() { return Math.max(3, this.R * 0.10); }

  /**
   * Terreno PERIODICO: il rumore va campionato su un toro (due cerchi), o
   * la cucitura est-ovest si vede come una scarpata. Trucco standard: le
   * coordinate (x,z) diventano un punto su un toro immerso in R⁴, il rumore
   * 3D lo campiona proiettando su tre assi.
   */
  altezza(x, z) {
    const a = (2 * Math.PI * x) / this.W, b = (2 * Math.PI * z) / this.H;
    const s = 1.6;
    const px = Math.cos(a) * s, py = Math.sin(a) * s, pz = Math.cos(b) * s, pw = Math.sin(b) * s;
    const cont = fbm(px + pz * 0.7, py + pw * 0.7, pz - pw * 0.4, this.seed, 5);
    const r = 1 - Math.abs(fbm((px - pw) * 3.3, (py + pz) * 3.3, (pz + pw) * 3.3, this.seed + 101, 4));
    return Math.round((cont * 0.66 + Math.max(0, cont) * r * r * 0.9) * this.ampiezza);
  }

  genera() {
    this.voxels.clear();
    const amp = this.ampiezza;
    this.h = new Int16Array(this.W * this.H);
    for (let x = 0; x < this.W; x++) for (let z = 0; z < this.H; z++) this.h[x * this.H + z] = this.altezza(x, z);
    for (let x = 0; x < this.W; x++) for (let z = 0; z < this.H; z++) {
      const h = this.h[x * this.H + z], rel = h / amp;
      // fondo: due sotto il vicino più basso (wrap incluso)
      let basso = h;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const hn = this.h[this.wx(x + dx) * this.H + this.wz(z + dz)];
        if (hn < basso) basso = hn;
      }
      for (let y = Math.max(this.minK, basso - 2); y <= h; y++) {
        let id;
        if (y === h) id = rel > 0.62 ? 5 : rel > 0.3 ? 3 : rel < -0.35 ? 4 : 1;
        else if (y >= h - 2) id = 2; else id = 3;
        this.voxels.set(this.key(x, y, z), id);
      }
    }
  }

  stats() {
    return { tipo: 'piatto', W: this.W, H: this.H, R: this.R, voxel: this.voxels.size, maxK: this.maxK };
  }
}
