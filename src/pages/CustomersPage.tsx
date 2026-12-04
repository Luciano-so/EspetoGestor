import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, Search, UserPlus } from 'lucide-react';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { Button } from '../components/ui/Button';
import { Pagination } from '../components/ui/Pagination';
import { Toast, type ToastState } from '../components/ui/Toast';
import { CustomerCard } from '../components/customers/CustomerCard';
import { CustomerDetailModal } from '../components/customers/CustomerDetailModal';
import { CustomerFilters, type CustomerFilter } from '../components/customers/CustomerFilters';
import { CustomerFormModal } from '../components/customers/CustomerFormModal';
import { CustomerTable, type CustomerSort } from '../components/customers/CustomerTable';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { Customer } from '../lib/types';
import {
  customerCounts, deactivateCustomer, getCustomerHistory, queryCustomers, saveCustomer, type CustomerSortKey,
} from '../services/customerService';

type Hist = Awaited<ReturnType<typeof getCustomerHistory>>;
const SIZE_KEY = 'espeto.customers.pageSize';

/** Clientes: grade paginada (busca, filtro e ordenação no banco), com ficha, WhatsApp e cadastro. */
export function CustomersPage() {
  const { isAdmin } = useAuth();
  const { settings } = useSettings();
  const loyalty = settings.loyalty;
  const [rows, setRows] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, reward: 0, birthday: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [sort, setSort] = useState<CustomerSort>({ key: 'name', ascending: true });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => { try { return Number(localStorage.getItem(SIZE_KEY)) || 25; } catch { return 25; } });
  const [toast, setToast] = useState<ToastState | null>(null);
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Customer | null>(null);
  const [hist, setHist] = useState<Hist | null>(null);
  const [removing, setRemoving] = useState<Customer | null>(null);
  const requestId = useRef(0);
  const fail = (e: unknown, fallback = 'Erro') => setToast({ type: 'error', message: e instanceof Error ? e.message : fallback });

  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const result = await queryCustomers({ search: debounced, filter, stampsNeeded: loyalty.stamps_needed, sort: sort.key, ascending: sort.ascending, page, pageSize });
      if (id !== requestId.current) return; // chegou uma consulta mais nova
      setRows(result.rows);
      setTotal(result.total);
    } catch (e) { if (id === requestId.current) fail(e); } finally { if (id === requestId.current) setLoading(false); }
  }, [debounced, filter, loyalty.stamps_needed, sort, page, pageSize]);
  useEffect(() => { void load(); }, [load]);

  const loadCounts = useCallback(() => { void customerCounts(loyalty.stamps_needed).then(setCounts).catch(() => undefined); }, [loyalty.stamps_needed]);
  useEffect(() => { loadCounts(); }, [loadCounts]);

  const refresh = () => { void load(); loadCounts(); };
  const changeSort = (key: CustomerSortKey) => { setSort((s) => ({ key, ascending: s.key === key ? !s.ascending : key !== 'created_at' && key !== 'loyalty_stamps' })); setPage(1); };
  const changeFilter = (f: CustomerFilter) => { setFilter(f); setPage(1); };
  const changeSize = (n: number) => { setPageSize(n); setPage(1); try { localStorage.setItem(SIZE_KEY, String(n)); } catch { /* ok */ } };

  async function openDetail(c: Customer) {
    setDetail(c);
    setHist(null);
    try { setHist(await getCustomerHistory(c.id)); } catch (e) { fail(e); }
  }
  async function handleSave(c: Partial<Customer>) {
    setSaving(true);
    try {
      await saveCustomer(c as Customer);
      setEditing(null);
      refresh();
      setToast({ type: 'success', message: 'Cliente salvo' });
    } catch (e) { fail(e, 'Erro ao salvar'); } finally { setSaving(false); }
  }
  async function handleRemove() {
    if (!removing) return;
    try {
      await deactivateCustomer(removing.id);
      setRemoving(null);
      setDetail(null);
      refresh();
    } catch (e) { fail(e); }
  }

  const empty = !loading && rows.length === 0;
  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <CustomerFilters value={filter} onChange={changeFilter} counts={counts} loyaltyOn={loyalty.enabled} />

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou telefone…" aria-label="Buscar cliente"
            className="h-11 w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
        <Button size="lg" onClick={() => setEditing({ name: '' })}><Plus size={18} /> <span className="hidden sm:inline">Novo cliente</span><span className="sm:hidden">Novo</span></Button>
      </div>

      {loyalty.enabled && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Fidelidade: cada {loyalty.category.toLowerCase()} comprado vale 1 selo. Com {loyalty.stamps_needed} selos o cliente ganha 1{loyalty.reward_variant ? ` (${loyalty.reward_variant.toLowerCase()})` : ''}.
        </p>
      )}

      {empty ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 py-14 text-center">
          <UserPlus size={30} className="mb-2 text-zinc-300 dark:text-zinc-600" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{counts.all === 0 && !debounced ? 'Nenhum cliente cadastrado ainda.' : 'Nenhum cliente encontrado com esse filtro.'}</p>
          {counts.all === 0 && !debounced && <Button className="mt-3" onClick={() => setEditing({ name: '' })}><Plus size={16} /> Cadastrar o primeiro cliente</Button>}
        </div>
      ) : (
        <div className={`relative space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          {loading && rows.length === 0 && <div className="flex justify-center py-16 text-zinc-500"><Loader2 className="animate-spin" /></div>}
          {rows.length > 0 && (
            <>
              <div className="hidden md:block">
                <CustomerTable rows={rows} sort={sort} onSort={changeSort} loyaltyOn={loyalty.enabled} stampsNeeded={loyalty.stamps_needed} onOpen={(c) => void openDetail(c)} onEdit={setEditing} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 md:hidden">
                {rows.map((c) => <CustomerCard key={c.id} customer={c} loyaltyOn={loyalty.enabled} stampsNeeded={loyalty.stamps_needed} onOpen={(x) => void openDetail(x)} />)}
              </div>
              <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={changeSize} itemLabel="clientes" />
            </>
          )}
        </div>
      )}

      {detail && (
        <CustomerDetailModal customer={detail} hist={hist} loyaltyOn={loyalty.enabled} stampsNeeded={loyalty.stamps_needed} isAdmin={isAdmin}
          onEdit={() => { setEditing(detail); setDetail(null); }} onDeactivate={() => setRemoving(detail)} onClose={() => setDetail(null)} />
      )}
      {editing && <CustomerFormModal initial={editing} all={rows} saving={saving} onSave={(c) => void handleSave(c)} onClose={() => setEditing(null)} />}
      <ConfirmModal open={!!removing} title="Desativar cliente" danger confirmLabel="Desativar" onCancel={() => setRemoving(null)} onConfirm={() => void handleRemove()}>
        Desativar <b>{removing?.name}</b>? Ele sai da lista, mas o histórico de compras e os selos continuam guardados.
      </ConfirmModal>
    </div>
  );
}