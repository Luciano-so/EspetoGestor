import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync } from 'node:fs';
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

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: { __MIGRATIONS__: JSON.stringify(listMigrations()) },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});