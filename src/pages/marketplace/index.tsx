import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App, AutoComplete, Button, Card, Col, Empty, Form, Input, List, Modal, Popconfirm, Row, Space, Tag, Tooltip, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { CopyOutlined, DeleteOutlined, DownOutlined, EditOutlined, SearchOutlined, UpOutlined } from '@ant-design/icons';
import type { JobInfo, PackDetail, PackSummary, ResolvedItem } from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { ServerSwitcher } from '../../components/ServerSwitcher';

const methodMeta: Record<string, { label: string; color: string }> = {
  apt: { label: 'apt', color: 'geekblue' },
  tarball: { label: '二进制包', color: 'volcano' },
  binary: { label: '二进制', color: 'gold' },
  npm_global: { label: 'npm 全局', color: 'cyan' },
  bundled: { label: '内置', color: 'default' }
};

const avatarPalette = ['#2f54eb', '#13c2c2', '#722ed1', '#fa8c16', '#389e0d', '#eb2f96', '#faad14', '#1677ff'];

function avatarColor(code: string): string {
  let hash = 0;
  for (const ch of code) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return avatarPalette[hash % avatarPalette.length];
}

function versionText(item: ResolvedItem): string {
  if (item.version) return item.version;
  if (item.method === 'apt') return 'apt 源最新';
  if (item.method === 'bundled') return '随 node 附带';
  return '—';
}

function rewriteCode(yaml: string, code: string): string {
  return yaml.replace(/^code:\s*.*$/m, `code: ${code}`);
}

export function MarketplacePage() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<PackDetail>();
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [versionOptions, setVersionOptions] = useState<Record<string, string[]>>({});
  const [server, setServer] = useState(currentServerId());
  const [keyword, setKeyword] = useState('');
  const [availability, setAvailability] = useState<'all' | 'ready' | 'unresolved'>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPack, setEditingPack] = useState<PackSummary>();
  const [editorCode, setEditorCode] = useState('');
  const [editorYaml, setEditorYaml] = useState('');
  const [saving, setSaving] = useState(false);
  // 卡片组件列表折叠状态：默认只展示前 3 项，按包 code 记录是否展开
  const [expandedPacks, setExpandedPacks] = useState<Record<string, boolean>>({});

  const load = () => {
    setLoading(true);
    setError(undefined);
    api.packs(server).then(setPacks).catch(setError).finally(() => setLoading(false));
  };
  useEffect(load, [server]);

  // 当前目标机的服务包安装状态：进行中 → “安装中”；最近一次成功 → “已安装”（含时间）。
  const [jobs, setJobs] = useState<JobInfo[]>([]);
  const installState = useMemo(() => {
    const byPack = new Map<string, { running: boolean; succeededAt?: string }>();
    for (const job of jobs) {
      if (job.serverId !== server) continue;
      const entry = byPack.get(job.packCode) ?? { running: false };
      if (['queued', 'running'].includes(job.status)) entry.running = true;
      if (job.status === 'succeeded' && (!entry.succeededAt || job.createdAt > entry.succeededAt)) {
        entry.succeededAt = job.createdAt;
      }
      byPack.set(job.packCode, entry);
    }
    return byPack;
  }, [jobs, server]);
  useEffect(() => {
    api.jobs().then(setJobs).catch(() => undefined);
  }, [server]);

  const openCopy = async (pack: PackSummary) => {
    try {
      const { yaml } = await api.packYaml(pack.code);
      setEditingPack(undefined);
      setEditorCode(`${pack.code}-copy`);
      setEditorYaml(rewriteCode(yaml, `${pack.code}-copy`));
      setEditorOpen(true);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const openEdit = (pack: PackSummary) => {
    setEditingPack(pack);
    setEditorCode(pack.code);
    setEditorYaml('');
    api.packYaml(pack.code)
      .then(({ yaml }) => setEditorYaml(yaml))
      .catch((caught) => message.error(caught instanceof Error ? caught.message : String(caught)));
    setEditorOpen(true);
  };

  const saveEditor = async () => {
    setSaving(true);
    try {
      await api.saveCustomPack({ code: editorCode.trim(), yaml: editorYaml });
      message.success('已保存');
      setEditorOpen(false);
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  };

  const removePack = async (pack: PackSummary) => {
    if (!pack.customId) return;
    try {
      await api.deleteCustomPack(pack.customId);
      message.success('已删除');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const openInstall = async (pack: PackSummary) => {
    try {
      const loaded = await api.pack(pack.code, server);
      setDetail(loaded);
      setVersions(Object.fromEntries(loaded.items.map((item) => [item.key, item.version])));
      // tarball 项懒加载官方版本候选（node/java），失败静默回退纯手输
      loaded.items
        .filter((item) => item.method === 'tarball')
        .forEach((item) => {
          if (versionOptions[item.key]) return;
          api.packVersions(item.key)
            .then((list) => setVersionOptions((prev) => ({ ...prev, [item.key]: list })))
            .catch(() => undefined);
        });
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const normalized = keyword.trim().toLowerCase();
  const visiblePacks = packs.filter((pack) => {
    const matchesKeyword = !normalized || `${pack.code} ${pack.name} ${pack.description ?? ''}`.toLowerCase().includes(normalized);
    const matchesAvailability = availability === 'all'
      || (availability === 'ready' ? !pack.unresolved : Boolean(pack.unresolved));
    return matchesKeyword && matchesAvailability;
  });

  return (
    <PageContainer
      header={{
        title: '服务包市场',
        extra: [
          <Input
            key="search"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索服务包"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            style={{ width: 180 }}
          />,
          <ServerSwitcher key="switcher" compact />,
          <Button key="reload" onClick={load}>刷新</Button>
        ]
      }}
      subTitle={`共 ${packs.length} 个服务包`}
      content="版本来自中台解析结果，安装前请核对"
      loading={loading}
      tabList={[
        { key: 'all', tab: '全部' },
        { key: 'ready', tab: '可安装' },
        { key: 'unresolved', tab: '版本不可用' }
      ]}
      tabActiveKey={availability}
      onTabChange={(key) => setAvailability(key as 'all' | 'ready' | 'unresolved')}
      footer={[
        <Typography.Text key="hint" type="secondary">
          提示：顶部目标机选择器决定安装目标；未解析成功的版本不会出现在“可安装”页签中。
        </Typography.Text>
      ]}
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      {error ? <AppError error={error} onRetry={load} /> : null}

      {!loading && visiblePacks.length === 0 && !error ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={normalized ? '没有匹配的服务包' : '该分类下没有服务包'} />
      ) : null}

      <Row gutter={[16, 16]}>
        {visiblePacks.map((pack) => {
          const install = installState.get(pack.code);
          const method = methodMeta[pack.items[0]?.method ?? 'apt'] ?? methodMeta.apt;
          return (
            <Col xs={24} md={12} xl={8} key={pack.code} className="pack-card-col">
              <Card
                hoverable
                className={pack.unresolved ? 'pack-card pack-card-unresolved' : 'pack-card'}
                styles={{ body: { padding: 16, height: '100%', display: 'flex', flexDirection: 'column' } }}
              >
                <div className="pack-card-head">
                  <Space size={8} align="center" style={{ minWidth: 0 }}>
                    <span className="pack-avatar" style={{ background: avatarColor(pack.code) }}>
                      {pack.name.slice(0, 1)}
                    </span>
                    <Space size={6} align="center" style={{ minWidth: 0 }}>
                      <Typography.Text strong style={{ fontSize: 15 }}>{pack.name}</Typography.Text>
                      <Typography.Text code className="pack-code">{pack.code}</Typography.Text>
                    </Space>
                  </Space>
                  <Space size={4} style={{ flex: 'none' }}>
                    {install?.running ? <Tag color="processing">安装中</Tag> : null}
                    {!install?.running && install?.succeededAt ? (
                      <Tooltip title={`安装于 ${new Date(install.succeededAt).toLocaleString()}`}>
                        <Tag color="success">已安装</Tag>
                      </Tooltip>
                    ) : null}
                    {pack.custom ? <Tag color="purple">自定义</Tag> : null}
                  </Space>
                </div>

                <Typography.Paragraph type="secondary" className="pack-desc" ellipsis={{ rows: 2 }}>
                  {pack.description ?? '暂无描述'}
                </Typography.Paragraph>

                <div className="pack-items">
                  {(expandedPacks[pack.code] ? pack.items : pack.items.slice(0, 3)).map((item) => {
                    const meta = methodMeta[item.method] ?? methodMeta.apt;
                    const tip = [item.package ? `apt 包名：${item.package}` : '', item.source ? `来源：${item.source}` : '']
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <div className="pack-item" key={item.key}>
                        <Typography.Text strong className="pack-item-key">{item.key}</Typography.Text>
                        <Tooltip title={tip || undefined}>
                          <Typography.Text code ellipsis className="pack-item-version">
                            {versionText(item)}
                          </Typography.Text>
                        </Tooltip>
                        <Tag color={meta.color} style={{ marginRight: 0 }}>{meta.label}</Tag>
                      </div>
                    );
                  })}
                  {pack.items.length > 3 ? (
                    <Button
                      type="link"
                      size="small"
                      className="pack-items-toggle"
                      icon={expandedPacks[pack.code] ? <UpOutlined /> : <DownOutlined />}
                      onClick={() => setExpandedPacks((prev) => ({ ...prev, [pack.code]: !prev[pack.code] }))}
                    >
                      {expandedPacks[pack.code] ? '收起' : `展开全部（剩余 ${pack.items.length - 3} 项）`}
                    </Button>
                  ) : null}
                </div>

                <div className="pack-card-foot">
                  <Button
                    type="primary"
                    size="small"
                    disabled={pack.unresolved}
                    onClick={() => openInstall(pack)}
                  >
                    {pack.unresolved ? '版本不可用' : '安装'}
                  </Button>
                  <Tooltip title="复制为自定义包">
                    <Button size="small" icon={<CopyOutlined />} onClick={() => openCopy(pack)} />
                  </Tooltip>
                  {pack.custom ? (
                    <>
                      <Tooltip title="编辑 YAML">
                        <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(pack)} />
                      </Tooltip>
                      <Popconfirm title={`删除 ${pack.name}？`} onConfirm={() => removePack(pack)}>
                        <Tooltip title="删除">
                          <Button size="small" danger icon={<DeleteOutlined />} />
                        </Tooltip>
                      </Popconfirm>
                    </>
                  ) : null}
                  <Typography.Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
                    {method.label} · {pack.items.length} 项
                  </Typography.Text>
                </div>
              </Card>
            </Col>
          );
        })}
      </Row>

      <Modal
        title={detail ? `即将安装：${detail.name}` : ''}
        open={Boolean(detail)}
        onCancel={() => setDetail(undefined)}
        okText="确认安装"
        onOk={async () => {
          if (!detail) return;
          const overrides: Record<string, string> = {};
          detail.items.forEach((item) => {
            const value = (versions[item.key] ?? '').trim();
            if (item.method === 'tarball' && value && value !== item.version) {
              overrides[`${item.key}.version`] = value;
            }
          });
          try {
            const job = await api.createJob({ serverId: server, packCode: detail.code, overrides });
            setDetail(undefined);
            message.success(`作业 ${job.id.slice(0, 8)} 已创建`);
            navigate('/jobs');
          } catch (caught) {
            message.error(caught instanceof Error ? caught.message : String(caught));
          }
        }}
      >
        {detail ? (
          <>
            <Typography.Paragraph>
              目标系统：{detail.os.family} {detail.os.version} / {detail.os.arch} · 匹配：{detail.os.matched}
            </Typography.Paragraph>
            <List
              size="small"
              bordered
              dataSource={detail.items}
              renderItem={(item) => (
                <List.Item>
                  <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                    <span>
                      {item.key}
                      {item.method === 'apt' ? <Typography.Text type="secondary">（apt 源最新）</Typography.Text> : null}
                      {item.method === 'bundled' ? <Typography.Text type="secondary">（随 node 附带）</Typography.Text> : null}
                    </span>
                    <Space>
                      {item.method === 'tarball' ? (
                        <AutoComplete
                          size="small"
                          style={{ width: 150 }}
                          value={versions[item.key] ?? item.version}
                          onChange={(value) => setVersions((prev) => ({ ...prev, [item.key]: value }))}
                          options={(versionOptions[item.key] ?? []).map((v) => ({ value: v }))}
                          filterOption={(input, option) =>
                            String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())
                          }
                          placeholder={item.version || '版本号'}
                        />
                      ) : (
                        <Typography.Text code>{item.version || item.method}</Typography.Text>
                      )}
                      {item.alternatives.length > 0 ? <Typography.Text type="secondary">可选：{item.alternatives.join(', ')}</Typography.Text> : null}
                    </Space>
                  </Space>
                </List.Item>
              )}
            />
            <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
              脚本：{detail.script.repo} @ {detail.script.ref} · sha256 {detail.script.sha256.slice(0, 12)}… · tarball 项版本可搜索官方版本列表或手动输入
            </Typography.Paragraph>
          </>
        ) : null}
      </Modal>
      <Modal
        title={editingPack ? `编辑服务包：${editingPack.code}` : '复制/新建服务包'}
        open={editorOpen}
        onCancel={() => setEditorOpen(false)}
        onOk={saveEditor}
        okText="保存"
        okButtonProps={{ loading: saving }}
        width={720}
        destroyOnHidden
      >
        <Form layout="vertical" requiredMark={false}>
          <Form.Item label="包代码（唯一标识，小写字母/数字/连字符）" required>
            <Input
              value={editorCode}
              disabled={Boolean(editingPack)}
              onChange={(event) => setEditorCode(event.target.value)}
              placeholder="例如：standard-jdk21"
            />
          </Form.Item>
          <Form.Item
            label="包定义 YAML（items 可任意增删改；脚本复用内置标准安装器，按 method 分发）"
            required
            extra={editingPack ? undefined : '保存后 YAML 中的 code 会与上面保持一致（保存时校验）'}
          >
            <Input.TextArea
              value={editorYaml}
              onChange={(event) => setEditorYaml(event.target.value)}
              rows={18}
              style={{ fontFamily: 'monospace', fontSize: 12 }}
            />
          </Form.Item>
        </Form>
      </Modal>
      </Space>
    </PageContainer>
  );
}
