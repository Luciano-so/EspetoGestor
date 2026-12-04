import { useCallback, useEffect, useRef, useState } from 'react';
import { ALERTS_EVENT, loadAlertPrefs, playAlert, saveAlertPrefs, unlockAudio, type AlertKind, type AlertPrefs } from './alerts';

/** Preferências de alerta deste aparelho (sincronizadas entre as telas abertas). */
export function useAlertPrefs() {
  const [prefs, setPrefs] = useState<AlertPrefs>(loadAlertPrefs);
  useEffect(() => {
    const sync = () => setPrefs(loadAlertPrefs());
    window.addEventListener(ALERTS_EVENT, sync);
    return () => window.removeEventListener(ALERTS_EVENT, sync);
  }, []);
  const update = useCallback((patch: Partial<AlertPrefs>) => {
    unlockAudio();
    saveAlertPrefs({ ...loadAlertPrefs(), ...patch });
  }, []);
  return { prefs, update };
}

/** Toca o aviso quando aparece um id novo na lista (a primeira carga não toca). */
export function useNewItemAlert(ids: string[], ready: boolean, kind: AlertKind): void {
  const seen = useRef<Set<string> | null>(null);
  const key = ids.join(',');
  useEffect(() => {
    if (!ready) return;
    const current = new Set(key ? key.split(',') : []);
    if (seen.current === null) { seen.current = current; return; }
    const fresh = [...current].some((id) => !seen.current!.has(id));
    seen.current = current;
    if (fresh) playAlert(kind);
  }, [key, ready, kind]);
}

/** Repete o aviso enquanto `active` (ex.: cancelamento ainda não confirmado). */
export function useRepeatingAlert(active: boolean, kind: AlertKind, everyMs = 6000): void {
  useEffect(() => {
    if (!active) return;
    playAlert(kind);
    const id = window.setInterval(() => playAlert(kind), everyMs);
    return () => window.clearInterval(id);
  }, [active, kind, everyMs]);
}
