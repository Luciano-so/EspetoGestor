import { useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, ClipboardCheck, History, Loader2, PackagePlus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { formatDateTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { listStockMovements, registerStockMovement } from '../../services/productService';
import type { Product, StockMovement, StockMovementType } from '../../lib/types';

type Mode = 'in' | 'out' | 'count';

const MODES: { key: Mode; label: string; icon: typeof ArrowUpCircle; hint: string; cls: string }[] = [
  { key: 'in', label: 'Entrada', icon: ArrowDownCircle, hint: 'Compra, reposição, devolução', cls: 'text-emerald-600' },
  { key: 'out', label: 'Saída', icon: ArrowUpCircle, hint: 'Perda, quebra, consumo interno', cls: 'text-red-600' },
  { key: 'count', label: 'Ajuste por contagem', icon: ClipboardCheck, hint: 'Informe quanto há de fato; o sistema lança a diferença', cls: 'text-sky-600' },
];

const TYPE_LABEL: Record<StockMovementType, { label: string; cls: string; sign: string }> = {
  in: { label: 'Entrada', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400', sign: '+' },
  out: { label: 'Saída', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400', sign: '−' },
  adjustment: { label: 'Ajuste', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400', sign: '−' },
  sale: { label: 'Venda', cls: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300', sign: '−' },
};

function num(v: string): number {
  return parseFloat(v.replace(',', '.'));
}
function fmt(n: number | null | undefined): string {
  return n == null ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

/**
 * Estoque de um produto: o saldo só muda por movimentação (entrada, saída ou ajuste por contagem),
 * sempre com motivo; o histórico mostra saldo antes/depois e quem fez.
 */
export function StockModal({ product, onClose, onChanged }: {
  product: Product | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<'move' | 'history'>('move');
  const [mode, setMode] = useState<Mode>('in');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<StockMovement[] | null>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!product) return;
    setTab('move');
    setMode('in');
    setQty('');
    setReason('');
    setError(null);
    setHistory(null);
    setCurrent(Number(product.current_stock));
  }, [product]);

  useEffect(() => {
    if (!product || tab !== 'history' || history) return;
    listStockMovements(product.id).then(setHistory).catch((e) => setError(e instanceof Error ? e.message : 'Erro ao carregar histórico'));
  }, [product, tab, history]);

  if (!product) return null;

  const value = num(qty);
  const valid = !isNaN(value) && (mode === 'count' ? value >= 0 : value > 0);
  const diff = mode === 'count' && valid ? value - current : null;
  const preview = !valid ? null : mode === 'in' ? current + value : mode === 'out' ? current - value : value;

  async function submit() {
    if (!product || !valid) return;
    if (!reason.trim()) return setError('Informe o motivo da movimentação');
    let type: StockMovementType;
    let quantity: number;
    let description = reason.trim();
    if (mode === 'count') {
      if (diff === 0) return setError('A contagem é igual ao saldo atual; nada a ajustar');
      type = diff! > 0 ? 'in' : 'adjustment';
      quantity = Math.abs(diff!);
      description = `Ajuste por contagem (contado: ${fmt(value)}) — ${description}`;
    } else {
      type = mode;
      quantity = value;
    }
    setSaving(true);
    setError(null);
    try {
      await registerStockMovement({
        product: { ...product, current_stock: current },
        type, quantity, description, userId: '', allowNegative: isAdmin,
      });
      setCurrent(preview ?? current);
      setQty('');
      setReason('');
      setHistory(null);
      onChanged();
      setTab('history');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar movimentação');
    } finally {
      setSaving(false);
    }
  }

  const inputCls = 'w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';

  return (
    <Modal open={!!product} onClose={onClose} title={`Estoque — ${product.name}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 px-4 py-3">
          <div>
            <p className="text-xs text-zinc-500">Saldo atual</p>
            <p className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">{fmt(current)} <span className="text-sm font-medium text-zinc-500">{product.unit}</span></p>
          </div>
          <div className="text-xs text-zinc-500">
            Mínimo: {fmt(product.min_stock)} {product.unit}
            {!product.track_stock && <p className="font-semibold text-amber-600">Controle de estoque desligado neste produto (as vendas não baixam o saldo).</p>}
          </div>
        </div>

        <div className="flex border-b border-zinc-200 dark:border-zinc-800 text-sm">
          {([['move', 'Movimentar', PackagePlus], ['history', 'Histórico', History]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={`flex items-center gap-1.5 px-4 py-2 font-semibold border-b-2 ${tab === k ? 'border-orange-600 text-orange-600 dark:text-orange-400' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {tab === 'move' ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {MODES.map((m) => {
                const Icon = m.icon;
                return (
                  <button key={m.key} type="button" onClick={() => { setMode(m.key); setError(null); }}
                    className={`rounded-xl border-2 p-3 text-left transition-colors ${mode === m.key ? 'border-orange-500 bg-orange-500/5' : 'border-zinc-200 dark:border-zinc-700 hover:border-orange-300'}`}>
                    <p className={`flex items-center gap-1.5 text-sm font-bold ${m.cls}`}><Icon size={16} /> {m.label}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">{m.hint}</p>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                {mode === 'count' ? `Quantidade contada (${product.unit})` : `Quantidade (${product.unit})`}
                <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" placeholder="0" className={`${inputCls} mt-1`} autoFocus />
              </label>
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Motivo *
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={150}
                  placeholder={mode === 'in' ? 'Ex.: compra no fornecedor X' : mode === 'out' ? 'Ex.: 2 latas amassadas' : 'Ex.: inventário de sexta'}
                  className={`${inputCls} mt-1`} />
              </label>
            </div>
            {preview != null && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Saldo vai de <b>{fmt(current)}</b> para <b className={preview < 0 ? 'text-red-600' : ''}>{fmt(preview)}</b> {product.unit}
                {diff != null && diff !== 0 && <> ({diff > 0 ? '+' : ''}{fmt(diff)})</>}
              </p>
            )}
            {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>Fechar</Button>
              <Button onClick={submit} disabled={saving || !valid}>
                {saving && <Loader2 size={16} className="animate-spin" />} Registrar movimentação
              </Button>
            </div>
          </div>
        ) : (
          <div className="max-h-[55vh] overflow-y-auto thin-scroll rounded-xl border border-zinc-200 dark:border-zinc-700">
            {!history ? (
              <div className="flex items-center justify-center py-10 text-zinc-500"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
            ) : history.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500">Nenhuma movimentação ainda.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-800 text-left text-xs text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Quando</th>
                    <th className="px-3 py-2 font-medium">Tipo</th>
                    <th className="px-3 py-2 font-medium text-right">Qtd.</th>
                    <th className="px-3 py-2 font-medium text-right">Saldo</th>
                    <th className="px-3 py-2 font-medium">Motivo</th>
                    <th className="px-3 py-2 font-medium hidden sm:table-cell">Por</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                  {history.map((m) => {
                    const t = TYPE_LABEL[m.type] ?? TYPE_LABEL.adjustment;
                    return (
                      <tr key={m.id}>
                        <td className="px-3 py-2 whitespace-nowrap text-xs">{formatDateTime(m.created_at)}</td>
                        <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${t.cls}`}>{t.label}</span></td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{t.sign}{fmt(m.quantity)}</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-xs text-zinc-500">
                          {m.balance_after != null ? <>{fmt(m.balance_before)} → <b className="text-zinc-800 dark:text-zinc-200">{fmt(m.balance_after)}</b></> : '—'}
                        </td>
                        <td className="px-3 py-2 text-xs">{m.description ?? '—'}</td>
                        <td className="px-3 py-2 text-xs hidden sm:table-cell">{m.user_name ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
