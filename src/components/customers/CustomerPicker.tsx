import { useEffect, useState } from 'react';
import { Loader2, Search, UserPlus, Star, Check } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { listCustomers, saveCustomer } from '../../services/customerService';
import type { Customer } from '../../lib/types';

/** Busca de cliente por nome/telefone, com cadastro rápido. */
export function CustomerPicker({ selectedId, onSelect, stampsNeeded }: {
  selectedId?: string | null;
  onSelect: (c: Customer) => void;
  stampsNeeded?: number;
}) {
  const [search, setSearch] = useState('');
  const [list, setList] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      listCustomers(search)
        .then((r) => alive && setList(r.slice(0, 30)))
        .catch((e) => alive && setError(e.message))
        .finally(() => alive && setLoading(false));
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [search]);

  async function create() {
    setSaving(true);
    setError(null);
    try {
      const c = await saveCustomer({ name, phone });
      onSelect(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  }

  if (creating) {
    return (
      <div className="space-y-3">
        <Input label="Nome *" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Input label="Telefone / WhatsApp" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="(65) 99999-9999" />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setCreating(false)}>Voltar</Button>
          <Button onClick={create} disabled={saving || !name.trim()}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />} Cadastrar e usar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nome ou telefone…" autoFocus
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
        <Button variant="secondary" onClick={() => {
          const digits = search.replace(/\D/g, '');
          setCreating(true);
          setName(digits.length >= 8 ? '' : search);
          setPhone(digits.length >= 8 ? search : '');
        }}>
          <UserPlus size={16} /> Novo
        </Button>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="max-h-72 overflow-y-auto thin-scroll rounded-xl border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-100 dark:divide-zinc-800">
        {loading && list.length === 0 && <p className="py-6 text-center text-sm text-zinc-500"><Loader2 size={16} className="inline animate-spin" /></p>}
        {!loading && list.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">Nenhum cliente encontrado.</p>}
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => onSelect(c)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-orange-50 dark:hover:bg-orange-500/10 ${selectedId === c.id ? 'bg-orange-50 dark:bg-orange-500/10' : ''}`}>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-zinc-900 dark:text-white">{c.name}</p>
              {c.phone && <p className="text-xs text-zinc-500">{formatPhone(c.phone)}</p>}
            </div>
            <span className={`flex items-center gap-1 text-xs font-semibold ${stampsNeeded && c.loyalty_stamps >= stampsNeeded ? 'text-emerald-600' : 'text-zinc-500'}`}>
              <Star size={12} /> {c.loyalty_stamps}{stampsNeeded ? `/${stampsNeeded}` : ''}
            </span>
            {selectedId === c.id && <Check size={16} className="text-orange-500" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export function formatPhone(p: string | null | undefined): string {
  const d = (p ?? '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p ?? '';
}
