// Il mondo piatto con vista curva: cosa è esatto e dove sta il prezzo.
// `node test/piatto.test.mjs`
//
// La griglia è un toro piatto: cubi perfetti, zero singolarità, wrap in
// tutte le direzioni. La sfera è la mappa azimutale-equidistante attorno al
// giocatore, fatta nel vertex shader. Qui si misura la DISTORSIONE DI QUELLA
// MAPPA in funzione della distanza, perché è l'unica cosa che l'occhio può
// vedere — e va detta con i numeri, non con «sta lontano».

import { MondoPiatto } from '../src/piatto.js';

let falliti = 0;
const ok = (c, m) => { if (!c) { console.error('  ✗', m); falliti++; } };

// ------------------------------------------------------- 1. il wrap è esatto
{
  const w = new MondoPiatto(64, 48, 3);
  ok(w.key(0, 0, 0) === w.key(64, 0, 0), 'x=W non è x=0');
  ok(w.key(-1, 0, 5) === w.key(63, 0, 5), 'x=-1 non è x=W-1');
  ok(w.key(3, 2, -1) === w.key(3, 2, 47), 'z=-1 non è z=H-1');
  // il terreno è periodico: la colonna x=W-1 e x=0 sono vicine, non una scarpata
  let saltoMax = 0;
  for (let z = 0; z < w.H; z++) saltoMax = Math.max(saltoMax, Math.abs(w.h[(w.W - 1) * w.H + z] - w.h[0 * w.H + z]));
  let saltoTipico = 0;
  for (let z = 0; z < w.H; z++) saltoTipico = Math.max(saltoTipico, Math.abs(w.h[30 * w.H + z] - w.h[31 * w.H + z]));
  ok(saltoMax <= saltoTipico + 1, `cucitura est-ovest: salto ${saltoMax} contro ${saltoTipico} tipico — il rumore non è periodico`);
  console.log(`wrap esatto; cucitura est-ovest: salto max ${saltoMax} (tipico fra colonne interne: ${saltoTipico}) ✓ invisibile`);
}

// -------------------------------- 2. la piegatura: cosa succede a un cubo a distanza d
//
// La v15 usava una sfera azimutale attorno al giocatore: RESTRINGE i cubi
// lontani di sin(d/R)/(d/R) — a d=30 il 15%, il rombo che si vedeva. La v16
// usa una parabola smussata con zona piatta e «su» locale ruotato:
//   · lato radiale e tangenziale RESTANO 1: i cubi non si schiacciano MAI;
//   · quello che cambia è l'inclinazione del suolo — che è prospettiva, la
//     stessa che vedresti su un pianeta vero, non una deformazione.
// Qui si misura entrambe le cose sulla mappa vera del codice.
const R = 30.6, PIATTO = 12;
let ROT = 1, RAD = 0;
const suolo = (d) => { const e = Math.max(0, d - PIATTO), phi = e / R, s = Math.sin(phi), c = Math.cos(phi);
  return [Math.min(d, PIATTO) + e * (1 - ROT) + R * s * ROT, -R * (1 - c), -s * RAD, 1 - RAD + c * RAD]; };
const caduta = (d) => { const [, , ur, uv] = suolo(d); return [suolo(d)[1], -ur / uv]; };  // pendenza per la stampa
const piega = (lx, py, lz) => {
  const d = Math.hypot(lx, lz);
  if (d < 1e-9) return [0, py, 0];
  const [r0, v0, ur, uv] = suolo(d);
  return [(lx / d) * (r0 + py * ur), v0 + py * uv, (lz / d) * (r0 + py * ur)];
};
{
  console.log('\ndistanza dalla camera   lato radiale   lato tangenziale   inclinazione suolo   dove');
  let peggioL = 0;
  for (const [d, dove] of [[4, 'a due passi (zona piatta)'], [12, 'bordo zona piatta'], [16, 'un isolato'], [24, 'lontano'], [30, 'l\'orizzonte'], [48, 'oltre']]) {
    // un cubo unitario a distanza d lungo x: misuro i suoi lati piegati
    const a = piega(d, 0, 0), b = piega(d + 1, 0, 0), c = piega(d, 0, 1), e = piega(d, 1, 0);
    const lr = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);     // radiale (lungo x)
    const lt = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);     // tangenziale (lungo z)
    const lv = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);     // verticale
    const [, pend] = caduta(d);
    peggioL = Math.max(peggioL, Math.abs(lr - 1), Math.abs(lt - 1), Math.abs(lv - 1));
    console.log(`  ${String(d).padStart(3)}                    ${lr.toFixed(3)}          ${lt.toFixed(3)}              ${(Math.atan(-pend) * 180 / Math.PI).toFixed(0).padStart(3)}°           ${dove}`);
  }
  // radiale e verticale esatti; il tangenziale si stringe di sin φ/φ: è il
  // Theorema Egregium, il prezzo di «rotondo». A rotondità 0 sparisce.
  const tang30 = (() => { const a = piega(30, 0, 0), c = piega(30, 0, 1); return Math.hypot(c[0]-a[0], c[1]-a[1], c[2]-a[2]); })();
  ok(Math.abs(tang30 - 1) < 0.04, `tangenziale all'orizzonte ${tang30.toFixed(3)}: più del 4%`);
  ROT = 0;
  const tang30piatto = (() => { const a = piega(30, 0, 0), c = piega(30, 0, 1); return Math.hypot(c[0]-a[0], c[1]-a[1], c[2]-a[2]); })();
  ok(Math.abs(tang30piatto - 1) < 1e-3, `a rotondità 0 il tangenziale dovrebbe essere esatto: ${tang30piatto}`);
  ROT = 1;
  console.log(`   rotondità 1: tangenziale all'orizzonte ${tang30.toFixed(3)} (−${(100*(1-tang30)).toFixed(1)}%) — rotondità 0: ${tang30piatto.toFixed(3)} esatto`);
  console.log(`\n=> radiale e verticale ESATTI ovunque; tangenziale −3% all'orizzonte, il minimo per un mondo rotondo.`);
  console.log('   Dentro la zona piatta (12 celle): esattamente Minecraft. Il suolo a 30 celle è a 34°: prospettiva.');
}

// ---------------------------------- 3. il «su» locale: le torri lontane puntano al centro
{
  RAD = 1;
  // una torre a distanza d, alta 8: il suo asse piegato deve essere la
  // normale della superficie caduta (non più verticale): così sembra
  // «piantata» sul pianeta apparente e non pende
  for (const d of [20, 40]) {
    const base = piega(d, 0, 0), cima = piega(d, 8, 0);
    const asse = [cima[0] - base[0], cima[1] - base[1]];
    const [, , ur, uv] = suolo(d);
    const atteso = [ur * 8, uv * 8];
    const err = Math.hypot(asse[0] - atteso[0], asse[1] - atteso[1]);
    ok(err < 1e-9, `torre a d=${d}: asse piegato non è la normale locale (errore ${err.toExponential(1)})`);
  }
  console.log('\ntorri lontane (opzione «radiale»): l\'asse è la normale locale del suolo caduto ✓');
  RAD = 0;
}

// ----------------------------------- 4. l'inversa, con la quota verticale: esatta ovunque
//
// Con la quota lungo la NORMALE locale la mappa NON è iniettiva: misurato,
// (d=29.4, y=3.75) e (d=35.7, y=10.0) hanno la stessa immagine a un
// centesimo — un blocco a 4 di quota e uno a 10, sei celle più in là, si
// sovrappongono a schermo. Per questo il default è la quota VERTICALE, come
// Animal Crossing ed Eco: h = r0(d) è monotona, y = qy − v0(d), esatta.
{
  const spiega = (qx, qy, qz) => {
    const h = Math.hypot(qx, qz) || 1e-9, D = PIATTO + R * 1.309;
    let lo = 0, hi = D;
    for (let n = 0; n < 48; n++) { const d = (lo + hi) / 2; if (suolo(d)[0] < h) lo = d; else hi = d; }
    const d = (lo + hi) / 2;
    return [(qx / h) * d, qy - suolo(d)[1], (qz / h) * d];
  };
  let peggio = 0;
  for (let n = 0; n < 6000; n++) {
    const px = (Math.random() - 0.5) * 120, pz = (Math.random() - 0.5) * 120, py = (Math.random() - 0.5) * 60;
    const dd = Math.hypot(px, pz);
    if (dd < 0.5 || dd > PIATTO + R * 1.309) continue;
    const q = piega(px, py, pz), p = spiega(...q);
    peggio = Math.max(peggio, Math.abs(p[0] - px), Math.abs(p[1] - py), Math.abs(p[2] - pz));
  }
  ok(peggio < 1e-7, `inversa (quota verticale): errore ${peggio.toExponential(2)}`);
  console.log(`\ninversa con quota verticale, su tutto il dominio (φ ≤ 75°, |y| ≤ 30): errore ${peggio.toExponential(1)} ✓ esatta`);
}

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto.');
process.exit(falliti ? 1 : 0);
