# GalaxyVoxel

Sandbox di **cubi su pianeti sferici**, alla Super Mario Galaxy: gravità verso il centro, si scava
fino al cuore, si costruisce in altezza — e un laboratorio che confronta tutte le griglie possibili
sullo stesso metro.

▶ **[dakrigh.github.io/GalaxyVoxel](https://dakrigh.github.io/GalaxyVoxel/)** ·
**[Laboratorio delle griglie](https://dakrigh.github.io/GalaxyVoxel/lab.html)**

Nessuna compilazione: HTML + moduli ES, three.js da CDN via import map.

---

## I quattro mondi

Selezionabili dal pannello. Ognuno paga un prezzo diverso — la tabella è il riassunto del
progetto, e il vincolo che la genera è spiegato subito sotto.

| mondo | cubi veri | griglia allineata alla gravità | prezzo (misurato) |
|---|---|---|---|
| **Gusci** (predefinito) | ✓ | ✓ | 8 vertici a 120° dove tre celle si incontrano — restringibili, non eliminabili |
| **Mondo piatto, vista curva** | ✓ perfetti | ✓ (il «su» è y) | il mondo è un toro piatto e la sfera è solo lo shader: zero singolarità, ma il pianeta non ha un «fuori» coerente — la sfera è diversa per ogni osservatore, con un polo che ti segue |
| **Mesh dinamica** | ✗ (materia continua) | — | nessuna griglia visibile: distorsione zero per costruzione |
| **Reticolo cartesiano** | ✓ perfetti | ✗ 31.9° medi, 54.7° max | la superficie è una scalinata ovunque tranne in 6 punti |
| Cubed sphere a N fisso | ✓ | ✓ | come i gusci, più celle che si allargano salendo senza limite (il primo prototipo, tenuto per confronto e modelli 3D) |

### Il vincolo che non si scavalca

Su una sfera, per una griglia chiusa di quadrilateri vale **Σ (4 − valenza) = 8** (Eulero).
Quindi esistono *per forza* vertici dove tre celle si dividono 360°: **120° ciascuna, in almeno
otto punti**. Il cubo con i suoi otto spigoli è la configurazione col numero minimo. Nessuna
mappatura, nessun raddoppio, nessuna astuzia a quadrilateri li toglie: si può solo scegliere
*dove* metterli e *quanto stretta* è la zona che disturbano.

Il [laboratorio](https://dakrigh.github.io/GalaxyVoxel/lab.html) lo dimostra costruendo sette
famiglie sulla stessa sfera e misurando ogni cella con lo stesso metro (la *disquadratura*:
quanto è lontana da un quadrato, pesata sull'area):

| famiglia | cubi | superficie storta | grave | picco |
|---|---|---|---|---|
| Cubed sphere · tangente | sì | 76% | 42% | 1.00 |
| **Cubed sphere · conforme** (in uso) | sì | **15%** | **3%** | 1.00 |
| Rombododecaedro (12 rombi) | sì | 99% | 82% | 1.00 |
| Anelli di latitudine (Dyson Sphere Program) | sì | 52% | 12% | 1.00 |
| **Esagoni** (Goldberg) | **no** | 32% | 0% | **0.28** |
| Ottaedro quad-izzato | sì | 56% | 29% | 1.00 |
| Cubo «smussato» (spargi-difetto) | sì | 38% | 33% | 1.00 |
| Anticubo (trapezoedro) | sì | 100% | 91% | 1.00 |

Tre fatti senza appello: **spargere i difetti peggiora sempre** (rombododecaedro, ottaedro, cubo
smussato — misurato, non stimato); la **conforme è la migliore disposizione a quadrilateri**;
le uniche uscite vere sono **cambiare poligono** (esagoni: picco 0.28, ma prismi e non cubi) o
**togliere la griglia** (mesh dinamica). Il «cubo smussato» resta nel laboratorio come esperimento
fallito onesto.

**Conferme dall'esterno, cercate dopo** (fonti lette, non citate a memoria):

- Il conto del pentagono: ogni vertice di un pentagono fra esagoni fa 120+120+108 = 348°, cioè
  **12° di deficit per vertice** contro i **90° concentrati in un vertice** del cubo — 7,5 volte
  più debole per punto e senza mulinello. Con Eulero i due totali coincidono: 8×90 = 12×60 = 720.
- **[PlanetSmith](https://store.steampowered.com/app/2539340/PlanetSmith/)** (pianeti a prismi
  esagonali, Steam) argomenta esattamente questo nel devlog *Hex vs Cubes*: «con i quadrati tutta la
  distorsione si concentra su 8 punti; con gli esagoni è spalmata su 12 punti ed è molto meno
  visibile — e i quadrati hanno angoli retti perfetti, quindi anche piccole distorsioni si notano
  subito». Ammette il prezzo: la casa «quadrata» va costruita in diagonale, e «quasi tutti dicono
  che per costruire vincono i cubi».
- **[H3](https://h3geo.org/docs/core-library/restable/)** (griglia esagonale di Uber): il pentagono
  è ~0,50 dell'esagono medio, e gli esagoni vicini ai pentagoni sono più piccoli e «lopsided»
  (rapporto d'area fra esagoni fino a 1,99). Il difetto esagonale c'è, ma è «una faccia un po'
  più piccola», non un vertice che ruota tre griglie.
- **[Red Blob Games](https://www.redblobgames.com/x/1640-hexagon-tiling-of-sphere/)**: i pentagoni
  restano zone problematiche; *Before We Leave* «li nasconde sotto montagne e oceani» — lo stesso
  cerotto dei nostri laghi. Sui Goldberg si può **ruotare la griglia** perché i 12 pentagoni cadano
  dove si vuole (Kronnect).
- Cubed sphere in meteorologia ([Nair, NCAR](https://www2.mmm.ucar.edu/projects/global_cores/Nair.pdf)):
  la griglia *conforme pura* porta il rapporto fra celle a ≈10 con celle minuscole agli angoli, «dove
  le linee si incrociano a 120° e l'ortogonalità si rompe» — è la ragione per cui la nostra è
  *quasi*-conforme con un limite sulla scala, non conforme pura.
- **Blocky Planet**: agli angoli «una casa si ripiega su se stessa e i blocchi si sovrascrivono» —
  la conferma indipendente che il problema visto qui è il problema, non un bug del nostro codice.
- **La teoria dice perché spargere non aiuta**: le singolarità si comportano come cariche
  (Bunin 2008: il logaritmo della taglia di cella obbedisce a Poisson), l'energia dominante è
  ∝ Σ indici² (Viertel–Osting), quindi ogni coppia 3/5 aggiunta la alza; i minimi hanno
  singolarità semplici, isolate e ben distribuite. E la sfera *tonda* preferirebbe le 8
  singolarità ai vertici dell'**antiprisma** quadrato, non del cubo (Thomson N=8; Jezdimirović,
  Chemin, Remacle 2023) — l'ho costruito nel laboratorio come «Anticubo»: come *griglia di celle*
  è peggio del cubo (0.600 contro 0.302 a parità di mappa), perché le facce ad aquilone partono
  storte. Vince per un campo continuo, non per dei blocchi. Un altro esperimento fallito onesto.
- **La conforme pura non conviene**: Putman & Lin 2007 — ortogonale ovunque ma 120° allo spigolo,
  8.5° fuori squadra già al primo punto adiacente, e celle minime che scalano come `N^(-4/3)`;
  Purser (NOAA): «risoluzione illimitata attorno agli spigoli». Da qui il limite di scala nella
  nostra *quasi*-conforme.

**Cosa hanno proposto gli altri per gli otto angoli** — dal thread Hacker News su Blocky Planet
(900 punti, 123 commenti letti tutti), da reddit e dai devlog:

| proposta | chi | cosa ne è | nel nostro sito |
|---|---|---|---|
| sfera geodetica / icosaedro | mikepurvis | più uniforme, ma «you're never going to avoid the special nodes» e coordinate peggiori | ottaedro e rombododecaedro nel laboratorio: peggio |
| esagoni + 12 pentagoni | PlanetSmith, PlanetKit | funziona, ma «there's just something satisfying about cubic blocks» (Bowerbyte) | Goldberg nel laboratorio: picco 0.28 |
| **toro** | mrtracy, fritzo, Eco | griglia perfetta a ogni strato; costo: tre antipodi, «you can never reach the north pole» | prossimo passo |
| calotte polari proibite («barrel») | scotty79 | sposta il difetto in due zone non costruibili | anelli di latitudine nel laboratorio (DSP) |
| lasciare gli angoli così | Bowerbyte | «preferisco *wonky* a *dead zones*»; card_zero: «triplets of blocks where turning twice gets you back», città a sei direzioni | è quello che facciamo, con i laghi come cerotto dichiarato |
| non scavare fino al nucleo | reactordev, skybrian | elimina i blocchi schiacciati; Bowerbyte: «costringerebbe a pianeti molto più grandi» | noi scaviamo fino al cuore, con la roccia implicita |
| rimpicciolire il giocatore verso il centro | s0a | ogni strato con lo stesso numero di blocchi; mcfry: «il blocco in fondo resta un triangolo»; Bowerbyte: «evito i trucchi di distorsione spaziale» | scartato per la stessa ragione |
| mesh liscia (Astroneer, Space Engineers, Planet Nomads) | voxel.wiki | «l'unico metodo davvero continuo»; la griglia riaffiora solo negli strumenti «piano-griglia vs piano-gravità» | Mesh dinamica nel sandbox |

Sotto la mesh liscia, i giochi veri usano una griglia **cartesiana** (Space Engineers: octree
`Vector3I` con foglie 16³, forma da heightmap a 6 facce; Astroneer: densità + marching cubes,
ripolygonizzato solo il chunk toccato; No Man's Sky: «octree su cubi proiettati su sfere»). Nessuno
la vede nel paesaggio; riaffiora nel *Leveling Block* di Astroneer, che spiana «allineato alla
griglia voxel del pianeta» — cioè non alla gravità. È esattamente il conflitto del nostro reticolo
cartesiano, reso invisibile dalla superficie liscia.

---

## Il mondo a gusci (`src/gusci.js`)

L'idea: la griglia **raddoppia col raggio**. Ai gusci `R₀·2^m` ogni colonna si divide in 2×2 —
tutti i vertici nuovi hanno valenza 4, zero difetti aggiunti. (Inserire celle una alla volta,
invece, crea coppie di vertici a valenza 3/5 a ogni terminazione di fila: mulinelli ovunque.)

Cosa si ottiene, misurato da `test/gusci.test.mjs` e `test/tenuta.test.mjs`:

- **larghezza della cella fra 0.60 e 1.99, per sempre** — a N fisso cresce senza limite;
- la **torre da giocatore** (un blocco per strato) resta fra ~1 e ~2 attraverso qualunque numero
  di raddoppi, a pagoda; il **muro a filo** (2×2 figli per corso sopra il raddoppio) è continuo
  alla giunzione (×1.01, figli che ricoprono la madre al bit) ma svasa come `r`, perché è un
  settore angolare;
- **pianeta pieno e scavabile fino al centro**: il mantello è *roccia implicita*, solida senza
  essere generata, materializzata solo quando uno scavo la espone (memoria zero, scavo O(1)).
  Sotto `r = R₀` un piccolo reticolo cartesiano, con il **cuore d'oro** al centro e il magma
  attorno;
- **tenuta stagna**: l'esposizione delle facce viene ricalcolata da zero con un riferimento
  indipendente e confrontata col mesher — zero facce mancanti, zero in più, su muri attraverso
  bordi di faccia, raddoppi, case sugli angoli del cubo, scavi al nucleo, 600 operazioni casuali.
  Il torchio ha già trovato e fissato un **muro fantasma** (roccia materializzata rimossa dalla
  mesh ma rimasta solida);
- tetto di costruzione **due raddoppi sopra il suolo** (268 strati a taglia media); il puntamento
  marcia solo fin dove qualcuno ha costruito davvero.

I laghi generati sugli otto vertici del cubo coprono il mulinello sotto l'acqua. Sono un
**cerotto, non una cura**: con la griglia scoperta il difetto c'è. È detto qui perché non lo si
scambi per una soluzione.

**Prior art** (trovato cercando, non conosciuto prima): [Blocky Planet](https://www.bowerbyte.com/posts/blocky-planet/)
(2025) e il Voxel Planet di Jordan Peck (2015) usano lo stesso schema a raddoppio; è anche quello
dei codici scientifici (Rhea, p4est: cubed sphere + octree). Rispetto a Blocky Planet: pianeta
pieno invece di nucleo cavo, mappatura quasi-conforme invece di equal-area.

## Il mondo piatto con vista curva (`src/piatto.js`, shader `PIEGA`)

La quarta via, e la più radicale: **non è la griglia a distorcersi, ma il modo in cui la si vede**.
Il mondo è una griglia piatta W×H che si richiude su se stessa (un toro, come Pac-Man): cubi
perfetti, **zero singolarità** — perché il toro ha caratteristica di Eulero 0, e su di lui una
griglia di quadrilateri esiste *perfetta*. Tutta la logica (vicinato, scavo, costruzione,
collisioni, puntamento) vive nello spazio piatto con modulo. La curvatura esiste **solo nella
vista**, come in Animal Crossing, ed è una funzione della **camera** — non di un punto fisso.

È un **mix di tre cose**, ciascuna scelta per quello che *non* distorce, e ognuna con uno slider:

1. **zona piatta** attorno alla camera (default 12 celle): lì è Minecraft puro, niente da spiegare;
2. oltre, il suolo cade lungo un **arco parametrizzato per lunghezza vera** (`φ = (d−p)/R`,
   `rad = p + R·sin φ`, `ver = −R(1−cos φ)`): il lato radiale e quello verticale di ogni cubo
   restano **esattamente 1**; il tangenziale si stringe di `sin φ/φ` — 3% all'orizzonte, ed è il
   *minimo possibile per un mondo rotondo* (Theorema Egregium: o si stringe qualcosa o non è
   rotondo). Lo slider **Rotondità** dosa esattamente questo compromesso: a 0 i cubi non si
   stringono mai, ma da lontano è una collina, non una sfera;
3. la **quota resta verticale** (default) — così la mappa è **iniettiva ovunque** e l'inversa è
   esatta (10⁻¹³ su tutto il dominio). L'opzione «torri che puntano al centro» inclina la quota con
   il suolo: è più pianeta, ma **misurato**, oltre φ≈30° due blocchi a quote diverse finiscono nello
   stesso pixel — (d=29.4, y=3.75) e (d=35.7, y=10.0) hanno la stessa immagine a un centesimo. Per
   questo Animal Crossing ed Eco tengono la quota verticale, e così il default.

Ogni vertice viene riportato nella copia del toro più vicina alla camera (il wrap è nello shader),
e WASD muove il *personaggio* mentre la camera gli orbita attorno da dentro la scena — mai da
fuori: questa via non ha un «fuori».

**Cosa è esatto**, misurato da `test/piatto.test.mjs`: cubi (una casa 9×9 con tetto non ha un
solo gap), wrap (rumore periodico su un toro in R⁴: cucitura invisibile), puntamento (inversa
esatta con quota verticale; e comunque il puntamento marcia lungo il raggio e prende il primo
solido, che è ben definito anche dove la mappa non lo sarebbe).

| distanza dalla camera | lato radiale | lato tangenziale | inclinazione del suolo |
|---|---|---|---|
| 4 (zona piatta) | 1.000 | 1.000 | 0° |
| 16 | 1.000 | 0.999 | 7° |
| 24 | 1.000 | 0.987 | 22° |
| 30 (l'orizzonte) | 1.000 | 0.966 | 34° |

Cioè: i cubi non si schiacciano; quello che cambia è l'inclinazione del suolo, che è **prospettiva**
— la stessa che si vedrebbe su un pianeta vero.

**La v15 aveva sbagliato entrambe le cose** — piegatura sferica attorno a un punto fisso (che
schiacciava i cubi lontani del 15% e li faceva rombi) e camera che orbitava *da fuori* attorno a
quel punto (così tutta la parte lontana e storta era davanti agli occhi). L'utente l'ha visto
subito. La v16 è la correzione: camera dentro, arco per lunghezza, quota verticale, e i due
compromessi residui (rotondità, torri radiali) resi espliciti come slider invece che nascosti.

**Le quattro domande dure, con le risposte trovate** (fonti lette, tre progetti che hanno fatto
la stessa cosa in modo indipendente):

- **Collisioni** — nello spazio piatto, sempre. È così in Eco, in [spheretest](https://github.com/Jeija/spheretest)
  (fork di Minetest del 2016: `collision.cpp` con wrap delle coordinate), in Curved World («zero
  impatto su fisica, collider, AI, pathfinding»). La piegatura esiste solo dentro il vertex shader.
- **Multiplayer con camere diverse** — regge, per costruzione: lo stato condiviso è il toro piatto
  (server autorevole), ogni client piega *tutto* attorno alla propria camera, compresi gli altri
  giocatori. Lo shader vero di Eco lo dimostra: nel modkit ufficiale c'è `Curved/Avatar`, gli
  avatar altrui passano dallo stesso `curve()` del terreno; le posizioni di rete sono piatte e
  uguali per tutti. Ogni giocatore vede una curvatura diversa, ma A vede B dove B è davvero. I
  problemi riportati sono altri e gestibili: culling della CPU prima della piegatura, ombre da
  includere nel passaggio, luci e particelle fuori dal vertex shader da spostare a mano
  (`AdjustTransformToCurve.cs` in Eco), raycast del mouse da «spiegare» (fatto).
- **Forme non sferiche** — si cambia la *funzione di piega* (cilindro, «little planet», spirale:
  Curved World ne ha undici), non l'oggetto: nel modello piegato una ciambella non è un corpo
  fisico, è un altro shader. Chi vuole cubi e ciambelle *veri* (Mario Galaxy) usa mesh reali con
  la gravità per campo.
- **Pianeti multipli e vista dall'orbita** — è **il limite vero di questa via**, e nessuna fonte lo
  aggira: «one cannot go to space and observe the planet as a whole» (voxel.wiki); Eco non ha
  spazio né secondo pianeta; spheretest disegna solo fino a 90° dal giocatore. Non esiste *una*
  sfera globale — quindi non c'è un fuori da cui guardarne due. È un mondo da **abitare**, non da
  osservare.

**Convergenza indipendente**, letta nel codice: lo shader di Eco (`CurvedHelper.cginc`:
`angle = d/radius; sincos; y diventa raggio`, con `inverseCurve` per il fragment) e quello di
spheretest («9 possible minimal distances to the same mapblock» per il wrap) sono la stessa
famiglia di `PIEGA`. La matematica lo impone: Theorema Egregium, il piano non si piega sulla sfera
senza strappare, quindi *qualunque* piegatura è una proiezione con la distorsione da qualche parte
— e questa la mette dove non guardi.

## La mesh dinamica (`src/liscio.js`)

Campo di densità su reticolo cartesiano + marching cubes (tri table da three.js r170, verificata:
area della sfera al 99.9%). Il reticolo è invisibile perché quello che si vede è l'isosuperficie,
non le celle. Scavo = sottrazione CSG col pennello, costruzione = unione; raycast vero di three
sulla mesh. È lo schema di Astroneer e Space Engineers. I mobili si poserebbero su una griglia
*logica* (il cubed sphere conforme va benissimo: senza bordi da mostrare, il residuo non si vede).

## La mappatura conforme (`src/planet.js`, `tools/ottimizza-mappa.mjs`)

Una deformazione applicata separatamente a `u` e `v` (tangente, sinh) allunga i tangenti senza
ruotarli: non può raddrizzare gli angoli. Serve una mappa 2-D vera:

```
X(u,v) = u · [1 + (1−u²)·Q(u², v²)]        Y(u,v) = X(v,u)
```

`(1−u²)` tiene il bordo della faccia sul bordo del cubo; `Q` è un polinomio di grado 3 con dieci
coefficienti trovati con Nelder-Mead minimizzando la dilatazione quasi-conforme pesata sull'area,
a parità di variazione di dimensione. Sbieco medio 0.9° (era 8.2° con sinh). Inversa con Newton
2×2, verificata su tutta la faccia. Le due misure che avrei dovuto fare per prime — **sullo
schermo** invece che sulla sfera, e **guardando il render** invece delle medie — sono raccontate
in fondo.

## L'invariante degli asset

**Il lato del voxel al suolo vale 1 unità di mondo su tutti i pianeti.** Non si scala il voxel:
si cambia `N` e il raggio si ricava. Un albero alto 4 è alto 4 blocchi ovunque. I modelli 3D
piccoli si posano rigidi (`up = normale`); quelli larghi si piegano nel vertex shader con la
stessa funzione di deformazione dei voxel (`gvxDir` in `src/shader.js`), altrimenti galleggiano
agli estremi — l'interruttore «piega i modelli» sull'arco da 7 celle lo mostra.

---

## Com'è fatto

```
src/planet.js      cubed sphere: mappature, inversa, vicini fra facce — l'unica fonte di verità
src/shader.js      la gemella GLSL: gvxDir condivisa da voxel, prop, cursore
src/gusci.js       il mondo a gusci: bande, madre/figlie, roccia implicita, nucleo — predefinito
src/piatto.js      il mondo piatto con wrap (toro); la piegatura è in shader.js (PIEGA)
src/liscio.js      la mesh dinamica: campo + marching cubes + pennello
src/cartesiano.js  il reticolo cartesiano
src/world.js       il cubed sphere a N fisso (primo prototipo) e il rumore del terreno
src/mesher.js      dai voxel ai buffer d'istanza: una faccia per faccia esposta, con occlusione
src/props.js       modelli 3D procedurali
src/griglie.js     le sette famiglie di griglia con lo stesso contratto e lo stesso metro
src/lab.js         il laboratorio (lab.html)
src/main.js        scena, camera orbitale, puntamento, pannello per mondo

test/planet.test.mjs       bordi fra facce, inversa, patto di ogni mappatura
test/distorsione.test.mjs  forma delle celle, sulle mappature davvero in uso
test/gusci.test.mjs        livelli, madre/figlie, larghezza limitata, scavo al centro, laghi
test/tenuta.test.mjs       nessun buco nei muri, nessun muro fantasma (riferimento indipendente)
test/piatto.test.mjs       wrap esatto, curva della distorsione con la distanza, inversa della piega
tools/ottimizza-mappa.mjs  cerca i coefficienti della mappatura conforme
tools/singolarita.mjs      modello di cosa succede spargendo le singolarità
```

Per i test in Node serve three in `node_modules/` (senza npm: `curl` di
`three.module.js` e `examples/jsm/utils/BufferGeometryUtils.js` da jsdelivr, più un `package.json`
minimo con `exports`).

**Cose da sapere prima di metterci mano**

- Il raycaster di three **non funziona** sui voxel: vede i cubi unitari sulla CPU, non la
  geometria deformata dal vertex shader. Il puntamento marcia lungo il raggio e chiede
  `cellFromWorld` (l'inversa esatta), con bisezione sul punto d'ingresso: identico a cavallo dei
  raddoppi. Sulla mesh dinamica invece il raycaster funziona, perché lì la geometria è vera.
- Attenzione alla **mano**: la terna (tangente, radiale, bitangente) è destrorsa come (u, su, v),
  il cubo vuole `x × y = z`; il segno meno su `z` deve comparire identico su posizione e normale,
  o il backface culling mostra l'interno del pianeta.
- Le mappature conformi **non hanno inversa chiusa**: Newton innescato dalla sinh, tre passi.
- Nel mondo a gusci **N è un attributo d'istanza** (`aN`), non un uniform: livelli diversi
  convivono in un draw call.
- **Niente greedy meshing**: unire due facce darebbe una superficie curva da risuddividere.

## Prestazioni (RTX 4060, 1280×720)

| | gusci r≈50 | mesh dinamica r≈23 |
|---|---|---|
| caricamento | ~30 ms | ~1000 ms |
| triangoli | 70 k | 21 k |
| un blocco / un colpo di pennello | ~50 ms (rifà 1/6 del pianeta) | ~85 ms (rifà tutto) |
| frame | 144 fps | 144 fps |

Il collo di bottiglia noto è la ricostruzione: i **chunk 16×16** sono il passo successivo su
entrambi.

## Prossimi passi

- chunk `16×16` per non rifare un sesto di pianeta a ogni blocco;
- texture (il salto estetico più grande rimasto: con i colori piatti l'occhio legge un reticolo);
- il campo di gravità alla Super Mario Galaxy — dal [codice decompilato](https://github.com/SMGCommunity/Petari/blob/master/src/Game/Gravity/PlanetGravityManager.cpp):
  15 volumi analitici con priorità, somma a pari priorità, mai derivata dalla mesh. È il progetto
  per pianeti di forme e gravità arbitrarie: griglia e gravità separate. Il **toro** ha χ = 0,
  quindi ammette una griglia di quadrilateri *perfetta* — Eco (2018) lo usa in produzione;
- personaggio a terra.

---

## Appendice: la storia, per non ripeterla

Dodici versioni in un giorno, e le lezioni costano più delle soluzioni.

1. **«Distorsione» sono tre cose** — dimensione, aspetto (rettangolarità), sbieco — e le prime
   due versioni hanno ottimizzato la colonna sbagliata (tangente: dimensione; sinh: aspetto).
2. **Misurare nello spazio in cui si guarda.** Sulla sfera la conforme è 9× meglio di sinh; sullo
   schermo lo sbieco è 25.7° con entrambe, perché domina la prospettiva. Avvicinare la camera
   peggiora (32–44° da un'inquadratura alla Galaxy).
3. **Guardare il render, non le medie.** «10% di superficie non quadra» sembrava poco: era tutto
   in otto mulinelli, e l'occhio si aggancia alle discontinuità, non alle medie.
4. **Partire dal vincolo teorico** (Eulero) prima di proporre rimedi, o si ottimizza a caso — e
   dire subito quale ipotesi nascosta ha (qui: «griglia disposta sulla sfera», che il reticolo
   cartesiano e la mesh dinamica ribaltano).
5. **Un cerotto va chiamato cerotto** (i laghi).
6. **Verificare con un giudice indipendente** (`tenuta.test.mjs`) trova i bug che il ragionamento
   non vede (il muro fantasma).
