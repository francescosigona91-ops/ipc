export interface AuthErrorDisplay {
  code: string;
  message: string;
  suggestExternalBrowser: boolean;
}

export function extractAuthOrFirestoreCode(error: unknown): {
  code: string;
  rawMessage: string;
} {
  if (!error) return { code: '', rawMessage: '' };

  const codePattern =
    /\b(auth\/[a-z0-9-]+|permission[-_]denied|Missing or insufficient permissions|not[-_]found|invalid[-_]argument|resource[-_]exhausted|failed[-_]precondition|aborted|deadline[-_]exceeded|unavailable|unauthenticated)\b/i;

  const normalizeMatched = (rawText: string): string => {
    const match = rawText.match(codePattern);
    if (match) {
      const normalized = match[1].toLowerCase().replace(/_/g, '-');
      return normalized === 'missing or insufficient permissions'
        ? 'permission-denied'
        : normalized;
    }
    if (/quota exceeded/i.test(rawText)) return 'resource-exhausted';
    if (/unsupported field value:\s*undefined/i.test(rawText)) return 'invalid-argument';
    return '';
  };

  if (typeof error === 'object' && error !== null) {
    const maybeErr = error as { code?: unknown; message?: unknown };
    const rawMessage = typeof maybeErr.message === 'string' ? maybeErr.message : String(error);
    let code = typeof maybeErr.code === 'string' ? maybeErr.code : '';

    if (!code && rawMessage.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawMessage) as { error?: unknown };
        if (typeof parsed.error === 'string') {
          const innerMsg = parsed.error;
          code = normalizeMatched(innerMsg);
          return { code, rawMessage: innerMsg };
        }
      } catch {
        // Not structured FirestoreErrorInfo JSON
      }
    }

    if (!code) {
      code = normalizeMatched(rawMessage);
    }

    return { code, rawMessage };
  }

  const rawMessage = String(error);
  const code = normalizeMatched(rawMessage);
  return { code, rawMessage };
}

export function formatAuthErrorMessage(
  error: unknown,
  hostname?: string
): AuthErrorDisplay {
  const { code, rawMessage } = extractAuthOrFirestoreCode(error);
  const hostSuffix = hostname ? ` (${hostname})` : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'Accesso Google annullato prima del completamento. Riprova e completa la selezione dell’account.',
        suggestExternalBrowser: false,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Popup bloccato dal browser (frequente su iPhone/Safari o nell’anteprima incorporata). Consenti i popup oppure apri l’app in una nuova scheda.',
        suggestExternalBrowser: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'È già in corso una finestra di accesso Google. Chiudi eventuali popup aperti e riprova.',
        suggestExternalBrowser: false,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Questo indirizzo${hostSuffix} non è autorizzato su Firebase Authentication. Apri l’app dall’URL ufficiale oppure aggiungi il dominio nei domini autorizzati di Firebase.`,
        suggestExternalBrowser: true,
      };
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return {
        code,
        message:
          'Questo browser o vista incorporata blocca i cookie o lo storage richiesti da Google. Apri il link direttamente in Safari o Chrome.',
        suggestExternalBrowser: true,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Il provider Google Login non risulta attivo in Firebase Authentication per questo progetto.',
        suggestExternalBrowser: false,
      };
    case 'auth/invalid-api-key':
    case 'auth/app-deleted':
      return {
        code,
        message:
          'Configurazione app Firebase non valida o app rimossa nella Console Firebase. Verifica le impostazioni del progetto Firebase.',
        suggestExternalBrowser: false,
      };
    case 'auth/network-request-failed':
    case 'unavailable':
      return {
        code,
        message:
          'Errore di rete durante la verifica con Google o Firestore. Controlla la connessione Internet e riprova.',
        suggestExternalBrowser: false,
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Troppi tentativi di accesso ravvicinati. Attendi qualche secondo e riprova.',
        suggestExternalBrowser: false,
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'Questo account Google è stato disabilitato in Firebase Authentication.',
        suggestExternalBrowser: false,
      };
    case 'permission-denied':
    case 'unauthenticated':
      return {
        code,
        message:
          'Permesso negato su Cloud Firestore durante la registrazione nella stanza. Verifica che l’account Google abbia un’email verificata oppure cambia stanza/account.',
        suggestExternalBrowser: false,
      };
    case 'resource-exhausted':
      return {
        code,
        message:
          'Limite giornaliero gratuito di Firestore superato (resource-exhausted). La quota si ripristina automaticamente il giorno successivo.',
        suggestExternalBrowser: false,
      };
    case 'auth/internal-error':
      return {
        code,
        message:
          'Errore interno del browser durante il popup Google. Su iPhone/Safari o dall’anteprima AI Studio, apri l’app direttamente in una nuova scheda e riprova.',
        suggestExternalBrowser: true,
      };
    default: {
      const detail = code || (rawMessage && rawMessage.length <= 90 ? rawMessage : '');
      return {
        code: code || 'unknown',
        message: detail
          ? `Impossibile completare l’accesso con Google (${detail}). Se stai usando un’anteprima incorporata o Safari, prova ad aprire l’app in una nuova scheda.`
          : 'Impossibile completare l’accesso con Google. Riprova o apri l’app direttamente in Safari / Chrome.',
        suggestExternalBrowser: true,
      };
    }
  }
}

export function isQuotaExceededError(error: unknown): boolean {
  return extractAuthOrFirestoreCode(error).code === 'resource-exhausted';
}

export function formatFirestoreWriteErrorMessage(
  error: unknown,
  context?: string
): string {
  const { code } = extractAuthOrFirestoreCode(error);
  const contextSuffix = context ? ` [${context}]` : '';

  switch (code) {
    case 'permission-denied':
      return `Permesso negato durante il salvataggio su Firestore (permission-denied)${contextSuffix}. Verifica che l’account sia approvato o ricarica la pagina.`;
    case 'unauthenticated':
      return `Sessione Google scaduta durante il salvataggio (unauthenticated)${contextSuffix}. Esci ed effettua di nuovo l’accesso.`;
    case 'not-found':
      return `Documento stanza non trovato su Firestore (not-found)${contextSuffix}. Ricarica l’app per ricreare o sincronizzare la stanza.`;
    case 'invalid-argument':
      return `Formato dati non valido per Firestore (invalid-argument)${contextSuffix}. Ricarica la pagina o verifica i valori inseriti.`;
    case 'resource-exhausted':
      return `Limite giornaliero gratuito di Firestore superato (resource-exhausted)${contextSuffix}. Il piano gratuito si ripristina il giorno successivo; le modifiche non possono essere salvate finché la quota non si resetta.`;
    case 'unavailable':
    case 'deadline-exceeded':
      return `Connessione a Cloud Firestore temporaneamente assente o lenta (${code})${contextSuffix}. Controlla Internet e riprova.`;
    default:
      return code
        ? `Impossibile salvare la modifica (${code})${contextSuffix}: verifica i permessi o la connessione.`
        : `Impossibile salvare la modifica${contextSuffix}: verifica i permessi o la connessione.`;
  }
}

