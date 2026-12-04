/** Alertas sonoros e de vibração das telas de operação (guardados por aparelho). */
/** Cada esteira tem seu som: churrasqueira (grave, 3 toques), cozinha (agudo, sino), entrega (notas subindo) e cancelamento (alarme). */
export type AlertKind = 'new_grill' | 'new_kitchen' | 'ready' | 'cancel' | 'call';

export interface AlertPrefs {
  enabled: boolean;
  /** 0 a 1 */
  volume: number;
}

const KEY = 'espeto.alerts';
export const ALERTS_EVENT = 'espeto:alerts';
/** Ligado por padrão: quem não quiser desliga na chave "Som" da tela. */
const DEFAULTS: AlertPrefs = { enabled: true, volume: 0.7 };

export function loadAlertPrefs(): AlertPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AlertPrefs>) };
  } catch { /* armazenamento indisponível */ }
  return DEFAULTS;
}

export function saveAlertPrefs(prefs: AlertPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignora */ }
  window.dispatchEvent(new Event(ALERTS_EVENT));
}

// O navegador só libera áudio depois de um toque do usuário
let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

export function unlockAudio(): void {
  const c = audioContext();
  if (c && c.state === 'suspended') void c.resume();
}

export const audioReady = (): boolean => ctx?.state === 'running';

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });
}

interface Tone { freq: number; at: number; dur: number; type?: OscillatorType }

const PATTERNS: Record<AlertKind, { tones: Tone[]; vibrate: number[] }> = {
  // Churrasqueira: três batidas graves (som de onda quadrada, bem diferente das outras)
  new_grill: { tones: [{ freq: 220, at: 0, dur: 0.16, type: 'square' }, { freq: 220, at: 0.24, dur: 0.16, type: 'square' }, { freq: 294, at: 0.48, dur: 0.3, type: 'square' }], vibrate: [100, 60, 100, 60, 220] },
  // Cozinha: sino agudo, duas notas
  new_kitchen: { tones: [{ freq: 1568, at: 0, dur: 0.35, type: 'triangle' }, { freq: 2093, at: 0.3, dur: 0.5, type: 'triangle' }], vibrate: [200, 120, 200] },
  // Item pronto: três notas subindo
  ready: { tones: [{ freq: 660, at: 0, dur: 0.14 }, { freq: 880, at: 0.18, dur: 0.14 }, { freq: 1320, at: 0.36, dur: 0.24 }], vibrate: [150, 80, 150, 80, 250] },
  // Chamado de cliente (garçom/conta): sirene de dois tons, três vezes, bem alta e repetida até atender
  call: { tones: [0, 0.55, 1.1].flatMap((at) => [{ freq: 1175, at, dur: 0.22, type: 'square' as OscillatorType }, { freq: 880, at: at + 0.24, dur: 0.22, type: 'square' as OscillatorType }]), vibrate: [400, 150, 400, 150, 400] },
  // Cancelamento: grave e insistente
  cancel: { tones: [0, 0.32, 0.64].flatMap((at) => [{ freq: 520, at, dur: 0.14 }, { freq: 380, at: at + 0.15, dur: 0.14 }]), vibrate: [300, 100, 300, 100, 300] },
};

/** Toca o aviso (se estiver ligado neste aparelho). `force` ignora a chave "Som" e serve para o botão Testar. */
export function playAlert(kind: AlertKind, force = false): void {
  const prefs = loadAlertPrefs();
  if (!prefs.enabled && !force) return;
  const pattern = PATTERNS[kind];
  try { navigator.vibrate?.(pattern.vibrate); } catch { /* sem vibração */ }

  const c = audioContext();
  if (!c) return;
  unlockAudio();
  const start = c.currentTime + 0.02;
  for (const t of pattern.tones) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = t.type ?? 'sine';
    osc.frequency.value = t.freq;
    const peak = Math.max(0.01, Math.min(1, prefs.volume)) * (t.type === 'square' ? 0.22 : 0.5);
    gain.gain.setValueAtTime(0.0001, start + t.at);
    gain.gain.exponentialRampToValueAtTime(peak, start + t.at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + t.at + t.dur);
    osc.connect(gain).connect(c.destination);
    osc.start(start + t.at);
    osc.stop(start + t.at + t.dur + 0.05);
  }
}
