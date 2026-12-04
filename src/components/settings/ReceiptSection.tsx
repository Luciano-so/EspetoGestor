import { Input, Select } from '../ui/Input';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/** Cabeçalho, rodapé e largura da bobina dos recibos e tickets. */
export function ReceiptSection({ draft, patch }: SectionProps) {
  const r = draft.receipt;
  return (
    <>
      <SectionTitle>Recibo e impressão</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Cabeçalho (ex.: slogan)" value={r.header} onChange={(e) => patch('receipt', { header: e.target.value })} />
        <Input label="CNPJ / documento" value={r.document} onChange={(e) => patch('receipt', { document: e.target.value })} />
        <Input label="Endereço" value={r.address} onChange={(e) => patch('receipt', { address: e.target.value })} />
        <Input label="Telefone" value={r.phone} onChange={(e) => patch('receipt', { phone: e.target.value })} />
        <Input label="Mensagem final" value={r.footer} onChange={(e) => patch('receipt', { footer: e.target.value })} />
        <Select label="Largura da bobina" value={r.paper_width_mm} onChange={(e) => patch('receipt', { paper_width_mm: Number(e.target.value) as 58 | 80 })}>
          <option value={80}>80 mm</option>
          <option value={58}>58 mm</option>
        </Select>
      </div>
      <Select label="Tickets de produção" value={r.split_by_sector ? 'split' : 'single'}
        onChange={(e) => patch('receipt', { split_by_sector: e.target.value === 'split' })}
        hint="Separado: um ticket para a churrasqueira e outro para a cozinha, cada um só com os itens do setor.">
        <option value="single">Um ticket com todos os itens</option>
        <option value="split">Um ticket por setor (churrasqueira / cozinha)</option>
      </Select>
    </>
  );
}
