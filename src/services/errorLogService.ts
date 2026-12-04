import { supabase } from '../lib/supabase';

export interface ClientErrorRow {
  id: string;
  created_at: string;
  message: string;
  stack: string | null;
  context: string | null;
  url: string | null;
  user_agent: string | null;
}

export async function listClientErrors(limit = 50): Promise<ClientErrorRow[]> {
  const { data, error } = await supabase.from('client_errors').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error('Erro ao carregar o registro de erros: ' + error.message);
  return (data ?? []) as ClientErrorRow[];
}

export async function clearClientErrors(): Promise<void> {
  const { error } = await supabase.from('client_errors').delete().gte('created_at', '1970-01-01');
  if (error) throw new Error('Erro ao limpar o registro: ' + error.message);
}