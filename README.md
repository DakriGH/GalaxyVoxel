# GalaxyVoxel

Proof of concept: **costruire con voxel sulla superficie di un pianeta sferico**, alla Super Mario Galaxy.

▶ **[dakrigh.github.io/GalaxyVoxel](https://dakrigh.github.io/GalaxyVoxel/)**

Nessuna compilazione, nessuna dipendenza da installare: è HTML + moduli ES, three.js arriva da CDN via import map.

---

## La domanda a cui risponde

Su una sfera non puoi avere insieme (a) una griglia regolare, (b) celle tutte uguali e (c) colonne che salgono
senza cambiare dimensione. Sono due distorsioni **indipendenti**, e vanno risolte separatamente.

### 1. Distorsione orizzontale → cubed sphere, e va scomposta in tre

Sei facce di un cubo suddivise `N×N` e proiettate sulla sfera. Topologia regolare ovunque, nessun polo
degenere. Ma «distorsione» sono **tre cose diverse**, che si vedono in modo molto diverso e vanno
misurate separate — `node test/distorsione.test.mjs` le stampa tutte:

| | cos'è | si vede? | si può togliere? |
|---|---|---|---|
| **dimensione** | la cella rimpicciolisce verso i bordi di faccia | **no**: il gradiente fra celle adiacenti è `≈1.3/N`, sotto l'1% su un pianeta grande. L'occhio vede i salti, non le derive lente | no, e non serve |
| **aspetto** | la cella diventa rettangolare | **sì, moltissimo**: un mattone si riconosce subito | **sì** ← |
| **sbieco** | la cella diventa un rombo | sì, ma solo in otto zone | **no**, è topologia |

Il **tangent warp** (`tan(u·π/4)`) rende uniforme il passo lungo i meridiani, ma lascia celle
rettangolari fino a **1.41:1 su metà della superficie**. È la cosa più visibile delle tre ed era il
difetto più grosso delle prime versioni.

Il **warp sinh** (`sinh(u·asinh 1)`) la elimina del tutto:

| mappatura | lato voxel | aspetto max | superficie rettangolare | angolo max | superficie sbieca |
|---|---|---|---|---|---|
| gnomonica pura | 0.47–1.00 | 1.41 | 54% | 120° | 33% |
| tangente | 0.71–1.00 | 1.41 | 49% | 120° | 28% |
| **sinh** (usata) | 0.67–1.00 | **1.00** | **0%** | 120° | 31% |

Perché funziona: imponendo `dX/du = c·√(1+X²)` i due lati della cella restano uguali per costruzione,
e la soluzione è `X = sinh(cu)`. Il prezzo è una variazione di dimensione appena più ampia
(0.67 invece di 0.71) — cioè si paga nella colonna che non si vede.

**Lo sbieco invece non si tocca.** Qualunque deformazione applicata separatamente ai due assi lascia
invariata la *direzione* dei tangenti, quindi nessun warp 1-D può raddrizzare gli angoli. E agli otto
spigoli del cubo si incontrano **tre** celle invece di quattro: 360°/3 = 120°, per forza. Nessuna
griglia a quadrilateri su una sfera può evitarlo — la topologia impone otto difetti, si può solo
scegliere dove metterli. Volendo restringerli quasi al punto servirebbe una mappatura **conforme**,
cioè non separabile: molto più costosa e senza inversa in forma chiusa.

La voce **Vista → Distorsione** nel pannello colora il pianeta per rettangolarità o per sbieco: è il
modo più rapido per vedere dove stanno gli otto spigoli e quanto è grande la zona che toccano.

### 2. Distorsione radiale → accettata e legata alla taglia

Una cella larga `w` al suolo è larga `w·r/R` a raggio `r`: una torre svasa salendo. Non si elimina.
Le contromisure adottate:

- **altezza costruibile `maxK = R/4`** — così la svasatura in cima è **sempre +25%**, su ogni pianeta,
  e il pianeta piccolo si limita da solo a costruzioni basse;
- **il voxel è un tronco di piramide**, non un cubo: le facce combaciano esattamente, niente buchi;
- **stacco fra i blocchi** (regolabile): togliendo le superfici continue si toglie all'occhio il
  riferimento con cui misurerebbe la svasatura.

Le alternative scartate, e perché:

| | perché no |
|---|---|
| Griglia che raddoppia salendo | tiene la dimensione costante ma **rompe le torri verticali**: un muro largo 1 diventa largo 2 oltre lo strato di split |
| Pianeta poliedrico a facce piatte | cubi perfetti, ma non è una sfera e restano le giunzioni fra placche |
| Curvatura finta nel vertex shader (Animal Crossing) | illusione **locale ancorata alla camera**: non puoi girare intorno al pianeta |

---

## L'invariante degli asset

> **Il lato del voxel al suolo vale 1 unità di mondo su tutti i pianeti.**

Non si scala mai il voxel: si cambia `N`, e il raggio si ricava — `R = N/(2·asinh 1) ≈ 0.567·N` con la
mappatura sinh, `2N/π` con la tangente. Un albero modellato alto 4 unità è alto 4 blocchi ovunque, e la
direzione radiale non è distorta affatto: gli strati sono spessi esattamente 1 su tutto il pianeta.

| Classe | N | R | celle/guscio | svasatura per blocco |
|---|---|---|---|---|
| Luna | 16 | 9.1 | 1.536 | 11.0% |
| Piccolo | 32 | 18.2 | 6.144 | 5.5% |
| Medio | 48 | 27.2 | 13.824 | 3.7% |
| Grande | 64 | 36.3 | 24.576 | 2.8% |
| Enorme | 96 | 54.5 | 55.296 | 1.8% |

Sotto `R ≈ 25` si è in territorio dichiaratamente stilizzato: la differenza fra un blocco e quello sopra
si nota. Ottimo per le lune-gadget, non per l'hub principale.

**I tre trattamenti degli asset**, tutti sopra la stessa funzione di deformazione:

1. **Voxel** — nessun modello: attributi d'istanza `(face,i,j,k,dir)` e il vertex shader costruisce la faccia.
2. **Prop piccoli** (impronta ≤ `R/8`) — modelli rigidi, `up = normale`.
3. **Prop grandi** — autorati piatti e piegati dallo stesso shader, normali comprese.

L'interruttore **«piega i modelli»** serve a vedere la differenza: sulla `cassa` da 1 cella non
cambia niente, sull'`arco` da 7 celle appoggiato rigido gli estremi staccano dal terreno. È la
soglia `R/8` resa visibile. I prop sono ancorati a una cella con `y = 0` sul pavimento, quindi un
modello alto 3 occupa tre blocchi su qualunque pianeta — stesso invariante dei voxel.

Il personaggio **non si piega mai**: rigido, orientato dalla normale. È quello che fa Galaxy.

---

## Com'è fatto

```
src/planet.js   la matematica del cubed sphere — l'unica fonte di verità sulla forma del mondo
src/shader.js   la sua gemella GLSL: la funzione di deformazione condivisa da tutto
src/world.js    memoria dei voxel (Map con chiave impacchettata) e generazione del terreno
src/mesher.js   dai voxel ai buffer d'istanza, una faccia alla volta, con occlusione
src/props.js    i modelli 3D, generati a codice: cassa, albero, lampione, cespuglio, roccia, arco
src/main.js     scena, camera orbitale, puntamento, pannello
test/planet.test.mjs       bordi fra facce, inversa, invariante del voxel — su ENTRAMBE le mappature
test/distorsione.test.mjs  dimensione, aspetto e sbieco delle celle, mappatura per mappatura
```

**Tre scelte che vale la pena conoscere prima di metterci mano:**

- **Il raycaster di three.js qui non funziona.** Vede la geometria sulla CPU (cubi unitari), non quella
  deformata dal vertex shader. Il puntamento marcia lungo il raggio e a ogni passo chiede
  `cellFromWorld` — che è l'inversa esatta della proiezione, quindi il risultato è corretto per
  costruzione e resterà valido qualunque deformazione si aggiunga. La faccia d'ingresso, da cui dipende
  dove finisce il blocco nuovo, si ricava dalle coordinate continue e non dal passo precedente:
  sulle inquadrature radenti il passo sbaglia cella di striscio.
- **L'adiacenza fra facce del cubo non usa una tabella dei 24 casi.** Si esce in coordinate cubo lineari,
  si riclassifica l'asse dominante e si rientra. `test/planet.test.mjs` verifica che il vicinato sia
  simmetrico su tutti i bordi.
- **«Distorsione» non è una cosa sola.** Dimensione, aspetto e sbieco si vedono in modo diverso e
  si correggono in modo diverso: misurarli insieme porta a ottimizzare la colonna sbagliata. È
  successo qui — la prima versione usava il tangent warp, che ottimizza la dimensione e lascia
  metà pianeta pieno di mattoni.
- **Attenzione alla mano.** La terna (tangente, radiale, bitangente) è destrorsa come (u, su, v), mentre
  il cubo unitario vuole `x × y = z`: mappare `z` su `+bitangente` rende la trasformazione mancina, il
  winding si inverte e il backface culling mostra l'**interno** del pianeta. Il segno meno su `z` deve
  comparire identico su posizione e normale.

### Le facce, non i cubi

Si emette **un quad per faccia esposta**, non un cubo per voxel: le cinque facce nascoste di ogni
blocco erano cinque sesti del lavoro buttato. A N=48 sono 41.680 triangoli invece di 168.408.

Le facce **combaciano esattamente** — nessuno stacco fra un blocco e l'altro: i vertici di celle
adiacenti sono la stessa funzione delle stesse coordinate di griglia, quindi coincidono al bit.
Lo *stacco* è rimasto come cursore, ma parte da 0.

Senza fessure però la griglia sparisce, e una pianura d'erba diventa una macchia di colore uniforme.
Servono due cose, entrambe presenti:

- **occlusione ambientale agli angoli**: per ogni angolo di ogni faccia si contano i vicini che lo
  chiudono (0–3) e si scurisce di conseguenza. È quello che dà volume agli spigoli;
- **variazione di tinta per cella**, ±4% da un hash di `(face,i,j,k)`: fa le veci di una texture
  finché non ce n'è una vera.

**Niente greedy meshing**: unire due facce adiacenti darebbe una superficie curva, non un quad, e
andrebbe risuddivisa comunque. Con l'instancing si è già a un draw call per pianeta.

## Prestazioni (RTX 4060, 1280×720)

| | N=48 | N=96 |
|---|---|---|
| caricamento pianeta | 57 ms | 230 ms |
| facce disegnate | 20.840 | 86.056 |
| triangoli | 41.680 | 172.112 |
| frame | 1,5 ms | 1,7 ms |
| ricostruzione dopo un blocco | 47 ms | 150 ms |

**La ricostruzione è il punto debole, ed è peggiorata** rispetto alla versione senza occlusione (era
17 ms): ogni faccia esposta ora costa dodici interrogazioni ai vicini per calcolare l'occlusione ai
suoi quattro angoli, e il buffer viene comunque rifatto per intero a ogni blocco piazzato. A N=48 è
uno scatto tollerabile, a N=96 si sente. È esattamente il lavoro che i chunk `16×16` in spazio-pianeta
devono eliminare, ricostruendo solo i sedici per sedici toccati.

## Comandi

Trascina per orbitare · rotella per lo zoom · clic per piazzare · **Shift+clic** per rimuovere.
La tavolozza contiene sia blocchi sia modelli 3D: si piazzano e si tolgono allo stesso modo.
Da console è esposto `window.gvx` per frugare nello stato.

## Prossimi passi

- Personaggio a terra con gravità verso il centro (camera alla Galaxy — è la parte difficile, va fatta bene)
- Chunk `16×16` in spazio-pianeta, uguali su ogni taglia, per non rifare tutto il buffer a ogni blocco
- Texture atlas al posto dei colori piatti
- Impronta reale dei prop: oggi ne occupano una cella sola, quindi si possono sovrapporre
