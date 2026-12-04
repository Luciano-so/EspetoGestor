import { useEffect, useMemo, useState } from 'react';
import { AccountBody } from '../components/account/AccountBody';
import { CODE_LENGTH, fetchAccount, normalizeCode } from '../services/accountService';
import { useAccount } from '../components/account/useAccount';
import { Logo } from '../components/ui/Logo';
import { Loader2, Minus, Plus, ShoppingCart, X, CheckCircle2, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatCurrency } from '../lib/format';

interface MenuVariant { name: string; price: number; description: string | null }
interface MenuProduct { id: string; name: string; description: string | null; price: number; out_of_stock?: boolean; variants: MenuVariant[]; options: string[] }
interface Menu { establishment: string; categories: { name: string; products: MenuProduct[] }[] }
interface TableInfo { table_number: number; label?: string; establishment: string; has_open_comanda: boolean; ordering_enabled?: boolean; account_enabled?: boolean }
interface CartLine { key: string; product: MenuProduct; variant: MenuVariant | null; option: string | null; notes: string; quantity: number }

const CATEGORY_TITLES: Record<string, string> = { Espetinho: 'Espetinhos', Bebida: 'Bebidas', Suco: 'Sucos', Sobremesa: 'Sobremesas' };
const NAME_KEY = 'espeto.qr.name';

const CODE_KEY = 'espeto.qr.code.';

/**
 * Página única do cliente pelo celular, aberta pelo QR da mesa (/mesa/<token>).
 * Pedir e Minha conta só aparecem depois de informar o código de 6 dígitos da comanda (o garçom informa na mesa).
 */
export function PublicOrderPage({ token }: { token: string }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [table, setTable] = useState<TableInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<string | null>(() => {
    try { return sessionStorage.getItem(CODE_KEY + token); } catch { return null; }
  });
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [picker, setPicker] = useState<MenuProduct | null>(null);
  const [pVariant, setPVariant] = useState<MenuVariant | null>(null);
  const [pOption, setPOption] = useState<string | null>(null);
  const [pNotes, setPNotes] = useState('');
  const [pQty, setPQty] = useState(1);
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [tab, setTab] = useState<'pedir' | 'conta'>('pedir');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Carrega o cardápio e a mesa: pelo QR (token) ou pela conta (código)
  useEffect(() => {
    let alive = true;
    void (async () => {
      const m = await supabase.rpc('public_menu');
      if (!alive) return;
      if (m.error || !m.data) return setError('Não foi possível carregar o cardápio. Tente novamente em instantes.');
      const menuData = m.data as Menu;
      const t = await supabase.rpc('public_table_info', { p_token: token });
      if (!alive) return;
      if (t.error || !t.data) return setError('Mesa não encontrada. Leia o QR Code da mesa novamente.');
      setTable(t.data as TableInfo);
      document.title = `Mesa ${(t.data as TableInfo).table_number} — ${menuData.establishment}`;
      setMenu(menuData);
    })();
    return () => { alive = false; };
  }, [token]);

  // Pelo QR da mesa: confere de tempos em tempos se a mesa foi aberta/fechada
  const waitingOpen = !!table && !table.has_open_comanda;
  const loaded = !!table;
  useEffect(() => {
    if (!loaded) return;
    const id = window.setInterval(() => {
      void supabase.rpc('public_table_info', { p_token: token }).then(({ data }) => { if (data) setTable(data as TableInfo); });
    }, waitingOpen ? 8000 : 15000);
    return () => window.clearInterval(id);
  }, [loaded, waitingOpen, token]);

  const accountOn = !!table && table.account_enabled === true;
  const needsCode = !!table && table.has_open_comanda && accountOn && !unlocked;
  const canOrder = !!table && table.ordering_enabled !== false && !needsCode;
  const canSeeAccount = accountOn && !!unlocked;
  const activeTab = tab === 'conta' && canSeeAccount ? 'conta' : canOrder ? 'pedir' : canSeeAccount ? 'conta' : 'pedir';
  const acc = useAccount(canSeeAccount ? unlocked ?? '' : '');

  // Conta encerrada: o código deixa de valer e volta a pedir um novo
  const accPhase = acc.state.phase;
  useEffect(() => {
    if (accPhase === 'invalid' && unlocked) {
      try { sessionStorage.removeItem(CODE_KEY + token); } catch { /* ok */ }
      setUnlocked(null);
    }
  }, [accPhase, token, unlocked]);

  async function unlock(entered: string) {
    const value = normalizeCode(entered);
    if (value.length !== CODE_LENGTH || gateBusy) return;
    setGateBusy(true);
    setGateError(null);
    try {
      const account = await fetchAccount(value);
      if (!account) setGateError('Código inválido ou conta já encerrada. Confira os 6 números com o garçom.');
      else if (account.order_token && account.order_token !== token) setGateError('Esse código é de outra mesa.');
      else {
        try { sessionStorage.setItem(CODE_KEY + token, value); } catch { /* ok */ }
        setUnlocked(value);
      }
    } catch (e) {
      setGateError(e instanceof Error ? e.message : 'Não foi possível conferir o código.');
    } finally {
      setGateBusy(false);
    }
  }
  const categories = useMemo(() => {
    if (!menu) return [];
    const q = query.trim().toLowerCase();
    return menu.categories
      .map((c) => ({ ...c, products: c.products.filter((p) => !q || p.name.toLowerCase().includes(q)) }))
      .filter((c) => c.products.length > 0);
  }, [menu, query]);

  const unit = (l: { product: MenuProduct; variant: MenuVariant | null }) => l.variant?.price ?? l.product.price;
  const total = cart.reduce((a, l) => a + unit(l) * l.quantity, 0);
  const count = cart.reduce((a, l) => a + l.quantity, 0);

  function open(p: MenuProduct) {
    setPicker(p);
    setPVariant(p.variants.length === 1 ? p.variants[0] : null);
    setPOption(null);
    setPNotes('');
    setPQty(1);
  }

  function addToCart() {
    if (!picker) return;
    const key = `${picker.id}|${pVariant?.name ?? ''}|${pOption ?? ''}|${pNotes.trim()}`;
    setCart((prev) => {
      const found = prev.find((l) => l.key === key);
      if (found) return prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(20, l.quantity + pQty) } : l));
      return [...prev, { key, product: picker, variant: pVariant, option: pOption, notes: pNotes.trim(), quantity: pQty }];
    });
    setPicker(null);
  }

  async function send() {
    if (sending) return;
    setSending(true);
    setSendError(null);
    try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* ok */ }
    const { data, error: err } = await supabase.rpc('public_place_order', {
      p_token: token,
      p_code: unlocked,
      p_customer_name: name.trim(),
      p_items: cart.map((l) => ({ product_id: l.product.id, variant: l.variant?.name ?? null, option: l.option, quantity: l.quantity, notes: l.notes })),
    });
    setSending(false);
    if (err) return setSendError(err.message);
    setDone((data as { items: number }).items);
    setCart([]);
    setCartOpen(false);
  }

  if (error) return <div className="min-h-screen flex items-center justify-center p-6 text-center text-zinc-600 bg-stone-100">{error}</div>;
  if (!menu || !table) return <div className="min-h-screen flex items-center justify-center text-zinc-500 bg-stone-100"><Loader2 className="animate-spin mr-2" /> Carregando…</div>;

  if (!table.has_open_comanda) {
    return (
      <div className="min-h-screen bg-stone-100 text-zinc-900">
        <header className="bg-zinc-950 text-white">
          <div className="mx-auto max-w-2xl px-4 py-5 flex items-center gap-3">
            <Logo size={48} />
            <div>
              <h1 className="text-xl font-bold leading-tight">{menu.establishment}</h1>
              <p className="text-sm text-zinc-400">Mesa {table.table_number}</p>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-2xl p-4">
          <div role="alert" className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-zinc-200">
            <h2 className="text-lg font-bold">Esta mesa ainda não foi aberta</h2>
            <p className="mt-1 text-sm text-zinc-600">Chame o garçom para abrir a sua mesa. Assim que ela for aberta, o cardápio aparece aqui sozinho.</p>
            <p className="mt-3 flex items-center justify-center gap-2 text-xs text-zinc-500"><Loader2 size={13} className="animate-spin" /> Verificando…</p>
          </div>
        </main>
      </div>
    );
  }
  if (needsCode) {
    return (
      <div className="min-h-screen bg-stone-100 text-zinc-900">
        <header className="bg-zinc-950 text-white">
          <div className="mx-auto max-w-2xl px-4 py-5 flex items-center gap-3">
            <Logo size={48} />
            <div>
              <h1 className="text-xl font-bold leading-tight">{menu.establishment}</h1>
              <p className="text-sm text-zinc-400">{table.label ?? `Mesa ${table.table_number}`}</p>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-2xl p-4">
          <form onSubmit={(e) => { e.preventDefault(); void unlock(new FormData(e.currentTarget).get('code')?.toString() ?? ''); }} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-zinc-200">
            <h2 className="text-lg font-bold">Digite o código da sua mesa</h2>
            <p className="text-sm text-zinc-600">O garçom informa o código de 6 números. Com ele você faz pedidos e acompanha a conta.</p>
            {gateError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{gateError}</p>}
            <input name="code" inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={CODE_LENGTH} placeholder="000000" aria-label="Código da mesa"
              className="h-16 w-full rounded-2xl border-2 border-zinc-300 bg-white px-4 text-center font-mono text-2xl font-black tracking-[0.5em] text-zinc-900 focus:border-orange-500 focus:outline-none" />
            <button type="submit" disabled={gateBusy} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-orange-600 text-lg font-bold text-white disabled:opacity-50">
              {gateBusy && <Loader2 size={18} className="animate-spin" />} Entrar
            </button>
          </form>
        </main>
      </div>
    );
  }  const btn = 'rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition-colors';
  const on = 'border-orange-500 bg-orange-500/10 text-orange-700';
  const off = 'border-zinc-200 text-zinc-700 hover:border-orange-300';

  return (
    <div className="min-h-screen bg-stone-100 text-zinc-900 pb-28">
      <header className="bg-zinc-950 text-white">
        <div className="mx-auto max-w-2xl px-4 py-5 flex items-center gap-3">
          <Logo size={48} />
          <div>
            <h1 className="text-xl font-bold leading-tight">{menu.establishment}</h1>
            <p className="text-sm text-zinc-400">{table.label ?? `Mesa ${table.table_number}`}{canOrder ? ' · faça seu pedido' : ''}</p>
          </div>
        </div>
      </header>
      {!canOrder && !canSeeAccount && (
        <div className="mx-auto max-w-2xl p-4">
          <div role="alert" className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-zinc-200">
            <h2 className="text-lg font-bold">Indisponível no momento</h2>
            <p className="mt-1 text-sm text-zinc-600">Os pedidos e a conta pelo celular não estão disponíveis agora. Chame o garçom.</p>
          </div>
        </div>
      )}
      {canOrder && canSeeAccount && (
        <div role="tablist" className="sticky top-0 z-20 border-b border-zinc-200 bg-stone-100/95 backdrop-blur">
          <div className="mx-auto grid max-w-2xl grid-cols-2 gap-1 px-4 py-2">
            {(['pedir', 'conta'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={activeTab === k} onClick={() => setTab(k)}
                className={`rounded-xl py-2.5 text-sm font-bold ${activeTab === k ? 'bg-orange-600 text-white' : 'bg-white text-zinc-700 ring-1 ring-zinc-200'}`}>
                {k === 'pedir' ? 'Pedir' : 'Minha conta'}
              </button>
            ))}
          </div>
        </div>
      )}
      {activeTab === 'conta' && canSeeAccount && (
        <main className="mx-auto max-w-2xl px-4 py-4"><AccountBody acc={acc} /></main>
      )}

      {activeTab === 'pedir' && canOrder && (
        <>
      {done !== null && (
        <div className="mx-auto max-w-2xl px-4 pt-4">
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-600 text-white p-4">
            <CheckCircle2 className="shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-bold">Pedido enviado!</p>
              <p className="text-sm text-emerald-50">{done} {done === 1 ? 'item foi enviado' : 'itens foram enviados'} para o garçom, que vai confirmar com a cozinha. Quer mais alguma coisa? É só pedir de novo.</p>
            </div>
            <button onClick={() => setDone(null)} aria-label="Fechar"><X size={18} /></button>
          </div>
        </div>
      )}

      <div className="sticky top-0 z-10 bg-stone-100/95 backdrop-blur border-b border-zinc-200">
        <div className="mx-auto max-w-2xl px-4 py-2 relative">
          <Search size={15} className="absolute left-7 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar no cardápio…"
            className="w-full rounded-xl border border-zinc-300 bg-white text-zinc-900 pl-9 pr-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
      </div>

      <main className="mx-auto max-w-2xl px-4 py-4 space-y-6">
        {categories.map((c) => (
          <section key={c.name}>
            <h2 className="mb-2 text-lg font-bold">{CATEGORY_TITLES[c.name] ?? c.name}</h2>
            <div className="space-y-2">
              {c.products.map((p) => {
                const from = p.variants.length ? Math.min(...p.variants.map((v) => v.price)) : p.price;
                return (
                  <button key={p.id} type="button" disabled={p.out_of_stock} onClick={() => open(p)}
                    className="w-full flex items-center gap-3 rounded-2xl bg-white border border-zinc-200 p-3 text-left disabled:opacity-50 active:scale-[0.99] transition">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold">{p.name}</p>
                      {p.description && <p className="text-xs text-zinc-500 line-clamp-2">{p.description}</p>}
                      <p className="mt-0.5 text-sm font-bold text-orange-600">
                        {p.out_of_stock ? 'Indisponível' : `${p.variants.length > 1 ? 'a partir de ' : ''}${formatCurrency(from)}`}
                      </p>
                    </div>
                    {!p.out_of_stock && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-600 text-white"><Plus size={18} /></span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </main>

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 p-3 bg-gradient-to-t from-stone-100 via-stone-100">
          <button onClick={() => setCartOpen(true)}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white font-bold shadow-xl">
            <span className="flex items-center gap-2"><ShoppingCart size={20} /> Ver pedido ({count})</span>
            <span>{formatCurrency(total)}</span>
          </button>
        </div>
      )}

      {/* Produto */}
      {picker && (
        <Sheet onClose={() => setPicker(null)} title={picker.name}>
          {picker.description && <p className="text-sm text-zinc-600">{picker.description}</p>}
          {picker.variants.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Escolha o tipo</p>
              <div className="grid grid-cols-3 gap-2">
                {picker.variants.map((v) => (
                  <button key={v.name} type="button" onClick={() => setPVariant(v)} className={`${btn} ${pVariant?.name === v.name ? on : off}`}>
                    {v.name}<span className="block text-xs font-normal">{formatCurrency(v.price)}</span>
                  </button>
                ))}
              </div>
              {pVariant?.description && <p className="mt-2 text-sm text-zinc-600">{pVariant.description}</p>}
            </div>
          )}
          {picker.options.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Escolha uma opção</p>
              <div className="grid grid-cols-2 gap-2">
                {picker.options.map((o) => (
                  <button key={o} type="button" onClick={() => setPOption(o)} className={`${btn} ${pOption === o ? on : off}`}>{o}</button>
                ))}
              </div>
            </div>
          )}
          <input value={pNotes} onChange={(e) => setPNotes(e.target.value)} maxLength={120} placeholder="Observação (ex.: sem cebola)"
            className="w-full rounded-xl border border-zinc-300 bg-white text-zinc-900 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-orange-500" />
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-xl border-2 border-zinc-200">
              <button type="button" onClick={() => setPQty(Math.max(1, pQty - 1))} className="p-3" aria-label="Menos"><Minus size={18} /></button>
              <span className="w-8 text-center text-lg font-bold">{pQty}</span>
              <button type="button" onClick={() => setPQty(Math.min(20, pQty + 1))} className="p-3" aria-label="Mais"><Plus size={18} /></button>
            </div>
            <button type="button" onClick={addToCart}
              disabled={(picker.variants.length > 0 && !pVariant) || (picker.options.length > 0 && !pOption)}
              className="flex-1 rounded-xl bg-orange-600 py-3.5 font-bold text-white disabled:opacity-40">
              Adicionar · {formatCurrency((pVariant?.price ?? picker.price) * pQty)}
            </button>
          </div>
        </Sheet>
      )}

      {/* Carrinho */}
      {cartOpen && (
        <Sheet onClose={() => setCartOpen(false)} title={`Seu pedido — Mesa ${table.table_number}`}>
          <div className="divide-y divide-zinc-100">
            {cart.map((l) => (
              <div key={l.key} className="flex items-center gap-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="font-medium">{l.product.name}{l.variant ? ` (${l.variant.name})` : ''}</p>
                  {(l.option || l.notes) && <p className="text-xs text-zinc-500">{[l.option, l.notes].filter(Boolean).join(' · ')}</p>}
                  <p className="text-sm font-semibold text-orange-600">{formatCurrency(unit(l) * l.quantity)}</p>
                </div>
                <div className="flex items-center rounded-lg border border-zinc-200">
                  <button type="button" className="p-2" aria-label="Menos"
                    onClick={() => setCart((prev) => prev.flatMap((x) => x.key !== l.key ? [x] : x.quantity > 1 ? [{ ...x, quantity: x.quantity - 1 }] : []))}>
                    <Minus size={15} />
                  </button>
                  <span className="w-6 text-center font-bold">{l.quantity}</span>
                  <button type="button" className="p-2" aria-label="Mais"
                    onClick={() => setCart((prev) => prev.map((x) => x.key === l.key ? { ...x, quantity: Math.min(20, x.quantity + 1) } : x))}>
                    <Plus size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Seu nome (opcional)"
            className="w-full rounded-xl border border-zinc-300 bg-white text-zinc-900 px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-orange-500" />
          {sendError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sendError}</p>}
          <button type="button" onClick={send} disabled={sending || cart.length === 0}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-orange-600 py-4 text-lg font-bold text-white disabled:opacity-50">
            {sending && <Loader2 size={18} className="animate-spin" />} Enviar pedido · {formatCurrency(total)}
          </button>
          <p className="text-center text-xs text-zinc-500">O garçom confirma seu pedido antes de ir para a cozinha. O pagamento é feito no final.</p>
        </Sheet>
      )}
        </>
      )}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end sm:items-center justify-center bg-black/50" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <h3 className="flex-1 text-lg font-bold">{title}</h3>
          <button onClick={onClose} className="p-1 text-zinc-400" aria-label="Fechar"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
