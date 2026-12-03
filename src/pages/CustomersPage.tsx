import { useEffect, useState } from 'react';
import { Loader2, Plus, Search, Star, Phone, Pencil, Trash2, Gift, Cake } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatPhone } from '../components/customers/CustomerPicker';
import { formatCurrency, formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_LOYALTY, deactivateCustomer, getCustomerHistory, listCustomers, saveCustomer } from '../services/customerService';
import { getSetting } from '../services/settingsService';
import type { Customer, LoyaltyConfig, LoyaltyTransaction } from '../lib/types';

type Hist = Awaited<ReturnType<typeof getCustomerHistory>>;

export function CustomersPage() {
  const { isAdmin } = useAuth();
  const [list, setList] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [loyalty, setLoyalty] = useState<LoyaltyConfig>(DEFAULT_LOYALTY);

  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Customer | null>(null);
  const [hist, setHist] = useState<Hist | null>(null);

  async function load(s = search) {
    try {
      setList(await listCustomers(s));
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    getSetting<LoyaltyConfig>('loyalty').then((v) => v && setLoyalty({ ...DEFAULT_LOYALTY, ...v }));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(search), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function openDetail(c: Customer) {
    setDetail(c);
    setHist(null);
    try { setHist(await getCustomerHistory(c.id)); } catch (e) { setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro' }); }
  }

  async function handleSave() {
    if (!editing) return;
    setSaving(true);
    try {
      await saveCustomer(editing as Customer);
      setEditing(null);
      await load();
      setToast({ type: 'success', message: 'Cliente salvo' });
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro ao salvar' });
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(c: Customer) {
    if (!window.confirm(`Remover ${c.name} da lista de clientes? O histórico de vendas continua guardado.`)) return;
    try {
      await deactivateCustomer(c.id);
      setDetail(null);
      await load();
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro' });
    }
  }

  const need = loyalty.stamps_needed;
  const stamps = (n: number) => (
    <div className="flex flex-wrap gap-1">
      {Array.from({ length: need }, (_, i) => (
        <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < Math.min(n, need) ? 'bg-orange-500' : 'bg-zinc-200 dark:bg-zinc-700'}`} />
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou telefone…"
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
        <Button onClick={() => setEditing({ name: '' })}><Plus size={16} /> Novo cliente</Button>
      </div>

      {loyalty.enabled && (
        <p className="text-sm text-zinc-500 flex items-center gap-1.5">
          <Gift size={15} className="text-orange-500" />
          Fidelidade: cada {loyalty.category.toLowerCase()} comprado vale 1 selo; com {need} selos o cliente ganha 1 {loyalty.category.toLowerCase()}{loyalty.reward_variant ? ` ${loyalty.reward_variant.toLowerCase()}` : ''}.
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-16 text-zinc-500"><Loader2 className="animate-spin" /></div>
      ) : list.length === 0 ? (
        <p className="py-16 text-center text-sm text-zinc-500">Nenhum cliente encontrado.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <button key={c.id} onClick={() => openDetail(c)}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 text-left hover:border-orange-400 transition-colors">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-zinc-900 dark:text-white">{c.name}</p>
                  {c.phone && <p className="text-xs text-zinc-500 flex items-center gap-1"><Phone size={11} /> {formatPhone(c.phone)}</p>}
                </div>
                {loyalty.enabled && (
                  <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${c.loyalty_stamps >= need ? 'bg-emerald-600 text-white' : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'}`}>
                    <Star size={11} /> {c.loyalty_stamps}/{need}
                  </span>
                )}
              </div>
              {loyalty.enabled && <div className="mt-2">{stamps(c.loyalty_stamps)}</div>}
            </button>
          ))}
        </div>
      )}

      {/* Detalhe */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.name ?? ''}>
        {detail && (
          <div className="space-y-4">
            <div className="text-sm text-zinc-600 dark:text-zinc-300 space-y-1">
              {detail.phone && <p className="flex items-center gap-1.5"><Phone size={14} /> {formatPhone(detail.phone)}</p>}
              {detail.birthday && <p className="flex items-center gap-1.5"><Cake size={14} /> {new Date(detail.birthday + 'T12:00').toLocaleDateString('pt-BR')}</p>}
              {detail.address && <p>{detail.address}</p>}
              {detail.notes && <p className="italic">{detail.notes}</p>}
            </div>
            {loyalty.enabled && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white mb-2">{detail.loyalty_stamps} selo(s){detail.loyalty_stamps >= need && ' — brinde disponível!'}</p>
                {stamps(detail.loyalty_stamps)}
              </div>
            )}
            {!hist ? (
              <div className="flex justify-center py-4"><Loader2 className="animate-spin text-zinc-400" /></div>
            ) : (
              <>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white mb-1">Compras</p>
                  {hist.comandas.length === 0 ? <p className="text-sm text-zinc-500">Nenhuma ainda.</p> : (
                    <div className="max-h-40 overflow-y-auto thin-scroll divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                      {hist.comandas.map((c) => {
                        const sale = Array.isArray(c.sales) ? c.sales[0] : c.sales;
                        return (
                          <div key={c.id} className="flex justify-between gap-2 py-1.5">
                            <span className="text-zinc-600 dark:text-zinc-300">{formatDateTime(c.opened_at)} · {c.label ?? 'Comanda'}</span>
                            <span className="font-semibold tabular-nums">{sale ? formatCurrency(sale.total) : c.status === 'cancelled' ? 'cancelada' : 'aberta'}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {hist.loyalty.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white mb-1">Selos</p>
                    <div className="max-h-40 overflow-y-auto thin-scroll divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                      {hist.loyalty.map((t: LoyaltyTransaction) => (
                        <div key={t.id} className="flex justify-between gap-2 py-1.5">
                          <span className="text-zinc-600 dark:text-zinc-300">{formatDateTime(t.created_at)} · {t.reason}</span>
                          <span className={`font-semibold tabular-nums ${t.stamps < 0 ? 'text-red-500' : 'text-emerald-600'}`}>{t.stamps > 0 ? '+' : ''}{t.stamps}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
            <div className="flex justify-between gap-2">
              {isAdmin ? (
                <Button variant="secondary" onClick={() => handleRemove(detail)}><Trash2 size={15} /> Remover</Button>
              ) : <span />}
              <Button onClick={() => { setEditing(detail); setDetail(null); }}><Pencil size={15} /> Editar</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cadastro / edição */}
      <Modal open={!!editing} onClose={() => !saving && setEditing(null)} title={editing?.id ? 'Editar cliente' : 'Novo cliente'}>
        {editing && (
          <div className="space-y-3">
            <Input label="Nome *" value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
            <Input label="Telefone / WhatsApp" inputMode="tel" value={editing.phone ?? ''} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} placeholder="(65) 99999-9999" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="E-mail" type="email" value={editing.email ?? ''} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
              <Input label="Aniversário" type="date" value={editing.birthday ?? ''} onChange={(e) => setEditing({ ...editing, birthday: e.target.value })} />
            </div>
            <Textarea label="Endereço (para delivery)" rows={2} value={editing.address ?? ''} onChange={(e) => setEditing({ ...editing, address: e.target.value })} />
            <Textarea label="Observações" rows={2} value={editing.notes ?? ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>Cancelar</Button>
              <Button onClick={handleSave} disabled={saving || !editing.name?.trim()}>
                {saving && <Loader2 size={16} className="animate-spin" />} Salvar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
