import { useEffect, useState } from 'react';

export interface IpLocation {
  /** "Cidade, UF" (ou país, quando não há cidade). */
  place: string;
  /** Operadora/provedor de internet. */
  isp: string | null;
  /** Não foi possível descobrir (IP privado ou serviço sem dados). */
  unknown?: boolean;
}

const CACHE_KEY = 'espeto.iploc.v1';
const memory = new Map<string, IpLocation>();
const pending = new Map<string, Promise<IpLocation>>();

function loadCache(): Record<string, IpLocation> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, IpLocation>; } catch { return {}; }
}
function saveCache(ip: string, loc: IpLocation) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ...loadCache(), [ip]: loc })); } catch { /* cheio ou indisponível */ }
}

const isPrivate = (ip: string) => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc|fd|fe80)/i.test(ip);

/**
 * Consulta a localização aproximada de um IP no serviço público ipwho.is (HTTPS, sem chave).
 * O resultado fica guardado neste navegador, então cada IP é consultado uma única vez.
 */
async function lookup(ip: string): Promise<IpLocation> {
  if (isPrivate(ip)) return { place: 'Rede local', isp: null };
  const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,region_code,country,connection`);
  const j = (await res.json()) as { success?: boolean; city?: string; region_code?: string; country?: string; connection?: { isp?: string } };
  if (!j.success) return { place: '', isp: null, unknown: true };
  const place = [j.city, j.region_code].filter(Boolean).join(', ') || j.country || '';
  return { place, isp: j.connection?.isp ?? null, unknown: !place };
}

function resolve(ip: string): Promise<IpLocation> {
  const known = memory.get(ip) ?? loadCache()[ip];
  if (known) { memory.set(ip, known); return Promise.resolve(known); }
  let p = pending.get(ip);
  if (!p) {
    p = lookup(ip).then((loc) => { memory.set(ip, loc); if (!loc.unknown) saveCache(ip, loc); return loc; })
      .catch(() => ({ place: '', isp: null, unknown: true }) as IpLocation)
      .finally(() => { pending.delete(ip); });
    pending.set(ip, p);
  }
  return p;
}

/** Localização de cada IP da lista (consulta aos poucos, sem repetir). */
export function useIpLocations(ips: string[]): Record<string, IpLocation> {
  const [locs, setLocs] = useState<Record<string, IpLocation>>({});
  const key = [...new Set(ips.filter(Boolean))].sort().join(',');
  useEffect(() => {
    let alive = true;
    const list = key ? key.split(',') : [];
    void (async () => {
      for (const ip of list) {
        const loc = await resolve(ip);
        if (!alive) return;
        setLocs((prev) => (prev[ip] ? prev : { ...prev, [ip]: loc }));
      }
    })();
    return () => { alive = false; };
  }, [key]);
  return locs;
}
