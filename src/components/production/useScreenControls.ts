import { useCallback, useEffect, useRef, useState } from 'react';

const KEEP_AWAKE_KEY = 'espeto.keepAwake';

/** Tela cheia e "manter a tela ligada" para o tablet da cozinha (recursos do navegador, quando existirem). */
export function useScreenControls() {
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [keepAwake, setKeepAwakeState] = useState(() => { try { return localStorage.getItem(KEEP_AWAKE_KEY) !== '0'; } catch { return true; } });
  const lock = useRef<WakeLockSentinel | null>(null);
  const supportsWakeLock = 'wakeLock' in navigator;
  const supportsFullscreen = !!document.documentElement.requestFullscreen;

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!keepAwake || !supportsWakeLock) return;
    let alive = true;
    const acquire = async () => {
      try { const s = await navigator.wakeLock.request('screen'); if (alive) lock.current = s; else await s.release(); } catch { /* sem permissão ou bateria baixa */ }
    };
    void acquire();
    // O navegador solta o bloqueio quando a aba fica em segundo plano: pedimos de novo ao voltar
    const onVisible = () => { if (document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock.current?.release().catch(() => undefined);
      lock.current = null;
    };
  }, [keepAwake, supportsWakeLock]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);

  const setKeepAwake = useCallback((on: boolean) => {
    try { localStorage.setItem(KEEP_AWAKE_KEY, on ? '1' : '0'); } catch { /* ignora */ }
    setKeepAwakeState(on);
  }, []);

  return { fullscreen, toggleFullscreen, supportsFullscreen, keepAwake, setKeepAwake, supportsWakeLock };
}
