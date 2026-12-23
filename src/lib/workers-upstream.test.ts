import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const upstream = 'https://60s.crystelf.top/v2/douban/weekly/movie';
const send = vi.fn<typeof fetch>();
let fetchUpstream: typeof import('./fetch-utils').fetchUpstream;

beforeAll(async () => {
  vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' });
  vi.stubGlobal('fetch', send);
  ({ fetchUpstream } = await import('./fetch-utils'));
});
afterAll(() => vi.unstubAllGlobals());

describe('Workers 出网限制', () => {
  beforeEach(() => {
    send.mockReset().mockImplementation(async input => {
      const url = new URL(String(input));
      if (url.hostname !== 'cloudflare-dns.com') return new Response('ok');
      const ipv4 = url.searchParams.get('type') === 'A';
      return Response.json({ Status: 0, Answer: ipv4 ? [{ type: 1, data: '8.8.8.8' }] : [] });
    });
  });

  it('使用原始 fetch 查询两种地址，禁止自动跟随', async () => {
    expect(await (await fetchUpstream(upstream)).text()).toBe('ok');
    expect(send.mock.calls.map(([url, init]) => [String(url), init?.redirect])).toEqual([
      ['https://cloudflare-dns.com/dns-query?name=60s.crystelf.top&type=A', 'manual'],
      ['https://cloudflare-dns.com/dns-query?name=60s.crystelf.top&type=AAAA', 'manual'],
      [upstream, 'manual'],
    ]);
  });

  it.each(['https://127.0.0.1', 'https://[::1]', 'http://60s.crystelf.top',
    'https://60s.crystelf.top.invalid', 'https://60s.crystelf.top:444', 'file:///tmp'])(
    '未经授权的地址不发起请求 %s', async url => {
      await expect(fetchUpstream(url)).rejects.toThrow();
      expect(send).not.toHaveBeenCalled();
    }
  );

  it('只允许配置中精确匹配的来源，保留 Range 请求头', async () => {
    vi.stubEnv('WORKERS_TRUSTED_ORIGINS', 'https://cdn.example.com');
    try {
      const url = 'https://cdn.example.com/video.ts';
      await fetchUpstream(url, { headers: { Range: 'bytes=0-100' } });
      expect(new Headers(send.mock.calls[2][1]?.headers).get('Range')).toBe('bytes=0-100');
      await expect(fetchUpstream('https://evil.cdn.example.com/')).rejects.toThrow('拒绝');
      expect(send).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('拒绝 DoH 重定向', async () => {
    send.mockResolvedValueOnce(Response.redirect('https://example.org/'));
    await expect(fetchUpstream(upstream)).rejects.toThrow('拒绝');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('任一 DNS 请求失败即拒绝', async () => {
    send.mockRejectedValueOnce(new Error('DNS'));
    await expect(fetchUpstream(upstream)).rejects.toThrow('拒绝');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('同域跳转也重新解析并拒绝混入的内网地址', async () => {
    const publicA = () => Response.json({ Status: 0, Answer: [{ type: 1, data: '8.8.8.8' }] });
    send.mockResolvedValueOnce(publicA()).mockResolvedValueOnce(Response.json({ Status: 0 }))
      .mockResolvedValueOnce(Response.redirect(upstream + '/next'))
      .mockResolvedValueOnce(publicA())
      .mockResolvedValueOnce(Response.json({ Status: 0, Answer: [{ type: 28, data: '::ffff:10.0.0.1' }] }));
    await expect(fetchUpstream(upstream)).rejects.toThrow('拒绝');
    expect(send).toHaveBeenCalledTimes(5);
  });

  it('快捷路径也拒绝内网跳转', async () => {
    send.mockResolvedValueOnce(Response.json({ Status: 0, Answer: [{ type: 1, data: '8.8.8.8' }] }))
      .mockResolvedValueOnce(Response.json({ Status: 0 }))
      .mockResolvedValueOnce(Response.redirect('http://169.254.169.254/'));
    await expect(fetchUpstream(upstream, { safeRedirects: false })).rejects.toThrow('拒绝');
    expect(send).toHaveBeenCalledTimes(3);
  });
});
