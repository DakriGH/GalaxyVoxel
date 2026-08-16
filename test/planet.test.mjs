// Verifica della matematica del cubed sphere. `node test/planet.test.mjs`
//
// Il pezzo che si rompe in silenzio è l'attraversamento dei bordi fra facce:
// se sbaglia, il mondo sembra a posto ma i voxel sulle cuciture risultano
// sempre "esposti" e ci si costruisce sopra nel punto sbagliato.

import {
  cellFromWorld, cellCenter, neighbor, radiusForN, proietta, antiproietta, impostaMappa, MAPPE,
} from '../src/planet.js';

let falliti = 0;
const ok = (cond, msg) => { if (!cond) { console.error('  ✗', msg); falliti++; } };

// Ogni verifica va rifatta su OGNI mappatura: il warp entra sia nella
// proiezione sia nella sua inversa, e un errore di segno passerebbe
// inosservato su una sola delle due.
const MAPPATURE = Object.keys(MAPPE);
const perOgniMappa = (fn) => { for (const m of MAPPATURE) { impostaMappa(m); fn(m); } };

// ------------------------------------------------------- proiezione 2-D
//
// Le mappature conformi non hanno inversa in forma chiusa: si invertono con
// Newton. Se non convergesse, il puntamento smetterebbe di corrispondere a
// quello che si vede — e in modo sottile, solo in certe zone. Qui si
// controlla il giro completo su tutta la faccia, angoli inclusi.
perOgniMappa((m) => {
  const w = [0, 0], z = [0, 0];
  let peggio = 0;
  for (let a = -20; a <= 20; a++) {
    for (let b = -20; b <= 20; b++) {
      const u = a / 20, v = b / 20;
      proietta(u, v, w);
      antiproietta(w[0], w[1], z);
      peggio = Math.max(peggio, Math.abs(z[0] - u), Math.abs(z[1] - v));
    }
  }
  ok(peggio < 1e-9, `${m}: l'inversa sbaglia fino a ${peggio.toExponential(2)}`);

  // Il bordo della faccia deve restare sul bordo del cubo, o le facce
  // adiacenti non combaciano più e si aprono fessure sulle cuciture.
  for (const v of [-1, -0.5, 0, 0.31, 1]) {
    proietta(1, v, w);
    ok(Math.abs(w[0] - 1) < 1e-12, `${m}: proietta(1, ${v}) porta X a ${w[0]}, non a 1`);
  }
  console.log(`proiezione ↔ inversa, bordo di faccia (${m}): ok`);
});

// -------------------------------------------------- andata/ritorno cella
perOgniMappa((m) => {
  for (const N of [16, 48, 96]) {
    const R = radiusForN(N);
    let errori = 0;
    for (let face = 0; face < 6; face++) {
      for (let t = 0; t < 400; t++) {
        const i = Math.floor(Math.random() * N);
        const j = Math.floor(Math.random() * N);
        const k = Math.floor(Math.random() * 9) - 4;
        const p = cellCenter(face, i, j, k, N, R);
        const c = cellFromWorld(p[0], p[1], p[2], N, R);
        if (c.face !== face || c.i !== i || c.j !== j || c.k !== k) errori++;
      }
    }
    ok(errori === 0, `${m} N=${N}: ${errori} celle non tornano dopo il giro mondo→cella`);
  }
  console.log(`cella → mondo → cella (${m}): ok`);
});

// ---------------------------------------------------- vicini: simmetria
// Se B è il vicino destro di A, allora A deve stare fra i vicini di B.
// Vale anche a cavallo dei bordi, dove la direzione può ruotare.
perOgniMappa((m) => {
  for (const N of [16, 48]) {
    let errori = 0, bordi = 0;
    const passi = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let face = 0; face < 6; face++) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          for (const [di, dj] of passi) {
            const b = neighbor(face, i, j, di, dj, N, {});
            if (b.face !== face) bordi++;
            const ritorno = passi.some(([ei, ej]) => {
              const a = neighbor(b.face, b.i, b.j, ei, ej, N, {});
              return a.face === face && a.i === i && a.j === j;
            });
            if (!ritorno) errori++;
          }
        }
      }
    }
    ok(errori === 0, `${m} N=${N}: ${errori} vicinati non simmetrici`);
    ok(bordi > 0, `${m} N=${N}: nessun attraversamento di bordo — il test non prova niente`);
  }
  console.log(`vicini simmetrici, bordi inclusi (${m}): ok`);
});

// ------------------------------------------- vicini: sempre contigui
// Il centro del vicino non può distare più di ~1.6 voxel: se la logica dei
// bordi sbaglia faccia, il salto è enorme e questo lo becca.
{
  const N = 48, R = radiusForN(N);
  let peggio = 0;
  for (let face = 0; face < 6; face++) {
    for (let i = 0; i < N; i += 3) {
      for (let j = 0; j < N; j += 3) {
        const a = cellCenter(face, i, j, 0, N, R);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const b = neighbor(face, i, j, di, dj, N, {});
          const p = cellCenter(b.face, b.i, b.j, 0, N, R);
          peggio = Math.max(peggio, Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]));
        }
      }
    }
  }
  ok(peggio < 1.6, `vicino troppo lontano: ${peggio.toFixed(3)} unità`);
  console.log(`distanza massima fra celle vicine: ${peggio.toFixed(3)} (voxel = 1)`);
}

// -------------------------------------- l'invariante: il voxel misura 1
//
// Il lato vale 1 al centro di ogni faccia e cala verso i bordi: è la
// distorsione residua del cubed sphere. Quello che conta però è l'ASPETTO,
// cioè quanto la cella è rettangolare, perché una dimensione che cala piano
// non si vede mentre un mattone sì. Con la tangente l'aspetto arriva a
// 1.38, con sinh resta 1.00. Per il dettaglio: test/distorsione.test.mjs.
perOgniMappa((m) => {
  console.log(`\n[${m}]  N      R    lato voxel   aspetto max   salto fra celle vicine`);
  for (const N of [16, 32, 48, 64, 96]) {
    const R = radiusForN(N);
    // k = -0.5 mette il campione al RAGGIO R, cioè alla base dello strato 0:
    // è lì che il lato deve valere 1. Al centro dello strato (R+0.5) è già
    // più largo dello 0.5/R della svasatura verticale, che qui non c'entra.
    const lato = (f, i, j) => {
      const a = cellCenter(f, i, j, -0.5, N, R);
      const b = neighbor(f, i, j, 1, 0, N, {});
      const p = cellCenter(b.face, b.i, b.j, -0.5, N, R);
      return Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    };
    const latoV = (f, i, j) => {
      const a = cellCenter(f, i, j, -0.5, N, R);
      const b = neighbor(f, i, j, 0, 1, N, {});
      const p = cellCenter(b.face, b.i, b.j, -0.5, N, R);
      return Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    };
    let min = Infinity, max = 0, salto = 0, asp = 1;
    for (let face = 0; face < 6; face++) {
      for (let i = 1; i < N - 2; i++) {
        for (let j = 1; j < N - 2; j++) {
          const d = lato(face, i, j), dv = latoV(face, i, j);
          min = Math.min(min, d); max = Math.max(max, d);
          asp = Math.max(asp, d / dv, dv / d);
          const e = lato(face, i + 1, j);
          salto = Math.max(salto, Math.max(d / e, e / d) - 1);
        }
      }
    }
    const lim = MAPPE[m].limiti;
    ok(max <= 1.0001, `${m} N=${N}: lato massimo ${max.toFixed(3)} > 1 — R non è tarato su N`);
    ok(min > lim.latoMin, `${m} N=${N}: lato minimo ${min.toFixed(3)}, sotto il patto di ${lim.latoMin}`);
    ok(salto < lim.saltoMax, `${m} N=${N}: salto ${(salto * 100).toFixed(2)}% fra celle adiacenti, sopra il patto di ${(lim.saltoMax * 100).toFixed(1)}%`);
    // NB: questo "aspetto" è misurato fra CENTRI di celle, quindi mescola la
    // forma della cella con il gradiente di dimensione. Per la forma vera
    // (dilatazione quasi-conforme) vale test/distorsione.test.mjs — è là che
    // si giudicano le mappature, non qui.
    if (m === 'sinh') {
      ok(asp < 1 + 1.5 * salto,
        `sinh N=${N}: aspetto ${asp.toFixed(3)} oltre il margine di misura — le celle dovrebbero essere quadrate`);
    }
    console.log(`     ${String(N).padStart(3)} ${R.toFixed(1).padStart(6)}   ${min.toFixed(3)}–${max.toFixed(3)}      ${asp.toFixed(2)}          ${(salto * 100).toFixed(2)}%`);
  }
});

// --------------------------------- la svasatura verticale, per confronto
{
  impostaMappa('sinh');
  console.log('\n  N      R   altezza max   svasatura in cima   per blocco');
  for (const N of [16, 32, 48, 64, 96]) {
    const R = radiusForN(N);
    const maxK = Math.max(2, Math.round(R * 0.25));
    ok(Math.abs(maxK / R - 0.25) < 0.06, `N=${N}: svasatura ${(maxK / R).toFixed(3)} lontana dal 25% previsto`);
    console.log(`${String(N).padStart(3)} ${R.toFixed(1).padStart(6)}   ${String(maxK).padStart(6)}        +${((maxK / R) * 100).toFixed(1)}%             ${((1 / R) * 100).toFixed(1)}%`);
  }
}

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto.');
process.exit(falliti ? 1 : 0);
