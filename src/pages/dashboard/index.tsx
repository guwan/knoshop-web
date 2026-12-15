import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, Descriptions, Empty, Row, Space, Statistic, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import {
  AppstoreOutlined,
  ArrowRightOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  PlusOutlined,
  UnorderedListOutlined
} from '@ant-design/icons';
import type { JobInfo, JobStatus, OverviewTrendPoint, ServerInfo, ServerOverview, SystemInfo } from '../../types';
import { api, currentServerId, setCurrentServerId } from '../../services/api';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { ResourceTrend } from '../../components/ResourceTrend';
import { ServerSwitcher } from '../../components/ServerSwitcher';

const statusLabel: Record<JobStatus, string> = {
  queued: '排队中',
  running: '执行中',
  succeeded: '成功',
  failed: '失败',
  cancelled: '已取消'
};

const statusColor: Record<JobStatus, string> = {
  queued: 'default',
  running: 'processing',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'warning'
};

export function DashboardPage() {
  const navigate = useNavigate();
  const [system, setSystem] = useState<SystemInfo>();
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [jobs, setJobs] = useState<JobInfo[]>([]);
  const [jobStats, setJobStats] = useState({ total: 0, failed: 0 });
  const [current, setCurrent] = useState(currentServerId());
  const [overview, setOverview] = useState<ServerOverview>();
  const [trend, setTrend] = useState<OverviewTrendPoint[]>([]);
  const [probeJob, setProbeJob] = useState<string>();
  const [probeOpen, setProbeOpen] = useState(false);

  const loadOverview = (serverId: string) => {
    api.overview(serverId).then(setOverview).catch(() => undefined);
    api.overviewHistory(serverId, 60).then(setTrend).catch(() => setTrend([]));
  };

  useEffect(() => {
    api.systemInfo().then(setSystem).catch(() => undefined);
    api.servers().then(setServers).catch(() => undefined);
    api.jobs().then((list) => {
      setJobs(list.slice(0, 6));
      setJobStats({ total: list.length, failed: list.filter((job) => job.status === 'failed').length });
    }).catch(() => undefined);
    loadOverview(current);
    // 概况 GET 会触发 ≥60s 限流的资源采样；轮询让趋势曲线持续积累。
    const metricsTimer = setInterval(() => loadOverview(current), 60_000);
    const onServerChange = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      setCurrent(id);
      loadOverview(id);
    };
    window.addEventListener('knoshop:server-changed', onServerChange);
    return () => {
      window.removeEventListener('knoshop:server-changed', onServerChange);
      clearInterval(metricsTimer);
    };
  }, [current]);

  const refreshMetrics = async () => {
    try {
      const job = await api.overviewProbe(current);
      setProbeJob(job.id);
      setProbeOpen(true);
    } catch {
      // 概况卡片保留上次缓存数据
    }
  };
  const refreshAll = () => loadOverview(current);

  const uptime = overview?.uptimeSeconds ?? 0;
  const uptimeText = uptime >= 86400
    ? `${Math.floor(uptime / 86400)} 天 ${Math.floor((uptime % 86400) / 3600)} 小时`
    : `${Math.floor(uptime / 3600)} 小时 ${Math.floor((uptime % 3600) / 60)} 分`;

  const online = servers.filter((server) => server.status === 'online').length;
  const shortcuts = [
    { title: '安装服务包', desc: '从市场选择版本并下发', icon: <AppstoreOutlined />, to: '/marketplace' },
    { title: '管理已安装组件', desc: 'Node/JDK 版本、防火墙与 Fail2Ban', icon: <AppstoreOutlined />, to: '/components' },
    { title: '添加服务器', desc: '接入本机或 SSH 目标机', icon: <PlusOutlined />, to: '/servers' },
    { title: '查看作业日志', desc: '跟踪执行步骤与错误', icon: <UnorderedListOutlined />, to: '/jobs' }
  ];

  return (
    <PageContainer
      header={{ title: '工作台', extra: [<ServerSwitcher key="switcher" compact />] }}
      subTitle={`${servers.length} 台服务器 · ${jobStats.total} 个作业`}
      content="本机与远程目标机的运行概览"
      footer={[
        <Typography.Text key="hint" type="secondary">
          当前目标机由顶部选择器决定，服务包安装与作业查询均作用于所选节点。
          {current === 'local' ? ' 当前为本机。' : ` 当前服务器 ID：${current.slice(0, 8)}。`}
        </Typography.Text>,
        <Button key="local" type="link" size="small" onClick={() => { setCurrentServerId('local'); setCurrent('local'); }}>切回本机</Button>
      ]}
    >
      <div className="welcome-band">
        <div className="welcome-band__eyebrow">OVERVIEW</div>
        <div className="welcome-band__title">工作台概览</div>
        <p className="welcome-band__desc">
          当前节点 {system?.hostname ?? '—'} · knoshop {system?.knoshopVersion ?? '—'} · {system ? `${system.family} ${system.version} / ${system.arch}` : '系统信息加载中'}
        </p>
      </div>

      <Card
        title={`服务器概况 · ${current === 'local' ? '本机' : current.slice(0, 8)}`}
        extra={
          <Space>
            {overview?.stale ? <Tag color="warning">尚未采集指标</Tag> : null}
            <Button size="small" onClick={refreshMetrics}>刷新指标</Button>
          </Space>
        }
        style={{ marginBottom: 16 }}
      >
        <Descriptions column={{ xs: 1, sm: 2, lg: 4 }} size="small">
          <Descriptions.Item label="主机名">{overview?.hostname || '—'}</Descriptions.Item>
          <Descriptions.Item label="操作系统">
            {overview ? `${overview.os.family} ${overview.os.version} / ${overview.os.arch}` : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Shell">{overview?.shell || '—'}</Descriptions.Item>
          <Descriptions.Item label="运行时长">{uptime ? uptimeText : '—'}</Descriptions.Item>
          <Descriptions.Item label="负载 (1 分钟)">{overview?.load1 ?? '—'}</Descriptions.Item>
          <Descriptions.Item label="内存">
            {overview?.memUsedMb != null && overview?.memTotalMb != null
              ? `${overview.memUsedMb} / ${overview.memTotalMb} MB`
              : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="根分区磁盘">
            {overview?.diskUsedGb != null && overview?.diskTotalGb != null
              ? `${overview.diskUsedGb} / ${overview.diskTotalGb} GB`
              : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="已安装组件">
            {overview ? `${overview.installedCount} / ${overview.componentCount}` : '—'}
          </Descriptions.Item>
        </Descriptions>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {overview?.checkedAt
            ? `指标采集于 ${new Date(overview.checkedAt).toLocaleString()}`
            : '点击“刷新指标”采集 CPU 负载、内存、磁盘与运行时长'}
        </Typography.Text>
      </Card>

      <Card title="资源趋势（最近 60 个采样）" style={{ marginBottom: 16 }}>
        <ResourceTrend points={trend} />
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card">
            <Space orientation="vertical" size={4} style={{ width: '100%' }}>
              <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                <Typography.Text type="secondary">纳管服务器</Typography.Text>
                <span className="stat-card__icon"><CloudServerOutlined /></span>
              </Space>
              <Statistic value={servers.length} suffix="台" />
              <Typography.Text type="secondary">含本机与 SSH 目标机</Typography.Text>
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card">
            <Space orientation="vertical" size={4} style={{ width: '100%' }}>
              <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                <Typography.Text type="secondary">在线节点</Typography.Text>
                <span className="stat-card__icon stat-card__icon--green"><CheckCircleOutlined /></span>
              </Space>
              <Statistic value={online} suffix={`/ ${servers.length}`} valueStyle={{ color: '#12b76a' }} />
              <Typography.Text type="secondary">最近一次连接探测结果</Typography.Text>
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card">
            <Space orientation="vertical" size={4} style={{ width: '100%' }}>
              <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                <Typography.Text type="secondary">作业总数</Typography.Text>
                <span className="stat-card__icon stat-card__icon--violet"><UnorderedListOutlined /></span>
              </Space>
              <Statistic value={jobStats.total} suffix="个" />
              <Typography.Text type="secondary">执行体累计记录的作业</Typography.Text>
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card">
            <Space orientation="vertical" size={4} style={{ width: '100%' }}>
              <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                <Typography.Text type="secondary">失败作业</Typography.Text>
                <span className="stat-card__icon stat-card__icon--orange"><CloudServerOutlined /></span>
              </Space>
              <Statistic value={jobStats.failed} suffix="个" valueStyle={{ color: jobStats.failed > 0 ? '#f04438' : undefined }} />
              <Typography.Text type="secondary">可在作业中心筛选并重试</Typography.Text>
            </Space>
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={16}>
          <Card
            title="最近作业"
            extra={<Button type="link" onClick={() => navigate('/jobs')}>查看全部 <ArrowRightOutlined /></Button>}
          >
            {jobs.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无作业，去服务包市场安装一个试试" />
            ) : (
              jobs.map((job) => (
                <div className="job-line" key={job.id}>
                  <Typography.Text code copyable={{ text: job.id }}>{job.id.slice(0, 8)}</Typography.Text>
                  <Typography.Text>{job.packCode}</Typography.Text>
                  <Tag color={statusColor[job.status]}>{statusLabel[job.status]}</Tag>
                  <span className="job-line__spacer" />
                  <span className="job-line__time">{new Date(job.createdAt).toLocaleString()}</span>
                </div>
              ))
            )}
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card title="快捷操作">
            <Space orientation="vertical" size={12} style={{ width: '100%' }}>
              {shortcuts.map((item) => (
                <Card
                  key={item.title}
                  className="quick-card"
                  size="small"
                  hoverable
                  onClick={() => navigate(item.to)}
                  styles={{ body: { padding: 14 } }}
                >
                  <Space align="start">
                    <span className="quick-card__icon">{item.icon}</span>
                    <Space orientation="vertical" size={0}>
                      <span className="quick-card__title">{item.title}</span>
                      <span className="quick-card__desc">{item.desc}</span>
                    </Space>
                  </Space>
                </Card>
              ))}
            </Space>
          </Card>
        </Col>
      </Row>

      <JobLogDrawer
        jobId={probeJob}
        open={probeOpen}
        onClose={() => { setProbeOpen(false); refreshAll(); }}
        onChanged={() => refreshAll()}
      />
    </PageContainer>
  );
}
