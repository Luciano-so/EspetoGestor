import { useState } from 'react';
import { FormModal } from '../ui/FormModal';
import { Input, Textarea } from '../ui/Input';
import { maskPhone } from './customerUtils';
import { normalizePhone } from '../../services/customerService';
import type { Customer } from '../../lib/types';

/** Cadastro e edição de cliente, com máscara de telefone e aviso de telefone repetido. */
export function CustomerFormModal({ initial, all, saving, onSave, onClose }: {
  initial: Partial<Customer>;
  /** Clientes já cadastrados, para avisar de telefone repetido. */
  all: Customer[];
  saving: boolean;
  onSave: (c: Partial<Customer>) => void;
  onClose: () => void;
}) {
  const [c, setC] = useState<Partial<Customer>>({ ...initial, phone: initial.phone ? maskPhone(initial.phone) : '' });
  const digits = normalizePhone(c.phone ?? '');
  const duplicate = digits ? all.find((o) => o.id !== c.id && normalizePhone(o.phone ?? '') === digits) : undefined;
  const set = (patch: Partial<Customer>) => setC((prev) => ({ ...prev, ...patch }));

  return (
    <FormModal title={c.id ? 'Editar cliente' : 'Novo cliente'} busy={saving} submitDisabled={!c.name?.trim()} onSubmit={() => onSave(c)} onClose={onClose}>
      <Input label="Nome *" value={c.name ?? ''} onChange={(e) => set({ name: e.target.value })} autoFocus />
      <div>
        <Input label="Telefone / WhatsApp" inputMode="tel" value={c.phone ?? ''} onChange={(e) => set({ phone: maskPhone(e.target.value) })} placeholder="(65) 99999-9999" />
        {duplicate && <p role="alert" className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">Este telefone já está cadastrado para {duplicate.name}.</p>}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="E-mail" type="email" value={c.email ?? ''} onChange={(e) => set({ email: e.target.value })} />
        <Input label="Aniversário" type="date" value={c.birthday ?? ''} onChange={(e) => set({ birthday: e.target.value })} />
      </div>
      <Textarea label="Endereço (para delivery)" rows={2} value={c.address ?? ''} onChange={(e) => set({ address: e.target.value })} />
      <Textarea label="Observações" rows={2} value={c.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
    </FormModal>
  );
}