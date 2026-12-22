# VolleyScore

Prima versione locale del pannello segnapunti per pallavolo.

## Avvio

Richiede Node.js installato. Nella cartella del progetto esegui:

```bash
npm install
npm run dev
```

Apri l'indirizzo mostrato da Vite (di solito `http://localhost:5173`). La pagina di controllo è principale; l'overlay è disponibile su `/overlay` e può essere aggiunto in OBS come sorgente Browser.

Il salvataggio avviene nel browser tramite localStorage. Per usare il pannello da un altro dispositivo o sincronizzarlo su Internet servirà aggiungere un server realtime: questa prima versione è pensata per prove locali nello stesso browser/computer.
