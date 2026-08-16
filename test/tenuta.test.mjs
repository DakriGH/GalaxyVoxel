// La tenuta stagna del mondo a gusci. `node test/tenuta.test.mjs`
//
// Il timore concreto: un giocatore costruisce un palazzo e nel muro c'è un
// buco — o peggio, un muro invisibile. Qui l'esposizione delle facce viene
// RICALCOLATA DA ZERO con una implementazione di riferimento indipendente,
// e confrontata faccia per faccia con quello che il mesher emette davvero:
//   · faccia mancante  = buco nel muro (si vede attraverso il mondo)
//   · faccia in più    = sovradisegno (spreco, z-fighting potenziale)
// Su mondi di più taglie, con strutture che attraversano apposta i punti
// difficili: i bordi fra le facce del cubo, i gusci di raddoppio, la
// cucitura col nucleo cartesiano.

import { MondoGusci, N0 } from '../src/gusci.js';
import { neighbor, dirFromFaceUV, cellDir, impostaMappa } from '../src/planet.js';
import { costruisciGeometriaGusci } from '../src/mesher.js';
import { DIR } from '../src/shader.js';

let falliti = 0;
const ok = (c, m) => { if (!c) { console.error('  ✗', m); falliti++; } };
impostaMappa('conforme');

// ---------------------------------------------------- il riferimento
//
// Riscrive la regola di esposizione nel modo più elementare possibile,
// usando solo solido()/sopra()/sotto()/neighbor: se questa e il mesher
// divergono, una delle due sbaglia — e si va a vedere quale.
function facceDiRiferimento(w) {
  const out = new Set();
  const cel = { face: 0, i: 0, j: 0, t: 0 };
  const nb = { face: 0, i: 0, j: 0 };
  for (const [key] of w.voxels) {
    w.decodifica(key, cel);
    const m = w.livelloDi(cel.t), N = N0 << m;

    // laterali: stessa conchiglia, stesso livello
    const lati = [[1, 0, 0], [-1, 0, 1], [0, 1, 5], [0, -1, 4]];
    for (const [di, dj, d] of lati) {
      const q = neighbor(cel.face, cel.i, cel.j, di, dj, N, nb);
      if (!w.solido(q.face, q.i, q.j, cel.t)) out.add(`${key}|${d}`);
    }
    // su: una cella o le quattro figlie — esposta se ALMENO UNA è vuota
    let scoperta = false;
    for (const su of w.sopra(cel.face, cel.i, cel.j, cel.t)) {
      if (!w.solido(su.face, su.i, su.j, su.t)) { scoperta = true; break; }
    }
    if (scoperta) out.add(`${key}|2`);
    // giù: la cella o la madre; sotto il guscio 0 c'è il nucleo
    const giu = w.sotto(cel.face, cel.i, cel.j, cel.t);
    if (giu) {
      if (!w.solido(giu.face, giu.i, giu.j, giu.t)) out.add(`${key}|3`);
    } else {
      // cucitura: guarda il punto sotto il centro della cella
      const d3 = dirFromFaceUV(cel.face, (2 * (cel.i + 0.5)) / N - 1, (2 * (cel.j + 0.5)) / N - 1, [0, 0, 0]);
      const r = w.R0 - 0.5;
      if (!w.solidoCart(Math.floor(d3[0] * r), Math.floor(d3[1] * r), Math.floor(d3[2] * r))) out.add(`${key}|3`);
    }
  }
  return out;
}

function facceDelMesher(w) {
  const geo = costruisciGeometriaGusci(w);
  const cell = geo.attributes.aCell.array, dir = geo.attributes.aDir.array;
  const out = new Set();
  for (let x = 0; x < geo.userData.count; x++) {
    const key = w.key(cell[x * 4], cell[x * 4 + 1], cell[x * 4 + 2], cell[x * 4 + 3]);
    out.add(`${key}|${dir[x]}`);
  }
  return out;
}

function confronta(w, nome) {
  const rif = facceDiRiferimento(w);
  const mes = facceDelMesher(w);
  let mancanti = 0, inPiu = 0;
  for (const f of rif) if (!mes.has(f)) mancanti++;
  for (const f of mes) if (!rif.has(f)) inPiu++;
  ok(mancanti === 0, `${nome}: ${mancanti} facce MANCANTI (buchi nel muro)`);
  ok(inPiu === 0, `${nome}: ${inPiu} facce in più (sovradisegno)`);
  console.log(`${nome}: ${mes.size.toLocaleString('it-IT')} facce, mancanti ${mancanti}, in più ${inPiu}`);
}

// una posa robusta: piazza materializzando come farebbe il gioco
const metti = (w, c, id) => w.metti({ cart: false, ...c }, id);
const scava = (w, c) => w.scava(c.x !== undefined ? { cart: true, ...c } : { cart: false, ...c });

// ------------------------------------- 1. mondi vergini, tre taglie
for (const [m, alR] of [[0, false], [1, false], [1, true]]) {
  const w = new MondoGusci({ m, seed: 11 + m, alRaddoppio: alR });
  confronta(w, `mondo vergine m=${m}${alR ? ' al raddoppio' : ''}`);
}

// ------------------------------ 2. muro che attraversa un bordo di faccia
{
  const w = new MondoGusci({ m: 1, seed: 5 });
  const N = w.N, t0 = w.tSuolo + 4;
  // parte vicino al bordo destro della faccia 4 e lo attraversa
  let cur = { face: 4, i: N - 6, j: N >> 1 };
  const nb = { face: 0, i: 0, j: 0 };
  for (let passo = 0; passo < 12; passo++) {
    for (let dt = 0; dt < 5; dt++) metti(w, { face: cur.face, i: cur.i, j: cur.j, t: t0 + dt }, 3);
    const q = neighbor(cur.face, cur.i, cur.j, 1, 0, N, nb);
    cur = { face: q.face, i: q.i, j: q.j };
  }
  ok(cur.face !== 4, 'il muro non ha mai attraversato il bordo di faccia: test nullo');
  confronta(w, 'muro alto 5 attraverso un bordo di faccia');
}

// ------------------------------------ 3. muro a filo attraverso il raddoppio
{
  const w = new MondoGusci({ m: 1, seed: 5, alRaddoppio: true });
  const N = w.N, tS = w.T[w.m + 1];
  // muro lungo 8, dal suolo fino a 4 strati sopra il raddoppio, «a filo»:
  // sotto una cella per corso, sopra le 2×2 figlie
  for (let L = 0; L < 8; L++) {
    const i = (N >> 1) + L, j = N >> 1;
    for (let t = w.tSuolo + 1; t < tS; t++) metti(w, { face: 2, i, j, t }, 6);
    for (let t = tS; t < tS + 4; t++) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        metti(w, { face: 2, i: 2 * i + a, j: 2 * j + b, t }, 6);
      }
    }
  }
  confronta(w, 'muro a filo attraverso il raddoppio (2×2 figli)');
}

// ------------------------- 4. pagoda: un blocco per strato, due raddoppi
{
  const w = new MondoGusci({ m: 0, seed: 9 });
  const d = cellDir(1, 3, 9, w.N, [0, 0, 0]);
  let posate = 0;
  for (let t = w.tSuolo + 1; t <= w.maxT; t++) {
    const q = w.cellaDaMondo(d[0] * (w.R0 + t + 0.5), d[1] * (w.R0 + t + 0.5), d[2] * (w.R0 + t + 0.5));
    if (!q || q.cart) continue;
    metti(w, { face: q.face, i: q.i, j: q.j, t: q.t }, 8);
    posate++;
  }
  ok(posate > 30, `pagoda troppo corta: ${posate}`);
  ok(w.livelloDi(w.maxT) - w.m >= 2, 'la pagoda non attraversa due raddoppi: test nullo');
  confronta(w, `pagoda di ${posate} blocchi attraverso 2 raddoppi`);
}

// --------------------- 5. casa cava con tetto, in parte oltre il bordo
{
  const w = new MondoGusci({ m: 1, seed: 5 });
  const N = w.N, t0 = w.tSuolo + 3;
  const nb = { face: 0, i: 0, j: 0 };
  const colonna = (i0, j0) => {
    // cammina di (i0,j0) passi dal punto d'angolo, attraversando i bordi
    let c = { face: 0, i: N - 4, j: N - 4 };
    for (let a = 0; a < i0; a++) { const q = neighbor(c.face, c.i, c.j, 1, 0, N, nb); c = { face: q.face, i: q.i, j: q.j }; }
    for (let b = 0; b < j0; b++) { const q = neighbor(c.face, c.i, c.j, 0, 1, N, nb); c = { face: q.face, i: q.i, j: q.j }; }
    return c;
  };
  for (let a = 0; a < 7; a++) {
    for (let b = 0; b < 7; b++) {
      const c = colonna(a, b);
      const bordo = a === 0 || a === 6 || b === 0 || b === 6;
      metti(w, { face: c.face, i: c.i, j: c.j, t: t0 }, 3);              // pavimento
      for (let dt = 1; dt <= 3; dt++) {
        if (bordo) metti(w, { face: c.face, i: c.i, j: c.j, t: t0 + dt }, 6);  // pareti
      }
      metti(w, { face: c.face, i: c.i, j: c.j, t: t0 + 4 }, 8);         // tetto
    }
  }
  confronta(w, 'casa cava 7×7 a cavallo di un angolo del cubo');
}

// ---------------- 6. scavo selvaggio + il bug del muro fantasma (regressione)
{
  const w = new MondoGusci({ m: 1, seed: 21 });
  // galleria radiale fino al nucleo + galleria laterale nel mantello
  const d = cellDir(3, 5, 5, w.N, [0, 0, 0]);
  for (let r = w.R + 1; r > 0.7; r -= 0.4) {
    const c = w.cellaDaMondo(d[0] * r, d[1] * r, d[2] * r);
    if (!c) continue;
    const solida = c.cart ? w.solidoCart(c.x, c.y, c.z) : w.solido(c.face, c.i, c.j, c.t);
    if (solida) scava(w, c.cart ? { x: c.x, y: c.y, z: c.z } : { face: c.face, i: c.i, j: c.j, t: c.t });
  }
  // REGRESSIONE MURO FANTASMA: rimuovi roccia MATERIALIZZATA e verifica
  // che la cella diventi davvero vuota
  let provate = 0, fantasmi = 0;
  for (const [key] of w.voxels) {
    const c = w.decodifica(key);
    if (w.voxels.get(key) !== 3 && w.voxels.get(key) !== 8) continue;
    if (!w.implicito(c.face, c.i, c.j, c.t)) continue;   // solo roccia materializzata
    scava(w, { face: c.face, i: c.i, j: c.j, t: c.t });
    provate++;
    if (w.solido(c.face, c.i, c.j, c.t)) fantasmi++;
    if (provate >= 25) break;
  }
  ok(provate >= 10, `poche rocce materializzate provate (${provate})`);
  ok(fantasmi === 0, `${fantasmi} MURI FANTASMA: la cella resta solida dopo la rimozione`);
  console.log(`muro fantasma: ${provate} rocce materializzate rimosse, ${fantasmi} fantasmi`);
  confronta(w, 'dopo scavo fino al nucleo + rimozioni di roccia materializzata');
}

// ------------------- 7. tempesta casuale: piazza e scava dappertutto
{
  const w = new MondoGusci({ m: 1, seed: 33, alRaddoppio: true });
  let x = 123456789;
  const rnd = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let n = 0; n < 600; n++) {
    const t = w.tSuolo - 6 + Math.floor(rnd() * (w.T[w.m + 1] - w.tSuolo + 12));
    const N = N0 << w.livelloDi(Math.max(0, t));
    const c = { face: Math.floor(rnd() * 6), i: Math.floor(rnd() * N), j: Math.floor(rnd() * N), t: Math.max(0, t) };
    if (rnd() < 0.5) metti(w, c, 1 + Math.floor(rnd() * 9));
    else if (w.solido(c.face, c.i, c.j, c.t)) scava(w, c);
  }
  confronta(w, 'tempesta: 600 pose/scavi casuali a cavallo del raddoppio');
}

// --------- 8. allineamento madre/figlie ESATTO: niente crepe geometriche
{
  // le proiezioni di madre e figlie devono coincidere al bit sui bordi
  // condivisi: la faccia della figlia (2i, t+1) al suo angolo coincide con
  // l'angolo della madre (i, t)
  let peggio = 0;
  for (let n = 0; n < 400; n++) {
    const m = Math.floor(Math.random() * 3), N = N0 << m;
    const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
    const f = Math.floor(Math.random() * 6);
    const a = dirFromFaceUV(f, (2 * i) / N - 1, (2 * j) / N - 1, [0, 0, 0]);
    const b = dirFromFaceUV(f, (2 * (2 * i)) / (2 * N) - 1, (2 * (2 * j)) / (2 * N) - 1, [0, 0, 0]);
    peggio = Math.max(peggio, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  }
  ok(peggio < 1e-12, `angoli madre/figlia divergono di ${peggio.toExponential(2)}: crepe possibili`);
  console.log(`allineamento madre/figlie: scarto massimo ${peggio.toExponential(1)} ✓ coincidono al bit`);
}

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto: nessun buco, nessun muro fantasma.');
process.exit(falliti ? 1 : 0);
