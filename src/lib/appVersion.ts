/** Versão do app gerada a cada build/deploy (ver buildInfo em vite.config.ts). */
export const APP_VERSION = __BUILD__.version;
export const APP_COMMIT = __BUILD__.commit;
export const APP_BUILT_AT = __BUILD__.builtAt;
export const APP_ENV = __BUILD__.env;

/** Ex.: "v1.0.20261204.1532". */
export const versionLabel = `v${APP_VERSION}`;

/** Data/hora do build em Brasília, ex.: "04/12/2026 15:32". */
export function builtAtLabel(): string {
  return new Date(APP_BUILT_AT).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

/** Texto completo para tooltip/suporte. */
export function versionDetails(): string {
  return `${versionLabel} · publicado em ${builtAtLabel()}${APP_COMMIT ? ` · commit ${APP_COMMIT}` : ''}${APP_ENV !== 'production' ? ` · ${APP_ENV}` : ''}`;
}
