/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Migrations existentes em supabase/migrations no momento do build (definido em vite.config.ts). */
declare const __MIGRATIONS__: string[];

/** Versão do build (definida em vite.config.ts). */
declare const __BUILD__: { version: string; commit: string; builtAt: string; env: string };
