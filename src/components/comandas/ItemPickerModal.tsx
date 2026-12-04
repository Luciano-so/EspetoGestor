import { useCallback, useState } from 'react';
import { Loader2, Minus, Plus, ShoppingBag } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { SidesPicker } from './SidesPicker';
import { formatCurrency } from '../../lib/format';
import { sidesExtraPrice } from '../../lib/sides';
import type { ItemSide, Product } from '../../lib/types';
import type { LaunchExtra } from './useComandaItems';

const choiceBtn = (active: boolean) => `rounded-xl border-2 px-2 py-3 text-sm font-semibold transition-colors ${active
  ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400'
  : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-orange-300'}`;

/** Escolha de faixa de preço, opção, acompanhamentos, observação e quantidade antes de lançar o item. */
export function ItemPickerModal({ product, products, busy, onLaunch, onClose }: {
  product: Product;
  products: Product[];
  busy: boolean;
  onLaunch: (extra: LaunchExtra, quantity: number) => void;
  onClose: () => void;
}) {
  const [option, setOption] = useState<string | null>(product.option_default ?? null);
  const [variant, setVariant] = useState<{ name: string; price: number } | null>(null);
  const [note, setNote] = useState('');
  const [qtyText, setQtyText] = useState('1');
  const [takeaway, setTakeaway] = useState(false);
  const [sides, setSides] = useState<{ sides: ItemSide[] | null; valid: boolean }>({ sides: null, valid: true });
  const onSidesChange = useCallback((s: ItemSide[] | null, valid: boolean) => setSides({ sides: s, valid }), []);

  const qty = Math.max(1, Math.floor(parseFloat(qtyText.replace(',', '.')) || 1));
  const unit = (variant?.price ?? product.sale_price) + sidesExtraPrice(sides.sides);
  const hasVariants = (product.product_variants?.length ?? 0) > 0;
  const hasOptions = (product.product_options?.length ?? 0) > 0;
  const variantDesc = product.product_variants?.find((v) => v.name === variant?.name)?.description;
  const missing = (hasOptions && !option && product.option_required !== false) || (hasVariants && !variant) || !sides.valid;

  return (
    <Modal open onClose={onClose} title={product.name}>
      <div className="space-y-4">
        {product.description && <p className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-600 dark:text-zinc-300">{product.description}</p>}

        {hasVariants && (
          <div>
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Escolha a faixa de preço</p>
            <div className="grid grid-cols-3 gap-2">
              {product.product_variants!.map((v) => (
                <button key={v.id} type="button" aria-pressed={variant?.name === v.name} onClick={() => setVariant({ name: v.name, price: v.price })} className={choiceBtn(variant?.name === v.name)}>
                  {v.name}
                  <span className="block text-xs font-normal mt-0.5 opacity-80">{formatCurrency(v.price)}</span>
                </button>
              ))}
            </div>
            {variantDesc && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400"><span className="font-semibold">{variant?.name}:</span> {variantDesc}</p>}
          </div>
        )}

        {hasOptions && (
          <div>
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">
              {product.option_group_name ?? 'Escolha uma opção'}
              {product.option_required === false && <span className="ml-1 text-xs font-normal text-zinc-500 dark:text-zinc-400">(opcional)</span>}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(product.product_options ?? []).map((o) => (
                <button key={o.id} type="button" aria-pressed={option === o.label}
                  onClick={() => setOption(option === o.label && product.option_required === false ? null : o.label)}
                  className={choiceBtn(option === o.label)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <SidesPicker product={product} variantName={variant?.name ?? null} products={products} quantity={qty} onChange={onSidesChange} />
        <button type="button" aria-pressed={takeaway} onClick={() => setTakeaway(!takeaway)}
          className={`flex w-full items-center gap-3 rounded-xl border-2 px-3 py-3 text-left transition-colors ${takeaway
            ? 'border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300'
            : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-violet-300'}`}>
          <ShoppingBag size={22} />
          <span className="flex-1 text-sm font-semibold">Este item é para viagem<span className="block text-xs font-normal opacity-80">Aparece destacado na esteira e na entrega para embalar</span></span>
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${takeaway ? 'bg-violet-600 text-white' : 'bg-zinc-200 dark:bg-zinc-700'}`}>{takeaway ? 'SIM' : 'NÃO'}</span>
        </button>
        <Input label="Observação (opcional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: sem sal" maxLength={120} />

        <div>
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Quantidade</p>
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-xl border-2 border-zinc-200 dark:border-zinc-700">
              <button type="button" onClick={() => setQtyText(String(Math.max(1, qty - 1)))} disabled={qty <= 1} aria-label="Diminuir quantidade"
                className="p-3 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 disabled:opacity-30"><Minus size={18} /></button>
              <input value={qtyText} inputMode="numeric" aria-label="Quantidade" onChange={(e) => setQtyText(e.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={() => setQtyText(String(qty))}
                className="w-12 bg-transparent text-center text-lg font-bold tabular-nums text-zinc-900 dark:text-white focus:outline-none" />
              <button type="button" onClick={() => setQtyText(String(qty + 1))} aria-label="Aumentar quantidade"
                className="p-3 text-zinc-600 dark:text-zinc-300 hover:text-orange-600"><Plus size={18} /></button>
            </div>
            <div className="text-sm text-zinc-500 dark:text-zinc-400">
              {qty}× {formatCurrency(unit)}
              <span className="block text-base font-bold text-zinc-900 dark:text-white">{formatCurrency(qty * unit)}</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={missing || busy} onClick={() => onLaunch({ option_label: option, notes: note, variant, sides: sides.sides, takeaway }, qty)}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Lançar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
