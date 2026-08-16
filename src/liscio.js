// liscio.js — il pianeta SENZA griglia visibile: campo di densità + marching cubes.
//
// L'alternativa radicale proposta dall'utente: se la griglia non si vede,
// la sua distorsione non esiste. Il terreno è un CAMPO SCALARE campionato
// su un reticolo cartesiano (che è invisibile per costruzione: la superficie
// che si vede è l'isosuperficie, non le celle), scavare = abbassare la
// densità sotto un pennello, costruire = alzarla. La gravità resta radiale.
// È lo schema di Astroneer (SDF + marching cubes) e di Space Engineers.
//
// Cosa si perde: i CUBI. Non c'è più "un blocco": c'è materia continua. I
// mobili/edifici si posano su una griglia LOGICA (il cubed sphere conforme,
// che qui non deve più essere perfetto perché non ha bordi da mostrare) e
// sono modelli rigidi. Cosa si guadagna: zero distorsione VISIBILE, scavo
// morbido, e la sfera è una sfera davvero.

import * as THREE from 'three';
import { fbm } from './world.js';

// tabelle di marching cubes (edge table + tri table standard, Bourke)
const EDGE = new Int32Array([
  0x0, 0x109, 0x203, 0x30a, 0x406, 0x50f, 0x605, 0x70c, 0x80c, 0x905, 0xa0f, 0xb06, 0xc0a, 0xd03, 0xe09, 0xf00,
  0x190, 0x99, 0x393, 0x29a, 0x596, 0x49f, 0x795, 0x69c, 0x99c, 0x895, 0xb9f, 0xa96, 0xd9a, 0xc93, 0xf99, 0xe90,
  0x230, 0x339, 0x33, 0x13a, 0x636, 0x73f, 0x435, 0x53c, 0xa3c, 0xb35, 0x83f, 0x936, 0xe3a, 0xf33, 0xc39, 0xd30,
  0x3a0, 0x2a9, 0x1a3, 0xaa, 0x7a6, 0x6af, 0x5a5, 0x4ac, 0xbac, 0xaa5, 0x9af, 0x8a6, 0xfaa, 0xea3, 0xda9, 0xca0,
  0x460, 0x569, 0x663, 0x76a, 0x66, 0x16f, 0x265, 0x36c, 0xc6c, 0xd65, 0xe6f, 0xf66, 0x86a, 0x963, 0xa69, 0xb60,
  0x5f0, 0x4f9, 0x7f3, 0x6fa, 0x1f6, 0xff, 0x3f5, 0x2fc, 0xdfc, 0xcf5, 0xfff, 0xef6, 0x9fa, 0x8f3, 0xbf9, 0xaf0,
  0x650, 0x759, 0x453, 0x55a, 0x256, 0x35f, 0x55, 0x15c, 0xe5c, 0xf55, 0xc5f, 0xd56, 0xa5a, 0xb53, 0x859, 0x950,
  0x7c0, 0x6c9, 0x5c3, 0x4ca, 0x3c6, 0x2cf, 0x1c5, 0xcc, 0xfcc, 0xec5, 0xdcf, 0xcc6, 0xbca, 0xac3, 0x9c9, 0x8c0,
  0x8c0, 0x9c9, 0xac3, 0xbca, 0xcc6, 0xdcf, 0xec5, 0xfcc, 0xcc, 0x1c5, 0x2cf, 0x3c6, 0x4ca, 0x5c3, 0x6c9, 0x7c0,
  0x950, 0x859, 0xb53, 0xa5a, 0xd56, 0xc5f, 0xf55, 0xe5c, 0x15c, 0x55, 0x35f, 0x256, 0x55a, 0x453, 0x759, 0x650,
  0xaf0, 0xbf9, 0x8f3, 0x9fa, 0xef6, 0xfff, 0xcf5, 0xdfc, 0x2fc, 0x3f5, 0xff, 0x1f6, 0x6fa, 0x7f3, 0x4f9, 0x5f0,
  0xb60, 0xa69, 0x963, 0x86a, 0xf66, 0xe6f, 0xd65, 0xc6c, 0x36c, 0x265, 0x16f, 0x66, 0x76a, 0x663, 0x569, 0x460,
  0xca0, 0xda9, 0xea3, 0xfaa, 0x8a6, 0x9af, 0xaa5, 0xbac, 0x4ac, 0x5a5, 0x6af, 0x7a6, 0xaa, 0x1a3, 0x2a9, 0x3a0,
  0xd30, 0xc39, 0xf33, 0xe3a, 0x936, 0x83f, 0xb35, 0xa3c, 0x53c, 0x435, 0x73f, 0x636, 0x13a, 0x33, 0x339, 0x230,
  0xe90, 0xf99, 0xc93, 0xd9a, 0xa96, 0xb9f, 0x895, 0x99c, 0x69c, 0x795, 0x49f, 0x596, 0x29a, 0x393, 0x99, 0x190,
  0xf00, 0xe09, 0xd03, 0xc0a, 0xb06, 0xa0f, 0x905, 0x80c, 0x70c, 0x605, 0x50f, 0x406, 0x30a, 0x203, 0x109, 0x0]);

// La tri table è lunga: la carichiamo compressa come stringa di indici.
// Formato: per ognuno dei 256 casi, una lista di indici di spigolo (0-11)
// a gruppi di 3, terminata; casi vuoti = "".
import { TRI } from './mc-tri.js';

const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

export class MondoLiscio {
  constructor(R, seed = 1, passo = 1) {
    this.tipo = 'liscio';
    this.R = R;
    this.seed = seed;
    this.passo = passo;                       // lato della cella del campo
    this.n = Math.ceil((R * 1.35) / passo) * 2 + 3;  // celle per lato
    this.off = (this.n - 1) / 2;
    this.campo = new Float32Array(this.n * this.n * this.n);
    this.maxK = Math.round(R * 0.25);
    this.voxels = new Map();                  // compatibilità con la UI
    this.props = new Map();
    this.genera();
  }

  idx(x, y, z) { return (x * this.n + y) * this.n + z; }
  posDi(x, y, z) { return [(x - this.off) * this.passo, (y - this.off) * this.passo, (z - this.off) * this.passo]; }

  get ampiezza() { return Math.max(2, this.R * 0.10); }

  altezza(dx, dy, dz) {
    const s = 1.45, x = dx * s, y = dy * s, z = dz * s;
    const cont = fbm(x, y, z, this.seed, 5);
    const r = 1 - Math.abs(fbm(x * 3.3, y * 3.3, z * 3.3, this.seed + 101, 4));
    return (cont * 0.66 + Math.max(0, cont) * r * r * 0.9) * this.ampiezza;
  }

  /** Densità: > 0 dentro la roccia. Firmata come distanza dalla superficie. */
  genera() {
    const n = this.n;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      const p = this.posDi(x, y, z);
      const l = Math.hypot(p[0], p[1], p[2]) || 1e-6;
      const h = this.altezza(p[0] / l, p[1] / l, p[2] / l);
      this.campo[this.idx(x, y, z)] = (this.R + h) - l;
    }
  }

  /** Scava (segno −) o costruisce (segno +) con un pennello sferico. */
  pennello(px, py, pz, raggio, segno) {
    const n = this.n, p = this.passo;
    const cx = px / p + this.off, cy = py / p + this.off, cz = pz / p + this.off;
    const r = raggio / p;
    const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(n - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(n - 1, Math.ceil(cy + r + 1));
    const z0 = Math.max(0, Math.floor(cz - r - 1)), z1 = Math.min(n - 1, Math.ceil(cz + r + 1));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const d = Math.hypot(x - cx, y - cy, z - cz);
      if (d > r + 1) continue;
      const i = this.idx(x, y, z);
      // la distanza firmata dalla sfera del pennello
      const dp = (r - d) * p;                     // > 0 dentro il pennello
      if (segno < 0) this.campo[i] = Math.min(this.campo[i], -dp);   // scavo: sottrazione CSG
      else this.campo[i] = Math.max(this.campo[i], dp);              // costruzione: unione CSG
    }
    return { x0, x1, y0, y1, z0, z1 };
  }

  /** Marching cubes su tutto il campo (o su un sotto-box). */
  mesh() {
    const n = this.n, pos = [], nor = [];
    const val = new Float32Array(8), pt = new Array(12);
    const p = this.passo;
    // gradiente centrale per le normali
    const grad = (x, y, z) => {
      const g = (a, b, c) => this.campo[this.idx(Math.min(n - 1, Math.max(0, a)), Math.min(n - 1, Math.max(0, b)), Math.min(n - 1, Math.max(0, c)))];
      return [g(x - 1, y, z) - g(x + 1, y, z), g(x, y - 1, z) - g(x, y + 1, z), g(x, y, z - 1) - g(x, y, z + 1)];
    };
    for (let x = 0; x < n - 1; x++) for (let y = 0; y < n - 1; y++) for (let z = 0; z < n - 1; z++) {
      let cube = 0;
      for (let c = 0; c < 8; c++) {
        val[c] = this.campo[this.idx(x + CORNER[c][0], y + CORNER[c][1], z + CORNER[c][2])];
        if (val[c] > 0) cube |= 1 << c;
      }
      const e = EDGE[cube];
      if (!e) continue;
      for (let k = 0; k < 12; k++) {
        if (!(e & (1 << k))) continue;
        const [a, b] = EDGES[k];
        const t = val[a] / (val[a] - val[b]);
        const A = CORNER[a], B = CORNER[b];
        const gx = x + A[0] + (B[0] - A[0]) * t, gy = y + A[1] + (B[1] - A[1]) * t, gz = z + A[2] + (B[2] - A[2]) * t;
        const ga = grad(x + A[0], y + A[1], z + A[2]), gb = grad(x + B[0], y + B[1], z + B[2]);
        pt[k] = [(gx - this.off) * p, (gy - this.off) * p, (gz - this.off) * p,
          ga[0] + (gb[0] - ga[0]) * t, ga[1] + (gb[1] - ga[1]) * t, ga[2] + (gb[2] - ga[2]) * t];
      }
      const tri = TRI[cube];
      for (let k = 0; k < tri.length; k += 3) {
        // orientamento: la tri table di Bourke con densità>0 = dentro dà
        // triangoli in senso orario visti da fuori → invertiamo
        for (const q of [tri[k], tri[k + 2], tri[k + 1]]) {
          const v = pt[q];
          pos.push(v[0], v[1], v[2]);
          const gl = Math.hypot(v[3], v[4], v[5]) || 1;
          nor.push(v[3] / gl, v[4] / gl, v[5] / gl);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // Normali dal gradiente del campo: continue ma "gonfie" e sfocate. Per
    // un terreno da gioco vince una via di mezzo: gradiente smussato con
    // le normali di faccia (che danno il rilievo). Qui: 60% gradiente.
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const flat = geo.clone(); flat.deleteAttribute('normal'); flat.computeVertexNormals();
    const a = geo.attributes.normal.array, b = flat.attributes.normal.array;
    for (let k = 0; k < a.length; k += 3) {
      const x = 0.55 * a[k] + 0.45 * b[k], y = 0.55 * a[k + 1] + 0.45 * b[k + 1], z = 0.55 * a[k + 2] + 0.45 * b[k + 2];
      const l = Math.hypot(x, y, z) || 1; a[k] = x / l; a[k + 1] = y / l; a[k + 2] = z / l;
    }
    flat.dispose();
    geo.userData.count = pos.length / 9;
    return geo;
  }

  /** Colore per quota e pendenza: erba in piano, roccia in salita, neve in alto. */
  colora(geo) {
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array;
    const col = new Float32Array(P.length);
    const c = { erba: [0.35, 0.66, 0.31], roccia: [0.55, 0.57, 0.61], neve: [0.93, 0.95, 0.97], sabbia: [0.85, 0.78, 0.56], terra: [0.49, 0.35, 0.24] };
    for (let k = 0; k < P.length; k += 3) {
      const l = Math.hypot(P[k], P[k + 1], P[k + 2]);
      const h = (l - this.R) / this.ampiezza;
      const nx = Nn[k], ny = Nn[k + 1], nz = Nn[k + 2];
      const radiale = (nx * P[k] + ny * P[k + 1] + nz * P[k + 2]) / (l || 1);
      let t = c.erba;
      if (h > 0.6) t = c.neve; else if (h < -0.35) t = c.sabbia;
      if (radiale < 0.55) t = c.roccia;              // parete ripida
      if (l < this.R - 3) t = c.terra;               // dentro lo scavo
      col[k] = t[0]; col[k + 1] = t[1]; col[k + 2] = t[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }

  stats() {
    return { tipo: 'liscio', R: this.R, celle: this.n ** 3, maxK: this.maxK };
  }
}
