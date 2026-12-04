export type RequestKind = 'waiter' | 'bill';
export type RequestStatus = 'pending' | 'in_progress' | 'done' | 'cancelled';

export interface ServiceRequest {
  id: string;
  comanda_id: string;
  kind: RequestKind;
  status: RequestStatus;
  created_at: string;
  started_at: string | null;
  started_by_name: string | null;
  done_at: string | null;
  done_by_name: string | null;
  cancelled_at: string | null;
  cancelled_by_role: 'customer' | 'staff' | 'system' | null;
  cancelled_by_name: string | null;
}

export const REQUEST_KIND_LABELS: Record<RequestKind, string> = { waiter: 'Chamar garçom', bill: 'Solicitar conta' };
/** Texto curto usado nos indicadores das mesas. */
export const REQUEST_KIND_SHORT: Record<RequestKind, string> = { waiter: 'Chamou garçom', bill: 'Pediu a conta' };
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'Pendente', in_progress: 'Em atendimento', done: 'Concluída', cancelled: 'Cancelada',
};
export const isActiveRequest = (r: { status: RequestStatus }): boolean => r.status === 'pending' || r.status === 'in_progress';
