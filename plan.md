# Piano

Estensione 1.3.1: catalogo errori in errors.js; log ed esportazione in diagnostics.js; stato configurazione e consenso Google; classificazione degli errori remoti lato Python senza inoltrare messaggi che possono contenere chiavi. Test simulati di tutte le nuove condizioni e dei metadati esportati; nessuna chiamata con credenziali reali.

- Correggere la validazione Python preservando seedVersion e descrizione remota.
- Separare selezione collettiva ed esportazioni, mantenere il backup completo indipendente dai filtri.
- Introdurre filtro per stato, navigazione e vista mobile del dettaglio; spostare i CSS in styles.css.
- Correggere ripristino della copia browser e aggiungere rilettura del file locale.
- Aggiornare cache, documentazione e versione senza eliminare dati applicativi.
- Verificare salvataggi, conflitti, filtri, descrizioni, rapporti, uscita e riavvio offline con test mirati.
