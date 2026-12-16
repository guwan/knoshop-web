import { useEffect, useState } from 'react';
import { App, Button, Card, Col, Descriptions, Form, Popconfirm, Row, Select, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import type { AppSettings } from '../../types';
import { api } from '../../services/api';

function formValues(settings: AppSettings) {
  return {
    gradleMirror: settings.mirrors?.gradle ?? 'official',
    javaRepoMirror: settings.mirrors?.javaRepo ?? 'official',
    npmRegistryMirror: settings.mirrors?.npmRegistry ?? 'official'
  };
}

export function SystemMirrorsPage() {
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
      header={{ title: '镜像源' }}
      content="部署构建与依赖下载的镜像默认值，可一键切换全部部署应用"
    >
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={16}>
          <Card
            title="镜像源默认值"
            extra={<Tag color="blue">保存到执行体</Tag>}
          >
            <Form
              form={form}
              layout="vertical"
              requiredMark={false}
              onFinish={async (values) => {
                try {
                  await api.updateSettings(values);
                  message.success('已保存，新部署应用将默认使用以上镜像');
                } catch (caught) {
                  message.error(caught instanceof Error ? caught.message : String(caught));
                }
              }}
            >
              <Row gutter={16}>
                <Col xs={24} md={8}>
                  <Form.Item name="gradleMirror" label="Gradle 发行版镜像" extra="Gradle 下载加速">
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
                  <Form.Item name="javaRepoMirror" label="Java 依赖仓库镜像" extra="Maven 依赖下载加速">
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
                  <Form.Item name="npmRegistryMirror" label="npm registry 镜像" extra="包管理器与项目依赖安装共用">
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
              <Button type="primary" htmlType="submit">保存默认值</Button>
              <Popconfirm
                title="一键切换镜像"
                description="把以上三个镜像值批量应用到全部部署应用，并保存为全局默认值。"
                onConfirm={async () => {
                  const values = form.getFieldsValue();
                  const payload: Record<string, string> = {};
                  if (values.gradleMirror) payload.gradleMirror = values.gradleMirror;
                  if (values.javaRepoMirror) payload.javaRepoMirror = values.javaRepoMirror;
                  if (values.npmRegistryMirror) payload.npmRegistryMirror = values.npmRegistryMirror;
                  try {
                    const result = await api.applyAllMirrors(payload);
                    message.success(`已切换 ${result.updated} 个部署应用的镜像源，并保存为全局默认值`);
                  } catch (caught) {
                    message.error(caught instanceof Error ? caught.message : String(caught));
                  }
                }}
              >
                <Button style={{ marginLeft: 12 }}>一键应用到全部部署应用</Button>
              </Popconfirm>
            </Form>
          </Card>
        </Col>

        <Col xs={24} xl={8}>
          <Card title="当前生效配置">
            {settings ? (
              <Descriptions column={1} size="small" items={[
                { key: 'gradle', label: 'Gradle 镜像', children: <Tag color="blue">{settings.mirrors?.gradle ?? 'official'}</Tag> },
                { key: 'javaRepo', label: '依赖仓库镜像', children: <Tag color="blue">{settings.mirrors?.javaRepo ?? 'official'}</Tag> },
                { key: 'npm', label: 'npm registry', children: <Tag color="blue">{settings.mirrors?.npmRegistry ?? 'official'}</Tag> }
              ]} />
            ) : (
              <Typography.Text type="secondary">配置加载中…</Typography.Text>
            )}
          </Card>
          <Card title="说明" style={{ marginTop: 16 }}>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
              以上为全局默认值：创建部署应用时未显式选择镜像则回退到这里；「一键应用」会覆盖所有已存在的部署应用。单个应用的镜像可在「应用部署」页的编辑弹窗中单独调整。
            </Typography.Paragraph>
          </Card>
        </Col>
      </Row>
    </PageContainer>
  );
}
