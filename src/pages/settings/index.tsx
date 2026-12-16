import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, Descriptions, Form, Input, InputNumber, Popconfirm, Row, Select, Switch, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import type { AppSettings } from '../../types';
import { api } from '../../services/api';
import { passwordIssues } from '../../utils/password';

type SettingsTab = 'runtime' | 'security';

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
    scriptsRef: settings.scripts?.ref ?? '',
    gradleMirror: settings.mirrors?.gradle ?? 'official',
    javaRepoMirror: settings.mirrors?.javaRepo ?? 'official',
    npmRegistryMirror: settings.mirrors?.npmRegistry ?? 'official'
  };
}

export function SettingsPage() {
  const { message } = App.useApp();
  const [settings, setSettings] = useState<AppSettings>();
  const [tab, setTab] = useState<SettingsTab>('runtime');
  const [form] = Form.useForm();

  useEffect(() => {
    api.settings().then((value) => {
      setSettings(value);
      form.setFieldsValue(formValues(value));
    }).catch(() => undefined);
  }, [form]);

  return (
    <PageContainer
      header={{ title: '设置' }}
      subTitle={settings ? `缓存 ${settings.catalog.cacheTtlSeconds}s · 会话 ${settings.security.sessionTtlHours}h` : undefined}
      content="运行配置与账号安全"
      tabList={[
        { key: 'runtime', tab: '运行配置' },
        { key: 'security', tab: '账号安全' }
      ]}
      tabActiveKey={tab}
      onTabChange={(key) => setTab(key as SettingsTab)}
    >
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={16}>
          {tab === 'runtime' ? (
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
                  <Col xs={24} md={8}>
                    <Form.Item name="gradleMirror" label="Gradle 发行版镜像" extra="新部署应用的默认值">
                      <Select
                        options={[
                          { value: 'official', label: 'Gradle 官网' },
                          { value: 'tencent', label: '腾讯云镜像' },
                          { value: 'aliyun', label: '阿里云镜像' }
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="javaRepoMirror" label="Java 依赖仓库镜像" extra="新部署应用的默认值">
                      <Select
                        options={[
                          { value: 'official', label: 'Maven Central' },
                          { value: 'tencent', label: '腾讯云镜像' },
                          { value: 'aliyun', label: '阿里云镜像' }
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="npmRegistryMirror" label="npm registry 镜像" extra="新部署应用的默认值">
                      <Select
                        options={[
                          { value: 'official', label: 'npm 官方源' },
                          { value: 'npmmirror', label: 'npmmirror（淘宝）' },
                          { value: 'tencent', label: '腾讯云镜像' }
                        ]}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item name="allowRemoteWithoutTls" label="允许无 TLS 的远程安装" valuePropName="checked">
                  <Switch />
                </Form.Item>
                <Button type="primary" htmlType="submit">保存配置</Button>
                <Button style={{ marginLeft: 12 }} onClick={() => settings && form.setFieldsValue(formValues(settings))}>
                  恢复已保存值
                </Button>
                <Popconfirm
                  title="一键切换镜像"
                  description="把当前表单中的三个镜像值批量应用到全部部署应用，未修改的值也会按当前选中项覆盖。"
                  onConfirm={async () => {
                    const values = form.getFieldsValue();
                    const payload: Record<string, string> = {};
                    if (values.gradleMirror) payload.gradleMirror = values.gradleMirror;
                    if (values.javaRepoMirror) payload.javaRepoMirror = values.javaRepoMirror;
                    if (values.npmRegistryMirror) payload.npmRegistryMirror = values.npmRegistryMirror;
                    try {
                      const result = await api.applyAllMirrors(payload);
                      message.success(`已切换 ${result.updated} 个部署应用的镜像源`);
                      await api.updateSettings(payload);
                    } catch (caught) {
                      message.error(caught instanceof Error ? caught.message : String(caught));
                    }
                  }}
                >
                  <Button style={{ marginLeft: 12 }}>一键应用到全部部署应用</Button>
                </Popconfirm>
              </Form>
            </Card>
          ) : (
            <Card title="修改密码" extra={<Tag color="orange">立即生效</Tag>}>
              <Alert
                type="info"
                showIcon
                title="密码至少 8 位，需包含大写、小写、数字、符号中的至少三类。"
                style={{ marginBottom: 20 }}
              />
              <Form
                layout="vertical"
                requiredMark={false}
                onFinish={async (values) => {
                  try {
                    await api.changePassword(values.currentPassword, values.newPassword);
                    message.success('密码已修改，所有会话已失效，请重新登录');
                    window.location.href = '/login';
                  } catch (caught) {
                    message.error(caught instanceof Error ? caught.message : String(caught));
                  }
                }}
              >
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="currentPassword" label="当前密码" rules={[{ required: true }]}>
                      <Input.Password autoComplete="current-password" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="newPassword" label="新密码" rules={[
                      { required: true, message: '请输入新密码' },
                      { validator: (_rule, value) => passwordIssues(value ?? '').length === 0
                        ? Promise.resolve()
                        : Promise.reject(new Error(`密码不满足要求：${passwordIssues(value ?? '').join('；')}`)) }
                    ]}>
                      <Input.Password autoComplete="new-password" />
                    </Form.Item>
                  </Col>
                </Row>
                <Button danger htmlType="submit">修改密码</Button>
              </Form>
            </Card>
          )}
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
                  : <Tag>关闭</Tag> },
                { key: 'mirrors', label: '镜像默认值', children: settings.mirrors
                  ? <Tag color="blue">Gradle {settings.mirrors.gradle} / 依赖 {settings.mirrors.javaRepo} / npm {settings.mirrors.npmRegistry}</Tag>
                  : <Tag>official（默认）</Tag> }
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
                ? '当前允许无 TLS 的远程安装，传输内容可能被窃听。'
                : '远程安装要求 TLS，连接凭据不会明文传输。'}
              description="修改密码会使所有会话失效；修改监听端口需要重启执行体后生效。"
            />
          </Card>
        </Col>
      </Row>
    </PageContainer>
  );
}
