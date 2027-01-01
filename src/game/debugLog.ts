/**
 * Lightweight structured debug logger for the Web client.
 * - Uses consistent [Kingshot] prefixes matching Roblox Developer Console logs.
 * - Retains a bounded ring buffer (last 120 entries) on window.__kingshotLogs for easy debugging.
 * - Zero per-frame logging overhead.
 */

export type DebugLogLevel = 'info' | 'warn' | 'error';

export interface DebugLogEntry {
  ts: string;
  level: DebugLogLevel;
  scope: string;
  message: string;
  detail?: unknown;
}

const MAX_LOG_ENTRIES = 120;
const logBuffer: DebugLogEntry[] = [];

function pushEntry(level: DebugLogLevel, scope: string, message: string, detail?: unknown): DebugLogEntry {
  const entry: DebugLogEntry = {
    ts: new Date().toISOString(),
    level,
    scope,
    message,
    ...(detail !== undefined ? { detail } : {}),
  };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_ENTRIES) {
    logBuffer.splice(0, logBuffer.length - MAX_LOG_ENTRIES);
  }
  if (typeof window !== 'undefined') {
    const win = window as unknown as { __kingshotLogs?: DebugLogEntry[] };
    win.__kingshotLogs = logBuffer;
  }
  return entry;
}

export function getDebugLogs(): readonly DebugLogEntry[] {
  return logBuffer;
}

export function clearDebugLogs(): void {
  logBuffer.length = 0;
}

export function debugInfo(scope: string, message: string, detail?: unknown): void {
  pushEntry('info', scope, message, detail);
  if (detail !== undefined) {
    console.info(`[Kingshot][${scope}] ${message}`, detail);
  } else {
    console.info(`[Kingshot][${scope}] ${message}`);
  }
}

export function debugWarn(scope: string, message: string, detail?: unknown): void {
  pushEntry('warn', scope, message, detail);
  if (detail !== undefined) {
    console.warn(`[Kingshot][${scope}] ${message}`, detail);
  } else {
    console.warn(`[Kingshot][${scope}] ${message}`);
  }
}

export function debugError(scope: string, message: string, detail?: unknown): void {
  pushEntry('error', scope, message, detail);
  if (detail !== undefined) {
    console.error(`[Kingshot][${scope}] ${message}`, detail);
  } else {
    console.error(`[Kingshot][${scope}] ${message}`);
  }
}

export function installGlobalDebugListeners(): () => void {
  if (typeof window === 'undefined') return () => {};
  const onError = (event: ErrorEvent) => {
    debugError('Global', event.message || 'Erro de script não tratado', {
      source: event.filename,
      line: event.lineno,
      col: event.colno,
    });
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'desconhecido');
    // Ignore harmless AI Studio preview Vite HMR websocket disconnect noise
    if (reason.includes('WebSocket closed without opened')) {
      return;
    }
    debugError('Promise', `Promise rejeitada sem tratamento: ${reason}`, event.reason);
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  };
}
