import { useCallback, useEffect, useState } from 'react';
import { App, Alert, Button, Card, Col, Descriptions, Form, Input, InputNumber, Row, Select, Space, Switch, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { MailOutlined, MessageOutlined, MobileOutlined, NotificationOutlined } from '@ant-design/icons';
import type { AppSettings, NotifyWebhookKind } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';

const WEBHOOK_KINDS: Array<{ value: NotifyWebhookKind; label: string }> = [
  { value: 'raw', label: '通用 JSON（n8n / 自建 API / PagerDuty Webhook）' },
  { value: 'wecom', label: '企业微信群机器人' },
  { value: 'dingtalk', label: '钉钉群机器人（Webhook 格式）' },
  { value: 'feishu', label: '飞书群机器人' },
  { value: 'slack', label: 'Slack Incoming Webhook' },
  { value: 'discord', label: 'Discord Webhook' },
  { value: 'telegram', label: 'Telegram Bot（Bot API Webhook）' },
  { value: 'ntfy', label: 'ntfy（自建或 ntfy.sh）' },
  { value: 'pushover', label: 'Pushover' }
];

type NotifyFormValues = Record<string, unknown>;

function formValues(settings: AppSettings): NotifyFormValues {
  const notify = settings.notify;
  return {
    notifyWebhookUrl: notify.webhookUrl,
    notifyWebhookKind: notify.webhookKind,
    notifyJobEvents: notify.jobEvents,
    notifyAlertEvents: notify.alertEvents,
    notifyEmailSmtpHost: notify.email.smtpHost,
    notifyEmailSmtpPort: notify.email.smtpPort,
    notifyEmailSmtpUser: notify.email.smtpUser,
    notifyEmailSmtpSecurity: notify.email.smtpSecurity || 'starttls',
    notifyEmailFrom: notify.email.from,
    notifyEmailTo: notify.email.to,
    notifyDingtalkWebhookUrl: notify.dingtalk.webhookUrl,
    notifySmsProvider: notify.sms.provider || 'webhook',
    notifySmsWebhookUrl: notify.sms.webhookUrl,
    notifySmsAccountSid: notify.sms.accountSid,
    notifySmsFrom: notify.sms.from,
    notifySmsTo: notify.sms.to
  };
}

export function NotifyConfigPage() {
  const { message } = App.useApp();
  const [form] = Form.useForm<NotifyFormValues>();
  const [settings, setSettings] = useState<AppSettings>();
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<string>();

  const load = useCallback(() => {
    setError(undefined);
    api.settings()
      .then((value) => {
        setSettings(value);
        form.setFieldsValue(formValues(value));
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught : new Error(String(caught))));
  }, [form]);

  useEffect(() => { load(); }, [load]);

  const save = async (values: NotifyFormValues) => {
    setBusy(true);
    try {
      const result = await api.updateSettings(values);
      message.success(result.restartRequired ? '已保存，重启后生效' : '通知配置已保存');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const test = async (channel: string) => {
    setTesting(channel);
    try {
      await api.testNotify(channel);
      message.success(`${channel} 测试通知已发送`);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setTesting(undefined);
    }
  };

  const notify = settings?.notify;
  const channelTag = (configured: boolean) => (
    <Tag color={configured ? 'success' : 'default'}>{configured ? '已配置' : '未配置'}</Tag>
  );

  return (
    <PageContainer
      header={{ title: '通知配置', extra: [<Button key="refresh" onClick={load}>刷新</Button>] }}
      subTitle="告警与作业事件可同时推送到邮件、钉钉、短信和通用 Webhook；密钥只写不回显"
    >
      <AppError error={error} onRetry={load} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Form form={form} layout="vertical" requiredMark={false} onFinish={save} initialValues={formValues(settings ?? ({
            notify: {
              webhookUrl: '', webhookKind: 'raw', jobEvents: true, alertEvents: true,
              email: { smtpHost: '', smtpPort: 587, smtpUser: '', smtpPasswordConfigured: false, smtpSecurity: 'starttls', from: '', to: '' },
              dingtalk: { webhookUrl: '', secretConfigured: false },
              sms: { provider: 'webhook', webhookUrl: '', accountSid: '', authTokenConfigured: false, apiKeyConfigured: false, from: '', to: '' }
            },
            monitor: { enabled: true, intervalSeconds: 300, serverDown: true, sslExpiryDays: 30, cpuPercent: 85, memPercent: 90, diskPercent: 90, cooldownSeconds: 3600 }
          } as AppSettings))}>
            <Card title={<><NotificationOutlined /> 事件与通用 Webhook</>} size="small" style={{ marginBottom: 16 }}>
              <Row gutter={12}>
                <Col xs={24} md={16}>
                  <Form.Item name="notifyWebhookUrl" label="Webhook URL" extra="支持 n8n / 自建 API / Slack / Telegram / PagerDuty 等接收端">
                    <Input placeholder="https://hooks.example.com/alerts" allowClear />
                  </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item name="notifyWebhookKind" label="消息格式">
                    <Select options={WEBHOOK_KINDS} />
                  </Form.Item>
                </Col>
              </Row>
              <Space size={24} wrap>
                <Form.Item name="notifyJobEvents" label="作业终态通知" valuePropName="checked"><Switch /></Form.Item>
                <Form.Item name="notifyAlertEvents" label="监控告警通知" valuePropName="checked"><Switch /></Form.Item>
                <Button loading={testing === 'webhook'} onClick={() => void test('webhook')}>测试 Webhook</Button>
              </Space>
            </Card>

            <Card title={<><MailOutlined /> 邮件（SMTP）</>} size="small" style={{ marginBottom: 16 }}>
              <Row gutter={12}>
                <Col xs={24} md={14}><Form.Item name="notifyEmailSmtpHost" label="SMTP 主机"><Input placeholder="smtp.example.com" /></Form.Item></Col>
                <Col xs={12} md={5}><Form.Item name="notifyEmailSmtpPort" label="端口"><InputNumber min={1} max={65535} style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={12} md={5}>
                  <Form.Item name="notifyEmailSmtpSecurity" label="加密">
                    <Select options={[
                      { value: 'starttls', label: 'STARTTLS' }, { value: 'tls', label: 'implicit TLS' }, { value: 'none', label: '明文' }
                    ]} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}><Form.Item name="notifyEmailSmtpUser" label="用户名"><Input autoComplete="off" /></Form.Item></Col>
                <Col xs={24} md={12}>
                  <Form.Item name="notifyEmailSmtpPassword" label="密码 / 应用专用口令" extra={notify?.email.smtpPasswordConfigured ? '已配置，留空表示保留原值' : '首次配置必填'}>
                    <Input.Password autoComplete="new-password" placeholder={notify?.email.smtpPasswordConfigured ? '已配置，留空保留' : '输入 SMTP 密码'} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}><Form.Item name="notifyEmailFrom" label="发件人"><Input placeholder="knoshop@example.com" /></Form.Item></Col>
                <Col xs={24} md={12}><Form.Item name="notifyEmailTo" label="收件人" extra="多个地址用逗号分隔"><Input placeholder="ops@example.com" /></Form.Item></Col>
              </Row>
              <Space>
                <Button loading={testing === 'email'} onClick={() => void test('email')}>测试邮件</Button>
                <Form.Item name="notifyEmailSmtpPasswordClear" label="清除已保存密码" valuePropName="checked" noStyle><Switch /></Form.Item>
                <Typography.Text type="secondary">清除密码</Typography.Text>
              </Space>
            </Card>

            <Card title={<><MessageOutlined /> 钉钉机器人</>} size="small" style={{ marginBottom: 16 }}>
              <Form.Item name="notifyDingtalkWebhookUrl" label="机器人 Webhook URL">
                <Input placeholder="https://oapi.dingtalk.com/robot/send?access_token=..." />
              </Form.Item>
              <Form.Item name="notifyDingtalkSecret" label="加签密钥" extra={notify?.dingtalk.secretConfigured ? '已配置，留空表示保留原值' : '可选；配置后自动按 timestamp + sign 加签'}>
                <Input.Password autoComplete="new-password" placeholder={notify?.dingtalk.secretConfigured ? '已配置，留空保留' : 'SEC...'} />
              </Form.Item>
              <Space>
                <Button loading={testing === 'dingtalk'} onClick={() => void test('dingtalk')}>测试钉钉</Button>
                <Form.Item name="notifyDingtalkSecretClear" label="清除密钥" valuePropName="checked" noStyle><Switch /></Form.Item>
                <Typography.Text type="secondary">清除密钥</Typography.Text>
              </Space>
            </Card>

            <Card title={<><MobileOutlined /> 短信</>} size="small" style={{ marginBottom: 16 }}>
              <Row gutter={12}>
                <Col xs={24} md={8}>
                  <Form.Item name="notifySmsProvider" label="提供方">
                    <Select options={[
                      { value: 'webhook', label: '自定义短信网关（JSON Webhook）' },
                      { value: 'twilio', label: 'Twilio（国外常用）' }
                    ]} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={16}>
                  <Form.Item shouldUpdate={(prev, next) => prev.notifySmsProvider !== next.notifySmsProvider}>
                    {() => form.getFieldValue('notifySmsProvider') === 'twilio' ? (
                      <Form.Item name="notifySmsAccountSid" label="Twilio Account SID" extra="Auth Token 在下方填写">
                        <Input placeholder="AC..." autoComplete="off" />
                      </Form.Item>
                    ) : (
                      <Form.Item name="notifySmsWebhookUrl" label="短信网关 Webhook URL">
                        <Input placeholder="https://sms-gateway.example.com/send" />
                      </Form.Item>
                    )}
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item shouldUpdate={(prev, next) => prev.notifySmsProvider !== next.notifySmsProvider}>
                    {() => form.getFieldValue('notifySmsProvider') === 'twilio' ? (
                      <Form.Item name="notifySmsAuthToken" label="Twilio Auth Token" extra={notify?.sms.authTokenConfigured ? '已配置，留空表示保留原值' : '密钥只写不回显'}>
                        <Input.Password autoComplete="new-password" placeholder="留空保留原值" />
                      </Form.Item>
                    ) : (
                      <Form.Item name="notifySmsApiKey" label="网关 API Key（可选）" extra={notify?.sms.apiKeyConfigured ? '已配置，留空表示保留原值' : '以 Bearer Token 发送，密钥只写不回显'}>
                        <Input.Password autoComplete="new-password" placeholder="留空保留原值" />
                      </Form.Item>
                    )}
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}><Form.Item name="notifySmsFrom" label="发送方号码 / 签名"><Input placeholder="+15550000000" /></Form.Item></Col>
                <Col xs={24} md={12}><Form.Item name="notifySmsTo" label="接收方号码"><Input placeholder="+86..." /></Form.Item></Col>
              </Row>
              <Space>
                <Button loading={testing === 'sms'} onClick={() => void test('sms')}>测试短信</Button>
                <Form.Item name="notifySmsSecretsClear" label="清除密钥" valuePropName="checked" noStyle><Switch /></Form.Item>
                <Typography.Text type="secondary">清除密钥</Typography.Text>
              </Space>
            </Card>

            <Button type="primary" htmlType="submit" loading={busy}>保存通知配置</Button>
          </Form>
        </Col>

        <Col xs={24} xl={8}>
          <Card title="当前生效配置" size="small" style={{ marginBottom: 16 }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="通用 Webhook">{channelTag(Boolean(notify?.webhookUrl))}</Descriptions.Item>
              <Descriptions.Item label="格式">{notify?.webhookKind ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="邮件 SMTP">{channelTag(Boolean(notify?.email.smtpHost && notify?.email.to))}</Descriptions.Item>
              <Descriptions.Item label="钉钉机器人">{channelTag(Boolean(notify?.dingtalk.webhookUrl))}</Descriptions.Item>
              <Descriptions.Item label="短信">{channelTag(Boolean(notify?.sms.to))}</Descriptions.Item>
              <Descriptions.Item label="作业通知">{notify?.jobEvents ? '开启' : '关闭'}</Descriptions.Item>
              <Descriptions.Item label="告警通知">{notify?.alertEvents ? '开启' : '关闭'}</Descriptions.Item>
            </Descriptions>
          </Card>
          <Alert
            type="info"
            showIcon
            message="密钥安全"
            description="SMTP 密码、钉钉加签密钥与短信 Token 写入后不再回显；修改时留空即保留原值，勾选清除才会删除。"
            style={{ marginBottom: 16 }}
          />
          <Card title="国外常用组合" size="small">
            <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
              小型部署通常用「SMTP 邮件 + Slack / Discord / Telegram Webhook + Pushover / ntfy 手机推送」；需要电话唤醒时用 PagerDuty、Better Stack 或 Grafana Cloud IRM，通过通用 Webhook 接入。
            </Typography.Paragraph>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
              短信常用 Twilio / Amazon SNS / Vonage；Alertmanager、Uptime Kuma 等工具也都以 Webhook 作为通用出口。
            </Typography.Paragraph>
          </Card>
        </Col>
      </Row>
    </PageContainer>
  );
}
