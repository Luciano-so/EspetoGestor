import { supabase } from '../lib/supabase';

export interface MigrationStatus {
  /** Todas as migrations da pasta, na ordem. */
  expected: { version: string; name: string; applied: boolean }[];
  pending: string[];
  /** false = o banco ainda não tem a função de verificação (aplique a migration 20261206500000). */
  checkable: boolean;
}

const parse = (file: string) => {
  const [version, ...rest] = file.split('_');
  return { version, name: rest.join('_') };
};

/** Compara as migrations do projeto com as aplicadas no banco. */
export async function getMigrationStatus(): Promise<MigrationStatus> {
  const files = __MIGRATIONS__.map(parse);
  const { data, error } = await supabase.rpc('applied_migrations');
  if (error) {
    return { expected: files.map((f) => ({ ...f, applied: false })), pending: files.map((f) => f.version), checkable: false };
  }
  const applied = new Set((data ?? []) as string[]);
  const expected = files.map((f) => ({ ...f, applied: applied.has(f.version) }));
  return { expected, pending: expected.filter((m) => !m.applied).map((m) => m.version), checkable: true };
}
