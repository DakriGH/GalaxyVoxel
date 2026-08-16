# GalaxyVoxel

Proof of concept: **costruire con voxel sulla superficie di un pianeta sferico**, alla Super Mario Galaxy.

▶ **[dakrigh.github.io/GalaxyVoxel](https://dakrigh.github.io/GalaxyVoxel/)**

Nessuna compilazione, nessuna dipendenza da installare: è HTML + moduli ES, three.js arriva da CDN via import map.

---

## La domanda a cui risponde

Su una sfera non puoi avere insieme (a) una griglia regolare, (b) celle tutte uguali e (c) colonne che salgono
senza cambiare dimensione. Sono due distorsioni **indipendenti**, e vanno risolte separatamente.

### 1. Distorsione orizzontale → cubed sphere con tangent warp

Sei facce di un cubo suddivise `N×N` e proiettate sulla sfera. Topologia regolare ovunque, nessun polo
degenere. Il *tangent warp* (`u' = tan(u·π/4)`) porta il rapporto di area fra la cella più grande e la
più piccola da **5.2:1 a 1.41:1**.

Non è zero, ed è onesto dirlo: il lato del voxel vale **1.000 al centro di ogni faccia e cala a ~0.72**
a metà dei bordi. Quello che rende la cosa invisibile non è il valore assoluto ma il **gradiente**: fra
due celle adiacenti la differenza è `≈ 1.1/N`, cioè sotto l'1% su un pianeta grande. L'occhio vede i
salti, non le derive lente.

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

Non si scala mai il voxel: si cambia `N`, e il raggio si ricava, `R = 2N/π`. Un albero modellato alto 4
unità è alto 4 blocchi ovunque.

| Classe | N | R | celle/guscio | distorsione per blocco |
|---|---|---|---|---|
| Luna | 16 | 10.2 | 1.536 | 9.8% |
| Piccolo | 32 | 20.4 | 6.144 | 4.9% |
| Medio | 48 | 30.6 | 13.824 | 3.3% |
| Grande | 64 | 40.7 | 24.576 | 2.5% |
| Enorme | 96 | 61.1 | 55.296 | 1.6% |

Sotto `R ≈ 30` si è in territorio dichiaratamente stilizzato: la differenza fra un blocco e quello sopra
si nota. Ottimo per le lune-gadget, non per l'hub principale.

**I tre trattamenti degli asset**, tutti sopra la stessa funzione di deformazione:

1. **Voxel** — nessun modello: attributi d'istanza `(face,i,j,k)` e il vertex shader costruisce il frustum.
2. **Prop piccoli** (impronta ≤ `R/8`) — modelli rigidi, `up = normale`, affondati un poco nel terreno.
3. **Prop grandi** — autorati piatti e piegati dallo stesso shader, normali comprese.

Il personaggio **non si piega mai**: rigido, orientato dalla normale. È quello che fa Galaxy.

---

## Com'è fatto

```
src/planet.js   la matematica del cubed sphere — l'unica fonte di verità sulla forma del mondo
src/shader.js   la sua gemella GLSL: la funzione di deformazione condivisa da tutto
src/world.js    memoria dei voxel (Map con chiave impacchettata) e generazione del terreno
src/mesher.js   dai voxel ai buffer d'istanza, con culling delle celle non esposte
src/main.js     scena, camera orbitale, puntamento, pannello
test/           verifiche della matematica —  node test/planet.test.mjs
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
- **Attenzione alla mano.** La terna (tangente, radiale, bitangente) è destrorsa come (u, su, v), mentre
  il cubo unitario vuole `x × y = z`: mappare `z` su `+bitangente` rende la trasformazione mancina, il
  winding si inverte e il backface culling mostra l'**interno** del pianeta. Il segno meno su `z` deve
  comparire identico su posizione e normale.

**Niente greedy meshing**: unire due voxel adiacenti darebbe una superficie curva, non un quad, e andrebbe
risuddivisa comunque. Con l'instancing si è già a un draw call per pianeta.

## Prestazioni (RTX 4060, 1280×720)

| | N=48 | N=96 |
|---|---|---|
| generazione mondo | 25 ms | 65 ms |
| istanze disegnate | 14.034 | 57.045 |
| frame | 0,5 ms | 4,4 ms |
| ricostruzione dopo un blocco | 17 ms | ~70 ms |

La ricostruzione rifà l'intero buffer a ogni modifica: va benissimo per un PoC, e sarà la prima cosa da
sostituire con dei chunk `16×16` in spazio-pianeta quando i pianeti cresceranno.

## Comandi

Trascina per orbitare · rotella per lo zoom · clic per piazzare · **Shift+clic** per rimuovere.
Da console è esposto `window.gvx` per frugare nello stato.

## Prossimi passi

- Personaggio a terra con gravità verso il centro (camera alla Galaxy — è la parte difficile, va fatta bene)
- Chunk `16×16` in spazio-pianeta, uguali su ogni taglia, per non rifare tutto il buffer
- Prop e vegetazione sopra la stessa `gvxDir`
- Texture atlas al posto dei colori piatti
