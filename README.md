# GalaxyVoxel

Proof of concept: **costruire con voxel sulla superficie di un pianeta sferico**, alla Super Mario Galaxy.

▶ **[dakrigh.github.io/GalaxyVoxel](https://dakrigh.github.io/GalaxyVoxel/)**

Nessuna compilazione, nessuna dipendenza da installare: è HTML + moduli ES, three.js arriva da CDN via import map.

---

## La domanda a cui risponde

Su una sfera non puoi avere insieme (a) una griglia regolare, (b) celle tutte uguali e (c) colonne che salgono
senza cambiare dimensione. Sono due distorsioni **indipendenti**, e vanno risolte separatamente.

### 1. Distorsione orizzontale → il vincolo, e quanto ci si può avvicinare

**Prima il vincolo, perché decide tutto.** Su una sfera, per una griglia di soli quadrilateri vale
sempre `Σ (4 − grado(vertice)) = 8` (è Eulero). Se tutti i vertici avessero grado ≥ 4 la somma
sarebbe ≤ 0: quindi da qualche parte **devono** esserci vertici di grado 3, dove tre celle si
dividono 360° e ognuna ne prende **120°**. Non è un difetto della proiezione, è topologia — e il
cubo, con i suoi otto spigoli, è la configurazione con il **numero minimo** di questi punti.

Quindi la topologia era già ottima. Sbagliata era la **proiezione**: la gnomonica sparge quei 120°
su due terzi della superficie invece di tenerli attaccati agli otto punti.

E qui c'è la trappola in cui sono cascato due volte: **una deformazione applicata separatamente a
`u` e a `v` non può raddrizzare niente.** Allunga i due tangenti ma non ne cambia la direzione,
quindi l'angolo resta identico a quello della gnomonica. `tan`, `sinh`, qualunque altra: cambiano
solo il rapporto fra i lati. Per raddrizzare gli angoli serve una mappa **2-D vera**, dove `X`
dipende da *entrambe* le coordinate.

`tools/ottimizza-mappa.mjs` la cerca dentro la famiglia

```
X(u,v) = u · [1 + (1−u²)·Q(u², v²)]        Y(u,v) = X(v,u)
```

Il fattore `(1−u²)` garantisce `X(±1,v) = ±1`, cioè il bordo della faccia resta sul bordo del cubo
e le facce continuano a combaciare cella per cella. `Q` è un polinomio di grado 3 in `(u²,v²)`, dieci
coefficienti, trovati con Nelder-Mead minimizzando la **dilatazione quasi-conforme** — il rapporto
fra i semiassi dell'ellisse in cui la mappa trasforma un cerchietto — pesata sull'area vera sulla
sfera, e **a parità di variazione di dimensione**.

| mappatura | disquadratura | dilat. max | scala min/max | superficie **non quadra** |
|---|---|---|---|---|
| tangente | 0.228 | 1.71 | 0.85 | **86%** |
| sinh | 0.182 | 1.72 | 0.62 | **69%** |
| **conforme** (in uso) | 0.058 | 1.64 | 0.62 | **10%** |
| conforme spinta | 0.026 | 1.59 | 0.45 | **3%** |

La **conforme costa zero**: stessa variazione di dimensione di sinh (0.62), e la superficie non
quadra scende da 69% a 10%. La *spinta* lascia rimpicciolire di più le celle vicino agli spigoli e
arriva al 3% — è la direzione del conforme puro, che porta la disquadratura a zero ma fa collassare
del tutto le celle agli spigoli (lì la derivata va come `|z|^(1/3)`).

`1.732` è il **minimo teorico** della dilatazione massima: è il rombo a 120° del vertice di grado 3.
Nessuna mappatura potrà mai scendere sotto — l'unica cosa su cui si lavora è quanto in fretta la
distorsione svanisce allontanandosi da quegli otto punti.

**Il prezzo, detto per intero.** La conforme ha un gradiente di dimensione più ripido: fra due celle
adiacenti la dimensione cambia fino al 5-6%, contro l'1-2,5% di sinh. È una rampa continua, non un
gradino, e si legge come prospettiva; un rombo invece si legge come un errore. `planet.test.mjs`
verifica questo patto — ogni mappatura dichiara in `limiti` quanto può rimpicciolire una cella e
quanto può cambiare da una all'altra.

La voce **Vista → Distorsione** colora il pianeta per rettangolarità o per sbieco: con la conforme
il 98% della superficie visibile è verde, con sinh il 74%.

### 1b. E però: sullo schermo non cambia quasi niente

Questa è la misura che avrei dovuto fare per prima, e non l'ho fatta per tre versioni di seguito.
Tutti i numeri qui sopra descrivono la cella **sulla sfera**. Quello che arriva all'occhio è la
cella **proiettata sullo schermo**, e sono due cose diverse:

| mappatura | sbieco sulla sfera | sbieco **sullo schermo** (pesato sull'area in pixel) |
|---|---|---|
| tangente | 8.1° | **25.8°** |
| sinh | 8.2° | **25.7°** |
| conforme | **0.9°** | **25.7°** |

Nove volte meglio sulla sfera, **zero sullo schermo**. Il termine che domina è la **prospettiva**:
un quadrato perfetto inclinato di 60° rispetto alla camera si proietta comunque in un
parallelogramma, e su una sfera vista da fuori la superficie si inclina progressivamente fino a
90° al bordo del disco. Nella vista orbitale solo il 32% della superficie visibile è inquadrata
quasi di faccia; il resto la si guarda di striscio.

Non è un problema della sfera né della griglia: è la stessa cosa che succede in un mondo piatto
alla Minecraft guardato dall'alto. Anzi, **avvicinare la camera peggiora**: da un'inquadratura alla
Galaxy, appena sopra il suolo, lo sbieco a schermo sale a 32–44°, perché si guarda il terreno di
striscio fino all'orizzonte.

**Vista → Prospettiva** colora la superficie per quanto la si guarda di striscio. Confrontare quella
vista con le zone che sembrano storte è il modo per capire, in cinque secondi, se quello che si sta
guardando è geometria o prospettiva.

### 1c. Quello che resta davvero visibile: otto mulinelli

Le medie dicevano «10% di superficie non quadra» e sembrava poco. **Guardare il render invece che i
numeri** ha mostrato dov'è quel 10%: tutto concentrato sugli **otto spigoli del cubo**, dove tre
celle si incontrano e la griglia fa un **mulinello**. Attivando «Segna gli 8 spigoli» i marcatori
cadono esattamente sui punti che danno fastidio.

L'occhio non media: si aggancia alla **discontinuità di direzione** della griglia, non alla forma
media della cella. Una media bassa sparsa ovunque è invisibile; la stessa quantità concentrata in
otto stelle è la prima cosa che si nota. Per questo tre giri di ottimizzazione della mappatura non
hanno cambiato l'impressione.

E quei mulinelli **non si tolgono**: sono i vertici di grado 3 che Eulero impone. Le uniche strade
sono restringerne l'estensione (fatto: dal 69% al 10%), **nasconderli** sotto del contenuto — un
oceano, una calotta, un vulcano sugli otto punti — oppure abbandonare i quadrilateri per una
griglia esagonale, che ha 12 difetti a pentagono molto più miti, al prezzo che i voxel smettono di
essere cubi.

Morale, e vale oltre questo progetto: **misurare nello spazio in cui si guarda, e guardare il
render**. Ho passato tre versioni a ottimizzare medie su una superficie curva senza mai aprire
un'immagine. La media era la statistica sbagliata e lo spazio era quello sbagliato.

### 1d. La domanda vera: si può avere un pianeta di cubi PERFETTI?

Sì. E il vincolo di Eulero non lo vieta — vieta un'altra cosa. Nel repo ci sono ora **due mondi**,
selezionabili dal pannello, perché la risposta onesta è un **trilemma**: di queste tre proprietà se
ne possono avere due, mai tre.

1. **cubi perfetti** — angoli retti, lati uguali, stessa dimensione ovunque
2. **griglia allineata alla gravità** — il "su" dei blocchi coincide col "su" del pianeta
3. **forma sferica**

| | 1 | 2 | 3 | cosa si paga (misurato) |
|---|---|---|---|---|
| **Cubed sphere** (`src/planet.js`) | ✗ | ✓ | ✓ | otto mulinelli a 120° agli spigoli del cubo; 0.9° di sbieco medio |
| **Reticolo cartesiano** (`src/cartesiano.js`) | ✓ | ✗ | ✓ | griglia contro gravità: **31.9° medio, 54.7° max**. Tutta la superficie è una scalinata, e una torre "dritta" viene una scala se non nei sei punti dove un asse buca la sfera |
| **Griglia ad anelli** (non implementata) | ✓ | ✓ | ✓ | rinuncia all'adiacenza regolare: **il 90% delle fasce ha giunzioni a T**, quindi i muri fanno scalino di continuo, e i due poli degenerano |
| **Pianeta cubo** a 6 facce piatte | ✓ | ✓ | ✗ | non è una sfera: sei mondi piatti con la gravità che scatta ai dodici spigoli |

Il vincolo di Eulero (`Σ(4−grado) = 8`) colpisce solo la prima riga, cioè le griglie di quadrilateri
**conformi e disposte sulla sfera**. Le altre tre lo aggirano cambiando ipotesi — e ognuna paga
altrove. Non c'è una riga senza croci: è una scelta di progetto, non un problema da risolvere.

Il reticolo cartesiano è quello con **distorsione esattamente zero**, non "quasi": è lo stesso
reticolo di Minecraft, e la sfera è soltanto la forma ritagliata dentro. Vale la pena guardarlo
prima di decidere, perché il suo costo — la scalinata — si vede all'istante e non si legge nei
numeri.

### 1e. Il mondo a gusci: la griglia raddoppia con il raggio

La risposta alla domanda «possibile che non ci sia un modo?» — ed è il **tipo di mondo predefinito**
dalla v9. L'idea: gli strati guadagnano celle man mano che salendo c'è spazio, e l'irregolarità
sta verso il centro, dove si nasconde.

**Perché il raddoppio e non una cella alla volta.** Su un guscio chiuso di quadrilateri, inserire
celle gradualmente obbliga a creare coppie di vertici a valenza 3 e 5 a ogni terminazione di fila
(sono dislocazioni, l'analogo delle coppie 5-7 nei cristalli; documentato nei template di
raffinamento conforme alla Schneiders). Cioè: mulinelli sparsi ovunque. Il raddoppio 1→4 quando il
raggio raddoppia, invece, crea solo vertici a valenza 4: **zero difetti nuovi**. In verticale la
giunzione è un intero guscio sferico a raggio prestabilito (`R₀·2^m`): fitte vicino al centro,
sempre più rade verso l'esterno — la distorsione sta verso il centro e si attenua.

Misurato dai test (`node test/gusci.test.mjs`):

| | mondo a N fisso | **mondo a gusci** |
|---|---|---|
| larghezza cella con la quota | cresce **senza limite** (+2,5%/strato) | **0.60 – 1.99, per sempre** |
| torre alta 110 strati | ×3.8 e continua | limitata; **al raddoppio ×1.013** |
| dove sta l'irregolarità | sulla superficie (svasatura) | su gusci interi, quasi tutti **sottoterra** |

Sulle torri vale una distinzione onesta, misurata dai test:

- il **muro a filo** (sopra il raddoppio si posano i 2×2 figli per corso) è **continuo** alle
  giunzioni — ×1.01, nessuno scalino, i figli ricoprono la madre **al bit** — ma svasa come `r`,
  perché è un settore angolare: geometria, non un difetto;
- la **torre da giocatore** (un blocco per strato) resta **limitata per sempre**: larghezza fra
  ~1 e ~2 attraverso qualunque numero di raddoppi, con un restringimento a metà a ogni
  giunzione — una pagoda.

La crosta generata sta per costruzione dentro UNA banda, quindi il terreno non attraversa mai
una giunzione. Il tetto di costruzione è **due raddoppi sopra il suolo** (a taglia media: 268
strati), e si scava fino al centro. Il preset **«Al raddoppio»** mette la superficie 3 strati
sotto la giunzione, apposta per vederla lavorare.

### La tenuta stagna, verificata e non promessa

`test/tenuta.test.mjs` ricalcola l'esposizione delle facce **da zero, con un'implementazione di
riferimento indipendente dal mesher**, e confronta faccia per faccia: una faccia mancante è un
buco nel muro, una in più è sovradisegno. Scenari: mondi vergini di tre taglie, muro che
attraversa un bordo di faccia, muro a filo attraverso il raddoppio, pagoda su **due** raddoppi,
casa cava a cavallo di un angolo del cubo, scavo fino al nucleo, tempesta di 600 operazioni
casuali. Risultato: **zero mancanti, zero in più, ovunque**.

Il torchio ha già ripagato: rimuovere un blocco di roccia *materializzata* lo toglieva dalla mesh
ma la cella restava implicitamente solida — un **muro fantasma** (invisibile ma solido), il caso
peggiore per chi costruisce. Trovato ragionando sull'invariante, fissato, e ora coperto da una
regressione dedicata.

Nota per i test in locale: servono i moduli di three per Node —
`mkdir -p node_modules/three && curl -sL https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js -o node_modules/three/three.module.js`
(più `examples/jsm/utils/BufferGeometryUtils.js` e un `package.json` minimo; vedi la cartella).

Implementazione: `src/gusci.js` (bande, indirizzo `(face,i,j,t)` col guscio assoluto `t`,
madre/figlie), `aN` come attributo d'istanza nello shader (livelli diversi in un solo draw call),
esposizione attraverso i raddoppi nel mesher (faccia coperta solo se **tutte e 4** le figlie sono
piene), puntamento con bisezione sul punto d'ingresso (identico a cavallo dei raddoppi).

**Prior art, trovato cercando davvero** (nessuno di questi era noto quando l'abbiamo progettato —
convergenza indipendente):

- **[Blocky Planet](https://www.bowerbyte.com/posts/blocky-planet/)** (Bowerbyte, ago 2025):
  identico — quad sphere in 6 settori, gusci che quadruplicano 2×2, «il fattore 2 è il minimo
  intero che tiene i bordi allineati». Conferma anche i costi: i vicini 1↔4 sono «la parte più
  difficile», e agli 8 angoli le strutture «si avvolgono su sé stesse».
- **[Voxel Planet di Jordan Peck](https://jordanpeck.me/2016/09/voxel-planet-engine-c/)** (l'autore
  di FastNoise, 2015): blocchi che si dividono in 4 quando supererebbero i 2 m di lato.
- **Scienza**: è lo schema dei codici seri — [Rhea](https://academic.oup.com/gji/article/192/3/889/645573)
  (convezione del mantello: cubed sphere + octree con spaziatura radiale esponenziale),
  [p4est](https://p4est.org/) (bilanciamento 2:1), Prometheus-Vertex (supernove: «the angular
  coordinates can be refined in concentric shells, compensating for the diverging structure of the
  spherical grid»).
- **[Dyson Sphere Program](https://dsp-wiki.com/Game_Mechanics)**: la versione 1-D (fasce di
  latitudine, salti calibrati per larghezza costante). I suoi problemi ai «tropici» — blueprint
  inutilizzabili a latitudini diverse, nastri che saltano — sono quello che i gusci evitano
  mettendo le giunzioni sottoterra invece che in superficie.
- **Il vincolo degli 8 mulinelli è un teorema**: per una quad mesh chiusa Σ indici = −4χ
  ([Fogg et al., eq. 17](https://www.sciencedirect.com/science/article/pii/S0010448517301446)); sulla
  sfera χ=2 → **8 vertici a valenza 3, minimo assoluto**. Sul **toro** χ=0 → **griglia perfetta,
  zero difetti** — ed Eco (2018) usa davvero mondi-toro in produzione.
- **La gravità di Super Mario Galaxy** (dal [codice decompilato](https://github.com/SMGCommunity/Petari/blob/master/src/Game/Gravity/PlanetGravityManager.cpp)):
  non è mai derivata dalla mesh — è un campo di **15 tipi di volumi analitici** (punto, piano, cubo,
  cono, disco, toro, filo…) con priorità; a pari priorità i vettori si sommano e si normalizza.
  È il progetto di riferimento per «gravità bizzarre e custom»: campo separato dalla griglia.

### 1g. Il laboratorio delle griglie — «provare tutto il provabile» (v12)

Dopo i laghi (che sono un cerotto: coprono gli otto vertici, ma con la griglia scoperta il mulinello
c'è ancora) la domanda è tornata dura: **esiste una griglia senza quei mulinelli?** Invece di
rispondere a parole, **[lab.html](https://dakrigh.github.io/GalaxyVoxel/lab.html)** costruisce
tutte le famiglie sulla stessa sfera e le misura con lo stesso metro — la *disquadratura* di ogni
cella (quanto è lontana da un quadrato: angoli e rapporto fra i lati), pesata sull'area:

| famiglia | cubi veri | disq. media | superficie storta (>0.1) | grave (>0.3) | picco |
|---|---|---|---|---|---|
| Cubed sphere · tangente | sì | 0.301 | 76% | 42% | 1.00 |
| **Cubed sphere · conforme** (in uso) | sì | **0.071** | **15%** | **3%** | 1.00 |
| Rombododecaedro (12 rombi) | sì | 0.456 | 99% | 82% | 1.00 |
| Anelli di latitudine (DSP) | sì | 0.161 | 52% | 12% | 1.00 |
| **Esagoni** (Goldberg) | **no** | 0.096 | 32% | 0% | **0.28** |
| Ottaedro quad-izzato | sì | 0.225 | 56% | 29% | 1.00 |
| Cubo «smussato» (spargi-difetto) | sì | 0.299 | 38% | 33% | 1.00 |

Tre cose che i numeri dicono senza appello:

1. **Spargere i difetti peggiora.** Rombododecaedro, ottaedro, cubo smussato: ogni tentativo di
   distribuire i 120° su più punti o su un disco *aumenta* la superficie storta. Il cubed sphere
   conforme è la disposizione con la zona disturbata **più piccola** che si possa avere a
   quadrilateri — e resta comunque un picco di 1.00 in otto punti, perché Eulero non si scavalca.
2. **Gli esagoni cambiano categoria**: il picco scende a 0.28 (un pentagono fra esagoni è un
   difetto mite, non un mulinello) e la superficie grave è 0%. Il prezzo: i blocchi non sono
   più cubi ma prismi esagonali.
3. **La mesh dinamica** (nel sandbox: «Tipo di mondo → Mesh dinamica») esce dal problema per
   costruzione: il terreno è un campo di densità e la superficie è la sua isosuperficie
   (marching cubes) — non c'è griglia visibile, quindi la distorsione visibile è **zero**. Si
   scava e si costruisce col pennello (Shift+rotella per la misura), la sfera è una sfera. I
   mobili si posano su una griglia *logica* che può essere il cubed sphere conforme: senza bordi
   da mostrare, il suo residuo non si vede. È lo schema di Astroneer e Space Engineers. Il
   prezzo: non ci sono più i cubi come materia.

Il laboratorio esiste perché **si possa verificare, non credere**: ogni scheda si ruota, si alza
la risoluzione, si accendono i fili e i marcatori dei vertici speciali. Il «cubo smussato» è
lasciato lì apposta come esperimento fallito onesto — mostra a occhio che spargere non funziona.

### 1f. Oltre Blocky Planet: pianeta pieno, cuore, laghi sui vertici (v10)

Blocky Planet ha tre debolezze documentate nel suo stesso devlog, e la v10 le affronta tutte:

| Blocky Planet | GalaxyVoxel v10 |
|---|---|
| **nucleo cavo** (i gusci interni, più piccoli di un chunk, restano vuoti) | **pianeta pieno e scavabile fino al centro**: il mantello è *roccia implicita* — solida senza essere generata, materializzata in voxel veri solo quando uno scavo la espone (memoria zero, scavo O(1)). Sotto `r = R₀` i gusci degenererebbero: lì il mondo passa a un piccolo **reticolo cartesiano** cucito a una profondità dove la cucitura non si vede. Al centro esatto: **il cuore del pianeta**, circondato dal mantello di magma |
| **agli 8 angoli le strutture «si avvolgono su sé stesse»** | **gli 8 vertici sono laghi**: il generatore abbassa il terreno sotto il livello del mare esattamente sulle diagonali `(±1,±1,±1)/√3` e l'acqua copre il mulinello. Il difetto topologico resta (Eulero), ma non c'è più una griglia da guardare, né un posto dove costruirci sopra per sbaglio |
| griglia **pre-distorta equal-area** | mappatura **quasi-conforme ottimizzata**: celle quadrate (sbieco medio 0.9°), non solo di pari area |
| chunk 16³ | mesh **per faccia del cubo** + mesh del nucleo: un ritocco ricostruisce ~1/6 del pianeta (i chunk veri restano il passo successivo) |

Il test `gusci.test.mjs` scava una galleria dalla superficie al centro e verifica l'invariante che
non perdona: **ogni cella scavata è circondata solo da celle esplicite, scavate o genuinamente
vuote — mai da roccia implicita non materializzata** (che il mesher non disegnerebbe: un buco nel
mondo). E verifica che tutti e 8 i vertici siano coperti d'acqua.

### 2. Distorsione radiale → accettata e legata alla taglia (mondo a N fisso)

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

Non si scala mai il voxel: si cambia `N`, e il raggio si ricava — con la mappatura conforme
`R ≈ 0.626·N`, tarato in modo che **nessun** voxel superi l'unità (per una mappa 2-D il massimo
della scala non cade più al centro della faccia, quindi si misura invece di assumerlo). Un albero
modellato alto 4 unità è alto 4 blocchi ovunque, e la direzione radiale non è distorta affatto: gli
strati sono spessi esattamente 1 su tutto il pianeta.

| Classe | N | R | celle/guscio | svasatura per blocco |
|---|---|---|---|---|
| Luna | 16 | 10.0 | 1.536 | 10.0% |
| Piccolo | 32 | 20.0 | 6.144 | 5.0% |
| Medio | 48 | 30.0 | 13.824 | 3.3% |
| Grande | 64 | 40.1 | 24.576 | 2.5% |
| Enorme | 96 | 60.1 | 55.296 | 1.7% |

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
src/gusci.js       il mondo a gusci: bande, madre/figlie, terreno — il tipo predefinito
src/liscio.js      il mondo a mesh dinamica: campo di densità + marching cubes, pennello
src/griglie.js     tutte le famiglie di griglia con lo stesso contratto e lo stesso metro
src/lab.js         il laboratorio (lab.html): schede, mappa termica, verdetto
tools/singolarita.mjs   modello di cosa succede spargendo le singolarità
src/cartesiano.js  il pianeta a reticolo cartesiano: cubi perfetti, zero distorsione
src/props.js    i modelli 3D, generati a codice: cassa, albero, lampione, cespuglio, roccia, arco
src/main.js     scena, camera orbitale, puntamento, pannello
test/planet.test.mjs       bordi fra facce, inversa di Newton, patto di ogni mappatura
test/gusci.test.mjs        indirizzi fra livelli, madre/figlie, larghezza limitata, torre continua
test/distorsione.test.mjs  forma delle celle, misurata sulle mappature DAVVERO in uso
tools/ottimizza-mappa.mjs  cerca i coefficienti della mappatura conforme (Nelder-Mead)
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
- **Guardare il render, non solo i numeri.** Il difetto rimasto — otto mulinelli agli spigoli del
  cubo — era invisibile in ogni media che avevo calcolato, e ovvio nella prima immagine che ho
  aperto. L'occhio si aggancia alle discontinuità, e una media non le vede.
- **Misurare nello spazio in cui si guarda.** Per tre versioni ho misurato la cella sulla sfera e
  concluso ogni volta che il risultato sarebbe migliorato: sullo schermo non è cambiato niente,
  perché la prospettiva contribuisce 25° di sbieco contro i 0.9° della geometria. La griglia ora è
  quasi perfetta — ma era la parte piccola del problema percepito.
- **«Distorsione» non è una cosa sola**, e le prime due versioni hanno ottimizzato la colonna
  sbagliata: prima la dimensione (tangente), poi il rapporto fra i lati (sinh). Quella che si vede
  davvero è la **forma**, e la misura che la riassume è la dilatazione quasi-conforme. Nessuna
  mappatura separata sui due assi la può migliorare oltre un certo punto: serve una mappa 2-D.
- **Le mappature conformi non hanno inversa in forma chiusa.** Si invertono con Newton 2×2
  innescato dalla sinh, tre passi. Se non convergesse, il puntamento smetterebbe di corrispondere
  a quello che si vede *solo in certe zone* — motivo per cui `planet.test.mjs` prova il giro
  completo su tutta la faccia, angoli inclusi.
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
- Texture atlas al posto dei colori piatti — è la leva vera rimasta sull'aspetto: con i colori
  piatti l'occhio legge un reticolo e ne giudica le celle una per una, con una texture legge una
  superficie
- Impronta reale dei prop: oggi ne occupano una cella sola, quindi si possono sovrapporre
