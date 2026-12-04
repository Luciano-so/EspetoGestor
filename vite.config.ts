import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

/** Migrations que existem na pasta (as que o banco precisa ter aplicado): "<versão>_<nome>". */
function listMigrations(): string[] {
  try {
    return readdirSync(fileURLToPath(new URL('./supabase/migrations', import.meta.url)))
      .filter((f) => f.endsWith('.sql'))
      .map((f) => f.replace(/\.sql$/, ''))
      .sort();
  } catch {
    return [];
  }
}

/**
 * Versão do build: <major>.<minor> do package.json + data/hora do build (horário de Brasília).
 * Cada deploy gera um número novo e crescente, ex.: 1.0.20261204.1532.
 */
function buildInfo() {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  const [major = '1', minor = '0'] = pkg.version.split('.');
  const now = new Date();
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  let commit = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
  if (!commit) {
    try { commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { commit = ''; }
  }
  return {
    version: `${major}.${minor}.${p.year}${p.month}${p.day}.${p.hour}${p.minute}`,
    commit: commit.slice(0, 7),
    builtAt: now.toISOString(),
    env: process.env.VERCEL_ENV ?? 'local',
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: { __MIGRATIONS__: JSON.stringify(listMigrations()), __BUILD__: JSON.stringify(buildInfo()) },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});