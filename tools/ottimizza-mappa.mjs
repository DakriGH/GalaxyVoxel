// Cerca la mappatura cubo->sfera che tiene le celle più QUADRE possibile.
// `node tools/ottimizza-mappa.mjs [minScala]`
//
// ---------------------------------------------------------------------------
// Il vincolo, prima di tutto.
//
// Su una sfera, per una griglia di soli quadrilateri vale sempre
//     Σ (4 − grado(vertice)) = 8
// (è Eulero). Se tutti i vertici avessero grado ≥ 4 la somma sarebbe ≤ 0:
// quindi ALMENO otto celle in eccesso devono stare attorno a vertici di
// grado 3, dove tre celle si dividono 360° e ognuna prende 120°. Non è un
// difetto della proiezione: è topologia. Il cubo, con i suoi otto spigoli,
// è la configurazione con il numero minimo di questi punti.
//
// Quello su cui si può lavorare è QUANTO IN FRETTA la distorsione svanisce
// allontanandosi da quegli otto punti. La gnomonica la sparge su tutta la
// faccia; una mappatura CONFORME la concentra nel punto e lascia le celle
// perfettamente quadre ovunque — al prezzo che vicino agli spigoli si
// rimpiccioliscono (il conforme ha derivata |z|^(1/3) lì, quindi collassa).
//
// Questo strumento cerca la via di mezzo: minimizza la non-quadratura
// (dilatazione quasi-conforme) TENENDO la scala sopra un minimo dato.
// ---------------------------------------------------------------------------

const K_SINH = Math.asinh(1);

// Famiglia di mappature con la simmetria giusta della faccia:
//   X(u,v) = u · [1 + (1−u²)·Q(u², v²)]      Y(u,v) = X(v,u)
// Il fattore (1−u²) garantisce X(±1,v) = ±1, cioè il bordo della faccia
// resta sul bordo del cubo e le facce continuano a combaciare.
const TERMINI = [];
const GRADO = Number(process.argv[3] ?? 3);
for (let i = 0; i <= GRADO; i++) for (let j = 0; i + j <= GRADO; j++) TERMINI.push([i, j]);

function valutaQ(q, s, t) {
  let v = 0, ds = 0, dt = 0;
  for (let n = 0; n < TERMINI.length; n++) {
    const [i, j] = TERMINI[n], c = q[n];
    if (c === 0) continue;
    v += c * s ** i * t ** j;
    if (i > 0) ds += c * i * s ** (i - 1) * t ** j;
    if (j > 0) dt += c * j * s ** i * t ** (j - 1);
  }
  return [v, ds, dt];
}

/** X e le sue derivate parziali, per la mappa e per lo Jacobiano. */
function valutaX(q, u, v) {
  const s = u * u, t = v * v;
  const [Q, Qs, Qt] = valutaQ(q, s, t);
  const P = 1 + (1 - s) * Q;
  const Ps = -Q + (1 - s) * Qs;
  const Pt = (1 - s) * Qt;
  return { X: u * P, Xu: P + 2 * s * Ps, Xv: 2 * u * v * Pt };
}

export function mappaXY(q, u, v) {
  const a = valutaX(q, u, v), b = valutaX(q, v, u);
  return { X: a.X, Y: b.X, Xu: a.Xu, Xv: a.Xv, Yu: b.Xv, Yv: b.Xu };
}

/**
 * Metrica indotta sulla sfera. Da lì:
 *   dilatazione = √(λmax/λmin)  → 1.00 = cella quadra, 1.73 = rombo a 120°
 *   scala       = (λmax·λmin)^¼ → dimensione lineare della cella
 */
function metrica(q, u, v) {
  const m = mappaXY(q, u, v);
  const Px = m.X, Py = m.Y, Pz = 1;
  const P2 = Px * Px + Py * Py + 1;
  const Ax = m.Xu, Ay = m.Yu;         // ∂P/∂u
  const Bx = m.Xv, By = m.Yv;         // ∂P/∂v
  const Ap = (Ax * Px + Ay * Py) / P2;
  const Bp = (Bx * Px + By * Py) / P2;
  const Guu = (Ax * Ax + Ay * Ay - Ap * (Ax * Px + Ay * Py)) / P2;
  const Gvv = (Bx * Bx + By * By - Bp * (Bx * Px + By * Py)) / P2;
  const Guv = (Ax * Bx + Ay * By - Ap * (Bx * Px + By * Py)) / P2;

  const tr = Guu + Gvv;
  const disc = Math.sqrt(Math.max(0, (Guu - Gvv) ** 2 + 4 * Guv * Guv));
  const l1 = (tr + disc) / 2, l2 = (tr - disc) / 2;
  const jac = m.Xu * m.Yv - m.Xv * m.Yu;   // piegature della mappa piana
  if (l2 <= 1e-12 || jac <= 0) return null;
  return { dil: Math.sqrt(l1 / l2), scala: (l1 * l2) ** 0.25 };
}

// ---------------------------------------------------------------- campioni

const PASSI = 56;
const CAMPIONI = [];
for (let a = 0; a < PASSI; a++) {
  for (let b = 0; b <= a; b++) {
    const u = (a + 0.5) / PASSI, v = (b + 0.5) / PASSI;
    CAMPIONI.push([u, v, b === a ? 0.5 : 1]);   // la diagonale conta metà
  }
}

function valuta(q, minScala) {
  let peso = 0, somma = 0, sMin = Infinity, sMax = 0, dilMax = 1;
  for (const [u, v, w] of CAMPIONI) {
    const m = metrica(q, u, v);
    if (!m) return { E: 1e9 };
    // il peso è l'area vera sulla sfera: così l'obiettivo guarda quello che
    // si vede davvero, e le zone che la mappa rimpicciolisce pesano meno
    const p = w * m.scala * m.scala;
    somma += p * Math.log(m.dil) ** 2;
    peso += p;
    sMin = Math.min(sMin, m.scala); sMax = Math.max(sMax, m.scala);
    dilMax = Math.max(dilMax, m.dil);
  }
  const rapporto = sMin / sMax;
  const sforo = Math.max(0, minScala - rapporto);
  return {
    E: somma / peso + 40 * sforo * sforo,
    disquadratura: Math.sqrt(somma / peso),
    rapporto, dilMax,
  };
}

// ------------------------------------------------------- Nelder-Mead

function nelderMead(f, x0, passo, iter = 4000) {
  const n = x0.length;
  let simplex = [x0.slice()];
  for (let i = 0; i < n; i++) {
    const p = x0.slice(); p[i] += passo;
    simplex.push(p);
  }
  let val = simplex.map(f);
  for (let it = 0; it < iter; it++) {
    const ord = val.map((v, i) => i).sort((a, b) => val[a] - val[b]);
    simplex = ord.map((i) => simplex[i]); val = ord.map((i) => val[i]);
    if (Math.abs(val[n] - val[0]) < 1e-12) break;

    const centro = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) centro[j] += simplex[i][j] / n;
    const combina = (a, t) => centro.map((c, j) => c + t * (a[j] - c));

    const rifl = combina(simplex[n], -1), vr = f(rifl);
    if (vr < val[0]) {
      const esp = combina(simplex[n], -2), ve = f(esp);
      if (ve < vr) { simplex[n] = esp; val[n] = ve; } else { simplex[n] = rifl; val[n] = vr; }
    } else if (vr < val[n - 1]) { simplex[n] = rifl; val[n] = vr; }
    else {
      const con = combina(simplex[n], 0.5), vc = f(con);
      if (vc < val[n]) { simplex[n] = con; val[n] = vc; }
      else for (let i = 1; i <= n; i++) {
        simplex[i] = simplex[i].map((x, j) => simplex[0][j] + 0.5 * (x - simplex[0][j]));
        val[i] = f(simplex[i]);
      }
    }
  }
  const best = val.map((v, i) => i).reduce((a, b) => (val[a] < val[b] ? a : b));
  return simplex[best];
}

// ------------------------------------------------------------ confronti

function daFunzione1D(f) {
  // approssima una mappatura separabile per confronto diretto
  return { separabile: f };
}
function metricaSeparabile(f, df, u, v) {
  const X = f(u), Y = f(v);
  const P2 = X * X + Y * Y + 1;
  const Ax = df(u), By = df(v);
  const Ap = (Ax * X) / P2, Bp = (By * Y) / P2;
  const Guu = (Ax * Ax - Ap * Ax * X) / P2;
  const Gvv = (By * By - Bp * By * Y) / P2;
  const Guv = (-Ap * By * Y) / P2;
  const tr = Guu + Gvv, disc = Math.sqrt(Math.max(0, (Guu - Gvv) ** 2 + 4 * Guv * Guv));
  const l1 = (tr + disc) / 2, l2 = (tr - disc) / 2;
  return { dil: Math.sqrt(l1 / l2), scala: (l1 * l2) ** 0.25 };
}

function riassunto(nome, metricaFn) {
  let peso = 0, somma = 0, sMin = Infinity, sMax = 0, dilMax = 1, oltre = 0, tot = 0;
  for (const [u, v, w] of CAMPIONI) {
    const m = metricaFn(u, v);
    const p = w * m.scala * m.scala;
    somma += p * Math.log(m.dil) ** 2; peso += p;
    sMin = Math.min(sMin, m.scala); sMax = Math.max(sMax, m.scala);
    dilMax = Math.max(dilMax, m.dil);
    tot += p; if (m.dil > 1.05) oltre += p;
  }
  return {
    nome,
    disq: Math.sqrt(somma / peso),
    dilMax,
    scala: sMin / sMax,
    oltre: oltre / tot,
  };
}

// ----------------------------------------------------------------- via

const minScala = Number(process.argv[2] ?? 0.5);
console.log(`Ricerca con scala minima ammessa = ${minScala.toFixed(2)} del massimo.\n`);

const q = nelderMead((x) => valuta(x, minScala).E, new Array(TERMINI.length).fill(0), 0.08);
const r = valuta(q, minScala);

const righe = [
  riassunto('gnomonica', (u, v) => metricaSeparabile((x) => x, () => 1, u, v)),
  riassunto('tangente', (u, v) => metricaSeparabile(
    (x) => Math.tan(x * Math.PI / 4), (x) => (Math.PI / 4) / Math.cos(x * Math.PI / 4) ** 2, u, v)),
  riassunto('sinh', (u, v) => metricaSeparabile(
    (x) => Math.sinh(K_SINH * x), (x) => K_SINH * Math.cosh(K_SINH * x), u, v)),
  riassunto('ottimizzata', (u, v) => metrica(q, u, v)),
];

console.log('mappatura      disquadratura   dilatazione max   scala min/max   superficie non quadra');
for (const x of righe) {
  console.log(
    `${x.nome.padEnd(14)} ${x.disq.toFixed(4).padStart(9)}       ` +
    `${x.dilMax.toFixed(3).padStart(9)}        ${x.scala.toFixed(3).padStart(8)}` +
    `        ${(x.oltre * 100).toFixed(1).padStart(5)}%`);
}

console.log(`
 · disquadratura = media (pesata sull'area vera) di quanto la cella si
   allontana dal quadrato. 0 = tutte quadre.
 · dilatazione max = 1.732 è il minimo teorico: è il rombo a 120° dello
   spigolo del cubo, e nessuna mappatura può scendere sotto.
 · "superficie non quadra" = frazione dell'area con dilatazione oltre 1.05.

Coefficienti (Q, termini ${TERMINI.map(([i, j]) => `s^${i}t^${j}`).join(' ')}):`);
console.log('[' + q.map((x) => x.toFixed(9)).join(', ') + ']');
console.log(`\nrapporto di scala risultante: ${r.rapporto.toFixed(4)}`);
