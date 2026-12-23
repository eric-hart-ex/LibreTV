import { isIP } from 'node:net';

export function isWorkersRuntime(): boolean {
  return globalThis.navigator?.userAgent === 'Cloudflare-Workers';
}

// Workers fetch 无法绑定 DNS 返回的 IP。只信任固定 HTTPS 来源的 DNS 管理者，
// 不接受客户端提供的任意域名、通配符或由上游自动授权的跳转目标。
const builtinOrigins = new Set([
  'https://60s.crystelf.top',
  'https://60s.viki.moe',
  'https://movie.douban.com',
  'https://api.bgm.tv',
  'https://lain.bgm.tv',
  'https://doubanio.viki.moe',
  ...Array.from({ length: 10 }, (_, i) => `https://img${i}.doubanio.com`),
  'https://paste.rs',
  'https://0x0.st',
]);

export function isTrustedOrigin(url: URL): boolean {
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const configured = process.env.WORKERS_TRUSTED_ORIGINS?.split(',') ?? [];
  return builtinOrigins.has(url.origin) || configured.some(origin => origin.trim() === url.origin);
}

export async function resolveWorkerHost(host: string, nativeFetch: typeof fetch): Promise<string[]> {
  const signal = AbortSignal.timeout(4000);
  const results = await Promise.all((['A', 'AAAA'] as const).map(async type => {
    const url = new URL('https://cloudflare-dns.com/dns-query');
    url.searchParams.set('name', host);
    url.searchParams.set('type', type);
    const response = await nativeFetch(url.href, {
      headers: { Accept: 'application/dns-json' },
      redirect: 'manual',
      cache: 'no-store',
      signal,
    });
    if (!response.ok) throw new Error('DNS 请求失败');
    const data = await response.json() as {
      Status: number;
      TC?: boolean;
      Answer?: { type: number; data: string }[];
    };
    if (data.Status !== 0 || data.TC) throw new Error('DNS 解析失败');
    return (data.Answer ?? []).flatMap(record => {
      if (record.type !== 1 && record.type !== 28) return [];
      if (isIP(record.data) !== (record.type === 1 ? 4 : 6)) throw new Error('DNS 地址无效');
      return [record.data];
    });
  }));
  return results.flat();
}
