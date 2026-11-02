# Repo Atlas 1.2.0

## Novità 1.2.0

- Aggiunti nove repository individuati nel progetto Pubblica: sei riferimenti principali e tre progetti classificati **Da provare**.
- Nuove categorie per **GPX e trekking** e **API e dati**.
- L'aggiornamento integra automaticamente le nuove schede negli archivi precedenti senza modificare o sostituire le schede già presenti.
- Aggiornata la cache PWA; note, analisi, impostazioni e archivi JSON esistenti restano conservati.

Il catalogo ha ora un archivio principale su file JSON e una copia completa su Google Drive. Il browser conserva una copia di emergenza; non è l’unico posto in cui conservare il lavoro.

## Avvio e archivio locale

1. Estrai tutto lo ZIP sul PC. Python 3.10+ è l’unico requisito dell’assistente locale.
2. Avvia AVVIA_WINDOWS.bat. Si apre http://localhost:8765. Mantieni aperta la finestra del server.
3. Al primo avvio premi **Salva file completo**. Viene creato **data/catalogo.json**, con tutte le schede e la configurazione non segreta.
4. Ogni modifica successiva viene scritta automaticamente nello stesso file. Il salvataggio è atomico: viene preparato un temporaneo, scaricato sul disco e sostituito il file completo soltanto a scrittura riuscita.
5. Prima di ogni sostituzione viene conservata la versione precedente in **data/storico**. La cartella non viene ripulita automaticamente: puoi archiviarla e gestirne lo spazio.
6. All’avvio successivo il programma rilegge il file su disco. Se la copia di emergenza del browser è diversa, propone di recuperarla oppure di usare il file.
7. Se due finestre modificano lo stesso catalogo, il controllo di revisione blocca la sovrascrittura: esporta un JSON di sicurezza e riapri l’archivio per riconciliare le modifiche.

I file data non vengono serviti come risorse pubbliche dal server. Per fare un backup manuale puoi copiare l’intera cartella data. Puoi anche tenere il programma in una cartella sincronizzata da Google Drive per desktop: la sincronizzazione resta gestita da quel programma, e non sostituisce la conferma del backup diretto nell’app.

Linux/macOS: esegui python3 server.py nella cartella del progetto.

## Salva ed esci

Il pulsante apre due passaggi distinti:

- **1. Salva file completo**: verifica il salvataggio su disco; nell’uso statico propone un file JSON scelto dall’utente.
- **2. Salva su Drive**: autorizza Google e carica un nuovo JSON completo con data e ora nel nome.
- **Concludi sessione**: disponibile come conferma soltanto quando entrambe le copie corrispondono alla versione corrente. Il messaggio finale invita a chiudere la scheda; l’app non termina il server né forza la chiusura del browser.

Il backup completo comprende sempre tutte le schede, anche quelle nascoste dai filtri o non selezionate: descrizioni, categorie, stati, priorità, note, metadati GitHub, README, analisi IA, rapporti di controllo, provider/modello e Client ID Google.

Sono esclusi chiavi API, token GitHub, credenziali OAuth, file ZIP scaricati in downloads e l’intero storico delle versioni. Per conservare anche ZIP e storico copia la cartella del programma. Le chiavi vanno reinserite nella sessione successiva.

Il browser può mostrare un avviso alla chiusura se mancano salvataggi o ci sono operazioni in corso. Questo avviso non è garantito su tutti i dispositivi, specialmente dopo una chiusura forzata su Android: non viene mai avviato un caricamento Drive affidandosi all’ultimo istante di chiusura.

## Google Drive e Sheets

L’app scaricata non eredita l’accesso Drive di ChatGPT. Per attivare i pulsanti diretti:

1. In un tuo progetto Google Cloud abilita **Google Drive API**; abilita anche **Google Sheets API** se vuoi esportare in Sheets.
2. Configura consenso OAuth ed eventuali utenti di test.
3. Crea un Client ID OAuth per applicazione web, autorizzando l’origine esatta dell’app: http://localhost:8765 per l’avvio locale oppure l’origine HTTPS di GitHub Pages.
4. Inserisci il Client ID in Configurazione e salva. Non serve un client secret.
5. Usa Backup completo su Drive o Salva ed esci e scegli l’account nel consenso Google.

Per il backup viene richiesto il permesso drive.file, limitato ai file creati/aperti tramite questa app. Ogni backup crea un nuovo JSON datato in Il mio Drive. La creazione e la dimensione del file vengono verificate con una rilettura dei metadati prima di mostrare **copia confermata**. Se rete o autorizzazione falliscono, Drive rimane **backup da fare** e la copia locale resta disponibile.

Per riaprire un backup remoto scaricalo da Drive e usa **Apri archivio JSON**. Non esiste ancora una ricerca dei backup Drive dentro Repo Atlas.

Le esportazioni **Google Sheets** restano rapporti separati: creare un foglio non sostituisce il backup JSON completo. In alternativa carica un XLSX in Drive e aprilo con Google Sheets.

## Uso statico, GitHub Pages e telefoni

Il catalogo funziona anche senza il server Python. **Salva file completo** usa il selettore di file nei browser compatibili; la scrittura viene confermata dopo la chiusura del file. Sugli altri browser avvia un download e chiede di verificare che il JSON sia effettivamente presente nei Download prima di marcarlo come salvato. L’app non può verificare da sola un download standard.

All’apertura, **Apri archivio JSON** ricarica il file completo sostituendo le schede in lavoro dopo conferma. **Importa JSON** rimane una fusione, con sostituzione dei duplicati. Prima di sostituire un archivio, conserva un backup se vuoi mantenere il lavoro corrente.

I permessi per i file scelti non sono mantenuti automaticamente dopo la chiusura. Il browser conserva una copia di emergenza del catalogo; cancellare i dati del browser non cancella i file JSON già salvati.

Il pacchetto è pronto per Pubblica: file web alla radice, percorsi relativi, manifest, icone e service worker. Non attivare un’altra trasformazione PWA. Il server Python non viene eseguito da GitHub Pages. IA e controlli degli ZIP richiedono l’avvio locale; archivio, esportazioni, GitHub e OAuth Google funzionano nel browser con i relativi requisiti di rete.

La cache conserva l’interfaccia offline dopo il primo caricamento HTTP/HTTPS; non conserva token o risposte delle API locali. Con Ollama e README già salvati, l’analisi può funzionare senza Internet. GitHub, Drive e IA cloud richiedono rete.

## IA e controllo repository

Configurazione: scegli Ollama locale, Groq, OpenRouter o OpenAI API e inserisci il nome esatto del modello. Con Ollama verifica i modelli disponibili con ollama list. Non vengono scaricati modelli automaticamente.

**Controlla GitHub** legge descrizione, README, stelle, licenza, linguaggio, ultimo push e stato archiviato. Un token GitHub facoltativo aumenta i limiti delle API.

**Spiegami con IA** invia al provider README e metadati della scheda dopo conferma. Non è un audit di sicurezza e non equivale a eseguire il progetto.

**Scarica e controlla** salva lo ZIP pubblico del commit corrente nella cartella downloads, riporta commit e SHA256, rileva tecnologie e verifica fino a 80 file JSON/Python. Limiti: 25 MB compressi, 150 MB decompressi, 15000 voci, file di controllo fino a 1 MB. Il rapporto è incluso nel successivo archivio completo.

Se è presente index.html offre un’anteprima isolata con rete e permessi bloccati. Non installa dipendenze né esegue comandi del repository. Android, Zepp, Docker e progetti che richiedono build hanno ancora bisogno di compilazione e prova manuale.

## Esportazioni e compatibilità

- **File completo / Drive**: archivio completo e configurazione non segreta, indipendente dai filtri.
- **Esporta selezione JSON, Excel, CSV, PDF e Sheets**: usano le schede selezionate; senza selezione usano i risultati filtrati.
- XLSX: vero Office Open XML senza librerie esterne, celle testuali; massimo Excel 32767 caratteri per cella. Il JSON conserva anche i testi più lunghi.
- PDF: Stampa / PDF apre la stampa del browser, quindi scegli Salva come PDF. Comprende descrizioni, note e analisi, senza README.
- Importazioni: JSON massimo 10 MB e 5000 schede. I JSON v1.0 sono compatibili; le chiavi API non vengono importate.

## Verifiche e limiti

Verificati sintassi JavaScript/Python, salvataggio e rilettura JSON, storico, blocco dei conflitti tra revisioni, validazione, esclusione delle chiavi e completezza del backup anche con selezioni attive. Restano validi i test XLSX e del servizio locale della versione 1.0.

Il salvataggio Drive/OAuth e le chiamate ai modelli IA richiedono collaudo con credenziali reali dell’utente. Non sono presentati come già verificati con un account reale. Anche installazione PWA e comportamento specifico del selettore di file dipendono dal browser usato.

Fonti: https://developers.google.com/workspace/drive/api/guides/manage-uploads ; https://developers.google.com/workspace/drive/api/guides/api-specific-auth ; https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker ; https://developer.mozilla.org/en-US/docs/Web/Events/beforeunload
