import type { Customer } from '../../lib/types';

export const initials = (name: string): string =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0)).join('').toUpperCase() || '?';

/** Link do WhatsApp (assume Brasil quando o número vem sem o 55). */
export function whatsappUrl(phone: string | null | undefined): string | null {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`;
}

/** Máscara de telefone enquanto digita: (65) 99999-9999. */
export function maskPhone(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const birthdayMonth = (c: Customer): number | null => (c.birthday ? Number(c.birthday.slice(5, 7)) : null);
export const isBirthdayMonth = (c: Customer, now = new Date()): boolean => birthdayMonth(c) === now.getMonth() + 1;
/** "12/03" a partir de 2000-03-12. */
export const birthdayShort = (c: Customer): string => (c.birthday ? `${c.birthday.slice(8, 10)}/${c.birthday.slice(5, 7)}` : '');