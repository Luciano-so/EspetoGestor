import { supabase } from '../lib/supabase';
import type { ComandaItem, ItemStage, StageSector, StageStatus } from '../lib/types';

interface ComandaRef {
  id: string;
  status: string;
  customer_name: string | null;
  label?: string | null;
  dining_tables: { number: number } | null;
}

/** Item da comanda com a comanda de origem e as etapas (para mostrar a outra etapa no card). */
export interface ProductionItem extends ComandaItem {
  comandas: ComandaRef;
  comanda_item_stages: Pick<ItemStage, 'id' | 'sector' | 'status' | 'finished_at'>[];
}

/** Etapa de um setor + item da comanda. */
export interface StageOrder extends ItemStage {
  comanda_items: ProductionItem;
}

const ITEM_SELECT = '*, comandas(id, status, customer_name, label, dining_tables(number)), comanda_item_stages(id, sector, status, finished_at)';
const STAGE_SELECT = `*, comanda_items!inner(${ITEM_SELECT})`;

function startOfToday(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

const notCancelled = <T extends { comandas?: ComandaRef | null }>(i: T) => i.comandas?.status !== 'cancelled';

/**
 * Etapas do setor: aguardando e em preparo (todas) + finalizadas hoje cujo item ainda não foi entregue.
 * Mais antigas primeiro.
 */
/** Aviso de item que saiu da produção (comanda cancelada ou item removido) aguardando "Ciente". */
export interface ProductionAlert {
  id: string;
  sector: StageSector;
  kind: 'comanda_cancelled' | 'item_removed';
  table_number: number | null;
  comanda_label?: string | null;
  customer_name: string | null;
  product_name: string;
  variant_label: string | null;
  option_label: string | null;
  quantity: number;
  stage_status: StageStatus;
  reason: string | null;
  created_by_name: string | null;
  created_at: string;
}

export async function listStageBoard(sector: StageSector): Promise<{ stages: StageOrder[]; alerts: ProductionAlert[] }> {
  const [active, done, cancelled] = await Promise.all([
    supabase.from('comanda_item_stages').select(STAGE_SELECT)
      .eq('sector', sector).in('status', ['pending', 'in_progress'])
      .order('created_at', { ascending: true }).limit(300),
    supabase.from('comanda_item_stages').select(STAGE_SELECT)
      .eq('sector', sector).eq('status', 'done').gte('finished_at', startOfToday())
      .neq('comanda_items.prep_status', 'delivered')
      .order('finished_at', { ascending: false }).limit(100),
    // Itens cancelados/removidos que já estavam em preparo: aviso até alguém confirmar que viu
    supabase.from('production_alerts').select('*')
      .eq('sector', sector).is('ack_at', null)
      .order('created_at', { ascending: true }).limit(100),
  ]);
  if (cancelled.error) throw new Error('Erro ao carregar avisos: ' + cancelled.error.message);
  if (active.error) throw new Error('Erro ao carregar pedidos: ' + active.error.message);
  if (done.error) throw new Error('Erro ao carregar finalizados: ' + done.error.message);
  return {
    stages: ([...(active.data ?? []), ...(done.data ?? [])] as StageOrder[]).filter((s) => notCancelled(s.comanda_items)),
    alerts: (cancelled.data ?? []) as ProductionAlert[],
  };
}

export async function ackProductionAlert(alertId: string, sector: StageSector): Promise<void> {
  const { error } = await supabase.rpc('ack_production_alert', { p_alert_id: alertId, p_sector: sector });
  if (error) throw new Error(error.message);
}

export async function setStageStatus(stageId: string, sector: StageSector, status: StageStatus): Promise<void> {
  const { error } = await supabase.rpc('set_stage_status', { p_stage_id: stageId, p_sector: sector, p_status: status });
  if (error) throw new Error(error.message);
}

/** Itens liberados (todas as etapas concluídas) aguardando entrega, mais antigos primeiro. */
export async function listDeliveryQueue(): Promise<ProductionItem[]> {
  const { data, error } = await supabase.from('comanda_items').select(ITEM_SELECT)
    .eq('prep_status', 'ready')
    .order('ready_at', { ascending: true }).limit(300);
  if (error) throw new Error('Erro ao carregar entregas: ' + error.message);
  return ((data ?? []) as ProductionItem[]).filter(notCancelled);
}

/** Itens de produção entregues hoje, mais recentes primeiro. */
export async function listDeliveredToday(): Promise<ProductionItem[]> {
  const { data, error } = await supabase.from('comanda_items').select(ITEM_SELECT)
    .eq('prep_status', 'delivered').neq('prep_flow', 'none')
    .gte('delivered_at', startOfToday())
    .order('delivered_at', { ascending: false }).limit(100);
  if (error) throw new Error('Erro ao carregar entregues: ' + error.message);
  return (data ?? []) as ProductionItem[];
}

export async function deliverItem(itemId: string): Promise<void> {
  const { error } = await supabase.rpc('deliver_item', { p_item_id: itemId });
  if (error) throw new Error(error.message);
}

/** Assina mudanças de produção (itens, etapas e comandas) e chama onChange — agrupando rajadas. */
export function subscribeProduction(name: string, onChange: () => void, onStatus: (live: boolean) => void): () => void {
  let timer: number | undefined;
  const fire = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(onChange, 300);
  };
  const channel = supabase
    .channel(`production-${name}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comanda_item_stages' }, fire)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comanda_items' }, fire)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'comandas' }, fire)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'production_alerts' }, fire)
    .subscribe((status) => onStatus(status === 'SUBSCRIBED'));
  const poll = window.setInterval(onChange, 20000);
  const onFocus = () => onChange();
  window.addEventListener('focus', onFocus);
  return () => {
    window.clearTimeout(timer);
    window.clearInterval(poll);
    window.removeEventListener('focus', onFocus);
    void supabase.removeChannel(channel);
  };
}
