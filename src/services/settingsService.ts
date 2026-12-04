import { supabase } from '../lib/supabase';

export async function getSettings(): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from('settings').select('key, value');
  if (error) throw new Error('Erro ao carregar configurações: ' + error.message);
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) out[row.key] = row.value;
  return out;
}

/** Grava várias configurações de uma vez (tudo ou nada). Somente administradores. */
export async function saveSettings(values: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc('save_settings', { p_values: values });
  if (error) throw new Error(error.message);
}
