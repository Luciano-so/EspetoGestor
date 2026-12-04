import { supabase } from '../lib/supabase';
import type { ServiceRequest } from '../lib/serviceRequests';

/** Chamados em aberto (pendentes e em atendimento), do mais antigo para o mais novo. */
export async function listActiveRequests(): Promise<ServiceRequest[]> {
  const { data, error } = await supabase.from('service_requests').select('*').in('status', ['pending', 'in_progress']).order('created_at', { ascending: true });
  if (error) throw new Error('Erro ao carregar chamados: ' + error.message);
  return (data ?? []) as ServiceRequest[];
}

export type RequestAction = 'start' | 'complete' | 'cancel';
const RPC: Record<RequestAction, string> = { start: 'service_request_start', complete: 'service_request_complete', cancel: 'service_request_cancel' };

export async function actOnRequest(id: string, action: RequestAction): Promise<void> {
  const { error } = await supabase.rpc(RPC[action], { p_id: id });
  if (error) throw new Error(error.message);
}
