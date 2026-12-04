export const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;

/** Sugere um login a partir do nome: "João Silva" vira "joao.silva". */
export function suggestUsername(name: string): string {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')
    .slice(0, 30);
}
