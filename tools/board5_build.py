"""Lavagna 5 · The race (2019-2022): see tools/boardlate.py. Text in tools/board5_text.json, voice tools/board5_tts.py.
Story source: Donatello's notes 2019-2022 (Gemini notes of a Meet, 27/11/2026) + master §7; proposal docs/proposta-nuove-sequenze.md."""
import sys;from pathlib import Path;sys.path.insert(0,str(Path(__file__).resolve().parent))
from boardlate import build
CARD='Module card from the Tuotempo 20 graphics (marketing, 2026); the data inside the card is invented'
build({'n':5,'x0':17720,'title':'La corsa','tag':'The race','years':'2019–2022','color':'#e06a16',
 'accent':lambda r,g,b:(r>g+50)&(g>b+30)&(r>150),
 'scenes':[('l5-manager','A manager from Turkey'),('l5-trasloco','Leaving via Ugo Bassi'),('l5-razzo','Hypergrowth'),('l5-vienna','The last flight from Vienna'),('l5-pandemia','The world stops')],
 'photos':{
  'l5-manager':{'src':'assets/l5-mail-preliminary.png','caption':'“Let’s make sure TuoTempo accelerates” · Docplanner email · November 27, 2018','kind':'doc','disclosure':'Original text of an email in the “Preliminary agreement” thread, re-typeset; sender hidden'},
  'l5-pandemia':{'src':'assets/l5-card-video.jpg','caption':'Video consultation · module card','kind':'small','disclosure':CARD},
 },
 'circle':(1150,330,150,130),
 'sectnotes':{
  'l5-manager':'Don (note Gemini 27/11) e master §7 momenti 21–22; risposte Claude 27/11 e decisioni Lele 28/11. Il manager è C. (in voce «a manager from Turkey», nessun nome). Voce aggiornata: «In January 2019» (ingresso in ufficio a fine gennaio) e «In the spring of 2019, the deal was done» (preaccordo gennaio, due diligence e pagamento aprile; JOIN 13 MAY è l’ingresso operativo). Stop: risposta del 27/11/2018 nel thread «Preliminary agreement» (Gmail di Lele, sola lettura), testo originale ricomposto, mittente coperto, nessuna cifra.',
  'l5-trasloco':'Don (note Gemini 27/11, 00:14:21) e Lele 28/11: via Ugo Bassi non basta più, a settembre 2019 trasloco in via Garibaldi 1 (civico [CERTO]; video Google Foto «nuovo ufficio» del 02/09/2019). Voce: «In September 2019… via Garibaldi 1». «un integratore in più? perché non tre o cinque»; regola: nessun collo di bottiglia. Resta aperta la foto dei nuovi uffici: nessuno stop finché non c’è un reperto sicuro.',
  'l5-razzo':'Don (00:02:54–00:05:48): l’hyperscaling 2019–2021, filiali in America Latina (Brasile, Cile), leadership in Italia e Spagna, la «navicella» non pronta. Chi guida: Donatello con C. (Lele 27/11); C. resta «a manager from Turkey». Voce: «The team multiplied» (Claude / Lele: niente cifre; a braccio Don «quasi 200», M. «da 20 a 100»). Niente fatturato in voce.',
  'l5-vienna':'Don (00:09:50): di ritorno dalla Polonia, scalo a Vienna, presi dalla strategia perdono l’ultimo volo e dormono in aeroporto. In voce «two of them», nessun nome e nessun anno (Claude: da chiedere a Don; nella Gmail personale di Lele 2019–2022 non c’è traccia). Dubbio 4 ancora aperto.',
  'l5-pandemia':'Pandemia 2020 (certo); videoconsulenza: scheda «Videoconsultation 2020» di N.. Claude: il nesso con la pandemia è una proposta non verificata; in voce coincidenza: «in 2020, when the world stopped…» e «Tuotempo added video consultations». Ridimensionamento detto come «find the right size» (Don 00:05:48–00:06:54), senza uscite. Stop: scheda modulo 11 della grafica Tuotempo 20 (marketing).'},
 'unknowns':['Lavagna 5 · disegni generati con l’AI (stile delle lavagne 1–4), nessuna foto reale della corsa 2019–2022.','Lavagna 5 · via Garibaldi: manca una foto sicura del nuovo ufficio (candidato: video Google Foto 02/09/2019 «nuovo ufficio»).','Lavagna 5 · fatti in attesa di Claude: data di chiusura, chi guidava, dimensioni della squadra, anno di Vienna, videoconsulenza e pandemia (Log 27/11).']})
