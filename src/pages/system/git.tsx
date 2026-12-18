import { useCallback, useEffect, useState } from 'react';
import { App, Alert, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { GitCredentialView, SaveGitCredentialRequest } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';

const providerOptions = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitee', label: 'Gitee' },
  { value: 'gitlab', label: 'GitLab' }
];

export function SystemGitPage() {
  const { message } = App.useApp();
  const [rows, setRows] = useState<GitCredentialView[]>([]);
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GitCredentialView>();
  const [form] = Form.useForm<SaveGitCredentialRequest>();

  const load = useCallback(() => {
    setLoading(true);
    setError(undefined);
    api.gitCredentials()
      .then(setRows)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const edit = (row?: GitCredentialView) => {
    setEditing(row);
    form.resetFields();
    form.setFieldsValue(row ? {
      host: row.host,
      provider: row.provider,
      username: row.username,
      token: ''
    } : { host: '', provider: 'github', username: '', token: '' });
    setOpen(true);
  };

  const submit = async () => {
    try {
      const values = await form.validateFields();
      await api.saveGitCredential(values);
      message.success('Git 凭据已保存（token 加密存储）');
      setOpen(false);
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const remove = async (row: GitCredentialView) => {
    try {
      await api.deleteGitCredential(row.host);
      message.success('已删除');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const columns: ColumnsType<GitCredentialView> = [
    { title: '平台', dataIndex: 'provider', width: 120, render: (v: string) => <Tag color="blue">{v.toUpperCase()}</Tag> },
    { title: 'Host', dataIndex: 'host', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
    { title: '用户名', dataIndex: 'username' },
    {
      title: 'Token', dataIndex: 'hasToken', width: 120,
      render: (v: boolean) => v ? <Tag color="success">已配置</Tag> : <Tag>未配置</Tag>
    },
    { title: '更新时间', dataIndex: 'updatedAt', render: (v: string) => v ? new Date(v).toLocaleString() : '—' },
    {
      title: '操作', key: 'actions', width: 160,
      render: (_: unknown, row) => (
        <Space size={4}>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => edit(row)}>编辑</Button>
          <Popconfirm title={`删除 ${row.host} 的凭据？`} onConfirm={() => remove(row)}>
            <Button type="link" size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  return (
    <PageContainer
      header={{
        title: 'Git 配置',
        extra: [
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>,
          <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => edit()}>添加凭据</Button>
        ]
      }}
      subTitle="为 Gitee / GitHub 等平台配置访问令牌，用于私有仓库拉取与仓库信息探测"
      content="Token 使用主密钥加密存储，不会回显 plaintext；部署拉取时仅通过环境变量临时注入。"
    >
      <AppError error={error} onRetry={load} />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="令牌权限建议"
        description="Gitee 需要 repo 权限，GitHub 私有库需 repo scope（fine-grained token 需 Contents: read）。令牌仅保存在执行体本机，请妥善保管。"
      />
      <Card>
        <Table<GitCredentialView>
          rowKey="host"
          loading={loading}
          dataSource={rows}
          columns={columns}
          pagination={false}
          locale={{ emptyText: '尚未配置 Git 凭据' }}
        />
      </Card>

      <Modal
        title={editing ? `编辑凭据：${editing.host}` : '添加 Git 凭据'}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={submit}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="provider" label="平台" rules={[{ required: true }]}>
            <Select options={providerOptions} />
          </Form.Item>
          <Form.Item
            name="host"
            label="Host"
            rules={[{ required: true, message: '请输入 host' }]}
            extra="例如 gitee.com、github.com，需与仓库地址中的 host 一致"
          >
            <Input placeholder="gitee.com" disabled={Boolean(editing)} />
          </Form.Item>
          <Form.Item name="username" label="用户名" extra="可选，仅用于标识">
            <Input placeholder="wu6789" />
          </Form.Item>
          <Form.Item
            name="token"
            label="访问令牌"
            rules={[{ required: !editing, message: '请输入访问令牌' }]}
            extra={editing ? '留空表示保留原令牌' : '私人访问令牌 / OAuth Token'}
          >
            <Input.Password placeholder={editing ? '留空保留原令牌' : '输入 token'} autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </PageContainer>
  );
}
