import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, Descriptions, Form, Input, InputNumber, Row, Select, Switch, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import type { AppSettings } from '../../types';
import { api } from '../../services/api';

function formValues(settings: AppSettings) {
  return {
    port: settings.server.port,
    catalogBaseUrl: settings.catalog.baseUrl,
    cacheTtlSeconds: settings.catalog.cacheTtlSeconds,
    sessionTtlHours: settings.security.sessionTtlHours,
    allowRemoteWithoutTls: settings.security.allowRemoteWithoutTls,
    notifyWebhookUrl: settings.notify?.webhookUrl ?? '',
    notifyWebhookKind: settings.notify?.webhookKind || 'raw',
    scriptsBaseUrl: settings.scripts?.baseUrl ?? '',
    scriptsRef: settings.scripts?.ref ?? ''
  };
}

export function SystemRuntimePage() {
  const { message } = App.useApp();
  const [settings, setSettings] = useState<AppSettings>();
  const [form] = Form.useForm();

  useEffect(() => {
    api.settings().then((value) => {
      setSettings(value);
      form.setFieldsValue(formValues(value));
    }).catch(() => undefined);
  }, [form]);

  return (
    <PageContainer
      header={{ title: '运行配置' }}
      subTitle={settings ? `缓存 ${settings.catalog.cacheTtlSeconds}s · 会话 ${settings.security.sessionTtlHours}h` : undefined}
      content="执行体运行参数：端口、中台、通知与脚本仓库"
    >
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={16}>
          <Card
            title="运行配置"
            extra={<Tag color="blue">保存到执行体</Tag>}
          >
            <Form
              form={form}
              layout="vertical"
              requiredMark={false}
              onFinish={async (values) => {
                try {
                  const result = await api.updateSettings(values);
                  message.success(result.restartRequired ? '已保存，修改端口需重启服务' : '已保存');
                } catch (caught) {
                  message.error(caught instanceof Error ? caught.message : String(caught));
                }
              }}
            >
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item name="port" label="监听端口" extra="修改后需重启执行体">
                    <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="catalogBaseUrl" label="中台地址">
                    <Input placeholder="https://catalog.example.com" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="cacheTtlSeconds" label="解析缓存（秒）">
                    <InputNumber min={0} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="sessionTtlHours" label="会话时长（小时）">
                    <InputNumber min={1} max={720} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="notifyWebhookKind" label="通知格式" extra="作业成功/失败时推送；raw 为通用 JSON">
                    <Select
                      options={[
                        { value: 'raw', label: 'raw JSON（通用）' },
                        { value: 'feishu', label: '飞书' },
                        { value: 'dingtalk', label: '钉钉' },
                        { value: 'wecom', label: '企业微信' }
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="notifyWebhookUrl" label="Webhook 地址" extra="留空关闭通知">
                    <Input placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/…" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="scriptsBaseUrl"
                    label="脚本仓库地址"
                    extra="安装/部署脚本下载源；对应 bootstrap 的 KSHOP_SCRIPT_MIRROR，可指向镜像站点"
                  >
                    <Input placeholder="https://raw.githubusercontent.com/guwan/knoshop" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="scriptsRef" label="脚本 ref" extra="固定 ref + sha256 校验，防篡改；留空沿用内置默认">
                    <Input placeholder="v0.4.2" />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item
                name="allowRemoteWithoutTls"
                label="允许远程明文登录"
                valuePropName="checked"
                extra="默认拒绝非 HTTPS/非回环的远程登录；配置 server.tlsCert/tlsKey 或前置 HTTPS 反代即可放开。仅限内网明文场景。"
              >
                <Switch />
              </Form.Item>
              <Button type="primary" htmlType="submit">保存配置</Button>
              <Button style={{ marginLeft: 12 }} onClick={() => settings && form.setFieldsValue(formValues(settings))}>
                恢复已保存值
              </Button>
            </Form>
          </Card>
        </Col>

        <Col xs={24} xl={8}>
          <Card title="当前生效配置">
            {settings ? (
              <Descriptions column={1} size="small" items={[
                { key: 'endpoint', label: '监听地址', children: `${settings.server.host}:${settings.server.port}` },
                { key: 'catalog', label: '中台地址', children: settings.catalog.baseUrl },
                { key: 'cache', label: '缓存 TTL', children: `${settings.catalog.cacheTtlSeconds}s` },
                { key: 'fallback', label: '离线回退', children: <Tag color={settings.catalog.offlineFallback ? 'success' : 'default'}>{settings.catalog.offlineFallback ? '开启' : '关闭'}</Tag> },
                { key: 'script', label: '脚本 ref', children: settings.scripts?.ref ?? '-' },
                { key: 'scriptUrl', label: '脚本仓库', children: <Typography.Text code style={{ fontSize: 12 }}>{settings.scripts?.baseUrl || '-'}</Typography.Text> },
                { key: 'sha', label: 'sha256 校验', children: <Tag color={settings.scripts.verifySha256 ? 'success' : 'error'}>{settings.scripts.verifySha256 ? '开启' : '关闭'}</Tag> },
                { key: 'rate', label: '登录限流', children: settings.security.loginRateLimit },
                { key: 'notify', label: '作业通知', children: settings.notify?.webhookUrl
                  ? <Tag color="blue">{settings.notify.webhookKind === 'raw' ? 'raw JSON' : settings.notify.webhookKind}</Tag>
                  : <Tag>关闭</Tag> }
              ]} />
            ) : (
              <Typography.Text type="secondary">配置加载中…</Typography.Text>
            )}
          </Card>
          <Card title="安全提示" style={{ marginTop: 16 }}>
            <Alert
              type={settings?.security.allowRemoteWithoutTls ? 'warning' : 'success'}
              showIcon
              title={settings?.security.allowRemoteWithoutTls
                ? '当前允许远程明文登录，凭据与数据可能被窃听或篡改；建议配置 TLS。'
                : '远程明文登录已被拒绝（TLS/回环/反代透传除外）；请见 doc/安全边界.md。'}
              description="修改监听端口需要重启执行体后生效。"
            />
          </Card>
        </Col>
      </Row>
    </PageContainer>
  );
}
