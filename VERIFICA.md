# Verifica Repo Atlas 1.3.1

## Nuovi controlli 1.3.1

- 21 controlli JavaScript comportamentali superati, compresi quelli della versione precedente.
- Sette test Python superati: aggiunti classificazione dell’errore remoto senza inoltrare chiavi, metadati dei log server e verifiche IA in sola lettura.
- Verificati: mancanza chiave/modello, Ollama senza chiave, formato Client ID, popup e consenso Google, token assente, permessi insufficienti, errori di rete e codici dei servizi.
- Test con stringhe segnaposto di chiavi, token, note e README: nessuna è presente nel log diagnostico esportabile. Verificato limite di 300 eventi del browser.
- Test service worker e controllo sintattico superati; shell aggiornata con errors.js e diagnostics.js.
- OAuth reale, portali dei provider, scaricamento del log nei browser mobili e resa visiva restano da collaudare sul dispositivo. La suite browser non è stata dichiarata superata: resta la restrizione Chromium dell’ambiente riportata sotto.
- Le chiamate remote sono simulate; nessuna chiave o credenziale reale è stata usata.
- I tre pulsanti di verifica IA, GitHub e Google usano richieste in sola lettura. Verificati in simulazione URL/metodo, token solo nelle intestazioni e assenza delle credenziali dai risultati e dai log. Restano da provare con gli account reali.

Fonti per l’implementazione: https://developers.google.com/identity/oauth2/web/guides/use-token-model ; https://developers.google.com/identity/oauth2/web/guides/error ; https://developers.openai.com/api/docs/guides/error-codes

## Controlli conservati dalla versione 1.3.0

Data: 7 novembre 2026. Base: main, commit 717885ff5ac7002c39e9579d8e4d7406aada2f01.

## Verificato automaticamente

- Tre test Python: salvataggio/rilettura con seedVersion, descrizioni e rapporti; esclusione delle chiavi; storico, rifiuto dei conflitti e salvataggio dopo rilettura della revisione; compatibilità dei vecchi cataloghi.
- Dodici controlli JavaScript con DOM simulato: selezione esplicita, filtri, azioni collettive, conservazione delle descrizioni, rapporti con escaping, cancellazioni rispettate, backup completo senza segreti, uscita con Drive facoltativo, navigazione, conferma di abbandono delle modifiche, recupero dei conflitti, confronto delle impostazioni nel recupero, migrazione da file senza seedVersion e ripristino browser senza rete. Alcuni controlli coprono più comportamenti correlati.
- Service worker con cache simulata: interfaccia e CSS precache, pulizia limitata alle cache Repo Atlas, fallback offline di directory e index.html, esclusione di API locali e anteprime.
- Sintassi JavaScript/Python e controllo del pacchetto PWA.

## Da provare nel browser e sul dispositivo

- La suite Playwright tests/ui.cjs è inclusa, ma non è stata eseguita fino in fondo: Chromium non può avviarsi in questo ambiente per una restrizione sui socket locali. Non è quindi dichiarata superata.
- Resa visiva desktop/telefono, installazione e aggiornamento della PWA su Android/iPhone, riavvio realmente offline e selettore/download di file.
- Google OAuth, caricamento Drive/Sheets e chiamate a modelli reali richiedono account e credenziali. Sono conservati ma non collaudati con credenziali reali.
- Il controllo ZIP e l’anteprima isolata mantengono il comportamento precedente; non è stato scaricato o eseguito alcun repository esterno durante questi test.

## Compatibilità e distribuzione

- JSON schema 1, stessi nomi LocalStorage, stessi percorsi data/catalogo.json e data/storico.
- Nessun archivio personale incluso nello ZIP. Conservare data e downloads durante l’aggiornamento.
- In assenza di una copia browser confrontabile, un vecchio file senza seedVersion viene integrato una volta; da quel momento le cancellazioni sono conservate.
- Pacchetto completo per Pubblica/GitHub Pages. Non è stato pubblicato né modificato il repository remoto.

Comandi: python -m unittest discover -s tests; node tests/app.cjs; node tests/sw.cjs.
