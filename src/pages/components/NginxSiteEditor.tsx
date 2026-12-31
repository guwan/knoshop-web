import { useEffect, useState } from 'react';
import {
  App,
  Button,
  Divider,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography
} from 'antd';
import type {
  ComponentConfigV2,
  NginxLocation,
  NginxSite,
  SslCertInfo
} from '../../types';
import { lineDiff } from './lineDiff';
import { parseServerSnippet } from './nginxParse';

type SiteAction = 'enable-site' | 'disable-site' | 'delete-site';

interface NginxSiteEditorProps {
  config?: ComponentConfigV2;
  certs: SslCertInfo[];
  currentText?: string;
  preview?: string;
  busy?: boolean;
  /** 服务器上扫描到的全部站点文件（含 knoshop 托管与外部配置） */
  discovered?: NginxSite[];
  onSave: (config: ComponentConfigV2) => Promise<void>;
  onRender: (config: ComponentConfigV2) => Promise<void>;
  onConfigure: (config: ComponentConfigV2) => Promise<void>;
  onSiteAction: (action: SiteAction, site: string) => void;
  /** 导入外部站点文件，返回解析出的可编辑站点；null 表示失败 */
  onImport?: (file: string) => Promise<NginxSite | null>;
}

function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const split = trimmed.indexOf('=');
    if (split > 0) headers[trimmed.slice(0, split).trim()] = trimmed.slice(split + 1).trim();
  }
  return headers;
}

function headersText(headers?: Record<string, string>): string {
  return Object.entries(headers ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

export function NginxSiteEditor({
  config,
  certs,
  currentText,
  preview,
  busy,
  discovered,
  onSave,
  onRender,
  onConfigure,
  onSiteAction,
  onImport
}: NginxSiteEditorProps) {
  const [workerProcesses, setWorkerProcesses] = useState('auto');
  const [sites, setSites] = useState<NginxSite[]>([]);
  const [importSources, setImportSources] = useState<string[]>([]);
  const [importingFile, setImportingFile] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const { message } = App.useApp();

  const applyPaste = () => {
    const parsed = parseServerSnippet(pasteText);
    if (!parsed) {
      message.error('未识别到 server 块，请粘贴包含 server { ... } 的 nginx 配置片段');
      return;
    }
    setSites((previous) => {
      const name = previous.some((site) => site.name === parsed.name)
        ? `${parsed.name}${previous.length + 1}`
        : parsed.name;
      return [...previous, { ...parsed, name, listen: parsed.listen ?? [80] }];
    });
    setPasteOpen(false);
    setPasteText('');
    message.success(`已解析站点 ${parsed.name}，可在下方标签页继续编辑后应用`);
  };

  useEffect(() => {
    setWorkerProcesses(typeof config?.workerProcesses === 'string' ? config.workerProcesses : 'auto');
    const loaded = Array.isArray(config?.sites) ? (config?.sites as NginxSite[]) : [];
    setSites(loaded.map((site) => ({ ...site, listen: site.listen ?? [80] })));
    const imports = Array.isArray(config?.importSources) ? (config?.importSources as string[]) : [];
    setImportSources(imports);
  }, [config]);

  const buildConfig = (): ComponentConfigV2 => ({
    schemaVersion: 2,
    workerProcesses,
    sites: sites.map((site) => ({
      ...site,
      listen: (site.listen ?? []).filter((port) => port > 0),
      upstreams: (site.upstreams ?? []).map((upstream) => upstream.trim()).filter(Boolean)
    })),
    importSources: Array.from(new Set(importSources))
  });

  const importSite = async (file: string, configPath?: string) => {
    if (!onImport) return;
    setImportingFile(file);
    try {
      const imported = await onImport(file);
      if (imported) {
        setSites((previous) => [...previous, { ...imported, listen: imported.listen ?? [80] }]);
        setImportSources((previous) =>
          previous.includes(configPath ?? imported.importSource ?? file)
            ? previous
            : [...previous, configPath ?? imported.importSource ?? file]
        );
      }
    } finally {
      setImportingFile('');
    }
  };

  const updateSite = (index: number, patch: Partial<NginxSite>) => {
    setSites((previous) =>
      previous.map((site, current) => (current === index ? { ...site, ...patch } : site))
    );
  };

  const updateLocation = (siteIndex: number, locIndex: number, patch: Partial<NginxLocation>) => {
    setSites((previous) =>
      previous.map((site, current) => {
        if (current !== siteIndex) return site;
        const locations = (site.locations ?? []).map((loc, li) =>
          li === locIndex ? { ...loc, ...patch } : loc
        );
        return { ...site, locations };
      })
    );
  };

  const addLocation = (siteIndex: number) => {
    setSites((previous) =>
      previous.map((site, current) => {
        if (current !== siteIndex) return site;
        return {
          ...site,
          locations: [
            ...(site.locations ?? []),
            { path: '/api', type: 'proxy', proxyPass: 'http://127.0.0.1:8080' }
          ]
        };
      })
    );
  };

  const removeLocation = (siteIndex: number, locIndex: number) => {
    setSites((previous) =>
      previous.map((site, current) => {
        if (current !== siteIndex) return site;
        return { ...site, locations: (site.locations ?? []).filter((_, li) => li !== locIndex) };
      })
    );
  };

  const modeLabel = (mode?: string) =>
    mode === 'proxy' ? '反向代理' : mode === 'mixed' ? '静态 + 代理' : '静态站点';

  const addSite = () => {
    setSites((previous) => [
      ...previous,
      {
        name: `site${previous.length + 1}`,
        domain: '',
        mode: 'static',
        listen: [80],
        root: '/var/www/html',
        index: 'index.html',
        clientMaxBodySize: '10m',
        sslOnly: false,
        enabled: true
      }
    ]);
  };

  const diff = lineDiff(currentText ?? '', preview ?? '');
  const addedLines = diff.added;
  const removedLines = diff.removed;

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Space wrap>
        <Typography.Text strong>Worker 进程数</Typography.Text>
        <Input
          size="small"
          style={{ width: 140 }}
          value={workerProcesses}
          onChange={(event) => setWorkerProcesses(event.target.value)}
          placeholder="auto 或数字"
        />
        <Button size="small" onClick={() => setPasteOpen(true)}>粘贴 server 解析</Button>
        <Button size="small" onClick={addSite}>+ 新增站点</Button>
      </Space>

      <Modal
        title="粘贴 nginx server 配置反向解析"
        open={pasteOpen}
        width={680}
        okText="解析并加入"
        cancelText="取消"
        onOk={applyPaste}
        onCancel={() => setPasteOpen(false)}
      >
        <Space orientation="vertical" size={8} style={{ width: '100%' }}>
          <Typography.Text type="secondary">
            粘贴一段 server 块配置（可直接从现有项目复制），自动解析出站点、路由与代理规则。
            解析结果仅为草稿，可在下方继续编辑，应用配置后由 knoshop 接管。
          </Typography.Text>
          <Input.TextArea
            rows={14}
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
            placeholder={'server {\n    listen 8010;\n    root /app/demo;\n    location / {\n        try_files $uri $uri/index.html /index.html;\n    }\n    location /api {\n        proxy_pass http://127.0.0.1:8080;\n    }\n}'}
          />
        </Space>
      </Modal>

      <Table<NginxSite>
        rowKey={(site, index) => site.name || `site-${index}`}
        size="small"
        pagination={false}
        dataSource={sites}
        columns={[
          { title: '站点', dataIndex: 'name', key: 'name' },
          { title: '域名', dataIndex: 'domain', key: 'domain' },
          {
            title: '状态',
            key: 'enabled',
            width: 90,
            render: (_: unknown, site) => (
              <Tag color={site.enabled === false ? 'default' : 'success'}>
                {site.enabled === false ? '停用' : '启用'}
              </Tag>
            )
          },
          {
            title: '操作',
            key: 'actions',
            width: 210,
            render: (_: unknown, site) => (
              <Space size={4} wrap>
                <Button
                  type="link"
                  size="small"
                  disabled={site.enabled === false}
                  onClick={() => onSiteAction('disable-site', site.name)}
                >
                  停用
                </Button>
                <Button
                  type="link"
                  size="small"
                  disabled={site.enabled !== false}
                  onClick={() => onSiteAction('enable-site', site.name)}
                >
                  启用
                </Button>
                <Popconfirm
                  title={`删除站点 ${site.name}？`}
                  onConfirm={() => onSiteAction('delete-site', site.name)}
                >
                  <Button type="link" size="small" danger>删除</Button>
                </Popconfirm>
              </Space>
            )
          }
        ]}
      />

      {discovered && discovered.length > 0 ? (
        <>
          <Divider plain style={{ margin: '8px 0 4px' }}>
            服务器上发现的站点配置（读取自 nginx 配置目录，可导入接管）
          </Divider>
          <Table<NginxSite>
            rowKey={(entry) => entry.configPath || entry.file || entry.name}
            size="small"
            pagination={false}
            dataSource={discovered}
            columns={[
              {
                title: '文件',
                dataIndex: 'file',
                key: 'file',
                render: (_: unknown, entry) => entry.file || entry.name
              },
              { title: '域名', dataIndex: 'domain', key: 'domain' },
              {
                title: '端口',
                key: 'listen',
                width: 110,
                render: (_: unknown, entry) => (entry.listen ?? []).join(',') || '—'
              },
              {
                title: '类型',
                key: 'mode',
                width: 110,
                render: (_: unknown, entry) => modeLabel(entry.mode)
              },
              {
                title: '来源',
                key: 'origin',
                width: 110,
                render: (_: unknown, entry) =>
                  entry.origin === 'external' ? (
                    <Tag color="orange">外部配置</Tag>
                  ) : (
                    <Tag color="geekblue">knoshop 托管</Tag>
                  )
              },
              {
                title: '状态',
                key: 'denabled',
                width: 80,
                render: (_: unknown, entry) => (
                  <Tag color={entry.enabled === false ? 'default' : 'success'}>
                    {entry.enabled === false ? '未启用' : '启用'}
                  </Tag>
                )
              },
              {
                title: '操作',
                key: 'dactions',
                width: 150,
                render: (_: unknown, entry) => {
                  const takenOver =
                    importSources.includes(entry.configPath ?? '') ||
                    sites.some(
                      (site) =>
                        site.importSource === entry.configPath ||
                        (entry.origin === 'managed' && site.name === entry.name)
                    );
                  if (takenOver) {
                    return <Tag color="success">已纳入配置</Tag>;
                  }
                  return (
                    <Button
                      type="link"
                      size="small"
                      loading={importingFile === (entry.file ?? '')}
                      disabled={!entry.file || !onImport}
                      onClick={() => importSite(entry.file ?? '', entry.configPath)}
                    >
                      导入
                    </Button>
                  );
                }
              }
            ]}
          />
        </>
      ) : null}

      {sites.length > 0 ? (
        <Tabs
          size="small"
          items={sites.map((site, index) => ({
            key: String(index),
            label: site.name || `站点 ${index + 1}`,
            children: (
              <Tabs
                size="small"
                items={[
                  {
                    key: 'basic',
                    label: '基础',
                    children: (
                      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>站点名</Typography.Text>
                          <Input
                            size="small"
                            value={site.name}
                            onChange={(event) => updateSite(index, { name: event.target.value })}
                          />
                        </Space>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>域名</Typography.Text>
                          <Input
                            size="small"
                            value={site.domain}
                            onChange={(event) => updateSite(index, { domain: event.target.value })}
                          />
                        </Space>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>监听端口</Typography.Text>
                          <Input
                            size="small"
                            value={(site.listen ?? []).join(',')}
                            onChange={(event) =>
                              updateSite(index, {
                                listen: event.target.value
                                  .split(',')
                                  .map((value) => Number(value.trim()))
                                  .filter((port) => Number.isInteger(port) && port > 0)
                              })
                            }
                            placeholder="80,443"
                          />
                        </Space>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>站点类型</Typography.Text>
                          <Select
                            size="small"
                            style={{ width: 160 }}
                            value={site.mode}
                            onChange={(value) => {
                              const patch: Partial<NginxSite> = { mode: value };
                              if (
                                value === 'mixed' &&
                                (site.locations ?? []).length === 0
                              ) {
                                patch.locations = [
                                  { path: '/', type: 'static', tryFiles: '$uri $uri/index.html /index.html' },
                                  { path: '/api', type: 'proxy', proxyPass: 'http://127.0.0.1:8080' }
                                ];
                              }
                              updateSite(index, patch);
                            }}
                            options={[
                              { value: 'static', label: '静态站点' },
                              { value: 'proxy', label: '反向代理' },
                              { value: 'mixed', label: '静态 + 代理混合' }
                            ]}
                          />
                        </Space>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>启用</Typography.Text>
                          <Switch
                            size="small"
                            checked={site.enabled !== false}
                            onChange={(value) => updateSite(index, { enabled: value })}
                          />
                        </Space>
                      </Space>
                    )
                  },
                  {
                    key: 'proxy',
                    label: '代理',
                    children: (
                      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                        <Typography.Text type="secondary">
                          每行一个后端地址；填多个将生成 upstream 负载均衡块，单个地址则直接 proxy_pass。
                        </Typography.Text>
                        <Input.TextArea
                          rows={4}
                          value={(site.upstreams ?? []).join('\n')}
                          onChange={(event) =>
                            updateSite(index, { upstreams: event.target.value.split('\n') })
                          }
                          placeholder="http://127.0.0.1:8080"
                        />
                        <Space wrap>
                          <Typography.Text style={{ width: 120 }}>上传大小上限</Typography.Text>
                          <Input
                            size="small"
                            value={site.clientMaxBodySize ?? '10m'}
                            onChange={(event) =>
                              updateSite(index, { clientMaxBodySize: event.target.value })
                            }
                          />
                        </Space>
                      </Space>
                    )
                  },
                  {
                    key: 'locations',
                    label: '路由',
                    children: (
                      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                        <Typography.Text type="secondary">
                          同一 server 内混合部署：静态前台 + /api 等后端代理。典型用法：location / 为静态
                          try_files，location /api 代理到后端服务。
                        </Typography.Text>
                        {(site.locations ?? []).map((loc, locIndex) => (
                          <div
                            key={locIndex}
                            style={{ border: '1px solid #f0f0f0', borderRadius: 6, padding: 8 }}
                          >
                            <Space wrap size={4} style={{ marginBottom: 4 }}>
                              <Input
                                size="small"
                                style={{ width: 160 }}
                                value={loc.path}
                                onChange={(event) =>
                                  updateLocation(index, locIndex, { path: event.target.value })
                                }
                                placeholder="路径，如 /api"
                              />
                              <Select
                                size="small"
                                style={{ width: 110 }}
                                value={loc.type}
                                onChange={(value) =>
                                  updateLocation(index, locIndex, {
                                    type: value,
                                    ...(value === 'proxy' ? { proxyPass: loc.proxyPass ?? 'http://127.0.0.1:8080' } : {})
                                  })
                                }
                                options={[
                                  { value: 'proxy', label: '反向代理' },
                                  { value: 'static', label: '静态资源' }
                                ]}
                              />
                              {loc.type === 'proxy' ? (
                                <Input
                                  size="small"
                                  style={{ width: 260 }}
                                  value={loc.proxyPass ?? ''}
                                  onChange={(event) =>
                                    updateLocation(index, locIndex, { proxyPass: event.target.value })
                                  }
                                  placeholder="http://127.0.0.1:8080，可带后缀路径"
                                />
                              ) : (
                                <>
                                  <Input
                                    size="small"
                                    style={{ width: 200 }}
                                    value={loc.root ?? ''}
                                    onChange={(event) =>
                                      updateLocation(index, locIndex, { root: event.target.value })
                                    }
                                    placeholder="资源目录 root"
                                  />
                                  <Input
                                    size="small"
                                    style={{ width: 200 }}
                                    value={loc.tryFiles ?? ''}
                                    onChange={(event) =>
                                      updateLocation(index, locIndex, { tryFiles: event.target.value })
                                    }
                                    placeholder="try_files，如 $uri $uri/ /index.html"
                                  />
                                </>
                              )}
                              <Popconfirm
                                title={`删除路由 ${loc.path}？`}
                                onConfirm={() => removeLocation(index, locIndex)}
                              >
                                <Button type="link" size="small" danger>删除</Button>
                              </Popconfirm>
                            </Space>
                            {loc.type === 'static' ? (
                              <Space wrap size={4}>
                                <Input
                                  size="small"
                                  style={{ width: 160 }}
                                  value={loc.index ?? ''}
                                  onChange={(event) =>
                                    updateLocation(index, locIndex, { index: event.target.value })
                                  }
                                  placeholder="首页 index"
                                />
                                <Input
                                  size="small"
                                  style={{ width: 160 }}
                                  value={loc.alias ?? ''}
                                  onChange={(event) =>
                                    updateLocation(index, locIndex, { alias: event.target.value })
                                  }
                                  placeholder="别名目录 alias（可选）"
                                />
                              </Space>
                            ) : null}
                          </div>
                        ))}
                        <div>
                          <Button size="small" onClick={() => addLocation(index)}>+ 新增路由</Button>
                        </div>
                      </Space>
                    )
                  },
                  {
                    key: 'ssl',
                    label: 'SSL',
                    children: (
                      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>证书</Typography.Text>
                          <Select
                            allowClear
                            size="small"
                            style={{ width: 280 }}
                            value={site.sslCertId || undefined}
                            onChange={(value) => updateSite(index, { sslCertId: value ?? '' })}
                            options={certs.map((cert) => ({
                              value: cert.id,
                              label: `${cert.domain}（${cert.id.slice(0, 8)}）`
                            }))}
                            placeholder="选择已签发证书"
                          />
                        </Space>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>强制 HTTPS</Typography.Text>
                          <Switch
                            size="small"
                            checked={Boolean(site.sslOnly)}
                            onChange={(value) => updateSite(index, { sslOnly: value })}
                          />
                        </Space>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          证书路径使用 /etc/nginx/ssl/&lt;域名&gt;/fullchain.pem 与 privkey.pem。
                        </Typography.Text>
                      </Space>
                    )
                  },
                  {
                    key: 'advanced',
                    label: '高级',
                    children: (
                      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>网站根目录</Typography.Text>
                          <Input
                            size="small"
                            value={site.root ?? ''}
                            onChange={(event) => updateSite(index, { root: event.target.value })}
                          />
                        </Space>
                        <Space wrap>
                          <Typography.Text style={{ width: 90 }}>默认首页</Typography.Text>
                          <Input
                            size="small"
                            value={site.index ?? ''}
                            onChange={(event) => updateSite(index, { index: event.target.value })}
                          />
                        </Space>
                        <Typography.Text type="secondary">自定义 Header（每行 key=value）</Typography.Text>
                        <Input.TextArea
                          rows={3}
                          value={headersText(site.headers)}
                          onChange={(event) => updateSite(index, { headers: parseHeaders(event.target.value) })}
                        />
                        <Typography.Text type="secondary">高级指令（原样写入 server 块）</Typography.Text>
                        <Input.TextArea
                          rows={4}
                          value={site.extra ?? ''}
                          onChange={(event) => updateSite(index, { extra: event.target.value })}
                        />
                      </Space>
                    )
                  }
                ]}
              />
            )
          }))}
        />
      ) : (
        <Typography.Text type="secondary">
          暂无托管站点。可点击「新增站点」，或从下方「服务器上发现的站点配置」导入现有配置。
        </Typography.Text>
      )}

      <Space wrap>
        <Button loading={busy} onClick={() => onSave(buildConfig())}>保存配置</Button>
        <Button loading={busy} onClick={() => onRender(buildConfig())}>渲染预览</Button>
        <Popconfirm title="校验后应用 nginx 站点配置？" onConfirm={() => onConfigure(buildConfig())}>
          <Button type="primary" loading={busy}>应用配置</Button>
        </Popconfirm>
      </Space>

      {preview !== undefined ? (
        <Space orientation="vertical" size={8} style={{ width: '100%' }}>
          <Divider plain>渲染结果 / Diff</Divider>
          <Typography.Text strong>新增或变更行</Typography.Text>
          <pre style={{ maxHeight: 180, overflow: 'auto', background: '#f6ffed', padding: 8 }}>
            {addedLines.join('\n') || '（无）'}
          </pre>
          <Typography.Text strong>当前配置中将被替换的行</Typography.Text>
          <pre style={{ maxHeight: 180, overflow: 'auto', background: '#fff2f0', padding: 8 }}>
            {removedLines.join('\n') || '（无）'}
          </pre>
          <Typography.Text strong>完整预览</Typography.Text>
          <pre style={{ maxHeight: 260, overflow: 'auto', background: '#fafafa', padding: 8 }}>
            {preview || '（空）'}
          </pre>
        </Space>
      ) : null}
    </Space>
  );
}
