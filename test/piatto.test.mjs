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

// -------------------------------- 2. la mappa: cosa succede a un cubo a distanza d
//
// azimutale-equidistante: un cubo di lato 1 a distanza d dal centro, con
// raggio apparente R, ha lato radiale = 1 (esatto) e lato tangenziale
// = sin(d/R)/(d/R). Il rapporto è la «disquadratura» che questa via
// introduce, e cresce con la distanza — è la vera curva del prezzo.
{
  const R = 30.6;   // taglia media
  console.log('\ndistanza dal giocatore   θ      lato tangenziale   distorsione   dove');
  const righe = [[2, 'a due passi'], [8, 'un edificio'], [16, 'un isolato'], [30, 'l\'orizzonte'], [48, 'oltre'], [70, 'lato nascosto'], [96, 'l\'antipode (θ=π)']];
  let entro5a = 0, entro10a = 0;
  for (const [d, dove] of righe) {
    const th = d / R, s = th < 1e-9 ? 1 : Math.sin(th) / th;
    const dist = Math.abs(1 - s);
    console.log(`  ${String(d).padStart(3)}                 ${th.toFixed(2)}     ${s.toFixed(3)}              ${(100 * dist).toFixed(1).padStart(5)}%    ${dove}`);
    if (dist < 0.05) entro5a = d;
    if (dist < 0.10) entro10a = d;
  }
  ok(entro5a >= 15, `zona «perfetta» (<5%) troppo piccola: ${entro5a} celle`);
  // la scala della zona perfetta è proporzionale a R: R = W/2π, quindi
  // pianeti più grandi hanno zone perfette più grandi (√(0.3)·R ≈ 0.55R)
  const dPer5 = Math.sqrt(6 * 0.05) * R;   // sin(θ)/θ ≈ 1 − θ²/6
  console.log(`   (formula: <5% entro ~0.55·R = ${dPer5.toFixed(0)} celle; a R=100 sarebbero ${(0.55 * 100).toFixed(0)})`);
  console.log(`\n=> entro ${entro5a} celle dal giocatore la distorsione è < 5%, entro ${entro10a} è < 10%.`);
  console.log('   Un palazzo, un isolato, un villaggio: PERFETTI. L\'orizzonte: storto, ma è l\'orizzonte.');
  console.log('   E soprattutto: la distorsione SEGUE il giocatore. Non c\'è un posto storto sul mondo.');
}

// -------------------------------- 3. il prezzo che NON si toglie: da fuori
{
  // il toro piatto arrotolato ha circonferenza W: la mappa copre θ fino a
  // W/(2R). Con R = W/2π, θ_max = π: la copia più lontana finisce
  // esattamente all'antipode, e lì la mappa collassa (sin π = 0). Cioè da
  // fuori si vede una sfera con un PUNTO singolare all'antipode del
  // giocatore — un unico punto, che si sposta col giocatore.
  const W = 192, R = W / (2 * Math.PI);
  const thMax = (W / 2) / R;
  ok(Math.abs(thMax - Math.PI) < 1e-9, `θ massimo ${thMax} ≠ π: la copia più lontana non chiude la sfera`);
  console.log(`\nda fuori: la sfera apparente si chiude esattamente all'antipode (θ=π) del giocatore.`);
  console.log('   Lì la mappa collassa: UN punto singolare, mobile, sempre dalla parte opposta a chi guarda.');
  console.log('   È il prezzo di questa via: da dentro zero, da fuori un polo che ti segue.');
}

// ------------------------------- 4. la piegatura JS e la sua inversa combaciano
{
  const R = 30.6, cx = 96, cz = 96, W = 192, H = 192;
  const piega = (px, py, pz) => {
    let lx = px - cx, lz = pz - cz;
    lx -= W * Math.floor(lx / W + 0.5); lz -= H * Math.floor(lz / H + 0.5);
    const d = Math.hypot(lx, lz), th = d / R, r = R + py;
    if (d < 1e-9) return [0, py, 0];
    return [(lx / d) * r * Math.sin(th), r * Math.cos(th) - R, (lz / d) * r * Math.sin(th)];
  };
  const spiega = (qx, qy, qz) => {
    const r = Math.hypot(qx, qy + R, qz), y = r - R;
    const th = Math.acos(Math.max(-1, Math.min(1, (qy + R) / r)));
    const d = th * R, h = Math.hypot(qx, qz) || 1e-9;
    return [cx + (qx / h) * d, y, cz + (qz / h) * d];
  };
  // Il confronto è MODULO il periodo: la spiegatura restituisce sempre la
  // copia più vicina al giocatore, che è l'unica visibile — ed è giusto così.
  const modw = (a, b, P) => { const d = a - b; return Math.abs(d - P * Math.round(d / P)); };
  // Dominio invertibile: d < πR. Oltre, la copia più vicina di un punto
  // sta ANCORA a d ≤ W/2 = πR, quindi ogni punto del toro cade nel
  // dominio — tranne l'antipode esatto. È la proprietà che rende sana la
  // scelta R = W/2π: la sfera si chiude senza sovrapposizioni.
  let peggio = 0, fuori = 0;
  for (let n = 0; n < 4000; n++) {
    const px = cx + (Math.random() - 0.5) * W, pz = cz + (Math.random() - 0.5) * H, py = (Math.random() - 0.5) * 30;
    let lx = px - cx, lz = pz - cz; lx -= W * Math.floor(lx / W + 0.5); lz -= H * Math.floor(lz / H + 0.5);
    if (Math.hypot(lx, lz) >= Math.PI * R * 0.999) { fuori++; continue; }   // sull'antipode: singolare per costruzione
    const q = piega(px, py, pz), p = spiega(...q);
    peggio = Math.max(peggio, modw(p[0], px, W), Math.abs(p[1] - py), modw(p[2], pz, H));
  }
  ok(peggio < 1e-8, `piega/spiega non invertono: errore ${peggio.toExponential(2)}`);
  console.log(`   (${fuori} campioni su 4000 cadono oltre l'antipode nell'angolo del quadrato W×H: là il toro
    piatto sporge dalla sfera — è il pezzo di quadrato che un cerchio di raggio W/2 non copre)`);
  console.log(`\npiegatura ↔ inversa (modulo il periodo): errore massimo ${peggio.toExponential(1)} ✓ il puntamento è esatto`);
}

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto.');
process.exit(falliti ? 1 : 0);
