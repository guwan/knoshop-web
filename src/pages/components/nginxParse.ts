// 粘贴 nginx server 片段的反向解析：提取 server 级指令与 location 块，
// 生成可编辑的 NginxSite 草稿（gzip 等未建模指令进入 extra 原样保留）。
import type { NginxLocation, NginxSite } from '../../types';

function matchBrace(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length - 1;
}

// 渲染时会自动生成的标准 proxy 头，解析时跳过避免重复
const STANDARD_PROXY_HEADERS =
  /^\s*proxy_set_header\s+(Host|X-Real-IP|X-Forwarded-For|X-Forwarded-Proto)\s+\S+;/;

function parseLocationBody(body: string): Partial<NginxLocation> {
  const find = (pattern: RegExp): string => {
    const match = body.match(pattern);
    return match ? match[1].trim() : '';
  };
  const proxyPass = find(/\bproxy_pass\s+([^;]+);/);
  const patch: Partial<NginxLocation> = {};
  if (proxyPass) {
    patch.type = 'proxy';
    patch.proxyPass = proxyPass;
  } else {
    patch.type = 'static';
    for (const [key, pattern] of [
      ['root', /\broot\s+([^;]+);/],
      ['alias', /\balias\s+([^;]+);/],
      ['index', /\bindex\s+([^;]+);/],
      ['tryFiles', /\btry_files\s+([^;]+);/]
    ] as const) {
      const value = find(pattern);
      if (value) patch[key] = value;
    }
  }
  // 未建模的指令（自定义 proxy_set_header、缓存策略等）原样进入 extra
  const leftovers = body
    .split('\n')
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !line.startsWith('#') &&
        !/^proxy_pass\s/.test(line) &&
        !/^(root|alias|index|try_files)\s/.test(line) &&
        !STANDARD_PROXY_HEADERS.test(line)
    );
  if (leftovers.length > 0) patch.extra = leftovers.join('\n');
  return patch;
}

function parseLocations(block: string): NginxLocation[] {
  const locs: NginxLocation[] = [];
  const re = /^[ \t]*location\s+(.+?)\s*\{/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(block))) {
    const openIdx = block.indexOf('{', match.index + match[0].length - 1);
    const end = matchBrace(block, openIdx);
    const loc: NginxLocation = { path: match[1].trim(), type: 'static' };
    Object.assign(loc, parseLocationBody(block.slice(match.index + match[0].length, end)));
    locs.push(loc);
    re.lastIndex = end + 1;
  }
  return locs;
}

/** 从粘贴文本解析第一个 server 块；未找到时返回 null。 */
export function parseServerSnippet(text: string): NginxSite | null {
  const re = /^[ \t]*server\s*\{/gm;
  const match = re.exec(text);
  if (!match) return null;
  const openIdx = text.indexOf('{', match.index + match[0].length - 1);
  const block = text.slice(match.index, matchBrace(text, openIdx) + 1);

  // 剔除 location 块后得到 server 级指令区，避免 location 内的 root/proxy_pass 干扰
  let serverLevel = block;
  for (const loc of parseLocations(block)) {
    const locRe = new RegExp(
      `^[ \\t]*location\\s+${loc.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[\\s\\S]*?\\n\\}`,
      'm'
    );
    serverLevel = serverLevel.replace(locRe, '');
  }

  const find = (pattern: RegExp): string => {
    const m = serverLevel.match(pattern);
    return m ? m[1].trim() : '';
  };
  const listen = [
    ...new Set(
      [...serverLevel.matchAll(/^[ \t]*listen\s+(?:\[[^\]]*\]:)?(\d+)/gm)]
        .map((m) => Number(m[1]))
        .filter((port) => port > 0 && port < 65536)
    )
  ];
  const serverName = find(/\bserver_name\s+([^;]+);/);
  const root = find(/\broot\s+([^;]+);/);
  const index = find(/\bindex\s+([^;]+);/);
  const bodySize = find(/\bclient_max_body_size\s+([^;]+);/);
  const topLevelProxy = find(/\bproxy_pass\s+([^;]+);/);
  const locations = parseLocations(block);
  const proxyLocs = locations.filter((loc) => loc.type === 'proxy');

  const headers: Record<string, string> = {};
  const extraLines: string[] = [];
  for (const line of serverLevel.split('\n').map((line) => line.trim())) {
    if (
      !line ||
      line.startsWith('#') ||
      line.startsWith('server {') ||
      line === '}' ||
      /^(listen|server_name|root|index|client_max_body_size)\b/.test(line) ||
      (topLevelProxy && /^proxy_pass\s/.test(line))
    ) {
      continue;
    }
    const header = line.match(/^add_header\s+(\S+)\s+"?([^";]+)"?\s*(?:always)?;/);
    if (header) {
      headers[header[1]] = header[2].trim();
      continue;
    }
    extraLines.push(line);
  }

  const mode =
    root && proxyLocs.length > 0 ? 'mixed' : topLevelProxy || proxyLocs.length > 0 ? 'proxy' : 'static';
  const firstLabel = (serverName.split(/\s+/)[0] || '').replace(/[^A-Za-z0-9._-]/g, '');
  return {
    name: firstLabel && firstLabel !== '_' ? firstLabel : 'pasted',
    domain: serverName || '_',
    listen: listen.length > 0 ? listen : [80],
    mode,
    root: root || undefined,
    index: index || undefined,
    upstreams: topLevelProxy ? [topLevelProxy] : undefined,
    locations: locations.length > 0 ? locations : undefined,
    clientMaxBodySize: bodySize || '10m',
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    extra: extraLines.length > 0 ? extraLines.join('\n') : undefined,
    ssl: /ssl_certificate\b/.test(serverLevel),
    enabled: true
  };
}
