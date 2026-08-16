// Verifica del mondo a gusci. `node test/gusci.test.mjs`
//
// I punti che si rompono in silenzio: l'indirizzamento attraverso i
// raddoppi (madre/figlie), e la promessa centrale — larghezza della cella
// LIMITATA per sempre, torri di larghezza costante.

import { MondoGusci, N0 } from '../src/gusci.js';
import { cellCenter, impostaMappa } from '../src/planet.js';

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

// ----------------------------------- torre: larghezza fisica costante
{
  // colonna al centro della faccia 4, dal suolo fino oltre il raddoppio
  const wA = new MondoGusci({ m: 2, seed: 7, alRaddoppio: true });
  const m0 = wA.livelloDi(wA.tSuolo), N = N0 << m0;
  const i = N >> 1, j = N >> 1;
  const larghezzaColonna = (t) => {
    const dm = wA.livelloDi(t) - m0;
    const sc = 1 << dm;                        // la colonna è sc×sc celle fini
    return wA.larghezzaCella(t) * sc;
  };
  let lmin = Infinity, lmax = 0;
  for (let t = wA.tSuolo; t <= wA.maxT; t++) {
    const L = larghezzaColonna(t);
    lmin = Math.min(lmin, L); lmax = Math.max(lmax, L);
  }
  // limitata per sempre (nel mondo a N fisso cresce senza limite)…
  ok(lmax / lmin < 2.05, `torre: larghezza varia ×${(lmax / lmin).toFixed(2)} — doveva restare sotto ×2`);
  // …e CONTINUA al raddoppio: la madre e le sue 2 figlie affiancate
  // devono essere larghe uguali, o la torre farebbe un gradino visibile
  const tS = wA.T[m0 + 1];
  const salto = larghezzaColonna(tS) / larghezzaColonna(tS - 1);
  ok(Math.abs(salto - 1) < 0.05, `al raddoppio la torre salta ×${salto.toFixed(3)}`);
  console.log(`torre dal suolo (t=${wA.tSuolo}) al tetto (t=${wA.maxT}), raddoppio a t=${tS}:`);
  console.log(`  larghezza della colonna: ${lmin.toFixed(2)} – ${lmax.toFixed(2)} (×${(lmax / lmin).toFixed(2)}, limitata) · al raddoppio ×${salto.toFixed(3)} ✓ continua`);
  void i; void j;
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

console.log(falliti ? `\n${falliti} VERIFICHE FALLITE` : '\nTutto a posto.');
process.exit(falliti ? 1 : 0);
