import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ToastState } from '../ui/Toast';
import { listOptionGroups, listTemplates } from '../../services/configService';
import { listCategories, listProducts } from '../../services/productService';
import { listSides } from '../../services/sidesService';
import type { OptionGroup, Product, ProductCategory, Side, VariationTemplate } from '../../lib/types';

export type Run = (fn: () => Promise<void>, successMessage: string) => Promise<boolean>;

/** Carrega e mantém os dados da configuração de produtos (categorias, pacotes, grupos, produtos e acompanhamentos). */
export function useProductConfig() {
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [templates, setTemplates] = useState<VariationTemplate[]>([]);
  const [groups, setGroups] = useState<OptionGroup[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [catalog, setCatalog] = useState<Side[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  const fail = useCallback((message: string) => setToast({ type: 'error', message }), []);

  const reload = useCallback(async () => {
    try {
      const [c, t, g, p, s] = await Promise.all([listCategories(), listTemplates(true), listOptionGroups(true), listProducts(true), listSides()]);
      setCategories(c); setTemplates(t); setGroups(g); setProducts(p.filter((x) => !x.deleted_at)); setCatalog(s);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Erro ao carregar');
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => { void reload(); }, [reload]);

  const run: Run = useCallback(async (fn, successMessage) => {
    try {
      await fn();
      setToast({ type: 'success', message: successMessage });
      await reload();
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Erro');
      return false;
    }
  }, [reload, fail]);

  // Produtos que usam cada pacote / grupo (para impedir vínculos incompatíveis)
  const templateUse = useMemo(() => {
    const m = new Map<string, Product[]>();
    for (const p of products) {
      const ids = new Set([p.template_id, ...(p.product_variants ?? []).map((v) => v.template_id)].filter(Boolean) as string[]);
      for (const id of ids) m.set(id, [...(m.get(id) ?? []), p]);
    }
    return m;
  }, [products]);

  const groupUse = useMemo(() => {
    const m = new Map<string, Product[]>();
    for (const p of products) if (p.option_group_id) m.set(p.option_group_id, [...(m.get(p.option_group_id) ?? []), p]);
    return m;
  }, [products]);

  return { categories, templates, groups, products, catalog, loading, toast, setToast, fail, run, templateUse, groupUse };
}

export type ProductConfig = ReturnType<typeof useProductConfig>;