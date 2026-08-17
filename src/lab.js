// lab.js — il laboratorio: ogni famiglia di griglia in una scheda, con la
// mappa termica della disquadratura e i numeri sotto.

import * as THREE from 'three';
import { FAMIGLIE, statistiche } from './griglie.js';

const $ = (id) => document.getElementById(id);
const rampa = (t) => {
  t = Math.max(0, Math.min(1, t));
  const a = new THREE.Color(0x22944a), b = new THREE.Color(0xebc72e), c = new THREE.Color(0xdb2b24);
  return t < 0.5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(c, (t - 0.5) * 2);
};

const schede = [];

function costruisciScheda(fam) {
  const el = document.createElement('div');
  el.className = 'scheda';
  el.innerHTML = `<canvas></canvas><div class="info"><h2>${fam.nome}</h2><p class="breve">${fam.breve}</p>
    <div class="stat">
      <div><div class="l">disq. media</div><div class="n m">–</div></div>
      <div><div class="l">superficie storta</div><div class="n s">–</div></div>
      <div><div class="l">picco</div><div class="n p">–</div></div>
    </div><div class="dif"><b>difetti:</b> ${fam.difetti}</div></div>`;
  $('schede').appendChild(el);

  const canvas = el.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060d);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 0.9, 3.4);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334, 1.4));
  const luce = new THREE.DirectionalLight(0xffffff, 1.2); luce.position.set(2, 3, 4); scene.add(luce);
  const gruppo = new THREE.Group();
  scene.add(gruppo);

  // rotazione col mouse
  let giu = null, rx = 0.35, ry = -0.6;
  canvas.addEventListener('pointerdown', (e) => { giu = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!giu) return;
    ry += (e.clientX - giu[0]) * 0.008; rx += (e.clientY - giu[1]) * 0.008;
    rx = Math.max(-1.4, Math.min(1.4, rx));
    giu = [e.clientX, e.clientY];
  });
  canvas.addEventListener('pointerup', () => { giu = null; });

  const s = { fam, el, renderer, scene, camera, gruppo, get rx() { return rx; }, get ry() { return ry; } };
  schede.push(s);
  return s;
}

function ricostruisci(s, N) {
  const { fam, gruppo } = s;
  gruppo.clear();
  const st = statistiche(fam, N);
  const pos = [], col = [], lin = [], marks = [];
  for (let k = 0; k < st.poligoni.length; k++) {
    const cell = st.poligoni[k], d = st.valori[k], c = rampa(d);
    const v = cell.v;
    // triangolazione a ventaglio dal primo vertice, con leggero rientro per
    // lasciare i fili in vista
    const cen = v.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map((x) => x / v.length);
    for (let i = 1; i < v.length - 1; i++) {
      for (const p of [v[0], v[i], v[i + 1]]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
    }
    for (let i = 0; i < v.length; i++) {
      const a = v[i], b = v[(i + 1) % v.length];
      lin.push(a[0] * 1.002, a[1] * 1.002, a[2] * 1.002, b[0] * 1.002, b[1] * 1.002, b[2] * 1.002);
    }
    if (cell.k === 3 || cell.k === 2) marks.push(cen);
    void cen;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  gruppo.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lin, 3));
  const fili = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x0b0d16, transparent: true, opacity: 0.55 }));
  fili.name = 'fili';
  fili.visible = $('fili').checked;
  gruppo.add(fili);

  // vertici speciali: per il cubo gli 8 spigoli, per Goldberg i pentagoni,
  // per gli anelli le fasce di giunzione
  const seg = [];
  const croce = (p, r) => {
    const n = new THREE.Vector3(...p).normalize();
    const t = new THREE.Vector3(1, 0, 0); if (Math.abs(n.x) > 0.9) t.set(0, 1, 0);
    const a = t.clone().cross(n).normalize(), b = n.clone().cross(a);
    for (const d of [a, b]) {
      const p1 = n.clone().multiplyScalar(1.01).addScaledVector(d, -r), p2 = n.clone().multiplyScalar(1.01).addScaledVector(d, r);
      seg.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  };
  if (fam.id.startsWith('cubo') || fam.id === 'ottaedro') {
    const S = Math.sqrt(1 / 3);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) croce([sx * S, sy * S, sz * S], 0.09);
  }
  if (fam.id === 'rombododecaedro') {
    const S = Math.sqrt(1 / 3);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) croce([sx * S, sy * S, sz * S], 0.07);
    for (const ax of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) croce(ax, 0.07);
  }
  for (const m of marks) croce(m, 0.045);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  const segna = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xff3b6e }));
  segna.name = 'segna';
  segna.visible = $('segna').checked;
  gruppo.add(segna);

  const cls = (x, a, b) => (x < a ? 'ok' : x < b ? 'meh' : 'ko');
  s.el.querySelector('.m').textContent = st.media.toFixed(3);
  s.el.querySelector('.m').className = 'n m ' + cls(st.media, 0.1, 0.2);
  s.el.querySelector('.s').textContent = `${(100 * st.oltre10).toFixed(0)}% · ${(100 * st.oltre30).toFixed(0)}% grave`;
  s.el.querySelector('.s').className = 'n s ' + cls(st.oltre10, 0.2, 0.5);
  s.el.querySelector('.p').textContent = st.max.toFixed(2);
  s.el.querySelector('.p').className = 'n p ' + cls(st.max, 0.4, 0.8);
  s.stat = st;
}

// ------------------------------------------------------------ verdetto
function verdetto() {
  const righe = schede.map((s) => ({ nome: s.fam.nome, st: s.stat, quad: s.fam.quad }));
  const el = $('verdetto');
  el.innerHTML = `<h3>Cosa dicono i numeri, sullo stesso metro</h3>
  <table><tr><th>famiglia</th><th>cubi veri</th><th>disq. media</th><th>superficie storta (>0.1)</th><th>grave (>0.3)</th><th>picco</th></tr>
  ${righe.map((r) => `<tr><td>${r.nome}</td><td>${r.quad ? '<span class=si>sì</span>' : '<span class=no>no</span>'}</td>
    <td>${r.st.media.toFixed(3)}</td><td>${(100 * r.st.oltre10).toFixed(0)}%</td><td>${(100 * r.st.oltre30).toFixed(0)}%</td><td>${r.st.max.toFixed(2)}</td></tr>`).join('')}
  </table>
  <p><b>Il fatto che non cambia:</b> per una griglia di quadrilateri chiusa vale Σ(4−valenza) = 8 (Eulero).
  Otto vertici a 120° ci sono <i>sempre</i>, in qualunque famiglia a quadrilateri; si può solo scegliere dove metterli e
  quanto stretta è la zona che disturbano. Il <b>cubed sphere conforme</b> è la disposizione con la superficie
  disturbata più piccola (15%, e solo 3% grave) — spargere le singolarità (rombododecaedro, ottaedro, cubo smussato)
  <b>peggiora</b>, misurato, non stimato. Anche l'<b>anticubo</b> — che la teoria dei cross-field indica come
  disposizione ottima delle 8 singolarità sulla sfera tonda (Thomson N=8; Jezdimirović, Chemin, Remacle 2023) —
  come griglia di <i>celle</i> è peggio: le facce ad aquilone partono storte. Vince per un campo continuo, non
  per dei blocchi. E la letteratura spiega perché spargere non aiuta: le singolarità si comportano come cariche
  (Bunin 2008), l'energia dominante è ∝ Σ indici² (Viertel–Osting), quindi ogni coppia 3/5 aggiunta la alza.</p>
  <p><b>Le due uscite vere dal vincolo</b> sono cambiare poligono o togliere la griglia:</p>
  <ul>
    <li><b>Esagoni</b>: il picco scende da 1.00 a 0.28 — un pentagono fra esagoni è un difetto mite, non un mulinello
      (12° di deficit per vertice contro i 90° del cubo: 7,5× più debole per punto). Ma i blocchi non sono cubi:
      prismi esagonali, e cambia il gioco. È la strada di <a href="https://store.steampowered.com/app/2539340/PlanetSmith/"
      style="color:var(--acc)">PlanetSmith</a>, il cui devlog «Hex vs Cubes» arriva alle stesse conclusioni — inclusa
      quella che «per costruire, quasi tutti dicono che vincono i cubi».</li>
    <li><b>Mesh dinamica</b> (nel sandbox: «Tipo di mondo → Mesh dinamica»): niente griglia visibile, quindi
      distorsione visibile zero per costruzione. Si scava e si costruisce col pennello; i mobili si posano su
      una griglia <i>logica</i> che può essere il cubed sphere conforme — non ha bordi da mostrare, quindi il suo
      residuo di sbieco non si vede. Il prezzo: non ci sono più i cubi come materia.</li>
  </ul>
  <p><b>Se i cubi restano un requisito</b>, la strada onesta è il cubed sphere conforme a gusci con gli 8 vertici
  trasformati in <i>contenuto</i> (non un cerotto d'acqua: crateri, isole, portali, otto punti d'interesse
  disegnati apposta perché lì la griglia è speciale) — oppure il <b>reticolo cartesiano</b>, cubi perfetti e
  griglia storta rispetto alla gravità. Non esiste una quarta via a quadrilateri: il laboratorio è qui perché
  si possa verificare, non credere.</p>
  <a class="link" href="./">← al sandbox, dove tutte queste opzioni sono costruibili</a>`;
}

// ------------------------------------------------------------ avvio
for (const fam of FAMIGLIE) costruisciScheda(fam);
let N = +$('ris').value;
const rifai = () => { for (const s of schede) ricostruisci(s, N); verdetto(); };
rifai();

$('ris').addEventListener('input', (e) => { N = +e.target.value; $('risV').textContent = N; });
$('ris').addEventListener('change', rifai);
$('fili').addEventListener('change', (e) => { for (const s of schede) s.gruppo.getObjectByName('fili').visible = e.target.checked; });
$('segna').addEventListener('change', (e) => { for (const s of schede) s.gruppo.getObjectByName('segna').visible = e.target.checked; });

function loop() {
  requestAnimationFrame(loop);
  for (const s of schede) {
    const w = s.renderer.domElement.clientWidth, h = s.renderer.domElement.clientHeight;
    if (s.renderer.domElement.width !== Math.round(w * devicePixelRatio)) { s.renderer.setSize(w, h, false); s.camera.aspect = w / h; s.camera.updateProjectionMatrix(); }
    s.gruppo.rotation.set(s.rx, s.ry, 0);
    s.renderer.render(s.scene, s.camera);
  }
}
loop();
window.lab = { schede, FAMIGLIE };
