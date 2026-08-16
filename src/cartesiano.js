// cartesiano.js — il pianeta senza nessuna distorsione.
//
// L'ALTRA STRADA. Il cubed sphere fa seguire la griglia alla sfera, e paga
// con otto mulinelli agli spigoli del cubo (topologia: su una griglia di
// quadrilateri chiusa vale Σ(4−grado) = 8, non si scappa).
//
// Qui si ribalta l'ipotesi: i cubi vivono in un normale reticolo cartesiano
// — lo stesso di Minecraft — e la sfera è soltanto la FORMA RITAGLIATA
// dentro. Ogni voxel è un cubo perfetto per costruzione: angoli retti,
// lati uguali, dimensione identica ovunque. Distorsione esattamente zero,
// non "quasi".
//
// Il prezzo si sposta tutto sull'ALLINEAMENTO: la gravità punta al centro,
// ma le facce dei blocchi restano parallele agli assi. Nei sei punti dove
// un asse buca la sfera i due coincidono; a 45° la superficie diventa una
// scalinata e lo scarto arriva a 54.7°. Non si può costruire una torre
// dritta verso il cielo se non nei sei punti: altrove viene una scala.
//
// Sfera o cubi: uno dei due deve cedere. Questo file è l'altra scelta.

import { fbm, BLOCK_COL } from './world.js';

const OFF = 160, BASE = 320;   // coordinate ammesse: −160 … 159

export class MondoCartesiano {
  constructor(R, seed = 1) {
    this.tipo = 'cartesiano';
    this.R = R;
    this.seed = seed;
    this.maxK = Math.max(2, Math.round(R * 0.25));
    this.minK = -8;
    this.spessore = 5;
    this.voxels = new Map();
    this.props = new Map();
    this.genera();
  }

  key(x, y, z) {
    return ((x + OFF) * BASE + (y + OFF)) * BASE + (z + OFF);
  }
  decodifica(key, out = { x: 0, y: 0, z: 0 }) {
    out.z = (key % BASE) - OFF;
    let r = (key - (key % BASE)) / BASE;
    out.y = (r % BASE) - OFF;
    out.x = ((r - (r % BASE)) / BASE) - OFF;
    return out;
  }
  solido(x, y, z) {
    if (this.voxels.has(this.key(x, y, z))) return true;
    // sotto il guscio generato c'è roccia madre: non si scava e non si disegna
    const l = Math.hypot(x + 0.5, y + 0.5, z + 0.5);
    return l < this.R - this.spessore - 1;
  }

  get ampiezza() {
    return Math.max(2, this.R * 0.11);
  }

  /** Quota del terreno lungo una direzione: stesso rumore della sfera. */
  altezza(dx, dy, dz) {
    const s = 1.45, x = dx * s, y = dy * s, z = dz * s;
    const cont = fbm(x, y, z, this.seed, 5);
    const r = 1 - Math.abs(fbm(x * 3.3, y * 3.3, z * 3.3, this.seed + 101, 4));
    const catene = Math.max(0, cont) * r * r;
    return (cont * 0.66 + catene * 0.9) * this.ampiezza;
  }

  genera() {
    this.voxels.clear();
    this.props.clear();
    const amp = this.ampiezza;
    const lim = Math.ceil(this.R + amp + 2);
    const dentro = this.R - this.spessore - 1;
    const fuori = this.R + amp + 2;

    for (let x = -lim; x <= lim; x++) {
      for (let y = -lim; y <= lim; y++) {
        for (let z = -lim; z <= lim; z++) {
          const cx = x + 0.5, cy = y + 0.5, cz = z + 0.5;
          const l = Math.hypot(cx, cy, cz);
          if (l > fuori || l < dentro) continue;   // solo il guscio
          const h = this.altezza(cx / l, cy / l, cz / l);
          const sup = this.R + h;
          if (l > sup) continue;

          const prof = sup - l;                     // quanto è sepolto
          const rel = h / amp;
          let id;
          if (prof < 1) {
            if (rel > 0.62) id = 5;
            else if (rel > 0.3) id = 3;
            else if (rel < -0.35) id = 4;
            else id = 1;
          } else if (prof < 3) id = 2;
          else id = 3;
          this.voxels.set(this.key(x, y, z), id);
        }
      }
    }
    this.coreR = dentro - 0.5;
  }

  stats() {
    return {
      tipo: 'cartesiano',
      R: this.R,
      voxel: this.voxels.size,
      maxK: this.maxK,
      // Lo scarto fra la normale del blocco e la gravità: è IL costo di
      // questa scelta, e vale la pena averlo sotto gli occhi.
      disallineamentoMax: 54.7,
      disallineamentoMedio: disallineamentoMedio(),
    };
  }
}

/**
 * Angolo medio fra la direzione radiale e l'asse del reticolo più vicino,
 * mediato sulla sfera. È di quanto, in media, il "su" della gravità non
 * coincide col "su" dei blocchi.
 */
let _medio = null;
export function disallineamentoMedio() {
  if (_medio !== null) return _medio;
  let somma = 0, n = 0;
  const P = 160;
  for (let a = 0; a < P; a++) {
    const cz = 2 * (a + 0.5) / P - 1, s = Math.sqrt(1 - cz * cz);
    for (let b = 0; b < P; b++) {
      const th = 2 * Math.PI * (b + 0.5) / P;
      const d = [Math.cos(th) * s, Math.sin(th) * s, cz];
      const m = Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2]));
      somma += Math.acos(Math.min(1, m)) * 180 / Math.PI;
      n++;
    }
  }
  _medio = somma / n;
  return _medio;
}

export { BLOCK_COL };
