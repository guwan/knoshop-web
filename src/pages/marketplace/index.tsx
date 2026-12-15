import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App, AutoComplete, Button, Card, Col, Empty, Form, Input, List, Modal, Popconfirm, Row, Space, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { CopyOutlined, SearchOutlined } from '@ant-design/icons';
import type { JobInfo, PackDetail, PackSummary, ResolvedItem } from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { ServerSwitcher } from '../../components/ServerSwitcher';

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
        {visiblePacks.map((pack) => (
          <Col xs={24} md={12} lg={8} key={pack.code}>
            <Card
              title={(
                <Space wrap size={4}>
                  <span>{pack.name}</span>
                  <Tag color="blue">{pack.code}</Tag>
                  {pack.custom ? <Tag color="purple">自定义</Tag> : null}
                  {installState.get(pack.code)?.running ? <Tag color="processing">安装中</Tag> : null}
                  {!installState.get(pack.code)?.running && installState.get(pack.code)?.succeededAt ? (
                    <Tag color="success" title={new Date(installState.get(pack.code)!.succeededAt!).toLocaleString()}>
                      已安装
                    </Tag>
                  ) : null}
                </Space>
              )}
              extra={
                <Space size={0}>
                  <Button
                    type="primary"
                    size="small"
                    disabled={pack.unresolved}
                  onClick={async () => {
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
                  }}
                  >
                    {pack.unresolved ? '版本不可用' : '安装'}
                  </Button>
                  <Button type="link" size="small" icon={<CopyOutlined />} onClick={() => openCopy(pack)}>复制</Button>
                  {pack.custom ? (
                    <>
                      <Button type="link" size="small" onClick={() => openEdit(pack)}>编辑</Button>
                      <Popconfirm title={`删除 ${pack.name}？`} onConfirm={() => removePack(pack)}>
                        <Button type="link" size="small" danger>删除</Button>
                      </Popconfirm>
                    </>
                  ) : null}
                </Space>
              }
            >
              <Typography.Paragraph type="secondary">{pack.description ?? '暂无描述'}</Typography.Paragraph>
              <List
                size="small"
                dataSource={pack.items}
                renderItem={(item) => (
                  <List.Item>
                    <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                      <Typography.Text strong>{item.key}</Typography.Text>
                      <Space>
                        <Typography.Text code>{versionText(item)}</Typography.Text>
                        <Tag>{item.method}</Tag>
                        <Typography.Text type="secondary">{item.source}</Typography.Text>
                      </Space>
                    </Space>
                  </List.Item>
                )}
              />
            </Card>
          </Col>
        ))}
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
