import { useCallback, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import QRCode from 'qrcode';
import { BoardToolbar, type BoardTab } from '../components/comandas/BoardToolbar';
import { OtherOrdersGrid, TablesGrid } from '../components/comandas/BoardViews';
import { ComandaDetailModal } from '../components/comandas/ComandaDetailModal';
import { NewSaleModal, OpenTableModal } from '../components/comandas/OpenComandaModals';
import { RequestsQueue } from '../components/comandas/RequestsQueue';
import { useComandaBoard } from '../components/comandas/useComandaBoard';
import { useServiceRequests } from '../components/comandas/useServiceRequests';
import { Toast, type ToastState } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { printTableQrCodes } from '../lib/print';
import type { OrderType, TableWithState } from '../lib/types';
import { addTable } from '../services/comandaService';

type SaleType = Exclude<OrderType, 'table'>;

/** Quadro de mesas e vendas em aberto. A comanda aberta e cada janela auxiliar são componentes em components/comandas. */
export function ComandasPage() {
  const { isAdmin } = useAuth();
  const { settings } = useSettings();
  const [toast, setToast] = useState<ToastState | null>(null);
  const notify = useCallback((type: 'success' | 'error', message: string) => setToast({ type, message }), []);
  const board = useComandaBoard(
    useCallback((m: string) => setToast({ type: 'success', message: m }), []),
    useCallback((m: string) => setToast({ type: 'error', message: m }), []),
  );
  const { tables, others, products, loading, allOpen, reload } = board;

  const serviceRequests = useServiceRequests(notify);
  const [tab, setTab] = useState<BoardTab>('tables');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [openTable, setOpenTable] = useState<TableWithState | null>(null);
  const [newSale, setNewSale] = useState<SaleType | null>(null);
  const [addingTable, setAddingTable] = useState(false);

  // A comanda aberta na janela vem sempre do quadro, que o tempo real mantém atualizado
  const detail = useMemo(() => allOpen.find((c) => c.id === detailId) ?? null, [allOpen, detailId]);

  async function handleAddTable() {
    setAddingTable(true);
    try {
      notify('success', `Mesa ${await addTable()} adicionada`);
      await reload();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao adicionar mesa');
    } finally {
      setAddingTable(false);
    }
  }

  async function printQrSheet() {
    const list = await Promise.all(tables.map(async (t) => ({
      number: t.number,
      dataUrl: await QRCode.toDataURL(`${window.location.origin}/mesa/${(t as typeof t & { qr_token: string }).qr_token}`, { margin: 1, width: 480 }),
    })));
    printTableQrCodes(settings.establishment_name, list);
  }

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <BoardToolbar tab={tab} onTab={setTab} tablesBusy={tables.filter((t) => t.comanda).length} othersCount={others.length} isAdmin={isAdmin}
        addingTable={addingTable} onNewSale={setNewSale} onQrSheet={() => void printQrSheet()} onAddTable={() => void handleAddTable()} />

      {(settings.customer_account.enabled || serviceRequests.requests.length > 0) && <RequestsQueue state={serviceRequests} comandas={allOpen} onOpen={setDetailId} />}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Carregando mesas…</div>
      ) : tab === 'others' ? (
        <OtherOrdersGrid orders={others} onSelect={(c) => setDetailId(c.id)} />
      ) : (
        <TablesGrid tables={tables} requests={serviceRequests.byComanda} showCode={settings.customer_account.enabled} onSelect={(t) => (t.comanda ? setDetailId(t.comanda.id) : setOpenTable(t))} />
      )}

      {openTable && (
        <OpenTableModal table={openTable} onClose={() => setOpenTable(null)} onError={(m) => notify('error', m)}
          onOpened={(m) => { setOpenTable(null); notify('success', m); void reload(); }} />
      )}
      {newSale && (
        <NewSaleModal initialType={newSale} onClose={() => setNewSale(null)} onError={(m) => notify('error', m)}
          onOpened={async (c) => { setNewSale(null); setTab('others'); await reload(); setDetailId(c.id); notify('success', `${c.label ?? 'Venda'} aberta`); }} />
      )}
      {detail && (
        <ComandaDetailModal key={detail.id} comanda={detail} products={products} tables={tables} openComandas={allOpen}
          requests={serviceRequests} accountEnabled={settings.customer_account.enabled} onChanged={reload} notify={notify} onClose={() => setDetailId(null)} />
      )}
    </div>
  );
}
