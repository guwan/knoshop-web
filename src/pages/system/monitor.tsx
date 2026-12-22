import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, App, Button, Card, Col, Descriptions, Form, InputNumber, Row, Space, Switch, Table, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { CheckCircleOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { AlertEvent, AlertHistory, AppSettings, MonitorRules, MonitorSummary } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';

type MonitorStatus = {
  enabled: boolean;
  rules: MonitorRules;
  firing: number;
  alerts: AlertEvent[];
  history: AlertHistory[];
};

type RuleFormValues = {
  monitorEnabled: boolean;
  monitorIntervalSeconds: number;
  monitorServerDown: boolean;
  monitorSslExpiryDays: number;
  monitorCpuPercent: number;
  monitorMemPercent: number;
  monitorDiskPercent: number;
  monitorCooldownSeconds: number;
};

const severityColor = (severity: string) =>
  severity === 'critical' ? 'error' : severity === 'warning' ? 'warning' : 'default';

const alertColumns: ColumnsType<AlertEvent> = [
  {
    title: '级别', dataIndex: 'severity', key: 'severity', width: 90,
    render: (severity: string) => <Tag color={severityColor(severity)}>{severity}</Tag>
  },
  { title: '告警', dataIndex: 'title', key: 'title', width: 200, ellipsis: true },
  { title: '类型', dataIndex: 'kind', key: 'kind', width: 130 },
  { title: '服务器', dataIndex: 'serverId', key: 'serverId', width: 120 },
  {
    title: '状态', dataIndex: 'status', key: 'status', width: 100,
    render: (status: string) => <Tag color={status === 'firing' ? 'error' : 'success'}>{status === 'firing' ? '触发中' : '已恢复'}</Tag>
  },
  { title: '首次发现', dataIndex: 'firstSeenAt', key: 'firstSeenAt', width: 175, ellipsis: true },
  { title: '最近通知', dataIndex: 'lastNotifiedAt', key: 'lastNotifiedAt', width: 175, ellipsis: true },
  { title: '详情', dataIndex: 'message', key: 'message', ellipsis: true }
];

const historyColumns: ColumnsType<AlertHistory> = [
  { title: '时间', dataIndex: 'createdAt', key: 'createdAt', width: 175, ellipsis: true },
  {
    title: '级别', dataIndex: 'severity', key: 'severity', width: 90,
    render: (severity: string) => <Tag color={severityColor(severity)}>{severity}</Tag>
  },
  {
    title: '状态', dataIndex: 'status', key: 'status', width: 100,
    render: (status: string) => <Tag color={status === 'firing' ? 'error' : 'success'}>{status === 'firing' ? '触发' : '恢复'}</Tag>
  },
  { title: '标题', dataIndex: 'title', key: 'title', width: 200, ellipsis: true },
  { title: '详情', dataIndex: 'message', key: 'message', ellipsis: true }
];

const ruleValues = (rules: MonitorRules): RuleFormValues => ({
  monitorEnabled: rules.enabled,
  monitorIntervalSeconds: rules.intervalSeconds,
  monitorServerDown: rules.serverDown,
  monitorSslExpiryDays: rules.sslExpiryDays,
  monitorCpuPercent: rules.cpuPercent,
  monitorMemPercent: rules.memPercent,
  monitorDiskPercent: rules.diskPercent,
  monitorCooldownSeconds: rules.cooldownSeconds
});

export function MonitorPage() {
  const { message } = App.useApp();
  const [form] = Form.useForm<RuleFormValues>();
  const [status, setStatus] = useState<MonitorStatus>();
  const [summary, setSummary] = useState<MonitorSummary>();
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);

  const load = useCallback(() => {
    setError(undefined);
    api.monitorStatus(50)
      .then((value) => {
        setStatus(value);
        form.setFieldsValue(ruleValues(value.rules));
      })
      .catch(setError);
  }, [form]);

  useEffect(() => { load(); }, [load]);

  const saveRules = async (values: RuleFormValues) => {
    setSaving(true);
    try {
      const result = await api.updateSettings(values as unknown as Record<string, unknown>);
      message.success(result.restartRequired ? '已保存，重启后生效' : '监控规则已保存');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  };

  const checkNow = async () => {
    setChecking(true);
    try {
      const result = await api.monitorCheck();
      setSummary(result);
      message.success('巡检完成');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setChecking(false);
    }
  };

  return (
    <PageContainer
      header={{
        title: '监控告警',
        extra: [
          <Button key="check" icon={<CheckCircleOutlined />} loading={checking} onClick={() => void checkNow()}>立即检查</Button>,
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load}>刷新</Button>
        ]
      }}
      subTitle="周期巡检远程服务器在线状态、SSL 证书到期与 CPU / 内存 / 磁盘资源，按冷却策略派发通知"
    >
      <AppError error={error} onRetry={load} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Card title="巡检规则" size="small" style={{ marginBottom: 16 }}>
            <Form form={form} layout="vertical" requiredMark={false} onFinish={saveRules}>
              <Row gutter={12}>
                <Col xs={24} md={12}>
                  <Form.Item name="monitorEnabled" label="启用后台巡检" valuePropName="checked">
                    <Switch checkedChildren="开启" unCheckedChildren="关闭" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="monitorServerDown" label="服务器宕机告警" valuePropName="checked">
                    <Switch checkedChildren="开启" unCheckedChildren="关闭" />
                  </Form.Item>
                </Col>
                <Col xs={12} md={8}>
                  <Form.Item name="monitorIntervalSeconds" label="巡检间隔（秒）" extra="30 ~ 86400">
                    <InputNumber min={30} max={86400} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={8}>
                  <Form.Item name="monitorSslExpiryDays" label="SSL 提前告警（天）" extra="≤ 7 天升级为 critical">
                    <InputNumber min={1} max={3650} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={8}>
                  <Form.Item name="monitorCooldownSeconds" label="重复通知冷却（秒）" extra="0 表示不冷却">
                    <InputNumber min={0} max={86400} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={8} md={8}>
                  <Form.Item name="monitorCpuPercent" label="CPU 阈值（%）">
                    <InputNumber min={1} max={100} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={8} md={8}>
                  <Form.Item name="monitorMemPercent" label="内存阈值（%）">
                    <InputNumber min={1} max={100} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={8} md={8}>
                  <Form.Item name="monitorDiskPercent" label="磁盘阈值（%）">
                    <InputNumber min={1} max={100} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
              <Space>
                <Button type="primary" htmlType="submit" loading={saving}>保存规则</Button>
                <Link to="/system/notify">前往通知配置</Link>
              </Space>
            </Form>
          </Card>

          <Card title={<><SafetyCertificateOutlined /> 当前告警（{status?.firing ?? 0}）</>} size="small" style={{ marginBottom: 16 }}>
            <Table
              size="small"
              rowKey="key"
              columns={alertColumns}
              dataSource={status?.alerts ?? []}
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
              locale={{ emptyText: '暂无告警' }}
              scroll={{ x: 1000 }}
            />
          </Card>

          <Card title="告警历史" size="small">
            <Table
              size="small"
              rowKey="id"
              columns={historyColumns}
              dataSource={status?.history ?? []}
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
              locale={{ emptyText: '暂无历史记录' }}
              scroll={{ x: 800 }}
            />
          </Card>
        </Col>

        <Col xs={24} xl={8}>
          <Card title="巡检概览" size="small" style={{ marginBottom: 16 }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="后台巡检">{status?.enabled ? '运行中' : '已关闭'}</Descriptions.Item>
              <Descriptions.Item label="触发中告警">{status?.firing ?? 0}</Descriptions.Item>
              <Descriptions.Item label="最近检查服务器">{summary ? summary.serversChecked : '—'}</Descriptions.Item>
              <Descriptions.Item label="在线服务器">{summary ? summary.serversOnline : '—'}</Descriptions.Item>
              <Descriptions.Item label="已检查证书">{summary ? summary.certsChecked : '—'}</Descriptions.Item>
              <Descriptions.Item label="资源检查项">{summary ? summary.resourceChecks : '—'}</Descriptions.Item>
              <Descriptions.Item label="本次新增 / 恢复">
                {summary ? `${summary.alertsStarted} / ${summary.alertsResolved}` : '—'}
              </Descriptions.Item>
            </Descriptions>
          </Card>
          <Alert
            type="info"
            showIcon
            message="告警与通知策略"
            description={
              <Typography.Paragraph style={{ marginBottom: 0 }}>
                远程服务器通过 SSH 探测在线状态与 CPU / 内存 / 磁盘使用率；SSL 证书按到期剩余天数分级告警。
                同一告警在冷却期内只通知一次，恢复时写入历史并派发恢复消息。通知渠道可在「通知配置」中开启。
              </Typography.Paragraph>
            }
          />
        </Col>
      </Row>
    </PageContainer>
  );
}
