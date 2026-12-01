# TuoTempo · Lavagna 1 — Le origini



## Link
- Tutte le lavagne (2005–2026): https://culetti.github.io/tuotempo-lavagna/
- Lavagna 1 · Le origini (2005–2007): https://culetti.github.io/tuotempo-lavagna/?lavagna=1
- Lavagna 2 · Le architetture artigianali (In casa · 2007–2011): https://culetti.github.io/tuotempo-lavagna/?lavagna=2
- Lavagna 3 · L’espansione e gli schiaffi (All’estero · 2009–2015): https://culetti.github.io/tuotempo-lavagna/?lavagna=3
- Lavagna 4 · Verso Docplanner (2016–2019): https://culetti.github.io/tuotempo-lavagna/?lavagna=4
- Lavagna 5 · La corsa (The race · 2019–2022): https://culetti.github.io/tuotempo-lavagna/?lavagna=5
- Lavagna 6 · Di nuovo in rotta (Back on course · 2022–2026): https://culetti.github.io/tuotempo-lavagna/?lavagna=6

Con `?lavagna=N` (oppure `#lavagnaN`, valido anche per il file `index.html` aperto in locale) la schermata iniziale mostra gli anni di quella lavagna, il player parte direttamente da lì e si ferma sulla sua chiusura (cerchio e anni), senza passare alla lavagna successiva né fare lo zoom finale su tutte. Senza parametro il player è quello completo. Si combina con `speed`, per esempio `?lavagna=3&speed=2`.

## Struttura a file per lavagna (dal 18/11/2026)
Il vecchio `scenes.json` unico è diviso per lavagna, così per correggere una lavagna si apre solo il suo file:

- `boards/common.json`: dati comuni (mano, dimensioni, finale legacy) e `boardOrder`, l'ordine delle lavagne.
- `boards/lavagnaN.json` (N = 1…6): la lavagna (titolo, anni, colore, regione, cerchio finale), le `sections` con cue EN/IT, tempi, audio, stop (`photo`) e note, le `labels` e gli `unknowns`. **Le correzioni di testo si fanno qui.**
- `boards/lavagnaN.art.json`: i disegni della lavagna (immagine, posizione, percorsi del pennarello). File grosso, di solito non si tocca.
- `build.py` legge i file nell'ordine di `boardOrder` (`tools/boardfiles.py`, `load_all`) e produce come prima un solo `index.html` autonomo.

Script per lavagna in `tools/`: `boardN_text.json` (testi EN/IT), `boardN_tts.py` (voce edge-tts dal file comune `tools/voice.py`: en-US-EmmaMultilingualNeural +0%, WordBoundary), `boardN_build.py` (disegni → percorsi, cue allineati alla voce, scrive `boards/lavagnaN*.json`; **riscrive da zero** i due file della lavagna, quindi le modifiche a mano vanno ripetute: per una prova `BOARDS_OUT=/tmp/x python3 tools/boardN_build.py`). Nella Lavagna 3, la maschera di Pulcinella sullo speaker della demo Sanitas (richiesta di Lele, 19/11/2026) nasce da `tools/l3_mask.py`: parte da `from-gen/l3-sanitas.orig.jpg` + `from-gen/pulcinella-mask.jpg` (cartella locale, non pubblicata), scrive `from-gen/l3-sanitas.jpg` e un percorso extra del pennarello (`from-gen/l3-sanitas.extra-path.json`) che `board3_build.py` inserisce, così la maschera sopravvive a ogni rigenerazione. La Lavagna 1 non ha uno script di generazione: si modifica direttamente `boards/lavagna1.json`. Se si ritocca un disegno della Lavagna 1 (`assets/*.png`, già puliti: inchiostro = grigio<180 o rosso), `python3 tools/l1_repath.py <chiave>` ricalcola il suo percorso del pennarello in `boards/lavagna1.art.json` con la stessa logica originale (`--check` confronta soltanto). Capelli di Lele più ricci e scombinati (27/11/2026) nelle scene 1.1, 1.3, 1.5, 2.7, 3.3, 4.1, 4.3, 4.4: originali in `tuotempo-materiali/backup/lele-riccio-2026-11-27/` (cartella locale, non pubblicata). `tools/split_scenes.py` è lo script una tantum che ha fatto la divisione.

Per aggiungere una lavagna: creare `boards/lavagnaN.json` e `.art.json` e aggiungere l'id a `boardOrder`. Alla fine dell'ultima lavagna il player fa uno zoom indietro su tutte le lavagne e resta fermo.

## Aprire e presentare
Aprire **index.html** in Chrome, Edge o Safari. È un file autonomo: include scene, immagini, mano e font; non servono rete, installazioni, server o accesso a Drive. Formato di disegno 1920×1080, rapporto 16:9 con bande esterne quando necessario.

- **SPAZIO / clic sulla lavagna**: il primo avvia. Durante la riproduzione mettono in **pausa** tutto (voce, mano e tratti, timer, camera, spezzone video) e il successivo riprende esattamente da lì; in pausa compare un piccolo ❚❚ semitrasparente in alto a destra e i comandi restano visibili. Sugli stop delle foto in attesa continuano come prima; se sullo stop sta girando lo spezzone (o la sua attesa di 1,5 s) lo mettono in pausa/riprendono, e a spezzone finito proseguono. Pulsante ❚❚ Pausa / ▶ Riprendi nella barra.
- In pausa: ← → R e la barra di avanzamento saltano e **riprendono** la riproduzione; + − (velocità) e I (lingua) funzionano e la pausa resta. Test: `node /workspace/test_pause.cjs`.
- Scritte e disegni non si tagliano: le note scritte nei disegni generati (`fit_note` in `tools/board2/3/4_build.py`) stanno sempre dentro l'immagine con discendenti e accenti; nel player i disegni si sovrappongono in 'multiply', così la carta bianca di un disegno non copre l'inchiostro del vicino. Solo un disegno appoggiato in gran parte sopra un altro (>20%, Valencia sulla mappa) tiene la carta opaca.
- **R**: ricomincia immediatamente anche durante una foto o un disegno.
- **I**: cambia EN/IT subito, senza ricominciare (la voce resta EN).
- **F** o pulsante: tutto schermo; ESC per uscire.
- **Comandi e barra**: compaiono appena si muove il mouse (o si tocca lo schermo) e spariscono con una dissolvenza dopo 2 secondi di mouse fermo, insieme al cursore; restano visibili finché il mouse è sopra la fascia comandi o si trascina la barra. Con i comandi visibili il sottotitolo sale un poco per non sovrapporsi.
- **C / `?auto=1`**: modalità continua. Le soste (foto, cartellino del nome, pause senza foto, fine di una lavagna, e la griglia dopo il carosello) avanzano da sole dopo **6 secondi**. Se c'è uno spezzone video, i 6 secondi partono a spezzone finito. Spazio o clic mettono in **pausa** e riprendono (anche durante l'attesa). Il link «Share this moment» include `?auto=1` quando la modalità è accesa, così si può condividere. Senza parametro e senza C il player resta quello di sempre: si ferma su ogni sosta e aspetta Spazio. Pulsante «Continuous» nella barra. Test: `test_continuous.cjs`.
- **H**: cambia modalità comandi, con un breve avviso in alto: automatici (col mouse) → sempre visibili → sempre nascosti (per la proiezione: il mouse non li fa ricomparire) → automatici. Il pulsante «Nascondi comandi» li nasconde fissi; si riportano con H.
- **→** (o pulsante **Avanti ▸▸**): salta alla fine della scena in corso (allo stop foto/pausa se c'è); su uno stop passa alla scena successiva.
- **←** (o pulsante **◂◂ Indietro**): torna all'inizio della scena; se si è entro i primi 2 secondi, alla scena precedente.
- **+** / **=** e **−** / **_** (o pulsante **Velocità**): 1× → 2× → 4×. Voce (playbackRate), disegno, mano e camera accelerano insieme; quando non si è a 1× compare l'indicatore in alto a destra.
- **Barra di avanzamento** (in cima alla fascia comandi): clic o trascinamento per saltare in qualsiasi punto dell'intervento (con `?lavagna=N` solo di quella lavagna). Segmenti nel colore di ogni lavagna, tacche bianche sugli stop foto, nome della scena al passaggio del mouse. Dopo un salto voce, sottotitoli e disegno si riallineano (le scene precedenti compaiono già complete). Si vede solo insieme ai comandi (H o mouse sulla fascia bassa): in proiezione con i comandi nascosti non c'è.
- Limiti: la barra misura il tempo della voce (movimenti di camera e finali non contano); lo stop "Il nome" riparte sempre dall'inizio.
- Gli stop non scadono mai da soli. Il finale resta visibile finché non si preme R.

I quattro spezzoni hanno foto/stop; tra 3 e 4 è incluso uno stop breve **Il nome, inventato insieme**, senza voce inventata. Lo stop del sito 2006 è dichiaratamente **immagine d'archivio da inserire**, non un falso screenshot. Le due ricostruzioni AI sono etichettate sempre.

Durata automatica della sola Lavagna 1 nella prima versione: circa **3 minuti e 15 secondi** (voce attuale di tutte e sei le lavagne: vedi sotto), più il tempo dei cinque stop scelto dai presentatori. Non viene imposta una durata alle parti a braccio; i 15 minuti sono il riferimento dell'intero intervento, non un conto alla rovescia di questa sola lavagna.

## Cosa manca prima della versione evento
1. **Voce narrante EN**: nessun TTS gratuito già funzionante presente sul box; non sono stati attivati servizi. I testi EN sono in `audio/narration-en.txt`.
2. **Screenshot autentico sito 2006**: da Donatello, sostituire il segnaposto.
3. **3 bis / il nome**: nel Doc mancano copione, alternative e dettagli quando/dove; noto solo che il nome fu inventato insieme. Non è stata inventata una storia.
4. Confronto finale con Lele della ricostruzione del dentista e prova sul browser/HDMI effettivo. Le somiglianze AI sono approssimative, non foto storiche.

La mano reale da Pakutaso è stata integrata con chroma key, non è più quella da fumetto. Il file fornito non mostra una mano particolarmente pelosa; non sono stati aggiunti peli artificiali. La punta è ancorata al tratto. Restano da approvare artisticamente questo aspetto e lo stile complessivo.

## Voce: "Gef" e rigenerazione (dal 19/11/2026)
Nei testi (voce EN e sottotitoli EN/IT) Gianfranco è **Gef**. Gli script TTS passano a edge-tts "Jeff" (pronuncia corretta) ma tengono "Gef" nei sottotitoli e nei tempi parola per parola (`spoken` nei file `audio/*.words.json`). Lavagna 1 non ha un generatore: `python3 tools/board1_tts.py football remote name` rigenera la voce delle sezioni indicate e ritempra i loro sottotitoli direttamente in `boards/lavagna1.json`. Lavagne 2–6: `python3 tools/boardN_tts.py <sezioni>` e poi `python3 tools/boardN_build.py`. Le Lavagne 5 e 6 (27/11/2026) usano il generatore comune `tools/boardlate.py` (colore, maschera dell'accento, note, cerchio finale); `board5_build.py`/`board6_build.py` contengono solo la configurazione. Nelle note delle sezioni, «ATTESA CLAUDE: dubbio N» segna le formulazioni prudenti in attesa di conferma (dubbi elencati nel Log del wiki, 27/11/2026). Disegni generati con AI (indicato negli `unknowns`); stop foto solo su reperti veri: mail Docplanner del 27/11/2018 ricomposta con mittente oscurato, card dei moduli della grafica Tuotempo 20 (dati nelle card inventati, dichiarato in didascalia).

Sottotitoli (dal 20/11/2026, richiesta di Gef): testo bianco in grassetto (peso 600), carattere sans di sistema, circa 38 px su schermo 1920×1080 (scala con lo schermo), su una fascia scura semitrasparente (nero al 65%) con angoli arrotondati, centrati in basso, al massimo 2 righe. Quando compaiono i comandi i sottotitoli salgono sopra la barra. Durante gli stop foto i sottotitoli non compaiono.

## Voce Emma ed etichette degli anni (dal 19/11/2026)
- **Voce**: tutta la narrazione è **en-US-EmmaMultilingualNeural, velocità +0%** (scelta di Lele sul campione 03), impostata in un solo punto, `tools/voice.py`, usato da `board1_tts.py` … `board6_tts.py`. Le correzioni di pronuncia valgono solo per il testo dato alla voce (`SPOKEN` in `tools/voice.py`); sottotitoli e tempi tengono il testo scritto: Gef → "Jeff", Ugo → "Oogo" (Emma diceva "Yugo"), Farini → "Fareeni" (Emma diceva "Fa-rai-ni"). Controllo fatto con una trascrizione automatica (faster-whisper) della voce generata.
- Durate voce (29/11/2026, dopo il feedback di Donatello): L1 3'07", L2 2'49", L3 2'09", L4 1'49", L5 1'46", L6 1'51", totale 13'30" (810 s; prima 12'09"). In modalità continua (C / `?auto=1`) si aggiungono il carosello (~35 s), lo spezzone video (~13 s oltre la sosta) e 39 soste da 6 s (foto, pause, nome, fine lavagna, griglia finale): circa 18'12", più i movimenti di camera e lo zoom finale già presenti in entrambe le modalità.
- **Etichette**: le lavagne possono avere un `tag` oltre agli anni. Lavagna 2 «In casa · 2007–2011», Lavagna 3 «All’estero · 2009–2015» (2 e 3 sono storie parallele). L'etichetta compare nella schermata iniziale di `?lavagna=N`, nel cerchio finale della lavagna e nella linea del tempo finale. Lavagna 5 «The race · 2019–2022» (arancio), Lavagna 6 «Back on course · 2022–2026» (magenta). La linea del tempo finale è in anni (2005 → 2026): le lavagne che si sovrappongono stanno su tracce parallele (Lavagna 3 sotto la 2).
- **Cartello** «intanto, all’estero…» (etichetta `small` in `tools/board3_build.py`): la mano lo scrive all'inizio della Lavagna 3, prima della voce (circa 2,8 s, non conteggiati nella barra); la voce non cambia.

## Didascalie delle foto e video dell'agenda 2007 (dal 20/11/2026)
- Le didascalie delle foto (titolo e riga sotto) sono **sempre in inglese**, qualunque sia la lingua dei sottotitoli (Lele). Le foto ricostruite restano dichiarate: «AI reconstruction · …» (agenda di carta, dentista).
- Stop «The calendar · Thursday, June 14, 2007» (Lavagna 2, primi clienti): il fotogramma resta fermo 1,5 s (`photo.videoDelay`), poi nella stessa cornice parte uno spezzone del video promozionale originale «tuOtempO Memo» (https://www.youtube.com/watch?v=thgtysRhaWU, 20/07/2007), **da 1:16,0 a 1:27,6** (11,6 s, con dissolvenza audio finale, con l'audio inglese: "Select the available time slot and create the appointment…"). Finito lo spezzone resta l'ultimo fotogramma e lo stop aspetta Spazio/clic; Spazio, R, ←, → lo fermano. File: `assets/memo2007-agenda-clip.mp4` (H.264 baseline 320×240 + AAC 96k, 86 KB, incorporato in index.html, quindi funziona offline e su GitHub Pages).
- Rifare lo spezzone (27/11: accorciato a 11,6 s, 1:16,0–1:27,6, e chiuso con una dissolvenza audio di 1,8 s): misura `ffmpeg -ss 76.0 -t 11.6 -i memo2007.mp4 -af loudnorm=I=-18.5:TP=-1.5:LRA=11:print_format=json -f null -`, poi `ffmpeg -ss 76.0 -t 11.6 -i memo2007.mp4 -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -profile:v baseline -level 3.0 -r 30 -af "loudnorm=I=-18.5:TP=-1.5:LRA=11:measured_I=…:measured_TP=…:measured_LRA=…:measured_thresh=…:offset=…:linear=true,aresample=44100,afade=t=in:st=0:d=0.15,afade=t=out:st=9.8:d=1.8" -c:a aac -b:a 96k -ac 2 -movflags +faststart assets/memo2007-agenda-clip.mp4` (`-ss` prima di `-i`, così i tempi delle dissolvenze partono da 0). Risultato: −18,6 LUFS integrati; il primo secondo ha livello pieno, poi da 9,8 s sfuma fino a zero a 11,6 s. Il vecchio file (13,6 s, taglio netto) è in `/workspace/tuotempo-materiali/backup/memo2007-agenda-clip-v2.mp4`.
- Spezzone solo nella sua sosta (27/11/2026): lo «sblocco» al primo clic/tasto (serve a Safari/Chrome per far partire poi l'audio da un timer) faceva davvero partire lo spezzone, muto, finché la promessa di `play()` non si risolveva, e lo smutava in quella callback: in alcuni browser si sentiva la voce del video promozionale appena partita la riproduzione. Ora lo sblocco è `play()`+`pause()` nello stesso istante, con l'elemento muto e a volume 0; lo spezzone viene smutato solo da `playPhotoVideo` dentro la sua sosta, e ogni altro `play` di quell'elemento viene fermato e silenziato subito. Test: `test_clip_silence.cjs` (avvio, R, ←/→, link Share).
- Audio dello spezzone: l'elemento video viene «sbloccato» al primo clic/tasto (play muto + pausa), così allo stop parte con l'audio anche se avviato da un timer; se il browser rifiuta comunque l'audio, lo spezzone parte muto e compare il pulsante «🔊 click for sound».
- Voce narrante, un solo elemento (29/11/2026, segnalazione «dalla 5.3 non si sente più la voce»): prima ogni sezione creava un nuovo `Audio()` e chiamava `play()` da un timer; se il browser rifiutava l'avvio (regole di autoplay, p. es. Safari o modalità continua senza clic recenti) l'errore veniva ignorato e la voce restava muta senza avvisi. Ora c'è un unico elemento `<audio id="voice">`, sbloccato al primo clic/tasto e riusato per tutte le sezioni (e per la voce introduttiva delle foto); se il browser rifiuta comunque l'audio compare in alto il pulsante rosso «🔊 Click for sound» (un clic fa ripartire la voce dal punto giusto). Test: `test_voice_all.cjs` — per ogni sezione di voce di tutte le lavagne: file caricato (niente 404), durata e livello non nulli (decodifica in pagina), e con la scena attiva voce in riproduzione, non muta e con volume > 0, saltando a ogni scena, in una corsa naturale e in modalità continua (`?auto=1`).
- Voce «bloccata all'inizio» della 1.1 in modalità continua a 4× (30/11/2026, test_voice_all falliva 3 volte su 5): `play()` si risolveva (anche con l'evento `playing`, readyState 4, paused=false) ma Chrome doveva ancora aprire lo stream di uscita audio dell'elemento, e a freddo servivano 0,8–1,5 s con `currentTime` fermo a 0 o 0,15; intanto disegno e sottotitoli partivano lo stesso (a 4× sono 3–6 s di racconto in anticipo sulla voce). Ora `playVoice` attende con `voiceRolling()` che il tempo della voce avanzi davvero (max ~3 s, con un secondo `play()` a 1,5 s se non parte) e solo allora la scena disegna; si interrompe subito su pausa, cambio scena o seek. Inoltre, mentre la voce si avvia, la fase è `hold` e non più `drawing` (prima restava `drawing` dalla scritta del titolo o dalla scena precedente: un run online di test_voice_all ha visto la 3.1 «drawing» con la voce ancora in pausa); anche lo stop del nome passa a `drawing` solo dopo l'avvio della voce.

## Ordine dei tratti (dal 18/11/2026, riveduto il 30/11/2026)
`build.py` passa ogni disegno per `tools/stroke_order.py`: la mano completa una figura (una persona, un divano, una finestra, una parola) prima di passare alla successiva. I picchi della densità d'inchiostro (Gaussiana) individuano le figure; i tratti vanno al picco più vicino, con un accorpamento verticale busto+gambe e il recupero di una testa finita accanto a una finestra. Le figure si disegnano da sinistra a destra e poi alla più vicina; dentro una figura i tratti si incatenano dal più vicino (le scritte, da sinistra a destra). Le fini (`breaks`) servono al player per chiudere ogni sottotitolo su una figura finita (tolleranza ±8%). I file `boards/*.art.json` conservano l'ordine grezzo dei generatori. Anteprime: `python3 tools/preview_stroke_order.py` → `/workspace/previews/ordine-tratti/`.

## Scritte a mano (segni small, 30/11/2026)
La scritta «meanwhile, abroad…» (e ogni `label.small`) non è più uno sweep da sinistra a destra: la mano segue i tratti delle lettere (scheletro del glifo, sollevamenti fra una lettera e l'altra). La rivelazione dell'inchiostro avviene lungo quel percorso; la punta sta sul tratto che si sta tracciando.

## Feedback di Donatello (29/11/2026)
Vocale di Donatello del 29/11 (gruppo «Tuotempo origins»; trascrizione in `tuotempo-materiali/feedback-don-2026-11-29.md`), anteprima approvata da Lele (`previews/feedback-don/anteprima.md`). Voce Emma rigenerata per remote, dentist, l2-troiano, l3-spagna, l3-abudhabi, l5-razzo, l5-vienna, l6-rotta, l6-voce; originali in `tuotempo-materiali/backup/feedback-don-2026-11-29/`.
- 1.3: non più «Ask Mabel» ma l'«effetto Mabel» (scetticismo: la receptionist sembrava insostituibile); scritta del disegno «The Mabel effect · USA».
- 1.4: «Bookino» tolto dai nomi che scorrono sul foglio.
- 1.5: il primo cliente usava promemoria, conferme e disdette, non la prenotazione online; il dentista dei viali e la diffidenza per estranei sul computer con i dati dei pazienti. Disegno: via il ragazzo alla porta, Lele al computer. Foto dello stop rigenerata (ricostruzione AI, etichettata) con due soli, Lele e Donatello, delusi.
- 2.2: niente API né collaborazione dei gestionali dentali; il sincro legge il database; la prima vera integrazione, anni dopo, è GIPO di Ianiri Informatica (poliambulatori).
- 3.1: la Spagna nasce da una richiesta di informazioni di Tarragona quasi persa, recuperata da Donatello a fine giornata; niente «2009» e niente «buio» in voce; tolta la luna dal disegno.
- 3.2: Abu Dhabi ha finanziato la crescita per anni (niente venture capital né banca); eccezione di Lele: Ercole si trasferisce là e trova l'amore. Disegno rigenerato con un cuoricino rosso; stop sulla copertina della proposta «ANH Integration / Centralization» del 9/9/2014 (dal Gmail di Lele; la data in italiano è stata tolta dall'immagine), al posto della mail «Last Notice».
- 5.3: Messico colorato sulla mappa e «tried its luck in Mexico too» in voce.
- 5.4: «Donatello and Cem» (Don 29/11 sera: era con Cem, il manager arrivato dalla Turchia; prima «Donatello and Gef», poi «the new manager»; Lele 30/11: Cem nominato come eccezione, come Ercole), niente Polonia né anno (in attesa di Don) e niente notte in aeroporto; tolti i due che dormono dal disegno.
- 6.1 / 6.3: «the new guide» → «the new CEO»; nella 6.3 i tre al tavolo sono detti esplicitamente.
- 6.1 / 6.3 (Lele 30/11): il nuovo CEO ha un nome — prima menzione «Miguel, the new CEO» (IT «Miguel, il nuovo CEO»), poi solo «Miguel» («Donatello, Gef and Miguel», «And Miguel: …»). Miguel è un’eccezione nominata, come Ercole e Cem.
- Carosello: accanto alla scheda il nome del modulo è scritto grande a pennarello, l'anno più piccolo sotto (prima l'anno era enorme e il nome si leggeva solo nella scheda).
- Pronuncia (solo per la voce, `tools/voice.py`): Ercole → "Airkolay", GIPO → "Jeepo", Ianiri → "Yaneeree", Cem → "Jem" (pronuncia turca), Giorgio → "Jorjo" (all'italiana, JOR-jo).

## Scena 2.5 «The first ship» — la nave scuola (30/11/2026)

- Nuova scena `l2-nave` subito dopo la 2.4 «The voice» (che resta con «and a master's thesis» come ponte); le scene successive della Lavagna 2 diventano 2.6–2.9 (numeri, tacche, link `#s=` e titoli si ricalcolano dall'ordine). Fonte: master §9 e Sync 30/11 [COWORK]; voce EN approvata da Lele alle 13:13, IT dalla stessa riga.
- Giorgio è nominato (terza eccezione dopo Ercole e Cem): il primo tesista, quello del Voice, rimasto dal 2009.
- Disegno (from-gen/l2-nave.jpg, generato): nave di carta «Tuotempo» che imbarca ragazzi con la tesi sottobraccio davanti alle Due Torri e al portico, li sbarca alle scrivanie, poi riparte con ragazzi col tocco da laureati (nappine e bandierina rosse). Gli ultimi tratti (la nave che riparte) sono disegnati per ultimi (`late` in `tools/board2_build.py`). Niente salvadanaio né gag sui soldi (regola di Lele), nessuno stop su materiale reale: solo disegno. Nessuno con gli occhiali.
- Lavagna 2 ora ha nove disegni: cinque in alto e quattro centrati sotto, larghezza 740 (prima 880, quattro per riga).

## Correggere scene e aggiungere voce
La fonte modificabile sono i file in **boards/** (vedi sopra), non l'HTML generato; qui sotto «scenes.json» indica quei file. `sections` contiene testi, sottotitoli EN/IT, durate, assegnazioni ai disegni, foto e audio. `art` contiene asset e percorsi del pennarello. Il player non legge JSON esterni all'apertura per evitare i blocchi `file://` dei browser.

Dopo una modifica:

```sh
cd tuotempo-lavagna1
python3 build.py
```

Per una voce locale: salvare, ad esempio, `audio/01-origins.mp3` e impostare `sections[0].audio` a quel percorso. La build integra anche l'audio nel file autonomo. Nessun caricamento esterno.
- Le durate dei sottotitoli vengono scalate alla durata dell'audio se disponibile.
- L'audio viene fermato durante gli spostamenti di camera e gli stop.
- Per allineamento puntuale aggiungere `start` e `end` (secondi nella traccia) a ogni cue. Controllare poi ogni spezzone con il file voce reale.
- Nessuna voce di browser viene avviata automaticamente.

Per il sito storico: impostare la foto della sezione `remote`: `src: "assets/sito-2006.jpg"`, `kind: "original"`, `disclosure: ""`. Poi build.

Per sostituire la mano: mettere un PNG trasparente in `assets/hand.png` e adattare `hand.tip` (coordinate pixel della punta), `hand.rotation` (radianti) e `hand.width`. Se si parte da green screen, il codice di scontorno originale è in `prepare_assets.py` (dipende da Pillow, NumPy e OpenCV).

**Non rilanciare prepare_assets.py per modificare i testi**: serve a ricostruire gli asset originali e riscrive il manifesto dal Doc salvato in questa sessione. Per normali correzioni bastano `boards/lavagnaN.json` + `build.py`.

## File e provenienza
- `poc-v2/`: sorgenti originali conservati.
- `from-mac/`: file già copiati dal parent col permesso di Lele; nessun ulteriore accesso al Mac.
- `assets/`: immagini originali/preparate, atlante dei disegni generati, ricostruzioni AI e font offline.
- `docs/storyboard-lavagna1.txt`: snapshot Lavagna 1 del Google Doc `1dA9Ja1mzXY14iAMeijzxuCZBTltaXgKtXV0viZfAXMs` letto tramite connettore.
- `docs/ganci-presentatori.md`: ganci dal Doc, mai sovrapposti alle foto in proiezione.
- `tests/`: prove manifest e DOM/Canvas. `tests/final-board.png` e `reveal-with-hand.png` sono render del Canvas, **non screenshot di un browser**.

Foto mano: Pakutaso, © susi-paku, file `GREEN_magic_TP_V.jpg` fornito. Font Patrick Hand / Caveat disponibili sul box, licenze OFL incluse in assets. Foto università originale incorporata nella POC; altre due foto sono ricostruzioni AI.

## Verifica tecnica eseguita
Test Python: manifesto, quattro sezioni + nome, corrispondenza integrale voce EN, asset, build offline, ritaglio del dente. Test Node: caricamento immagini, switch EN/IT, reset durante disegno e foto, pause indefinite, ordine dei cinque stop, disclaimer e zoom finale, nessun errore runtime nel DOM simulato.

Non è stata effettuata una prova in un browser reale né sul proiettore: il relativo strumento non era disponibile. Fullscreen, CSS dei polaroid e sincronizzazione con audio reale richiedono quindi una prova sul portatile prima dell'evento.

## Inglese, numeri di scena, link a un momento (20/11)
- Tutto il testo visibile del player è in inglese (comandi, stati, avvisi H, schermata iniziale, etichette delle scene, cartello «meanwhile, abroad…», etichette delle lavagne «At home · 2007–2011» / «Abroad · 2009–2015», note nei disegni Rome, Dublin, Barcelona, Lyon). Restano in italiano solo i sottotitoli IT (tasto I) e i nomi propri (Bologna · via Ugo Bassi, via San Felice, Alma Mater Studiorum). Le note nei disegni passano per `fit_note`.
- Barra: tacche e numeri di scena «lavagna.scena» (2.3 = Lavagna 2, terza scena); al passaggio del mouse «Scene 2.3 · titolo · mm:ss». Stato: «Scene 2.3 · 04:12».
- «🔗 Share this moment» copia `https://culetti.github.io/tuotempo-lavagna/#s=2.3&t=04:12` (toast «Link copied»; senza appunti mostra il link selezionabile). Un link con `#t=MM:SS` (o solo `#s=2.3`) apre la lavagna disegnata fino a quella scena e aspetta il clic: «Starts at Scene 2.3 · 04:12 — click to play». Il tempo è quello della barra (secondi di voce). Test: `node /workspace/test_link.cjs`.

## Carosello dei moduli (fine della scena 6.5, dal 27/11/2026)
Richiesta di Lele: alla fine della voce della 6.5, prima della sosta sulla griglia, le 19 schede «Tuotempo 20» di Nicolò (Drive «Grafiche moduli – sorgenti di Nicolò», cartella `schede/`) arrivano in primo piano una alla volta, in ordine cronologico, con l'anno scritto a pennarello accanto. Poi scorrono via verso sinistra per lasciare il posto alla scheda successiva. In basso c'è una piccola linea del tempo 2006–2026, con un punto per ogni modulo. L'ultima scheda è Claim Hub (2026): diventa la sua casella nella griglia completa, la griglia si allarga a tutto schermo e poi arriva la solita sosta foto sulla griglia (Spazio per il finale).
- Durata: circa 35 s a velocità 1× (1,6 s per scheda, Claim tenuta 2,4 s, zoom sulla griglia 2,6 s). Il carosello non conta nella barra (come tutte le soste): `Share this moment` durante il carosello dà il link alla fine della 6.5, che lo fa ripartire.
- Comandi: Spazio o clic per mettere in pausa e riprendere. → o «Continue» salta alla griglia. ← fa ripartire il carosello (nei primi 1,5 s riparte la scena). R, la barra e i link lo annullano.
- Niente musica e niente suoni.
- Dati: `tools/carousel.json` (schede, anni, posizione della casella Claim nella griglia), immagini in `assets/carousel/` (WebP ridotti dalle PNG 4×). Viene incluso nella sosta `photo.carousel` della 6.5 da `tools/board6_build.py`.
- Anni (27/11/2026): l'anno a pennarello ha un margine interno perché la `clip-path` della scrittura lavora sul riquadro dell'elemento e le cifre del font sporgono a destra (prima l'ultima cifra veniva tagliata). La posizione della scheda tiene conto della larghezza misurata dell'anno: una scheda larga si sposta a sinistra e, se serve, si riduce; così ogni anno resta tutto dentro con almeno il 5% di margine, sia a 1920×1080 sia a 1280×720.
- Anni: dal `readme.txt` e dalla timeline di Nicolò. Marketplace «2018–19» e Noa Notes 2024 non sono sulla timeline: vengono dal master («filo dei prodotti»). I dati dentro le schede sono inventati, e lo dice la nota sotto il titolo.
