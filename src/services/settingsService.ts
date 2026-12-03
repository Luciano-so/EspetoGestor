import { supabase } from '../lib/supabase';

export async function getSetting<T>(key: string): Promise<T | null> {
  const { data, error } = await supabase
    .from('settings')
    .select('value')
    .eq('key', key)
    .maybeSingle();
  if (error || !data) return null;
  return data.value as T;
}

export async function getSettings(): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from('settings').select('*');
  if (error) throw new Error('Erro ao carregar configurações: ' + error.message);
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) out[row.key] = row.value;
  return out;
}

export async function updateSetting(key: string, value: unknown): Promise<void> {
  const { error } = await supabase
    .from('settings')
    .update({ value, updated_at: new Date().toISOString() })
    .eq('key', key);
  if (error) throw new Error('Erro ao salvar configuração: ' + error.message);
}
