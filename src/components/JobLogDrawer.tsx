import { useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Drawer, Input, Progress, Space, Tag, Typography } from 'antd';
import { CopyOutlined, DownloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { JobInfo, LogEvent, ProgressEvent } from '../types';
import { api, streamJobLogs } from '../services/api';

const statusColor: Record<string, string> = {
  queued: 'default', running: 'processing', succeeded: 'success', failed: 'error', cancelled: 'warning'
};

export function JobLogDrawer({
  jobId,
  open,
  onClose,
  onChanged
}: {
  jobId?: string;
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { message } = App.useApp();
  const [lines, setLines] = useState<LogEvent[]>([]);
  const [job, setJob] = useState<JobInfo>();
  const [cancelling, setCancelling] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [progress, setProgress] = useState<ProgressEvent>();
  const bottomRef = useRef<HTMLDivElement>(null);
  // 父页面每次渲染都会重建回调，用 ref 保存，避免 SSE 订阅因依赖变化反复重连。
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const normalized = keyword.trim().toLowerCase();
  const visible = useMemo(
    () => (normalized
      ? lines.filter((line) => line.line.toLowerCase().includes(normalized))
      : lines),
    [lines, normalized]
  );

  // 导出当前缓冲的全部日志为 .txt（不受搜索过滤影响）。
  const exportLog = () => {
    if (!jobId || lines.length === 0) return;
    const text = lines.map((line) => `${line.seq}\t${line.stream}\t${line.line}`).join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `knoshop-job-${jobId}.log.txt`;
    link.click();
    URL.revokeObjectURL(url);
    message.success('日志已导出');
  };

  // 复制当前显示（受搜索过滤影响）的纯日志文本到剪贴板，便于粘贴到工单/聊天。
  const copyLog = async () => {
    if (visible.length === 0) return;
    const text = visible.map((line) => line.line).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      message.success(`已复制 ${visible.length} 行日志`);
    } catch {
      message.error('复制失败（浏览器剪贴板不可用）');
    }
  };

  useEffect(() => {
    if (!open || !jobId) return;
    setLines([]);
    setProgress(undefined);
    api.job(jobId).then(setJob).catch(() => undefined);
    const source = streamJobLogs(
      jobId,
      (line) => setLines((prev) => [...prev.slice(-4999), line]),
      (state) => {
        api.job(jobId).then(setJob).catch(() => undefined);
        if (['succeeded', 'failed', 'cancelled'].includes(state.status)) onChangedRef.current?.();
      },
      (event) => setProgress(event)
    );
    return () => source.close();
  }, [jobId, open]);

  const cancel = async () => {
    if (!jobId) return;
    setCancelling(true);
    try {
      const updated = await api.cancelJob(jobId);
      setJob(updated);
      onChangedRef.current?.();
      message.success('作业已取消');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setCancelling(false);
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  return (
    <Drawer
      title={
        <Space>
          <span>作业日志</span>
          {job ? <Tag color={statusColor[job.status]}>{job.status}</Tag> : null}
          <Typography.Text type="secondary" copyable>{jobId}</Typography.Text>
        </Space>
      }
      width={780}
      open={open}
      onClose={onClose}
      extra={
        <Space size={4}>
          <Button icon={<CopyOutlined />} disabled={visible.length === 0} onClick={copyLog}>
            复制
          </Button>
          <Button icon={<DownloadOutlined />} disabled={lines.length === 0} onClick={exportLog}>
            导出
          </Button>
          {job && ['failed', 'queued', 'running'].includes(job.status) ? (
            <Button danger={job.status === 'running'} loading={cancelling} onClick={cancel}>
              取消作业
            </Button>
          ) : null}
        </Space>
      }
    >
      {job?.error ? <Typography.Text type="danger">{job.error}</Typography.Text> : null}
      {progress && job?.status === 'running' ? (
        <div style={{ marginBottom: 10 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {progress.label}
            {progress.total ? ` (${progress.current ?? 0}/${progress.total})` : ''}
          </Typography.Text>
          <Progress percent={progress.percent} size="small" />
        </div>
      ) : null}
      <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索日志关键字（不区分大小写）"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </Space.Compact>
      {normalized ? (
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '0 0 8px' }}>
          匹配 {visible.length} / {lines.length} 行
        </Typography.Paragraph>
      ) : null}
      <div style={{ background: '#0f172a', color: '#cbd5e1', padding: 12, borderRadius: 8, fontFamily: 'monospace', fontSize: 12, maxHeight: 520, overflow: 'auto' }}>
        {visible.map((line) => (
          <div key={line.seq} style={{ color: line.level === 'error' ? '#f87171' : line.stream === 'stderr' ? '#fbbf24' : undefined }}>
            <span style={{ opacity: 0.5 }}>#{line.seq} </span>{line.line}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </Drawer>
  );
}
