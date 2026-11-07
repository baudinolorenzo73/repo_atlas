# Repo Atlas 1.3.1 — obiettivi

## Estensione 1.3.1 — errori e diagnostica

- Verifica preventiva di modello, chiave IA e Client ID Google. Nessuna chiamata IA se manca un requisito.
- Distinguere i problemi di configurazione, autenticazione, consenso, quota, rete e persistenza; indicare una soluzione concreta.
- Il token Google è ottenuto tramite consenso, resta in memoria e non viene chiesto in un campo manuale. Controllare token assente, scadenza e permessi.
- Esportazione di log JSON tramite pulsanti in errore, impostazioni e backup. Conservare al massimo 300 eventi nel browser; sul server ruotare il file oltre 512 KB mantenendo una copia precedente.
- Escludere dai log chiavi, token, contenuti delle schede, nomi modello, URL, messaggi grezzi dei servizi e stack completi. Includere solo metadati autorizzati; per errori browser includere script noto e numeri di riga/colonna.
- Conservare compatibilità con la versione 1.3.0 e mantenere le sue correzioni.
- Aggiungere verifiche effettive per chiave IA/Ollama, token GitHub e accesso Google tramite richieste in sola lettura; dichiarare i limiti del risultato (nessuna generazione, nessun file creato, credito non garantito).

Base: commit 717885ff5ac7002c39e9579d8e4d7406aada2f01, versione 1.2.0.

1. Conservare seedVersion dopo salvataggio e riapertura: una scheda predefinita eliminata non deve ricomparire.
2. I comandi collettivi richiedono una selezione visibile; cambiare filtro annulla la selezione.
3. Aggiornare GitHub conserva la descrizione personale; la descrizione remota viene conservata separatamente.
4. Mostrare i rapporti di controllo già salvati nel dettaglio.
5. Concludere una sessione con file salvato; Drive può essere richiesto esplicitamente.
6. Separare catalogo, aggiunta, backup/esportazioni e impostazioni. Su telefono mostrare elenco e dettaglio in viste distinte.
7. Conservare compatibilità JSON schema 1, note, README, analisi, configurazione e chiavi escluse dai backup.
8. Consentire di rileggere la revisione locale dopo un conflitto senza aggirare la protezione delle altre finestre.
9. Conservare avvio offline e percorsi relativi per GitHub Pages.

Le API IA, OAuth e download esterni restano soggetti ai servizi reali. Nessuna pubblicazione automatica.
