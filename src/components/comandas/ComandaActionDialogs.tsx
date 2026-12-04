import { useState } from 'react';
import { ArrowLeftRight, Combine, Gift } from 'lucide-react';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { CustomerPicker } from '../customers/CustomerPicker';
import { useSettings } from '../../context/SettingsContext';
import type { Comanda, Customer, Product, TableWithState } from '../../lib/types';
import {
  cancelBlockers, cancelComanda, comandaLabel, linkComandaCustomer, mergeComandas, moveComanda, redeemLoyaltyReward, updateComandaNotes,
} from '../../services/comandaService';
import type { DialogCallbacks } from './dialogTypes';

/** Roda uma ação e devolve o resultado pelos callbacks da janela. */
async function attempt(action: () => Promise<string>, cb: Pick<DialogCallbacks, 'onDone' | 'onError'>, fallback: string) {
  try { cb.onDone(await action()); } catch (err) { cb.onError(err instanceof Error ? err.message : fallback); }
}

interface Choice { key: string; tableId: string; comanda: Comanda | null; label: string; sub: string | null }

/** Trocar de mesa (para uma mesa livre) ou juntar com outra comanda, com confirmação na própria janela. */
export function TableActionModal({ mode, comanda, tables, openComandas, onDone, onError, onClose }: DialogCallbacks & {
  mode: 'move' | 'merge';
  comanda: Comanda;
  tables: TableWithState[];
  openComandas: Comanda[];
}) {
  const [target, setTarget] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const label = comandaLabel(comanda);

  const choices: Choice[] = mode === 'move'
    ? tables.filter((t) => !t.comanda).map((t) => ({ key: t.id, tableId: t.id, comanda: null, label: `Mesa ${t.number}`, sub: null }))
    : openComandas.filter((c) => c.id !== comanda.id).map((c) => ({ key: c.id, tableId: '', comanda: c, label: comandaLabel(c), sub: c.customer_name }));

  async function confirm() {
    if (!target) return;
    setBusy(true);
    await attempt(async () => {
      if (mode === 'move') await moveComanda(comanda.id, target.tableId);
      else await mergeComandas(comanda.id, target.comanda!.id);
      return mode === 'move' ? `${label} movida` : `${label} juntada com ${target.label}`;
    }, { onDone, onError }, 'Erro ao atualizar a comanda');
    setBusy(false);
  }

  return (
    <Modal open onClose={onClose} title={mode === 'move' ? 'Trocar de mesa' : 'Juntar com outra comanda'}>
      <div className="space-y-3">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {mode === 'move' ? `Escolha a mesa livre para onde ${label} vai.` : `Os itens de ${label} passam para a comanda escolhida, e esta é encerrada.`}
        </p>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[40vh] overflow-y-auto thin-scroll">
          {choices.length === 0 && <p className="col-span-full py-4 text-center text-sm text-zinc-500 dark:text-zinc-400">{mode === 'move' ? 'Nenhuma mesa livre.' : 'Nenhuma outra comanda aberta.'}</p>}
          {choices.map((o) => (
            <button key={o.key} type="button" aria-pressed={target?.key === o.key} onClick={() => setTarget(o)}
              className={`rounded-xl border-2 px-2 py-3 text-sm font-bold transition-colors ${target?.key === o.key
                ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:border-orange-400'}`}>
              {o.label}
              {o.sub && <span className="block text-[11px] font-normal text-zinc-500 dark:text-zinc-400 truncate">{o.sub}</span>}
            </button>
          ))}
        </div>
        {target && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 space-y-3">
            <p className="text-sm text-amber-900 dark:text-amber-200">
              {mode === 'move'
                ? <>Mover <b>{label}</b> para <b>{target.label}</b>?</>
                : <>Juntar <b>{label}</b> com <b>{target.label}</b>? Os itens passam para <b>{target.label}</b> e <b>{label}</b> é encerrada. Não dá para desfazer.</>}
            </p>
            <div className="flex justify-end">
              <Button size="sm" onClick={() => void confirm()} disabled={busy}>
                {mode === 'move' ? <ArrowLeftRight size={15} /> : <Combine size={15} />} Confirmar
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Escolha do brinde de fidelidade (produtos da categoria do programa). */
export function RewardModal({ comanda, products, onDone, onError, onClose }: DialogCallbacks & { comanda: Comanda; products: Product[] }) {
  const { settings } = useSettings();
  const l = settings.loyalty;
  return (
    <Modal open onClose={onClose} title="Resgatar brinde de fidelidade">
      <div className="space-y-3">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Escolha o {l.category.toLowerCase()} do brinde{l.reward_variant ? ` (${l.reward_variant})` : ''}. Ele entra no novo pedido sem custo e usa {l.stamps_needed} selos.
        </p>
        <div className="grid grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto thin-scroll">
          {products.filter((p) => p.sellable !== false && p.product_categories?.name === l.category).map((p) => (
            <button key={p.id} type="button" onClick={() => void attempt(async () => { await redeemLoyaltyReward(comanda.id, p.id); return 'Brinde adicionado ao novo pedido'; }, { onDone, onError }, 'Erro ao resgatar')}
              className="rounded-xl border-2 border-zinc-200 dark:border-zinc-700 p-3 text-left text-sm font-medium text-zinc-800 dark:text-zinc-100 hover:border-orange-400">
              <Gift size={14} className="inline mr-1 text-orange-500" /> {p.name}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/** Observações gerais da comanda. */
export function NotesModal({ comanda, onDone, onError, onClose }: DialogCallbacks & { comanda: Comanda }) {
  const [notes, setNotes] = useState(comanda.notes ?? '');
  return (
    <Modal open onClose={onClose} title="Observações da comanda">
      <div className="space-y-4">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Ex.: sem cebola, mesa perto da janela…" aria-label="Observações" autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => void attempt(async () => { await updateComandaNotes(comanda.id, notes); return 'Observações salvas'; }, { onDone, onError }, 'Erro ao salvar observações')}>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Cancelamento da comanda inteira (exige justificativa). */
export function CancelComandaModal({ comanda, onDone, onError, onClose }: DialogCallbacks & { comanda: Comanda }) {
  const [reason, setReason] = useState('');
  const blockers = cancelBlockers(comanda.comanda_items ?? []);
  if (blockers.length > 0) {
    return (
      <Modal open onClose={onClose} title="Cancelar comanda">
        <div className="space-y-4">
          <div role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-800 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300 px-3 py-2.5 text-sm space-y-2">
            <p className="font-semibold">Esta comanda não pode ser cancelada.</p>
            <p>Há itens que já foram para a produção ou já foram entregues:</p>
            <ul className="list-disc pl-5">
              {blockers.map((i) => (
                <li key={i.id}>{i.quantity}× {i.product_name} <span className="opacity-80">({Number(i.delivered_quantity ?? 0) > 0 ? 'entregue' : 'na produção'})</span></li>
              ))}
            </ul>
            <p>Cancele os itens um a um (a esteira é avisada) ou feche a conta normalmente.</p>
          </div>
          <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Entendi</Button></div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose} title="Cancelar comanda">
      <div className="space-y-4">
        <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300 px-3 py-2.5 text-sm">
          O cancelamento exige justificativa e ficará registrado no histórico.
        </div>
        <Textarea label="Justificativa *" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Ex.: cliente desistiu do pedido" autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Voltar</Button>
          <Button variant="danger" disabled={!reason.trim()}
            onClick={() => void attempt(async () => { await cancelComanda(comanda.id, reason); return 'Comanda cancelada'; }, { onDone, onError }, 'Erro ao cancelar comanda')}>
            Confirmar cancelamento
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Vincula um cliente cadastrado à comanda. */
export function LinkCustomerModal({ comanda, onDone, onError, onClose }: DialogCallbacks & { comanda: Comanda }) {
  const { settings } = useSettings();
  return (
    <Modal open onClose={onClose} title="Cliente">
      <CustomerPicker
        selectedId={comanda.customer_id}
        stampsNeeded={settings.loyalty.enabled ? settings.loyalty.stamps_needed : undefined}
        onSelect={(c: Customer) => void attempt(async () => { await linkComandaCustomer(comanda.id, c); return `Cliente ${c.name} vinculado`; }, { onDone, onError }, 'Erro ao vincular cliente')} />
    </Modal>
  );
}
