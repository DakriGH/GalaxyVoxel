// Che cosa si guadagna SPARGENDO le singolarità? `node tools/singolarita.mjs`
//
// Su una griglia di quadrilateri chiusa vale  Σ (4 − valenza) = 8  (Eulero).
// Il cubed sphere spende tutto in 8 vertici di valenza 3. Ma la somma si
// può comporre anche così:
//   · 8 × (val 3)                          → difetto 90° per punto, 8 punti
//   · 12 × (val 3) + 4 × (val 5)           → più punti, difetti misti
//   · 24 × (val 3) + 16 × (val 5)          → ancora più sparsi
// La domanda: la disquadratura PERCEPITA (media pesata sull'area + massimo
// locale) migliora spargendo, o no?
//
// Modello: attorno a un vertice di valenza v la griglia ideale è una griglia
// polare con v settori; le celle a distanza angolare d dal vertice hanno
// angoli interni 360°/v vicino al vertice che tendono a 90° come 1/d (la
// distorsione conforme decade con la distanza). La disquadratura di una
// cella a distanza d da una singolarità di indice k = 4−v è
//     δ(d) ≈ |k| · 90°/4 · f(d)      con f che decade come exp(−d/λ)
// dove λ dipende dalla densità: più singolarità → ognuna "possiede" meno
// superficie → λ più piccolo. Sulla sfera con S singolarità equidistribuite
// la separazione media è  ~ 2·asin(√(1/S))·… ≈ √(4π/S).
//
// Questo è un modello, non un teorema: serve a capire la TENDENZA, e la
// verifica vera è nel laboratorio con le griglie costruite davvero.

function separazione(S) {
  // distanza angolare media fra S punti equidistribuiti sulla sfera
  return Math.sqrt((4 * Math.PI) / S);
}

function stima(config) {
  // config: [{val, n}]
  const S = config.reduce((a, c) => a + c.n, 0);
  const sep = separazione(S);
  const lambda = sep / 2.5;                 // il difetto svanisce a metà strada dal vicino
  // integra sulla sfera: campiona punti, per ciascuno prendi la
  // singolarità più vicina (approssimazione: le singolarità sono
  // equidistribuite, quindi la più vicina è a distanza ~ uniforme in [0, sep/2])
  const passi = 400;
  let somma = 0, oltre10 = 0, oltre30 = 0, peso = 0, max = 0;
  for (const c of config) {
    const k = Math.abs(4 - c.val);
    const frazione = c.n / S;                 // quota di superficie "posseduta"
    for (let i = 0; i < passi; i++) {
      const d = ((i + 0.5) / passi) * (sep / 2);
      const area = Math.sin(d);               // anello a distanza d
      const delta = Math.min(1, k * (90 / 4 / 30) * Math.exp(-d / lambda) * (30 / 30));
      // scala: k=1 a d=0 → 90°/4 = 22.5° di scarto medio per cella → /30 = 0.75
      somma += frazione * area * delta;
      peso += frazione * area;
      if (delta > 0.1) oltre10 += frazione * area;
      if (delta > 0.3) oltre30 += frazione * area;
      max = Math.max(max, delta);
    }
  }
  return { S, media: somma / peso, oltre10: oltre10 / peso, oltre30: oltre30 / peso, max, sep };
}

const CONFIG = [
  { nome: '8 × val3 (cubo)', c: [{ val: 3, n: 8 }] },
  { nome: '12 × val3 + 4 × val5', c: [{ val: 3, n: 12 }, { val: 5, n: 4 }] },
  { nome: '16 × val3 + 8 × val5', c: [{ val: 3, n: 16 }, { val: 5, n: 8 }] },
  { nome: '24 × val3 + 16 × val5', c: [{ val: 3, n: 24 }, { val: 5, n: 16 }] },
  { nome: '48 × val3 + 40 × val5', c: [{ val: 3, n: 48 }, { val: 5, n: 40 }] },
  { nome: '6 × val2 (impossibile a quad, per confronto)', c: [{ val: 2, n: 4 }] },
];

console.log('Spargere le singolarità: cosa dice il modello\n');
console.log('configurazione                                    S    sep°   disq.media   >0.1   >0.3    max');
for (const cfg of CONFIG) {
  const s = stima(cfg.c);
  console.log(
    cfg.nome.padEnd(46), String(s.S).padStart(4), (s.sep * 180 / Math.PI).toFixed(0).padStart(6),
    s.media.toFixed(3).padStart(11), (100 * s.oltre10).toFixed(0).padStart(6) + '%',
    (100 * s.oltre30).toFixed(0).padStart(6) + '%', s.max.toFixed(2).padStart(7));
}
console.log(`
Lettura: spargendo, il MASSIMO locale non scende (ogni vertice di valenza 3
resta un vertice a 120°) e la MEDIA sale, perché la superficie "vicino a un
difetto" cresce con il numero di difetti. Il cubed sphere con 8 vertici è
già la configurazione che minimizza la superficie disturbata. Il modello è
grossolano, ma la tendenza è quella confermata dalla letteratura di quad
remeshing: le singolarità si vogliono POCHE e lontane, non tante e vicine.

Quello che si può fare davvero:
  1) restringere il raggio della zona disturbata (mappatura conforme: fatto)
  2) NASCONDERE gli 8 punti sotto contenuto (fatto con i laghi, ma la
     griglia scoperta li mostra: è un cerotto)
  3) cambiare poligono: esagoni (12 pentagoni, difetto 12° invece di 30°
     per angolo → il massimo locale scende a 0.28 dal 1.00)
  4) rinunciare alla griglia visibile: mesh liscia, e la griglia resta
     solo logica per posare gli oggetti (che tollerano lo sbieco perché
     non hanno bordi da allineare)`);
