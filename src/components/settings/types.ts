import type { AppSettings } from '../../lib/appSettings';

/** Altera uma chave das configurações em edição (objetos são mesclados). */
export type PatchSettings = <K extends keyof AppSettings>(key: K, value: Partial<AppSettings[K]> | AppSettings[K]) => void;

export interface SectionProps {
  draft: AppSettings;
  patch: PatchSettings;
}