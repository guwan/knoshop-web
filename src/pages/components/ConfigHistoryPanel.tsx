import { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Button, Card, Empty, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import type { ConfigHistoryInfo, JobInfo } from '../../types';
import { api } from '../../services/api';

interface ConfigHistoryPanelProps {
  componentKey: string;
  serverId: string;
  currentConfig?: Record<string, unknown>;
  // 外部作业（含回滚）完成后递增，触发历史重新加载。
  reloadKey?: number;
  onJob: (job: JobInfo) => void;
}

// 稳定序列化：键排序后 pretty print，保证 diff 逐行可比。
function stableText(value: unknown): string {
  const sorted = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sorted);
    if (input && typeof input === 'object') {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, entry]) => [key, sorted(entry)])
      );
    }
    return input;
  };
  return JSON.stringify(sorted(value), null, 2);
}

function lineDiff(left: string, right: string) {
  const leftLines = left.split('\n');
  const rightLines = right.split('\n');
  const leftSet = new Set(leftLines);
  const rightSet = new Set(rightLines);
  return {
    added: rightLines.filter((line) => !leftSet.has(line)),
    removed: leftLines.filter((line) => !rightSet.has(line))
  };
}

const preStyle = (background: string) =>
  ({
    margin: 0,
    maxHeight: 200,
    overflow: 'auto',
    background,
    padding: 8,
    fontSize: 12,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all'
  }) as const;

export function ConfigHistoryPanel({ componentKey, serverId, currentConfig, reloadKey, onJob }: ConfigHistoryPanelProps) {
  const { message } = App.useApp();
  const [history, setHistory] = useState<ConfigHistoryInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [diffId, setDiffId] = useState<string>();

  const load = useCallback(() => {
    setLoading(true);
    api.componentConfigHistory(componentKey, serverId)
      .then(setHistory)
      .catch(() => setHistory([]))
      .finally(() => setLoading(false));
  }, [componentKey, serverId]);

  useEffect(() => { load(); }, [load, reloadKey]);

  const currentText = useMemo(() => stableText(currentConfig ?? {}), [currentConfig]);
  const diffEntry = history.find((entry) => entry.id === diffId);
  const diff = useMemo(
    () => (diffEntry ? lineDiff(stableText(diffEntry.config), currentText) : undefined),
    [diffEntry, currentText]
  );

  const rollback = async (entry: ConfigHistoryInfo) => {
    setBusy(true);
    try {
      const job = await api.rollbackComponentConfig(componentKey, entry.id, serverId);
      onJob(job);
      message.success('回滚作业已下发');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      size="small"
      title="配置历史"
      extra={<Button size="small" onClick={load}>刷新</Button>}
    >
      <Table<ConfigHistoryInfo>
        rowKey="id"
        size="small"
        loading={loading}
        pagination={false}
        dataSource={history}
        locale={{ emptyText: <Empty description="暂无历史版本" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
        columns={[
          {
            title: '时间',
            dataIndex: 'createdAt',
            key: 'createdAt',
            width: 170,
            render: (value: string) => new Date(value).toLocaleString()
          },
          {
            title: '创建人',
            dataIndex: 'createdBy',
            key: 'createdBy',
            width: 110,
            render: (value: string) => <Tag>{value}</Tag>
          },
          {
            title: 'schemaVersion',
            dataIndex: 'config',
            key: 'schemaVersion',
            width: 120,
            render: (config: ConfigHistoryInfo['config']) => <Tag>{config?.schemaVersion ?? '—'}</Tag>
          },
          {
            title: '操作',
            key: 'actions',
            width: 150,
            render: (_: unknown, entry) => (
              <Space size={4} wrap>
                <Button
                  type="link"
                  size="small"
                  onClick={() => setDiffId(diffId === entry.id ? undefined : entry.id)}
                >
                  {diffId === entry.id ? '收起对比' : '对比'}
                </Button>
                <Popconfirm
                  title="回滚到该版本？"
                  description="回滚走作业管道并写审计日志。"
                  onConfirm={() => rollback(entry)}
                >
                  <Button type="link" size="small" disabled={busy}>回滚</Button>
                </Popconfirm>
              </Space>
            )
          }
        ]}
      />
      {diffEntry && diff ? (
        <Space orientation="vertical" size={6} style={{ width: '100%', marginTop: 8 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            对比对象：{new Date(diffEntry.createdAt).toLocaleString()}（{diffEntry.createdBy}）↔ 当前配置；简单行对比，供定位变更参考。
          </Typography.Text>
          <Typography.Text strong>当前新增 / 变更行</Typography.Text>
          <pre style={preStyle('#f6ffed')}>{diff.added.join('\n') || '（无）'}</pre>
          <Typography.Text strong>该版本中已不在当前的行</Typography.Text>
          <pre style={preStyle('#fff2f0')}>{diff.removed.join('\n') || '（无）'}</pre>
        </Space>
      ) : null}
    </Card>
  );
}
