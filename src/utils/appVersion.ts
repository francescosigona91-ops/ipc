export const APP_VERSION = '2.0.0';

export interface AppVersionInfo {
  version: string;
  buildId: string;
  title: string;
  highlights: string[];
}

export interface ReleaseChangelogEntry {
  version: string;
  title: string;
  highlights: string[];
}

export const CHANGELOG_RELEASES: ReleaseChangelogEntry[] = [
  {
    version: '2.0.0',
    title: 'Nuova interfaccia semplificata e Gestione a 5 schede',
    highlights: [
      'Barra Reparto e Giorni mostrata solo in Ordini per lasciare più spazio e zero doppioni in Pane, Gastronomia, Chiusura e Gestione.',
      'Menu di Gestione ridotto da 8 a 5 schede chiare: Prodotti, Fornitori (con i 7 giorni integrati nella stessa scheda), Chiusura, Team e Report (Produzione & Prelievi, Venduto e Messaggi insieme).',
      'Creazione nuovi prodotti, fornitori e voci chiusura apribile con un clic ("+ Nuovo") così vedi subito le liste, con righe prodotto pulite (Modifica + menu •••).',
      'Opzioni di stanza, tema, guida e installazione riunite in un unico pannello Profilo & Opzioni.',
    ],
  },
  {
    version: '1.9.9',
    title: 'Gestione completa Prodotti e Fornitori per Utenti Intermedi e salvataggio sicuro su Firestore',
    highlights: [
      'Gli Utenti Intermedi abilitati possono ora inserire, modificare, spostare e riordinare prodotti in tutti e 3 i reparti (Negozio, Laboratorio, Cucina) e gestire i fornitori esattamente come nella schermata Admin.',
      'Rimosse le restrizioni e le mutazioni superflue che potevano bloccare il caricamento su Firestore per gli Utenti Intermedi al salvataggio con il tasto unico "Salva modifiche".',
      'In caso di errore di salvataggio, la bozza locale non viene più cancellata e l’avviso appare subito anche dentro Gestione.',
    ],
  },
  {
    version: '1.9.8',
    title: 'Pulsante unico "Salva modifiche" in Gestione Admin e meno caricamenti',
    highlights: [
      'Un solo pulsante fisso "Salva modifiche" in Gestione Admin / Speciale per tutte le voci aggiunte o modificate in Prodotti, Calendario, Fornitori, Chiusura e Permessi: niente più tasti Salva separati per ogni riga o doppioni a fondo pagina.',
      'Le modifiche inline su singoli prodotti o fornitori mostrano ora "Applica" nella bozza locale prima dell’unico invio finale su Firestore.',
      'Raggruppamento automatico (1,2s) anche per i tocchi rapidi in Pane, Laboratorio ("Prodotto oggi") e Magazzino/Dispensa per ridurre ulteriormente le scritture.',
    ],
  },
  {
    version: '1.9.7',
    title: 'Pulizia dati Gastronomia e storici di prova in Gestione Admin',
    highlights: [
      'Aggiunto in Gestione Admin → Produzione e magazzino il pulsante protetto da conferma "Svuota dati Gastronomia e storici" per azzerare prodotti di prova del Laboratorio, Magazzino/Dispensa, storico prelievi e Venduto con 1 sola scrittura su Firestore.',
      'Aggiunto anche in Gestione Admin → Venduto il pulsante con conferma "Azzera storico Venduto" per ripulire solo i conteggi e la cronologia degli scarichi.',
    ],
  },
  {
    version: '1.9.6',
    title: 'Ottimizzazione consumi Firestore (-80% scritture) e salvataggio batch in Admin',
    highlights: [
      'Presenza utenti online mirata senza letture preventive e con intervallo alleggerito (10 min), più cache persistente locale su dispositivo per ridurre le letture al riavvio.',
      'Raggruppamento più intelligente (1,2s) per tocchi rapidi in Ordini e Chiusura, blocco automatico delle scritture a vuoto e timer di aggiornamento/notifiche più leggeri.',
      'Nuova bozza locale con tasto "Salva modifiche" in Admin per Prodotti, Fornitori e Calendario: puoi fare decine di modifiche e inviarle a Firestore con 1 sola scrittura.',
    ],
  },
  {
    version: '1.9.5',
    title: 'Aggiornamento obbligatorio all’accesso e audit completo sincronizzazione/permessi',
    highlights: [
      'Aggiornamento obbligatorio all’apertura dell’app: le versioni in cache vengono bloccate finché non si aggiorna all’ultima release pubblicata, impedendo scritture obsolete su Firestore.',
      'Rilevamento immediato al primo avvio di eventuali differenze tra la versione in cache del dispositivo e quella del server.',
      'Corretta la gestione dello stock Gastronomia tra Negozio e Cucina per evitare blocchi di permessi in caso di voci scadute dell’altro reparto, allineato il conteggio richieste in sospeso Admin e migliorati i timer di feedback.',
    ],
  },
  {
    version: '1.9.4',
    title: 'Fix sincronizzazione Firestore, protezione quota scritture e stabilità stanza',
    highlights: [
      'Risolto un loop di aggiornamento automatico della stanza introdotto nella v1.9.3 che poteva consumare rapidamente la quota giornaliera gratuita di scritture su Firestore.',
      'Ridotte le scritture in background su cambio scheda e avvio, con protezione automatica che blocca i tentativi ripetuti in caso di quota esaurita.',
    ],
  },
  {
    version: '1.9.3',
    title: 'Gastronomia solo a pezzi, Disponibili in Magazzino/Dispensa, Venduto e Produzione e magazzino',
    highlights: [
      'I prodotti esauriti in Laboratorio scompaiono da Gastronomia e non vengono più conteggiati come disponibili.',
      'Negozio e Cucina prelevano esclusivamente dalla sezione Gastronomia indicando solo i pezzi (non la quantità).',
      'Extra Negozio ("Disponibili in magazzino") ed Extra Cucina ("Disponibili in dispensa") mostrano e permettono di modificare i pezzi disponibili in reparto.',
      'Ogni riduzione della disponibilità in magazzino o dispensa viene conteggiata automaticamente nella nuova scheda Admin "Venduto".',
      'La scheda Admin "Storico Prelievi" è ora "Produzione e magazzino" e include anche la cronologia dei prodotti inseriti dal Laboratorio.',
    ],
  },
  {
    version: '1.9.2',
    title: 'Quantità "OK" in Ordini, anteprima WhatsApp aperta, isolamento reparti e selettore Admin collegato',
    highlights: [
      'In Ordini ora puoi scrivere "ok" o premere il tasto OK al posto della quantità numerica, con esportazione pulita "Prodotto: OK".',
      'L’anteprima testo messaggio WhatsApp è ora aperta di default, mentre tutti gli altri menu espandibili restano chiusi.',
      'Rafforzato in tutte le sezioni e nelle regole di sicurezza il vincolo operativo sui soli reparti assegnati (Negozio, Laboratorio, Cucina).',
      'Collegato in modo bidirezionale il selettore reparto in alto con "Lista reparto del catalogo" in Gestione Admin.',
    ],
  },
  {
    version: '1.9.1',
    title: 'Schede Extra separate per reparto, Gastronomia 30 giorni, Righe compatte e Drag & Drop prodotti',
    highlights: [
      'Ordini Fornitori separati da Extra Reparto per Laboratorio, Negozio e Cucina (Baguette, Prodotto oggi e prelievi rapidi Gastronomia).',
      'Conservazione garantita almeno 30 giorni per tutti i prodotti e prelievi Gastronomia, con salvataggio affidabile senza sparizioni.',
      'Righe prodotto più compatte in tutte le schermate, menu espandibili sempre chiusi all’avvio e barra Novità spostata in fondo alla pagina.',
      'Ripristinata la modifica reale delle liste per Utente Intermedio; Admin può modificare, spostare tra fornitori/reparti e riordinare i prodotti con Drag & Drop.',
    ],
  },
  {
    version: '1.9.0',
    title: 'Sezione Pane collegata, Gastronomia Laboratorio, Protezione liste e Permessi Intermedi completi',
    highlights: [
      'Nuova sezione Pane: Baguette congelate comunicante con Laboratorio (+), Chiusura (+) e Negozio (− Baguette cotte), modifica manuale con conferma, più Pane pappa al pomodoro e Altro pane personalizzabile.',
      'Blocco liste ordini tra colleghi con conferma obbligatoria, notifica all’Admin e casella Messaggi con eliminazione automatica dopo 7 giorni.',
      'Produzione giornaliera Laboratorio ("Prodotto oggi"), nuova schermata Gastronomia per Negozio e Cucina e storico prelievi in tempo reale su Admin e Utente Intermedio.',
      'Ripristinati e ampliati i permessi per Utenti Intermedi (aggiunta/modifica prodotti, fornitori e calendario) e layout interamente senza scorrimento orizzontale.',
    ],
  },
  {
    version: '1.8.3',
    title: 'Avvio protetto da schermate bianche e aggiornamento cache automatico',
    highlights: [
      'Risolti i blocchi da cache/Service Worker tra un aggiornamento e il successivo che potevano lasciare la schermata bianca.',
      'Schermata automatica di recupero con pulizia cache in un clic se un file dell’aggiornamento non risponde.',
    ],
  },
  {
    version: '1.8.2',
    title: 'Salvataggio ordini e impostazioni Admin più affidabile su Firestore',
    highlights: [
      'Risolto l’errore di salvataggio quando un articolo o una stanza legacy conteneva campi opzionali mancanti o non allineati.',
      'Riparazione automatica della struttura stanza al login Admin e messaggi di diagnosi chiari in caso di errore di rete o permessi.',
    ],
  },
  {
    version: '1.8.1',
    title: 'Accesso Google più affidabile su iPhone/Safari, cambio account e guida sblocco',
    highlights: [
      'Risolto il blocco dell’accesso Google al primo avvio e con email maiuscole/minuscole nelle regole Firestore.',
      'Aggiunto pulsante per sbloccare attese popup su iPhone/Safari, cambiare account Google e aprire l’app fuori da anteprime incorporate.',
      'Guida rapida integrata direttamente nella schermata di accesso.',
    ],
  },
  {
    version: '1.8.0',
    title: 'Liste separate per reparto, livelli Base/Intermedio/Admin e mobile essenziale',
    highlights: [
      'Liste separate per Negozio, Laboratorio e Cucina: stessi fornitori e calendario, ma catalogo prodotti ed ordini completamente divisi per reparto così da evitare confusione.',
      'Tre livelli utente (Base, Utente Intermedio, Admin) con assegnazione multi-lista per singolo utente (uno, due o tutti i reparti) e permessi individuali direttamente dall’app.',
      'Gestione utenti completa: possibilità di eliminare direttamente qualsiasi utente registrato (oltre all’espulsione) e mantenere intatti i privilegi speciali personalizzabili per l’Utente Intermedio.',
      'Visualizzazione mobile più essenziale e moderna: opzioni, novità, fornitori, prodotti già ordinati, anteprima WhatsApp e sezioni Admin espandibili e comprimibili con un tocco.',
    ],
  },
];

export const LATEST_RELEASE_NOTES: Omit<AppVersionInfo, 'buildId'> = {
  version: APP_VERSION,
  title: CHANGELOG_RELEASES[0].title,
  highlights: CHANGELOG_RELEASES[0].highlights,
};

export function hasAppChanged(
  initialBuildId: string | null,
  latestBuildId: string | null | undefined,
  swNeedRefresh: boolean,
  clientVersion?: string | null,
  serverVersion?: string | null
): boolean {
  if (swNeedRefresh) return true;
  if (clientVersion && serverVersion && clientVersion.trim() !== serverVersion.trim()) {
    return true;
  }
  if (!initialBuildId || !latestBuildId) return false;
  return initialBuildId !== latestBuildId;
}
