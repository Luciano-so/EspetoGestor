import { useState } from 'react';
import { Gift, Loader2, Lock, ShoppingBag, Smartphone, StickyNote, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { SidesSummary } from './SidesPicker';
import { formatCurrency } from '../../lib/format';
import { PREP_SECTOR_LABELS, PREP_STATUS_LABELS, type ComandaItem, type Product } from '../../lib/types';
import { PREP_STATUS_CHIP, STARTED_STATUSES } from './constants';

const chip = 'whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold';

/** Editor da observação (e da opção) de um item já lançado. */
function ItemNoteEditor({ item, options, onSave, onCancel }: {
  item: ComandaItem;
  options: { id: string; label: string }[];
  onSave: (text: string, option: string | null, takeaway: boolean) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(item.notes ?? '');
  const [option, setOption] = useState<string | null>(item.option_label ?? null);
  const [takeaway, setTakeaway] = useState(item.takeaway === true);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const ok = await onSave(text, option, takeaway);
    setSaving(false);
    if (ok) onCancel();
  }

  return (
    <div className="mt-2 ml-11 space-y-2">
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {options.map((o) => (
            <button key={o.id} type="button" aria-pressed={option === o.label} onClick={() => setOption(option === o.label ? null : o.label)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${option === o.label
                ? 'bg-orange-500 border-orange-500 text-white'
                : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-orange-400'}`}>
              {o.label}
            </button>
          ))}
        </div>
      )}
      <button type="button" aria-pressed={takeaway} onClick={() => setTakeaway(!takeaway)}
        className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-bold transition-colors ${takeaway ? 'border-violet-600 bg-violet-600 text-white' : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-violet-400'}`}>
        <ShoppingBag size={13} /> Para viagem {takeaway ? '(sim)' : ''}
      </button>
      <div className="flex gap-2">
        <input autoFocus value={text} maxLength={120} aria-label="Observação do item" placeholder="Observação (ex.: sem sal)…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') onCancel(); }}
          className="flex-1 min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
        <Button size="sm" variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button size="sm" onClick={() => void save()} disabled={saving}>{saving && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
      </div>
    </div>
  );
}

/** Uma linha de item da comanda: quantidade, nome, etiquetas de situação e ações (observação, cortesia, remover). */
export function OrderItemRow({ item, product, canEdit, isAdmin, onRemove, onCourtesy, onSaveNote }: {
  item: ComandaItem;
  product: Product | undefined;
  /** Comanda aberta (não aguardando pagamento). */
  canEdit: boolean;
  isAdmin: boolean;
  onRemove: (item: ComandaItem) => void;
  onCourtesy: (item: ComandaItem) => void;
  onSaveNote: (itemId: string, text: string, option: string | null, takeaway?: boolean) => Promise<boolean>;
}) {
  const [editingNote, setEditingNote] = useState(false);
  const cancelled = item.prep_status === 'cancelled';
  const started = STARTED_STATUSES.includes(item.prep_status ?? '');
  const productLocked = started && product?.lock_after_production === true;
  const locked = item.prep_status === 'delivered' || cancelled || productLocked;
  const deliveredQty = Number(item.delivered_quantity ?? 0);
  const lockTitle = cancelled ? 'Item cancelado' : productLocked ? 'Já entrou em produção: este produto não pode ser cancelado' : 'Item entregue: não pode ser alterado nem removido';
  const iconBtn = 'p-1 rounded-md text-zinc-500 dark:text-zinc-400';

  return (
    <div className="group px-4 py-2.5">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0 min-w-[2rem] rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-center text-xs font-bold text-zinc-700 dark:text-zinc-300 tabular-nums">
          {cancelled ? item.cancelled_quantity : item.quantity}×
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2">
            <p className={`flex-1 min-w-0 text-sm font-medium leading-snug ${cancelled ? 'line-through text-zinc-500 dark:text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>{item.product_name}</p>
            <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-900 dark:text-white">{formatCurrency(item.total)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {item.origin === 'qr' && (
              <span className={`inline-flex items-center gap-1 bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 ${chip}`} title="Pedido feito pelo cliente no QR Code"><Smartphone size={11} /> Cliente (QR)</span>
            )}
            {item.takeaway && (
              <span className={`inline-flex items-center gap-1 bg-violet-600 text-white ${chip}`}><ShoppingBag size={11} /> VIAGEM</span>
            )}
            {item.is_courtesy && (
              <span className={`inline-flex items-center gap-1 bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 ${chip}`} title={item.courtesy_reason ?? undefined}>
                <Gift size={11} /> {item.loyalty_reward ? 'Brinde fidelidade' : 'Cortesia'}
              </span>
            )}
            {item.option_label && <span className="whitespace-nowrap rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-orange-600 dark:text-orange-400">{item.option_label}</span>}
            {item.sides && item.sides.some((s) => s.action !== 'keep') && <span className="basis-full"><SidesSummary sides={item.sides} compact /></span>}
            {!cancelled && Number(item.cancelled_quantity ?? 0) > 0 && (
              <span className={`bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 ${chip}`}>{item.cancelled_quantity} cancelado(s)</span>
            )}
            {item.prep_status === 'ready' && deliveredQty > 0 && (
              <span className={`bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200 ${chip}`}>{deliveredQty} de {item.quantity} entregue(s)</span>
            )}
            {item.prep_status && item.prep_status !== 'none' && item.prep_status !== 'draft' && (
              <span className={`${chip} ${PREP_STATUS_CHIP[item.prep_status]}`} title={item.prep_sector ? `Setor: ${PREP_SECTOR_LABELS[item.prep_sector]}` : undefined}>
                {PREP_STATUS_LABELS[item.prep_status]}
              </span>
            )}
            {item.notes && !editingNote && (
              <button type="button" onClick={() => !locked && setEditingNote(true)} disabled={locked}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 max-w-full">
                <StickyNote size={11} className="shrink-0" /> <span className="break-words text-left">{item.notes}</span>
              </button>
            )}
            <span className="whitespace-nowrap text-[11px] text-zinc-500 dark:text-zinc-400">{formatCurrency(item.unit_price)} un.</span>
            <span className="ml-auto flex items-center">
              {isAdmin && item.prep_status !== 'draft' && !cancelled && !item.loyalty_reward && (
                <button type="button" onClick={() => onCourtesy(item)} title={item.is_courtesy ? 'Retirar cortesia' : 'Dar cortesia'} aria-label={item.is_courtesy ? 'Retirar cortesia' : 'Dar cortesia'}
                  className={`${iconBtn} hover:bg-fuchsia-50 dark:hover:bg-fuchsia-500/10 ${item.is_courtesy ? '!text-fuchsia-500' : 'hover:text-fuchsia-500'}`}>
                  <Gift size={14} />
                </button>
              )}
              {locked ? (
                <span className="p-1 text-zinc-400 dark:text-zinc-600" title={lockTitle}><Lock size={14} /></span>
              ) : (
                <>
                  <button type="button" onClick={() => void onSaveNote(item.id, item.notes ?? '', item.option_label ?? null, !item.takeaway)}
                    title={item.takeaway ? 'Tirar de viagem' : 'Marcar como viagem'} aria-label={item.takeaway ? 'Tirar de viagem' : 'Marcar como viagem'} aria-pressed={item.takeaway === true}
                    className={`${iconBtn} hover:bg-violet-50 dark:hover:bg-violet-500/10 ${item.takeaway ? '!text-violet-600' : 'hover:text-violet-600'}`}><ShoppingBag size={14} /></button>
                  <button type="button" onClick={() => setEditingNote(true)} title="Observação do item" aria-label="Observação do item"
                    className={`${iconBtn} hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-500/10`}><StickyNote size={14} /></button>
                  {canEdit && (
                    <button type="button" onClick={() => onRemove(item)} aria-label={item.prep_status === 'draft' ? 'Remover item' : 'Cancelar item (todo ou parte)'}
                      title={item.prep_status === 'draft' ? 'Remover item' : 'Cancelar item (todo ou parte)'}
                      className={`${iconBtn} hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30`}><Trash2 size={14} /></button>
                  )}
                </>
              )}
            </span>
          </div>
        </div>
      </div>
      {editingNote && (
        <ItemNoteEditor item={item} options={product?.product_options ?? []} onSave={(t, o, v) => onSaveNote(item.id, t, o, v)} onCancel={() => setEditingNote(false)} />
      )}
    </div>
  );
}
