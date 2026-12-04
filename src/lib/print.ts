import type { ItemSide } from './types';
import { sidesChanges } from './sides';
import { formatCurrency } from './format';
import type { Bill } from '../services/comandaService';
import { paymentLabel } from './payments';
import type { PaymentMethod } from './types';
import { DEFAULT_SETTINGS, type AppSettings } from './appSettings';

type ReceiptConfig = AppSettings['receipt'];

/** Impressão em bobina térmica (58 ou 80 mm, conforme as configurações) via janela de impressão do navegador. */

const AUTO_TICKET_KEY = 'espeto.print.autoTicket';

export function getAutoPrintTicket(): boolean {
  try { return localStorage.getItem(AUTO_TICKET_KEY) === '1'; } catch { return false; }
}
export function setAutoPrintTicket(on: boolean): void {
  try { localStorage.setItem(AUTO_TICKET_KEY, on ? '1' : '0'); } catch { /* sem armazenamento */ }
}

let receipt: ReceiptConfig = DEFAULT_SETTINGS.receipt;
let paperWidth: number = receipt.paper_width_mm;
/** Cabeçalho, rodapé e largura do papel das próximas impressões (chamado quando as configurações carregam). */
export function setReceiptConfig(cfg: ReceiptConfig): void {
  receipt = cfg;
  paperWidth = cfg.paper_width_mm === 58 ? 58 : 80;
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}

const baseCss = (mm: number) => `
  @page { size: ${mm}mm auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Courier New', monospace; font-size: 12px; color: #000; width: ${mm - 6}mm; margin: 0; }
  h1 { font-size: 16px; text-align: center; margin: 0 0 2px; }
  h2 { font-size: 20px; text-align: center; margin: 4px 0; }
  .c { text-align: center; }
  .muted { font-size: 11px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { vertical-align: top; padding: 1px 0; }
  td.r { text-align: right; white-space: nowrap; padding-left: 6px; }
  td.q { width: 26px; font-weight: bold; }
  .big td { font-size: 15px; font-weight: bold; padding: 3px 0; }
  .note { font-size: 12px; font-weight: bold; padding-left: 26px; }
  .tot td { font-size: 15px; font-weight: bold; }
  .qr { page-break-inside: avoid; text-align: center; padding: 8mm 0; border-bottom: 1px dashed #000; }
  .qr img { width: 56mm; height: 56mm; }
`;

function printHtml(title: string, body: string, css = baseCss(paperWidth)): void {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}</body></html>`);
  doc.close();
  const go = () => {
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => iframe.remove(), 1500);
  };
  const imgs = [...doc.images];
  if (imgs.length === 0) setTimeout(go, 50);
  else Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))).then(go);
}

const now = () => new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export interface PrintItem {
  product_name: string;
  quantity: number;
  unit_price?: number;
  total?: number;
  takeaway?: boolean;
  notes?: string | null;
  option_label?: string | null;
  sides?: ItemSide[] | null;
  is_courtesy?: boolean;
  /** grill, kitchen, grill_kitchen ou none (usado para separar o ticket por setor). */
  prep_flow?: string | null;
}

const SECTOR_TITLES = { grill: 'CHURRASQUEIRA', kitchen: 'COZINHA', other: 'OUTROS ITENS' } as const;

function ticketSection(input: { label: string; orderNumber?: number | null; customer?: string | null; items: PrintItem[]; notes?: string | null }, sectorTitle?: string): string {
  const rows = input.items.map((i) => `
    <tr class="big"><td class="q">${esc(i.quantity)}x</td><td>${i.takeaway ? '<b>[VIAGEM]</b> ' : ''}${esc(i.product_name)}</td></tr>
    ${i.option_label ? `<tr><td></td><td class="note">» ${esc(i.option_label)}</td></tr>` : ''}
    ${sidesChanges(i.sides).map((c) => `<tr><td></td><td class="note"><b>${esc(c)}</b></td></tr>`).join('')}
    ${i.notes ? `<tr><td></td><td class="note">OBS: ${esc(i.notes)}</td></tr>` : ''}`).join('');
  return `
    ${sectorTitle ? `<h1>${esc(sectorTitle)}</h1>` : ''}
    <h2>${esc(input.label)}</h2>
    ${input.orderNumber ? `<p class="c"><b>PEDIDO #${esc(input.orderNumber)}</b></p>` : ''}
    ${input.customer ? `<p class="c">${esc(input.customer)}</p>` : ''}
    <p class="c muted">${now()}</p><hr>
    <table>${rows}</table>
    ${input.notes ? `<hr><p><b>Obs. comanda:</b> ${esc(input.notes)}</p>` : ''}<hr>`;
}

/** Ticket de produção (um por pedido). Sem preços, letras grandes. Pode sair um ticket por setor (configuração). */
export function printProductionTicket(input: { label: string; orderNumber?: number | null; customer?: string | null; items: PrintItem[]; notes?: string | null }): void {
  if (!receipt.split_by_sector) return printHtml('Pedido', ticketSection(input));

  const inFlow = (i: PrintItem, flows: string[]) => flows.includes(i.prep_flow ?? 'none');
  const groups: [string, PrintItem[]][] = [
    [SECTOR_TITLES.grill, input.items.filter((i) => inFlow(i, ['grill', 'grill_kitchen']))],
    [SECTOR_TITLES.kitchen, input.items.filter((i) => inFlow(i, ['kitchen', 'grill_kitchen']))],
    [SECTOR_TITLES.other, input.items.filter((i) => !i.prep_flow || i.prep_flow === 'none')],
  ];
  const sections = groups.filter(([, items]) => items.length > 0).map(([title, items]) => ticketSection({ ...input, items }, title));
  if (sections.length === 0) return printHtml('Pedido', ticketSection(input));
  printHtml('Pedido', sections.map((s) => `<div style="page-break-after:always">${s}</div>`).join(''));
}
function groupItems(items: PrintItem[]): PrintItem[] {
  const map = new Map<string, PrintItem>();
  for (const i of items) {
    const key = `${i.product_name}|${i.unit_price}|${i.is_courtesy ? 1 : 0}`;
    const cur = map.get(key);
    if (cur) { cur.quantity += Number(i.quantity); cur.total = (cur.total ?? 0) + Number(i.total ?? 0); }
    else map.set(key, { ...i, quantity: Number(i.quantity), total: Number(i.total ?? 0) });
  }
  return [...map.values()];
}

function billBlock(establishment: string, label: string, customer: string | null | undefined, items: PrintItem[], bill: Bill): string {
  const r = receipt;
  const rows = groupItems(items).map((i) => `
    <tr><td class="q">${esc(i.quantity)}x</td><td>${esc(i.product_name)}${i.is_courtesy ? ' (cortesia)' : ''}</td><td class="r">${formatCurrency(i.total ?? 0)}</td></tr>`).join('');
  const line = (k: string, v: string) => `<tr><td colspan="2">${k}</td><td class="r">${v}</td></tr>`;
  return `
    <h1>${esc(establishment)}</h1>
    ${r.header ? `<p class="c muted">${esc(r.header)}</p>` : ''}
    ${[r.document, r.address, r.phone].filter(Boolean).map((x) => `<p class="c muted">${esc(x)}</p>`).join('')}
    <p class="c"><b>${esc(label)}</b>${customer ? ` — ${esc(customer)}` : ''}</p>
    <p class="c muted">${now()}</p><hr>
    <table>${rows}</table><hr>
    <table>
      ${line('Subtotal', formatCurrency(bill.subtotal))}
      ${bill.serviceFeeEnabled ? line(`Serviço (${bill.serviceFeePercent}%)`, formatCurrency(bill.serviceFee)) : ''}
      ${bill.deliveryFee > 0 ? line('Taxa de entrega', formatCurrency(bill.deliveryFee)) : ''}
      ${bill.discount > 0 ? line('Desconto', '- ' + formatCurrency(bill.discount)) : ''}
      <tr class="tot"><td colspan="2">TOTAL</td><td class="r">${formatCurrency(bill.total)}</td></tr>
    </table>`;
}

export function printPreBill(input: { establishment: string; label: string; customer?: string | null; items: PrintItem[]; bill: Bill; people?: number }): void {
  const per = input.people && input.people > 1 ? `<p class="c">Dividido por ${input.people}: <b>${formatCurrency(input.bill.total / input.people)}</b> cada</p>` : '';
  printHtml('Pré-conta', `${billBlock(input.establishment, input.label, input.customer, input.items, input.bill)}
    ${per}<hr><p class="c"><b>CONFERÊNCIA — NÃO É DOCUMENTO FISCAL</b></p>`);
}

export function printReceipt(input: {
  establishment: string; label: string; customer?: string | null; items: PrintItem[]; bill: Bill;
  payments: { method: PaymentMethod; amount: number }[]; change?: number;
}): void {
  const pays = input.payments.map((p) => `<tr><td colspan="2">${esc(paymentLabel(p.method))}</td><td class="r">${formatCurrency(p.amount)}</td></tr>`).join('');
  printHtml('Recibo', `${billBlock(input.establishment, input.label, input.customer, input.items, input.bill)}
    <hr><table>${pays}${input.change && input.change > 0 ? `<tr><td colspan="2">Troco</td><td class="r">${formatCurrency(input.change)}</td></tr>` : ''}</table>
    <hr>${receipt.footer ? `<p class="c">${esc(receipt.footer)}</p>` : ''}<p class="c muted">Recibo sem valor fiscal</p>`);
}

/** Folha com o QR Code de cada mesa (para recortar e colar na mesa). */
export function printTableQrCodes(establishment: string, tables: { number: number; dataUrl: string }[]): void {
  const css = `
    @page { size: A4; margin: 10mm; }
    body { font-family: Arial, sans-serif; margin: 0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
    .card { border: 1px dashed #999; border-radius: 4mm; padding: 6mm; text-align: center; page-break-inside: avoid; }
    .card img { width: 60mm; height: 60mm; }
    .t { font-size: 28px; font-weight: bold; margin: 2mm 0; }
    .s { font-size: 13px; color: #333; }`;
  printHtml('QR Codes das mesas', `<div class="grid">${tables.map((t) => `
    <div class="card"><div class="s">${esc(establishment)}</div><div class="t">Mesa ${t.number}</div>
    <img src="${t.dataUrl}" alt=""><div class="s">Aponte a câmera para ver o cardápio e fazer seu pedido</div></div>`).join('')}</div>`, css);
}
