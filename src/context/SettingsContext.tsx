import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { DEFAULT_SETTINGS, mergeSettings, type AppSettings } from '../lib/appSettings';
import { setReceiptConfig } from '../lib/print';
import { getSettings, saveSettings } from '../services/settingsService';

interface SettingsContextValue {
  settings: AppSettings;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  save: (values: Partial<AppSettings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setSettings(mergeSettings(await getSettings()));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar configurações');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setReceiptConfig(settings.receipt); }, [settings.receipt]);

  useEffect(() => {
    if (user) void reload();
    else setSettings(DEFAULT_SETTINGS);
  }, [user, reload]);

  const save = useCallback(async (values: Partial<AppSettings>) => {
    await saveSettings(values as Record<string, unknown>);
    await reload();
  }, [reload]);

  const value = useMemo(() => ({ settings, loading, error, reload, save }), [settings, loading, error, reload, save]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings fora do SettingsProvider');
  return ctx;
}
