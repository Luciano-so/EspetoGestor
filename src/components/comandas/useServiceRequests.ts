import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNewItemAlert } from '../../lib/useAlerts';
import { supabase } from '../../lib/supabase';
import type { ServiceRequest } from '../../lib/serviceRequests';
import { actOnRequest, listActiveRequests, type RequestAction } from '../../services/requestService';

const DONE_MESSAGE: Record<RequestAction, string> = { start: 'Atendimento iniciado', complete: 'Chamado concluído', cancel: 'Chamado cancelado' };

/** Chamados de clientes em aberto, em tempo real, com som quando chega um novo. */
export function useServiceRequests(notify: (type: 'success' | 'error', message: string) => void) {
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const load = useCallback(async () => {
    try {
      setRequests(await listActiveRequests());
    } catch {
      // Sem a tabela (migration pendente) a tela de comandas segue funcionando sem chamados
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void load(), 250); };
    const channel = supabase.channel('service-requests')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_requests' }, refresh)
      .subscribe();
    // Rede de segurança caso o tempo real caia
    const poll = window.setInterval(() => void load(), 30000);
    window.addEventListener('focus', refresh);
    return () => {
      if (timer) clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener('focus', refresh);
      void supabase.removeChannel(channel);
    };
  }, [load]);

  useNewItemAlert(requests.filter((r) => r.status === 'pending').map((r) => r.id), loaded, 'call');

  const act = useCallback(async (id: string, action: RequestAction) => {
    setBusy((b) => new Set(b).add(id));
    try {
      await actOnRequest(id, action);
      notifyRef.current('success', DONE_MESSAGE[action]);
    } catch (err) {
      notifyRef.current('error', err instanceof Error ? err.message : 'Erro ao atualizar o chamado');
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(id); return n; });
      void load();
    }
  }, [load]);

  const byComanda = useMemo(() => {
    const map = new Map<string, ServiceRequest[]>();
    for (const r of requests) map.set(r.comanda_id, [...(map.get(r.comanda_id) ?? []), r]);
    return map;
  }, [requests]);

  return { requests, byComanda, busy, act };
}
export type ServiceRequestsState = ReturnType<typeof useServiceRequests>;
