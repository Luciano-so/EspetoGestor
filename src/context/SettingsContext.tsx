import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { DEFAULT_SETTINGS, mergeSettings, type AppSettings } from '../lib/appSettings';
import { allPaymentMethods, setPaymentMethods, type PaymentMethodInfo } from '../lib/payments';
import { setReceiptConfig } from '../lib/print';
import { listPaymentMethods } from '../services/paymentService';
import { getSettings, saveSettings } from '../services/settingsService';

interface SettingsContextValue {
  settings: AppSettings;
  /** Todas as formas de pagamento cadastradas (ativas e inativas). */
  paymentMethods: PaymentMethodInfo[];
  /** Só as ativas, na ordem de exibição. */
  activePaymentMethods: PaymentMethodInfo[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  save: (values: Partial<AppSettings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [paymentMethods, setMethods] = useState<PaymentMethodInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [raw, methods] = await Promise.all([getSettings(), listPaymentMethods().catch(() => [] as PaymentMethodInfo[])]);
      setSettings(mergeSettings(raw));
      setPaymentMethods(methods);
      setMethods(allPaymentMethods());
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

  const activePaymentMethods = useMemo(() => paymentMethods.filter((m) => m.active), [paymentMethods]);
  const value = useMemo(() => ({ settings, paymentMethods, activePaymentMethods, loading, error, reload, save }), [settings, paymentMethods, activePaymentMethods, loading, error, reload, save]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings fora do SettingsProvider');
  return ctx;
}
