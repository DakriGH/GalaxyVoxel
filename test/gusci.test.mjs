// Verifica del mondo a gusci. `node test/gusci.test.mjs`
//
// I punti che si rompono in silenzio: l'indirizzamento attraverso i
// raddoppi (madre/figlie), e la promessa centrale — larghezza della cella
// LIMITATA per sempre, torri di larghezza costante.

import { MondoGusci, N0 } from '../src/gusci.js';
import { cellCenter, impostaMappa, neighbor } from '../src/planet.js';

const neighborDi = (w, f, i, j, di, dj, N, tmp) => neighbor(f, i, j, di, dj, N, tmp);

let falliti = 0;
const ok = (c, m) => { if (!c) { console.error('  ✗', m); falliti++; } };

impostaMappa('conforme');
const w = new MondoGusci({ m: 2, seed: 1337 });

// ------------------------------------------------------------ indirizzi
{
  let errori = 0;
  for (let n = 0; n < 4000; n++) {
    const t = Math.floor(Math.random() * (w.T[4] - 1));
    const m = w.livelloDi(t), N = N0 << m;
    const face = Math.floor(Math.random() * 6);
    const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
    const k = w.key(face, i, j, t);
    const d = w.decodifica(k);
    if (d.face !== face || d.i !== i || d.j !== j || d.t !== t) errori++;
  }
  ok(errori === 0, `${errori} chiavi non tornano dopo il giro chiave→cella`);
  console.log('chiave ↔ cella: ok');
}

// ---------------------------------------------- bande e livelli coerenti
{
  for (let m = 0; m < 5; m++) {
    ok(w.livelloDi(w.T[m]) === m, `T[${m}] non apre il livello ${m}`);
    ok(w.livelloDi(w.T[m + 1] - 1) === m, `il guscio prima di T[${m + 1}] non è di livello ${m}`);
  }
  console.log('bande dei livelli: ok');
}

// --------------------------------------- cella → mondo → cella, con livelli
{
  let errori = 0;
  for (let n = 0; n < 3000; n++) {
    const t = Math.floor(Math.random() * (w.T[4] - 1));
    const m = w.livelloDi(t), N = N0 << m;
    const face = Math.floor(Math.random() * 6);
    const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
    // cellCenter usa k relativo a R: qui r = R0 + t + 0.5 → k = t - (R - R0) ... usiamo direzione*raggio
    const p = cellCenter(face, i, j, 0, N, w.R0 + t, [0, 0, 0]);
    const c = w.cellaDaMondo(p[0], p[1], p[2]);
    if (!c || c.face !== face || c.i !== i || c.j !== j || c.t !== t) errori++;
  }
  ok(errori === 0, `${errori} celle non tornano dopo il giro mondo→cella`);
  console.log('cella → mondo → cella su tutti i livelli: ok');
}

// ------------------------------------------------- madre e figlie coerenti
{
  let errori = 0;
  for (let n = 0; n < 2000; n++) {
    const m = Math.floor(Math.random() * 3);
    const t = w.T[m + 1] - 1;              // ultimo guscio del livello m
    const N = N0 << m;
    const face = Math.floor(Math.random() * 6);
    const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
    const su = w.sopra(face, i, j, t);
    if (su.length !== 4) { errori++; continue; }
    for (const f of su) {
      const giu = w.sotto(f.face, f.i, f.j, f.t);
      if (!giu || giu.face !== face || giu.i !== i || giu.j !== j || giu.t !== t) errori++;
    }
  }
  ok(errori === 0, `${errori} incoerenze madre/figlie al raddoppio`);
  console.log('madre ↔ 4 figlie al raddoppio: ok');
}

// ------------------------------- LA PROMESSA: larghezza limitata per sempre
{
  let min = Infinity, max = 0;
  for (let t = 2; t < w.T[4] - 1; t++) {
    const lM = w.larghezzaCella(t);
    min = Math.min(min, lM * 0.6);   // 0.6 = minimo della mappatura conforme sulla faccia
    max = Math.max(max, lM);
  }
  ok(max < 2.05, `larghezza massima ${max.toFixed(2)}: la promessa era ≤ ~2`);
  ok(min > 0.35, `larghezza minima ${min.toFixed(2)}: le celle collassano`);
  console.log(`larghezza cella su TUTTI i gusci (2..${w.T[4] - 1}): ${min.toFixed(2)} – ${max.toFixed(2)}  ✓ limitata`);

  // il confronto con il mondo a N fisso: lì la larghezza cresce senza limite
  const Nfisso = 64, Rfisso = 40;
  const aQuota = (k) => (Rfisso + k) / Rfisso;
  console.log(`  (a N fisso, stessa quota ${w.T[4] - w.tSuolo} strati: cella ×${aQuota(w.T[4] - w.tSuolo).toFixed(1)} — e continua a crescere)`);
}

// --------------------- le DUE torri, e le due verità sulle larghezze
//
// (a) La colonna che riempie tutti i discendenti è un settore ANGOLARE:
//     continua ai raddoppi (niente scalini) ma svasa come r — geometria,
//     non un bug. È il muro «a filo»: sopra il raddoppio servono 2×2
//     blocchi fini per corso, e restano perfettamente allineati.
// (b) La torre da giocatore (UN blocco per strato) resta LIMITATA per
//     sempre: larghezza in [~1, ~2], con un restringimento a metà a ogni
//     raddoppio — una pagoda. È questa la torre «senza limiti».
{
  const wA = new MondoGusci({ m: 2, seed: 7, alRaddoppio: true });
  const m0 = wA.livelloDi(wA.tSuolo);
  const larghezzaPiena = (t) => {
    const sc = 1 << (wA.livelloDi(t) - m0);
    return wA.larghezzaCella(t) * sc;
  };

  // (a) continuità della colonna piena a ENTRAMBI i raddoppi
  for (const tS of [wA.T[m0 + 1], wA.T[m0 + 2]]) {
    const salto = larghezzaPiena(tS) / larghezzaPiena(tS - 1);
    ok(Math.abs(salto - 1) < 0.05, `colonna piena: al raddoppio t=${tS} salta ×${salto.toFixed(3)}`);
  }
  // …e svasa come r, né più né meno
  const svaso = larghezzaPiena(wA.maxT) / larghezzaPiena(wA.tSuolo);
  const atteso = (wA.R0 + wA.maxT + 0.5) / (wA.R0 + wA.tSuolo + 0.5);
  ok(Math.abs(svaso / atteso - 1) < 0.05,
    `colonna piena: svasa ×${svaso.toFixed(2)} invece di ×${atteso.toFixed(2)} (≠ r/r₀)`);

  // (b) la torre a un blocco per strato: limitata su TUTTA l'altezza,
  // attraverso due raddoppi
  let lmin = Infinity, lmax = 0;
  for (let t = wA.tSuolo; t <= wA.maxT; t++) {
    const L = wA.larghezzaCella(t);
    lmin = Math.min(lmin, L); lmax = Math.max(lmax, L);
  }
  ok(lmax < 2.05 && lmin > 0.9,
    `torre a un blocco: larghezza ${lmin.toFixed(2)}–${lmax.toFixed(2)}, fuori da [~1, ~2]`);
  console.log(`colonna piena: continua ai raddoppi (×~1.01) e svasa ×${svaso.toFixed(2)} = r/r₀ — geometria, non bug`);
  console.log(`torre a un blocco (${wA.maxT - wA.tSuolo} strati, 2 raddoppi): larghezza ${lmin.toFixed(2)}–${lmax.toFixed(2)} ✓ LIMITATA per sempre`);
}

// ------------------------------------------------ la crosta non tocca i raddoppi
{
  for (const [key] of w.voxels) {
    const c = w.decodifica(key);
    if (w.livelloDi(c.t) !== w.m) {
      ok(false, `voxel del terreno fuori dalla banda del suolo: t=${c.t}`);
      break;
    }
  }
  console.log('crosta interamente dentro la banda del suolo: ok');
}

// ------------------------- lo scavo fino al centro, senza buchi nel mondo
{
  const wS = new MondoGusci({ m: 1, seed: 3 });
  // scava una galleria radiale dal punto piu' alto della faccia 4 fino
  // dentro il nucleo cartesiano
  const N = wS.N, i0 = N >> 1, j0 = N >> 1;
  const dir = [0, 0, 1];
  let scavate = 0, cart = 0;
  for (let r = wS.R + 2; r > 0.6; r -= 0.5) {
    const c = wS.cellaDaMondo(dir[0] * r, dir[1] * r, dir[2] * r);
    if (!c) continue;
    const solida = c.cart ? wS.solidoCart(c.x, c.y, c.z) : wS.solido(c.face, c.i, c.j, c.t);
    if (!solida) continue;
    wS.scava(c.cart ? { cart: true, x: c.x, y: c.y, z: c.z }
      : { cart: false, face: c.face, i: c.i, j: c.j, t: c.t });
    scavate++;
    if (c.cart) cart++;
  }
  ok(scavate > wS.tSuolo * 0.7, `galleria troppo corta: ${scavate} celle scavate`);
  ok(cart > 3, `il nucleo cartesiano non è stato raggiunto (${cart} celle)`);
  ok(wS.nucleo.size > 0, 'nessuna cella del nucleo materializzata');

  // INVARIANTE: ogni cella scavata è circondata solo da celle esplicite,
  // scavate, o genuinamente vuote — mai da roccia implicita non
  // materializzata (che il mesher non disegnerebbe: buco nel mondo)
  let nudi = 0;
  const tmp = { face: 0, i: 0, j: 0 };
  for (const k of wS.scavati) {
    const c = wS.decodifica(k);
    const controlla = (f, i, j, t) => {
      const kk = wS.key(f, i, j, t);
      if (wS.implicito(f, i, j, t) && !wS.voxels.has(kk) && !wS.scavati.has(kk)) nudi++;
    };
    const Nc = wS.Ndi(c.t);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = neighborDi(wS, c.face, c.i, c.j, di, dj, Nc, tmp);
      controlla(q.face, q.i, q.j, c.t);
    }
    for (const su of wS.sopra(c.face, c.i, c.j, c.t)) controlla(su.face, su.i, su.j, su.t);
    const giu = wS.sotto(c.face, c.i, c.j, c.t);
    if (giu) controlla(giu.face, giu.i, giu.j, giu.t);
  }
  ok(nudi === 0, `${nudi} celle di roccia implicita esposte ma non materializzate: buchi nel mondo`);
  console.log(`galleria fino al centro: ${scavate} celle scavate (${cart} nel nucleo), nessun buco: ok`);

  // il cuore del pianeta esiste ed e' d'oro
  let cuore = 0;
  for (const [, id] of wS.nucleo) if (id === 10) cuore++;
  console.log(`celle del nucleo materializzate: ${wS.nucleo.size}, di cui cuore: ${cuore}`);
}

// --------------------------------- i laghi sugli 8 vertici del cubo
{
  const wL = new MondoGusci({ m: 2, seed: 1337 });
  const S = Math.sqrt(1 / 3);
  let laghi = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const c = wL.cellaDaMondo(sx * S * wL.R, sy * S * wL.R, sz * S * wL.R);
    // cerca acqua nella colonna del vertice, fra il suolo e il mare
    let acqua = false;
    for (let k = -6; k <= 0; k++) {
      if (wL.voxels.get(wL.key(c.face, c.i, c.j, wL.tSuolo + k)) === 9) acqua = true;
    }
    if (acqua) laghi++;
  }
  ok(laghi === 8, `solo ${laghi}/8 vertici del cubo sono coperti dall'acqua`);
  console.log(`laghi sugli 8 vertici del cubo: ${laghi}/8 ok`);
}

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto.');
process.exit(falliti ? 1 : 0);
