import { useEffect, useState } from 'react';
import { Button, Empty, Space, Table, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import type { ColumnsType } from 'antd/es/table';
import type { JobInfo, JobStatus } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';

const statusLabel: Record<JobStatus, string> = {
  queued: '排队中', running: '执行中', succeeded: '成功', failed: '失败', cancelled: '已取消'
};
const statusColor: Record<JobStatus, string> = {
  queued: 'default', running: 'processing', succeeded: 'success', failed: 'error', cancelled: 'warning'
};

export function JobsPage() {
  const [jobs, setJobs] = useState<JobInfo[]>([]);
  const [filter, setFilter] = useState<JobStatus | 'all'>('all');
  const [error, setError] = useState<unknown>();
  const [selected, setSelected] = useState<string>();

  const load = () => {
    setError(undefined);
    api.jobs().then(setJobs).catch(setError);
  };
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);

  const columns: ColumnsType<JobInfo> = [
    { title: '作业 ID', dataIndex: 'id', render: (value: string) => <Typography.Text code copyable={{ text: value }}>{value.slice(0, 8)}…</Typography.Text> },
    { title: '目标机', dataIndex: 'serverId', render: (value: string) => value === 'local' ? '本机' : value.slice(0, 8) },
    { title: '服务包', dataIndex: 'packCode' },
    { title: '状态', dataIndex: 'status', render: (value: JobStatus) => <Tag color={statusColor[value]}>{statusLabel[value]}</Tag> },
    { title: '步骤', key: 'steps', render: (_: unknown, row: JobInfo) => `${row.steps.filter((step) => step.status === 'succeeded' || step.status === 'skipped').length}/${row.steps.length}` },
    {
      title: '耗时', key: 'duration',
      render: (_: unknown, row: JobInfo) => row.startedAt
        ? `${Math.round((Date.parse(row.finishedAt ?? new Date().toISOString()) - Date.parse(row.startedAt)) / 1000)}s`
        : '-'
    },
    { title: '创建时间', dataIndex: 'createdAt', render: (value: string) => new Date(value).toLocaleString() },
    {
      title: '操作', key: 'actions',
      render: (_: unknown, row: JobInfo) => (
        <Space size={0}>
          <Button type="link" onClick={() => setSelected(row.id)}>查看日志</Button>
          {['failed', 'cancelled'].includes(row.status) ? (
            <Button type="link" onClick={() => api.createJob({ serverId: row.serverId, packCode: row.packCode }).then(load)}>重试</Button>
          ) : null}
        </Space>
      )
    }
  ];

  const dataSource = filter === 'all' ? jobs : jobs.filter((job) => job.status === filter);

  return (
    <PageContainer
      header={{ title: '作业中心', extra: [<Button key="reload" onClick={load}>刷新</Button>] }}
      subTitle={`共 ${jobs.length} 个作业`}
      content="作业状态每 5 秒自动刷新"
      tabList={[
        { key: 'all', tab: '全部' },
        ...Object.keys(statusLabel).map((status) => ({ key: status, tab: statusLabel[status as JobStatus] }))
      ]}
      tabActiveKey={filter}
      onTabChange={(key) => setFilter(key as JobStatus | 'all')}
      footer={[
        <Typography.Text key="hint" type="secondary">
          提示：失败与取消的作业可在操作列直接重试；点击作业 ID 可复制完整编号。
        </Typography.Text>
      ]}
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        {error ? <AppError error={error} onRetry={load} /> : null}
        <Table<JobInfo>
          rowKey="id"
          dataSource={dataSource}
          columns={columns}
          pagination={{ pageSize: 20, showTotal: (total) => `共 ${total} 个作业` }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无作业记录" /> }}
          scroll={{ x: 1000 }}
        />
        <JobLogDrawer
          jobId={selected}
          open={Boolean(selected)}
          onClose={() => { setSelected(undefined); load(); }}
          onChanged={load}
        />
      </Space>
    </PageContainer>
  );
}
