// griglie.js — TUTTE le famiglie di griglia sulla sfera, con lo stesso
// contratto, per confrontarle sullo stesso metro.
//
// Ogni famiglia espone:
//   celle(N)   → elenco di poligoni sulla sfera unitaria: [{v:[[x,y,z],…], k:tipo}]
//   nome, descrizione, difetti (dove stanno e di che tipo)
//
// Il metro è unico: per ogni cella si misura la DISQUADRATURA (quanto è
// lontana da un quadrato — angoli e rapporto fra i lati), e si guarda dove
// si concentra. La stessa cosa che l'occhio fa da solo.

import { FACES, dirFromFaceUV, impostaMappa } from './planet.js';

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const slerp = (a, b, t) => {
  const o = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (o < 1e-9) return a.slice();
  const s = Math.sin(o);
  return add(mul(a, Math.sin((1 - t) * o) / s), mul(b, Math.sin(t * o) / s));
};

// ------------------------------------------------------- 1. cubed sphere
function cuboMappa(N, mappa) {
  impostaMappa(mappa);
  const out = [];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const v = [];
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        v.push(dirFromFaceUV(f, (2 * (i + a)) / N - 1, (2 * (j + b)) / N - 1, [0, 0, 0]));
      }
      out.push({ v, k: 0 });
    }
  }
  return out;
}

// ------------------------------------------- 2. rombododecaedro (12 rombi)
// 12 facce romboidali, 14 vertici: 8 di valenza 3 (angolo 109.5°) e 6 di
// valenza 4 (angolo 70.5°). Ogni rombo si suddivide in N×N con una
// griglia bilineare + proiezione. Vale la pena misurarlo perché il rombo
// stesso NON è quadro: si parte già storti, ma i difetti sono più miti.
function rombododecaedro(N) {
  const out = [];
  // vertici del rombododecaedro: cubo (±1,±1,±1) e ottaedro (±2,0,0)…
  const centri = [];
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      const c = [0, 0, 0]; c[a] = s1; c[b] = s2;
      centri.push(c);                                    // 12 direzioni (±1,±1,0)…
    }
  }
  for (const c of centri) {
    // il rombo attorno a c: due vertici "cubo" e due "ottaedro"
    const assi = [0, 1, 2].filter((k) => c[k] === 0);
    const k0 = assi[0];
    const attivi = [0, 1, 2].filter((k) => c[k] !== 0);
    const O1 = [0, 0, 0]; O1[attivi[0]] = 2 * c[attivi[0]];
    const O2 = [0, 0, 0]; O2[attivi[1]] = 2 * c[attivi[1]];
    const C1 = c.slice(); C1[k0] = 1;
    const C2 = c.slice(); C2[k0] = -1;
    // rombo in ordine: O1, C1, O2, C2 — e con winding antiorario visto
    // da fuori, o la faccia esce nera
    let P = [O1, C1, O2, C2].map(norm);
    const nrm = cross(sub(P[1], P[0]), sub(P[3], P[0]));
    if (dot(nrm, norm(c)) < 0) P = [P[0], P[3], P[2], P[1]];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const v = [];
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const u = (i + a) / N, w = (j + b) / N;
        // bilineare su O1→C1 (u) e O1→C2 (w) — sfera via normalizzazione
        const p = add(add(mul(P[0], (1 - u) * (1 - w)), mul(P[1], u * (1 - w))),
          add(mul(P[2], u * w), mul(P[3], (1 - u) * w)));
        v.push(norm(p));
      }
      out.push({ v, k: 0 });
    }
  }
  return out;
}

// --------------------------------------------- 3. griglia ad anelli (DSP)
// Fasce di latitudine con numero di celle scelto per tenere la larghezza
// costante: angoli retti OVUNQUE ma giunzioni a T ai cambi di conteggio, e
// due calotte polari degeneri.
function anelli(N) {
  const out = [];
  const nFasce = Math.round(N * 1.6);
  const dPhi = Math.PI / nFasce;
  let prec = -1;
  for (let f = 0; f < nFasce; f++) {
    const p0 = -Math.PI / 2 + f * dPhi, p1 = p0 + dPhi;
    const pm = (p0 + p1) / 2;
    const larg = 2 * Math.PI * Math.cos(pm);
    const n = Math.max(4, Math.round(larg / dPhi));
    const giunz = prec >= 0 && n !== prec;
    for (let a = 0; a < n; a++) {
      const l0 = (2 * Math.PI * a) / n, l1 = (2 * Math.PI * (a + 1)) / n;
      const P = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
      out.push({ v: [P(p0, l0), P(p0, l1), P(p1, l1), P(p1, l0)], k: giunz ? 2 : 0 });
    }
    prec = n;
  }
  return out;
}

// -------------------------------------- 4. esagoni (Goldberg / hexasphere)
// Icosaedro suddiviso in triangoli, poi il DUALE: esagoni ovunque, 12
// pentagoni ai vertici dell'icosaedro. Qui costruito direttamente.
function goldberg(F) {
  // vertici dell'icosaedro
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  const T = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
    [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11],
    [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  // suddivisione: vertici in coordinate baricentriche intere su ogni faccia
  const chiave = (p) => p.map((x) => x.toFixed(6)).join(',');
  const verts = new Map(), tris = [];
  const id = (p) => { const k = chiave(p); if (!verts.has(k)) verts.set(k, { p, i: verts.size, adj: [] }); return verts.get(k).i; };
  for (const [a, b, c] of T) {
    const A = V[a], B = V[b], C = V[c];
    const grid = [];
    for (let i = 0; i <= F; i++) {
      grid.push([]);
      for (let j = 0; j <= F - i; j++) {
        const k = F - i - j;
        grid[i].push(id(norm(add(add(mul(A, i / F), mul(B, j / F)), mul(C, k / F)))));
      }
    }
    for (let i = 0; i < F; i++) for (let j = 0; j < F - i; j++) {
      tris.push([grid[i][j], grid[i + 1][j], grid[i][j + 1]]);
      if (j < F - i - 1) tris.push([grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]);
    }
  }
  const vlist = [...verts.values()];
  // il duale: per ogni vertice, il poligono dei baricentri dei triangoli attorno
  const attorno = vlist.map(() => []);
  tris.forEach((tri, n) => { for (const v of tri) attorno[v].push(n); });
  const cen = tris.map(([a, b, c]) => norm(add(add(vlist[a].p, vlist[b].p), vlist[c].p)));
  const out = [];
  vlist.forEach((v, n) => {
    const around = attorno[n];
    // ordina i centri per angolo attorno a v
    const nrm = v.p;
    const ref = norm(sub(cen[around[0]], mul(nrm, dot(cen[around[0]], nrm))));
    const bit = cross(nrm, ref);
    const ord = around.map((tn) => {
      const d = sub(cen[tn], mul(nrm, dot(cen[tn], nrm)));
      return { tn, a: Math.atan2(dot(d, bit), dot(d, ref)) };
    }).sort((x, y) => x.a - y.a);
    out.push({ v: ord.map((o) => cen[o.tn]), k: around.length === 5 ? 3 : 0 });
  });
  return out;
}

// -------------------------------------------- 5. ottaedro (8 triangoli quad-izzati)
// Ogni faccia triangolare dell'ottaedro divisa in 3 quadrilateri (dal
// baricentro): 6 vertici di valenza 4 ai vertici dell'ottaedro… ma i quad
// sono già rombi. Serve come CONTROESEMPIO: più difetti, non meno.
function ottaedro(N) {
  const out = [];
  const V = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const T = [];
  for (const x of [0, 1]) for (const y of [2, 3]) for (const z of [4, 5]) {
    // orientamento coerente
    const a = V[x], b = V[y], c = V[z];
    const n = cross(sub(b, a), sub(c, a));
    T.push(dot(n, add(add(a, b), c)) > 0 ? [a, b, c] : [a, c, b]);
  }
  for (const [A, B, C] of T) {
    const G = norm(add(add(A, B), C));
    const mAB = norm(add(A, B)), mBC = norm(add(B, C)), mCA = norm(add(C, A));
    // tre quad: A-mAB-G-mCA, B-mBC-G-mAB, C-mCA-G-mBC, ognuno diviso N/2×N/2 (bilineare)
    for (const Q of [[A, mAB, G, mCA], [B, mBC, G, mAB], [C, mCA, G, mBC]]) {
      const n2 = Math.max(1, N >> 1);
      for (let i = 0; i < n2; i++) for (let j = 0; j < n2; j++) {
        const v = [];
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
          const u = (i + a) / n2, w = (j + b) / n2;
          v.push(norm(add(add(mul(Q[0], (1 - u) * (1 - w)), mul(Q[1], u * (1 - w))),
            add(mul(Q[2], u * w), mul(Q[3], (1 - u) * w)))));
        }
        out.push({ v, k: 0 });
      }
    }
  }
  return out;
}

// ------------------------------------------------------------ il metro
/**
 * Disquadratura di un poligono sferico: per i quadrilateri, il massimo fra
 * scarto degli angoli da 90° (normalizzato a 30°) e scarto del rapporto
 * fra lati opposti; per esagoni/pentagoni, scarto dell'angolo interno da
 * quello del poligono regolare corrispondente. 0 = perfetto, 1 = "brutto".
 */
export function disquadratura(cell) {
  const v = cell.v, n = v.length;
  let peggio = 0;
  const angoloIdeale = ((n - 2) * 180) / n;
  for (let i = 0; i < n; i++) {
    const p = v[i], a = v[(i + n - 1) % n], b = v[(i + 1) % n];
    // angolo sferico in p fra le geodetiche verso a e b
    const ta = norm(sub(a, mul(p, dot(a, p)))), tb = norm(sub(b, mul(p, dot(b, p))));
    const ang = (Math.acos(Math.max(-1, Math.min(1, dot(ta, tb)))) * 180) / Math.PI;
    peggio = Math.max(peggio, Math.abs(ang - angoloIdeale) / 30);
  }
  if (n === 4) {
    const L = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    const l0 = L(v[0], v[1]), l1 = L(v[1], v[2]), l2 = L(v[2], v[3]), l3 = L(v[3], v[0]);
    const r1 = Math.max(l0 / l2, l2 / l0), r2 = Math.max(l1 / l3, l3 / l1);
    peggio = Math.max(peggio, (Math.max(r1, r2) - 1) / 0.5);
  }
  return Math.min(1, peggio);
}

export function areaSferica(cell) {
  // somma delle aree dei triangoli (approssimazione piatta, basta per pesare)
  const v = cell.v; let A = 0;
  for (let i = 1; i < v.length - 1; i++) {
    const c = cross(sub(v[i], v[0]), sub(v[i + 1], v[0]));
    A += 0.5 * Math.hypot(c[0], c[1], c[2]);
  }
  return A;
}

// ------------------------------------------------------------ catalogo
export const FAMIGLIE = [
  {
    id: 'cubo-tangente', nome: 'Cubed sphere · tangente',
    breve: 'La base classica. 8 vertici a 120°, celle rettangolari fino a 1.41:1 su metà superficie.',
    difetti: '8 mulinelli agli spigoli del cubo, più rettangolarità diffusa',
    celle: (N) => cuboMappa(N, 'tangente'), quad: true,
  },
  {
    id: 'cubo-conforme', nome: 'Cubed sphere · conforme (in uso)',
    breve: 'La nostra: celle quadre quasi ovunque (sbieco medio 0.9°). Restano gli 8 mulinelli.',
    difetti: '8 mulinelli agli spigoli, concentrati e acuti',
    celle: (N) => cuboMappa(N, 'conforme'), quad: true,
  },
  {
    id: 'rombododecaedro', nome: 'Rombododecaedro (12 rombi)',
    breve: '12 facce a rombo. Difetti più miti (109.5° e 70.5°) ma la cella base NON è quadra: si parte storti.',
    difetti: '14 vertici speciali: 8 a 109.5°, 6 a 70.5°',
    celle: (N) => rombododecaedro(Math.max(2, Math.round(N * 0.6))), quad: true,
  },
  {
    id: 'anelli', nome: 'Anelli di latitudine (Dyson Sphere Program)',
    breve: 'Angoli retti OVUNQUE. Il prezzo: giunzioni a T ai cambi di conteggio e due poli degeneri.',
    difetti: 'giunzioni a T su ~90% delle fasce, calotte polari',
    celle: (N) => anelli(N), quad: true,
  },
  {
    id: 'goldberg', nome: 'Esagoni (Goldberg / hexasphere)',
    breve: '12 pentagoni fra esagoni. Il difetto è mite (108° invece di 120°) e non fa mulinello. Ma niente cubi.',
    difetti: '12 pentagoni ai vertici dell\'icosaedro',
    celle: (N) => goldberg(Math.max(2, Math.round(N * 0.55))), quad: false,
  },
  {
    id: 'ottaedro', nome: 'Ottaedro quad-izzato (controesempio)',
    breve: 'Ogni triangolo dell\'ottaedro spezzato in 3 quad. Più vertici speciali, non meno: mostra che spargere non basta.',
    difetti: '6 vertici a valenza 4 ma con quad a rombo, 8 baricentri a valenza 3',
    celle: (N) => ottaedro(N), quad: true,
  },
];

/** Statistiche di una famiglia a una data risoluzione. */
export function statistiche(fam, N) {
  const celle = fam.celle(N);
  let peso = 0, somma = 0, oltre10 = 0, oltre30 = 0, max = 0;
  const per = [];
  for (const c of celle) {
    const d = disquadratura(c), a = areaSferica(c);
    per.push(d);
    peso += a; somma += a * d;
    if (d > 0.1) oltre10 += a;
    if (d > 0.3) oltre30 += a;
    max = Math.max(max, d);
  }
  return {
    celle: celle.length,
    media: somma / peso,
    oltre10: oltre10 / peso,
    oltre30: oltre30 / peso,
    max,
    poligoni: celle, valori: per,
  };
}

// ------------------------------- 7. cubo con angoli "smussati" (spargi-difetto)
// La deviazione totale è fissata da Eulero (8 × 90° di difetto angolare),
// ma NON dove metterla. Il cubed sphere la concentra in 8 punti; qui la
// stessa quantità viene spalmata su un DISCO attorno a ogni vertice, con
// un raggio regolabile: al centro del disco resta un vertice a 120°, ma
// tutt'attorno le celle deviano poco alla volta invece che di colpo.
// È il "polycube smussato": si costruisce inserendo, attorno a ogni
// vertice, una griglia POLARE che si raccorda alle tre facce.
//
// Implementazione: prendiamo il cubed sphere conforme e, per ogni cella
// entro raggio ρ dal vertice più vicino, spostiamo i suoi angoli con una
// rotazione attorno all'asse del vertice, di ampiezza che cresce
// avvicinandosi: le tre "linee di cucitura" a 120° si aprono a ventaglio.
function cuboSmussato(N, rho) {
  impostaMappa('conforme');
  const base = cuboMappa(N, 'conforme');
  const S = Math.sqrt(1 / 3);
  const vertici = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) vertici.push([sx * S, sy * S, sz * S]);
  const ruota = (p, asse, ang) => {
    // Rodrigues
    const c = Math.cos(ang), s = Math.sin(ang);
    const k = asse;
    const kxp = cross(k, p), kdp = dot(k, p);
    return add(add(mul(p, c), mul(kxp, s)), mul(k, kdp * (1 - c)));
  };
  for (const cell of base) {
    cell.v = cell.v.map((p) => {
      // vertice più vicino
      let best = vertici[0], bd = -2;
      for (const vv of vertici) { const d = dot(p, vv); if (d > bd) { bd = d; best = vv; } }
      const ang = Math.acos(Math.min(1, bd));         // distanza angolare dal vertice
      if (ang > rho) return p;
      // "twist" che scende a zero sul bordo del disco: ridistribuisce
      // l'apertura delle tre cuciture. Ampiezza massima piccola: il gioco
      // sta nel far ruotare le celle vicine COERENTEMENTE, così l'angolo
      // dell'una compensa quello dell'altra.
      const t = 1 - ang / rho;
      const twist = 0.5236 * t * t * (3 - 2 * t) * (1 - t) * 4;  // picco a metà disco
      return ruota(p, best, twist);
    });
  }
  return base;
}

FAMIGLIE.push({
  id: 'cubo-smussato', nome: 'Cubo con angoli smussati (esperimento)',
  breve: 'Stesso difetto totale (Eulero non si scavalca) ma spalmato su un disco attorno a ogni vertice invece che concentrato in un punto.',
  difetti: '8 dischi di transizione dolce, con un vertice a 120° al centro di ciascuno',
  celle: (N) => cuboSmussato(N, 0.42), quad: true,
});

// ------------------------------- 8. ANTICUBO (trapezoedro tetragonale)
// La letteratura di quad remeshing (Jezdimirović-Chemin-Remacle 2023, e
// il problema di Thomson per N=8) dice che sulla sfera TONDA il campo più
// liscio mette le 8 singolarità ai vertici dell'ANTIPRISMA quadrato, non
// del cubo: due quadrati sfalsati di 45°. Il poliedro duale è il
// trapezoedro tetragonale: 8 facce a "aquilone", 8 vertici di valenza 3
// (le singolarità) e 2 poli REGOLARI di valenza 4. Costruito qui per
// misurarlo sullo stesso metro del cubo: se davvero è meglio, si vede.
function anticubo(N) {
  // vertici dell'antiprisma quadrato (le 8 singolarità), su una sfera
  const alt = 0.42;                              // metà altezza normalizzata
  const anello = (z, fase) => [0, 1, 2, 3].map((k) => {
    const a = fase + (k * Math.PI) / 2;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  });
  const su = anello(alt, 0), giu = anello(-alt, Math.PI / 4);
  const N_ = [0, 1, 0], S_ = [0, -1, 0];
  // Le 8 facce del trapezoedro: aquiloni con un polo, due vertici di un
  // anello adiacenti fra loro... no: l'aquilone ha vertici (polo, su_k,
  // giu_j, su_k+1) dove giu_j sta fra su_k e su_k+1. Quattro con N, quattro con S.
  const facce = [];
  for (let k = 0; k < 4; k++) {
    facce.push([N_, su[k], giu[k], su[(k + 1) % 4]]);            // aquiloni nord
    facce.push([S_, giu[k], su[(k + 1) % 4], giu[(k + 1) % 4]]); // aquiloni sud
  }
  const out = [];
  for (const F of facce) {
    // winding antiorario visto da fuori
    let P = F.map(norm);
    const nrm = cross(sub(P[1], P[0]), sub(P[3], P[0]));
    const c = norm(add(add(P[0], P[1]), add(P[2], P[3])));
    if (dot(nrm, c) < 0) P = [P[0], P[3], P[2], P[1]];
    const n2 = Math.max(2, Math.round(N * 0.9));
    for (let i = 0; i < n2; i++) for (let j = 0; j < n2; j++) {
      const v = [];
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const u = (i + a) / n2, w = (j + b) / n2;
        v.push(norm(add(add(mul(P[0], (1 - u) * (1 - w)), mul(P[1], u * (1 - w))),
          add(mul(P[2], u * w), mul(P[3], (1 - u) * w)))));
      }
      out.push({ v, k: 0 });
    }
  }
  return out;
}

FAMIGLIE.push({
  id: 'anticubo', nome: 'Anticubo (trapezoedro) — esperimento',
  breve: 'La letteratura dice che sulla sfera tonda il CAMPO più liscio mette le 8 singolarità ai vertici dell\'antiprisma quadrato (Thomson N=8, Jezdimirović 2023). Ma come GRIGLIA di celle è peggio del cubo: le facce ad aquilone partono già storte (0.600 contro 0.302 a parità di mappa). Vince per un campo continuo, non per dei blocchi.',
  difetti: '8 vertici a valenza 3 in due quadrati sfalsati di 45°; poli regolari — ma celle ad aquilone ovunque',
  celle: (N) => anticubo(N), quad: true,
});
