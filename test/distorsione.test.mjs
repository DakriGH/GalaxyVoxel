// Misura la FORMA delle celle, non solo la loro dimensione.
// `node test/distorsione.test.mjs`
//
// La dimensione che cambia piano non si vede. La forma sì: una cella
// rettangolare o sbieca si riconosce a colpo d'occhio. Qui si misurano
// separatamente le tre cose, per ogni mappatura candidata.

const K = Math.asinh(1);   // 0.881374, così sinh(K·1) = 1

const MAPPE = {
  // proiezione gnomonica pura: la griglia del cubo tirata sulla sfera
  gnomonica: { f: (u) => u, df: () => 1 },
  // tangent warp: rende uniforme il PASSO lungo i meridiani della faccia
  tangente: { f: (u) => Math.tan(u * Math.PI / 4), df: (u) => (Math.PI / 4) / Math.cos(u * Math.PI / 4) ** 2 },
  // sinh: sceglie di rendere uniforme il RAPPORTO fra i due lati
  sinh: { f: (u) => Math.sinh(K * u), df: (u) => K * Math.cosh(K * u) },
};

/**
 * Sulla faccia +X il punto del cubo è (1, X, Y) e la direzione è la sua
 * normalizzazione. Da lì si ricavano i due vettori tangenti e quindi
 * lunghezze e angolo della cella.
 */
function metriche(X, Y) {
  const P2 = 1 + X * X + Y * Y;
  // |∂p/∂X| e |∂p/∂Y| della gnomonica
  const gx = Math.sqrt(1 + Y * Y) / P2;
  const gy = Math.sqrt(1 + X * X) / P2;
  // angolo fra i due tangenti
  const cos = -X * Y / Math.sqrt((1 + X * X) * (1 + Y * Y));
  return { gx, gy, angolo: (Math.acos(cos) * 180) / Math.PI };
}

function analizza(nome) {
  const m = MAPPE[nome];
  const passi = 240;
  let latoMin = Infinity, latoMax = 0;
  let aspMax = 1, angMax = 90;
  let aspSomma = 0, angSomma = 0, n = 0;
  let aspOltre10 = 0, angOltre5 = 0;

  // normalizzazione: al centro della faccia il lato deve valere 1
  const rateCentro = m.df(0) * metriche(0, 0).gx;

  for (let a = 0; a < passi; a++) {
    for (let b = 0; b < passi; b++) {
      const u = (2 * (a + 0.5)) / passi - 1;
      const v = (2 * (b + 0.5)) / passi - 1;
      const X = m.f(u), Y = m.f(v);
      const q = metriche(X, Y);
      const lu = (m.df(u) * q.gx) / rateCentro;   // lato lungo u, in unità voxel
      const lv = (m.df(v) * q.gy) / rateCentro;
      const asp = Math.max(lu / lv, lv / lu);
      latoMin = Math.min(latoMin, lu, lv);
      latoMax = Math.max(latoMax, lu, lv);
      aspMax = Math.max(aspMax, asp);
      angMax = Math.max(angMax, q.angolo);
      aspSomma += asp; angSomma += q.angolo; n++;
      if (asp > 1.1) aspOltre10++;
      if (q.angolo > 95) angOltre5++;
    }
  }
  return {
    nome,
    latoMin, latoMax,
    aspMax, aspMedio: aspSomma / n,
    angMax, angMedio: angSomma / n,
    superficieRettangolare: aspOltre10 / n,
    superficieSbieca: angOltre5 / n,
    // quante celle per lato di faccia servono per avere un voxel = 1 al centro
    fattoreR: 1 / (2 * rateCentro),
  };
}

const pct = (x) => `${(x * 100).toFixed(0)}%`;
console.log('Forma della cella superiore, su tutta la faccia del cubo.\n');
console.log('mappatura   lato voxel    aspetto (max/medio)   angolo (max/medio)   sup. rettangolare  sup. sbieca   R/N');
for (const nome of ['gnomonica', 'tangente', 'sinh']) {
  const r = analizza(nome);
  console.log(
    `${nome.padEnd(11)} ${r.latoMin.toFixed(2)}–${r.latoMax.toFixed(2)}    ` +
    `${r.aspMax.toFixed(2)} / ${r.aspMedio.toFixed(2)}          ` +
    `${r.angMax.toFixed(0)}° / ${r.angMedio.toFixed(0)}°         ` +
    `${pct(r.superficieRettangolare).padStart(6)}          ` +
    `${pct(r.superficieSbieca).padStart(5)}       ${r.fattoreR.toFixed(4)}`,
  );
}

console.log(`
 · "aspetto"  = quanto la cella è rettangolare (1.00 = quadrata)
 · "angolo"   = quanto è sbieca (90° = ad angolo retto, 120° = rombo)
 · "sup. rettangolare" = frazione della faccia con aspetto oltre 1.10
 · "sup. sbieca"       = frazione della faccia con angolo oltre 95°

L'angolo NON dipende dalla mappatura: qualunque deformazione separata sui
due assi lascia invariata la direzione dei tangenti. I 120° agli otto
spigoli del cubo sono un vincolo topologico — lì si incontrano TRE celle
invece di quattro, e 360°/3 fa 120°. Nessuna griglia a quadrilateri su una
sfera può evitarlo: si può solo scegliere dove metterlo.

L'aspetto invece si azzera: con sinh i due lati sono uguali ovunque.`);
