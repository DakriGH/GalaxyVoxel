// Misura la FORMA delle celle di ogni mappatura registrata in planet.js.
// `node test/distorsione.test.mjs`
//
// Importante: misura le mappature VERE, quelle che finiscono nel gioco, non
// una copia parallela — altrimenti il test resta verde mentre il codice
// spedito cambia sotto.
//
// La misura giusta è la DILATAZIONE QUASI-CONFORME: il rapporto fra i due
// semiassi dell'ellisse in cui la mappa trasforma un cerchietto.
//   1.000 = cella quadra
//   1.414 = quadrato schiacciato a rettangolo 1.41:1, oppure rombo a ~110°
//   1.732 = rombo a 120°, il minimo teorico agli spigoli del cubo
// Riassume in un numero solo sia la rettangolarità sia lo sbieco, che è
// quello che serve: all'occhio interessa se la cella sembra un quadrato,
// non in che modo ha smesso di esserlo.

import { MAPPE, impostaMappa, dirFromFaceUV } from '../src/planet.js';

let falliti = 0;
const ok = (c, m) => { if (!c) { console.error('  ✗', m); falliti++; } };

const H = 1e-4;

/** Metrica indotta sulla sfera, per differenze finite sulla mappa vera. */
function metrica(u, v) {
  const p = dirFromFaceUV(4, u, v, [0, 0, 0]);
  const a = dirFromFaceUV(4, u + H, v, [0, 0, 0]);
  const b = dirFromFaceUV(4, u, v + H, [0, 0, 0]);
  const du = [(a[0] - p[0]) / H, (a[1] - p[1]) / H, (a[2] - p[2]) / H];
  const dv = [(b[0] - p[0]) / H, (b[1] - p[1]) / H, (b[2] - p[2]) / H];
  const G11 = du[0] ** 2 + du[1] ** 2 + du[2] ** 2;
  const G22 = dv[0] ** 2 + dv[1] ** 2 + dv[2] ** 2;
  const G12 = du[0] * dv[0] + du[1] * dv[1] + du[2] * dv[2];
  const disc = Math.sqrt(Math.max(0, (G11 - G22) ** 2 + 4 * G12 * G12));
  const l1 = (G11 + G22 + disc) / 2, l2 = (G11 + G22 - disc) / 2;
  return {
    dil: Math.sqrt(l1 / Math.max(l2, 1e-18)),
    scala: (l1 * l2) ** 0.25,
    angolo: (Math.acos(Math.max(-1, Math.min(1, G12 / Math.sqrt(G11 * G22)))) * 180) / Math.PI,
  };
}

const PASSI = 90;
function analizza() {
  let peso = 0, somma = 0, sMin = Infinity, sMax = 0, dilMax = 1, oltre = 0;
  let angMax = 90;
  for (let a = 0; a < PASSI; a++) {
    for (let b = 0; b < PASSI; b++) {
      const u = (2 * (a + 0.5)) / PASSI - 1;
      const v = (2 * (b + 0.5)) / PASSI - 1;
      const m = metrica(u, v);
      const p = m.scala * m.scala;         // area vera: pesa quello che si vede
      somma += p * Math.log(m.dil) ** 2;
      peso += p;
      if (m.dil > 1.05) oltre += p;
      sMin = Math.min(sMin, m.scala); sMax = Math.max(sMax, m.scala);
      dilMax = Math.max(dilMax, m.dil);
      angMax = Math.max(angMax, m.angolo);
    }
  }
  return {
    disq: Math.sqrt(somma / peso),
    dilMax, angMax,
    scala: sMin / sMax,
    nonQuadra: oltre / peso,
  };
}

console.log('Forma delle celle, misurata sulle mappature davvero in uso.\n');
console.log('mappatura           disquadratura   dilat. max   angolo max   scala min/max   superficie non quadra');

const risultati = {};
for (const nome of Object.keys(MAPPE)) {
  impostaMappa(nome);
  const r = analizza();
  risultati[nome] = r;
  console.log(
    `${nome.padEnd(19)} ${r.disq.toFixed(4).padStart(9)}      ${r.dilMax.toFixed(3).padStart(7)}` +
    `      ${r.angMax.toFixed(1).padStart(6)}°       ${r.scala.toFixed(3).padStart(6)}` +
    `        ${(r.nonQuadra * 100).toFixed(1).padStart(5)}%`);
}

// -------------------------------------------------------------- verifiche
{
  const c = risultati.conforme, s = risultati.sinh;

  ok(c.nonQuadra < s.nonQuadra / 5,
    `la conforme deve ridurre di almeno 5 volte la superficie non quadra: ${(s.nonQuadra * 100).toFixed(1)}% → ${(c.nonQuadra * 100).toFixed(1)}%`);
  ok(c.scala >= s.scala - 0.02,
    `la conforme non deve peggiorare la variazione di dimensione: ${s.scala.toFixed(3)} → ${c.scala.toFixed(3)}`);

  // 1.732 = rombo a 120° allo spigolo del cubo. Nessuna mappatura può
  // scendere sotto: se un giorno un risultato ci passa sotto, è un errore
  // di misura o la mappa ha smesso di coprire gli spigoli.
  for (const [nome, r] of Object.entries(risultati)) {
    ok(r.dilMax <= 1.7325, `${nome}: dilatazione ${r.dilMax.toFixed(4)} sopra il rombo a 120°, impossibile`);
    ok(r.dilMax > 1.4, `${nome}: dilatazione massima ${r.dilMax.toFixed(3)}, troppo bassa — gli spigoli non sono campionati`);
    ok(r.scala > 0.3, `${nome}: le celle collassano a ${r.scala.toFixed(3)} del massimo`);
  }
}

console.log(`
 · disquadratura   media pesata sull'area di quanto la cella si allontana
                   dal quadrato. 0 = tutte quadre.
 · dilat. max      1.732 è il MINIMO TEORICO: è il rombo a 120° che si forma
                   dove tre celle si incontrano. Su una sfera, per Eulero,
                   Σ(4−grado) = 8, quindi quei punti devono esistere.
 · superficie      frazione dell'area con dilatazione oltre 1.05, cioè dove
   non quadra      la cella si vede che non è un quadrato.

Le separabili (tangente, sinh) non possono raddrizzare gli angoli: deformare
u e v separatamente allunga i tangenti senza ruotarli. Serve una mappa 2-D,
ed è quello che tools/ottimizza-mappa.mjs cerca.`);

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto.');
process.exit(falliti ? 1 : 0);
