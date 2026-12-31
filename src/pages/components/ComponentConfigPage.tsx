import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { App, Button, Descriptions, Space, Spin, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import type { ComponentConfigV2, ComponentConfigView, JobInfo, ManagedComponent, NginxSite, SslCertInfo } from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { NginxSiteEditor } from './NginxSiteEditor';
import { GenericConfigEditor } from './GenericConfigEditor';
import { ConfigHistoryPanel } from './ConfigHistoryPanel';
import { waitForJob } from './jobUtils';

// 组件配置独立页：nginx 专用编辑器 / 通用 v2 渲染器 / 配置历史与回滚。
// 抽屉（组件列表页）只负责状态与操作参数；本文档页承载全部配置编辑。
export function ComponentConfigPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { key = '' } = useParams();
  const serverId = currentServerId();
  const [components, setComponents] = useState<ManagedComponent[]>([]);
  const [error, setError] = useState<Error>();
  const [nginxConfig, setNginxConfig] = useState<ComponentConfigV2>();
  const [nginxPreview, setNginxPreview] = useState<string>();
  const [nginxCerts, setNginxCerts] = useState<SslCertInfo[]>([]);
  const [nginxBusy, setNginxBusy] = useState(false);
  const [genericView, setGenericView] = useState<ComponentConfigView>();
  const [genericDraft, setGenericDraft] = useState<Record<string, unknown>>({});
  const [genericPreview, setGenericPreview] = useState<string>();
  const [genericBusy, setGenericBusy] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [jobId, setJobId] = useState<string>();
  const jobIdRef = useRef<string>(undefined);
  jobIdRef.current = jobId;
  const probingRef = useRef(false);
  const lastProbedJobRef = useRef('');
  const [jobOpen, setJobOpen] = useState(false);
  const [versions, setVersions] = useState<string[]>([]);
  const [source, setSource] = useState<'catalog' | 'builtin'>();

  const component = components.find((item) => item.key === key);

  const load = useCallback(() => {
    setError(undefined);
    api.components(serverId)
      .then(setComponents)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught : new Error(String(caught))));
  }, [serverId]);

  useEffect(() => { load(); }, [load]);

  // 未探测时自动补一次探测（nginx 站点发现依赖探测结果），每个 server+key 只自动触发一次。
  const probedRef = useRef<string>(undefined);
  useEffect(() => {
    if (key !== 'nginx' || !component || component.state) return;
    const probeKey = `${serverId}:${key}`;
    if (probedRef.current === probeKey) return;
    probedRef.current = probeKey;
    api.componentAction('nginx', { action: 'probe' }, serverId)
      .then(trackJob)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [component, key, serverId]);

  const loadNginxConfig = useCallback(() => {
    api.componentConfigView('nginx', serverId)
      .then((view) => {
        setNginxConfig(view.config);
        setSource(view.source);
      })
      .catch(() => setNginxConfig(undefined));
    api.sslCerts(serverId)
      .then(setNginxCerts)
      .catch(() => setNginxCerts([]));
  }, [serverId]);

  // 用 schema 默认值补齐配置文档缺失的顶层字段。
  const loadGenericConfig = useCallback(() => {
    api.componentConfigView(key, serverId)
      .then((view) => {
        const draft: Record<string, unknown> = { ...view.config };
        for (const field of view.schema.fields) {
          if (draft[field.key] === undefined && field.default !== undefined) draft[field.key] = field.default;
        }
        setGenericView(view);
        setGenericDraft(draft);
        setSource(view.source);
      })
      .catch(() => {
        setGenericView(undefined);
        setGenericDraft({});
      });
  }, [key, serverId]);

  useEffect(() => {
    if (!key) return;
    setNginxConfig(undefined);
    setNginxPreview(undefined);
    setGenericView(undefined);
    setGenericDraft({});
    setGenericPreview(undefined);
    setSource(undefined);
    if (key === 'nginx') loadNginxConfig();
    else loadGenericConfig();
    if (key === 'node' || key === 'jdk') {
      api.componentVersions(key)
        .then(setVersions)
        .catch(() => setVersions([]));
    }
  }, [key, loadNginxConfig, loadGenericConfig]);

  // 保存/应用配置后静默探测一次，让「服务器上发现的站点配置」始终与磁盘一致。
  // 仅下发探测作业并等待完成，不弹作业抽屉；探测作业自身不再触发二次探测。
  const autoProbeNginx = useCallback(async () => {
    if (probingRef.current) return;
    probingRef.current = true;
    try {
      const job = await api.componentAction('nginx', { action: 'probe' }, serverId);
      await waitForJob(job.id);
      load();
    } catch {
      // 自动探测失败不阻断当前配置编辑
    } finally {
      probingRef.current = false;
    }
  }, [serverId, load]);

  const refreshAfterJob = () => {
    load();
    setHistoryKey((current) => current + 1);
    if (key === 'nginx') loadNginxConfig();
    else loadGenericConfig();
    const currentJobId = jobIdRef.current;
    if (key === 'nginx' && currentJobId && lastProbedJobRef.current !== currentJobId) {
      api.job(currentJobId)
        .then((job) => {
          if (job.status === 'succeeded' && job.params?.action !== 'probe') {
            lastProbedJobRef.current = currentJobId;
            autoProbeNginx();
          }
        })
        .catch(() => {});
    }
  };

  const trackJob = (job: JobInfo) => {
    setJobId(job.id);
    setJobOpen(true);
  };

  const probeComponent = () => {
    if (!key) return;
    api.componentAction(key, { action: 'probe' }, serverId)
      .then((job) => {
        trackJob(job);
        message.success('探测作业已下发');
      })
      .catch((caught: unknown) => {
        message.error(caught instanceof Error ? caught.message : String(caught));
      });
  };

  const saveNginx = async (config: ComponentConfigV2) => {
    setNginxBusy(true);
    try {
      await api.saveComponentConfigV2('nginx', config, serverId);
      setNginxConfig(config);
      message.success('nginx 配置已保存');
      await autoProbeNginx();
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setNginxBusy(false);
    }
  };

  const renderNginx = async (config: ComponentConfigV2) => {
    setNginxBusy(true);
    try {
      await api.saveComponentConfigV2('nginx', config, serverId);
      setNginxConfig(config);
      const job = await api.renderComponentConfig('nginx', serverId);
      trackJob(job);
      await waitForJob(job.id);
      const finished = await api.job(job.id);
      setNginxPreview(String(finished.result?.configText ?? ''));
      message.success('渲染预览已生成');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setNginxBusy(false);
    }
  };

  const configureNginx = async (config: ComponentConfigV2) => {
    setNginxBusy(true);
    try {
      await api.saveComponentConfigV2('nginx', config, serverId);
      setNginxConfig(config);
      trackJob(await api.componentAction('nginx', { action: 'configure' }, serverId));
      message.success('nginx 配置应用作业已下发');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setNginxBusy(false);
    }
  };

  const runNginxSiteAction = (action: 'enable-site' | 'disable-site' | 'delete-site', site: string) => {
    api.componentAction('nginx', { action, params: { site } }, serverId)
      .then(trackJob)
      .then(() => message.success('站点动作作业已下发'))
      .catch((caught: unknown) => {
        message.error(caught instanceof Error ? caught.message : String(caught));
      });
  };

  const importNginxSite = async (file: string): Promise<NginxSite | null> => {
    const job = await api.componentAction('nginx', { action: 'import-site', params: { file } }, serverId);
    trackJob(job);
    await waitForJob(job.id);
    const finished = await api.job(job.id);
    const sites = (finished.result?.sites ?? []) as NginxSite[];
    const site = sites[0] ?? null;
    if (site) message.success(`已解析站点 ${site.name}，保存配置并应用后接管原文件`);
    return site;
  };

  const buildGenericConfig = (): ComponentConfigV2 | undefined => {
    if (!genericView) return undefined;
    return { ...genericDraft, schemaVersion: genericView.schema.schemaVersion };
  };

  const saveGeneric = async () => {
    if (!key || !genericView) return;
    const config = buildGenericConfig();
    if (!config) return;
    setGenericBusy(true);
    try {
      await api.saveComponentConfigV2(key, config, serverId);
      message.success('配置已保存');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenericBusy(false);
    }
  };

  const renderGeneric = async () => {
    if (!key || !genericView) return;
    const config = buildGenericConfig();
    if (!config) return;
    setGenericBusy(true);
    try {
      await api.saveComponentConfigV2(key, config, serverId);
      const job = await api.renderComponentConfig(key, serverId);
      trackJob(job);
      await waitForJob(job.id);
      const finished = await api.job(job.id);
      setGenericPreview(String(finished.result?.configText ?? ''));
      message.success('渲染预览已生成');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenericBusy(false);
    }
  };

  const configureGeneric = async () => {
    if (!key || !genericView) return;
    const config = buildGenericConfig();
    if (!config) return;
    setGenericBusy(true);
    try {
      await api.saveComponentConfigV2(key, config, serverId);
      trackJob(await api.componentAction(key, { action: 'configure' }, serverId));
      message.success('配置应用作业已下发');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenericBusy(false);
    }
  };

  const stateTag = (item: ManagedComponent) => {
    const state = item.state;
    if (!state) return <Tag>未探测</Tag>;
    if (state.error) return <Tag color="error">{state.error}</Tag>;
    if (state.installed) {
      return <Tag color={state.running === false ? 'default' : 'success'}>
        {state.running === false ? '已安装·未运行' : '已安装'}
      </Tag>;
    }
    return <Tag>未安装</Tag>;
  };

  return (
    <PageContainer
      header={{
        title: component ? `${component.name} · 组件配置` : '组件配置',
        extra: [
          <Button
            key="back"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate(component ? `/components/${component.category}` : '/components/runtime')}
          >
            返回列表
          </Button>,
          component?.capabilities.includes('probe') ? (
            <Button key="probe" icon={<SearchOutlined />} onClick={probeComponent}>探测</Button>
          ) : null,
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load}>刷新</Button>
        ]
      }}
      subTitle={`标识 ${key || '—'} · 配置编辑走 v2 schema 渲染器与作业管道，历史版本可对比、可回滚`}
    >
      <AppError error={error} onRetry={load} />
      {!component && !error ? (
        <div style={{ display: 'grid', placeItems: 'center', minHeight: '40vh' }}><Spin /></div>
      ) : component ? (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Descriptions column={2} size="small" bordered>
            <Descriptions.Item label="当前状态">{stateTag(component)}</Descriptions.Item>
            <Descriptions.Item label="版本 / 路径">
              {component.state?.version || '—'} {component.state?.path ? `/ ${component.state.path}` : ''}
            </Descriptions.Item>
            <Descriptions.Item label="配置来源">
              {source === 'catalog'
                ? <Tag color="geekblue">中台目录（按 OS 下发）</Tag>
                : <Tag>内置默认{source === 'builtin' ? '（离线回退）' : ''}</Tag>}
            </Descriptions.Item>
            <Descriptions.Item label="说明">{component.description}</Descriptions.Item>
          </Descriptions>

          {key === 'nginx' ? (
            <NginxSiteEditor
              config={nginxConfig}
              certs={nginxCerts}
              currentText={component.state?.configText}
              preview={nginxPreview}
              busy={nginxBusy}
              discovered={component.state?.sites}
              onSave={saveNginx}
              onRender={renderNginx}
              onConfigure={configureNginx}
              onSiteAction={runNginxSiteAction}
              onImport={importNginxSite}
            />
          ) : genericView && genericView.schema.fields.length > 0 ? (
            <GenericConfigEditor
              schema={genericView.schema}
              value={genericDraft}
              onChange={setGenericDraft}
              busy={genericBusy}
              preview={genericPreview}
              currentText={genericView.state?.configText}
              versionOptions={versions}
              onSave={saveGeneric}
              onRender={renderGeneric}
              onConfigure={configureGeneric}
            />
          ) : (
            <Typography.Text type="secondary">该组件没有可配置参数。</Typography.Text>
          )}

          <ConfigHistoryPanel
            componentKey={key}
            serverId={serverId}
            currentConfig={key === 'nginx' ? nginxConfig : genericView?.config}
            reloadKey={historyKey}
            onJob={trackJob}
          />
        </Space>
      ) : null}

      <JobLogDrawer
        jobId={jobId}
        open={jobOpen}
        onClose={() => { setJobOpen(false); refreshAfterJob(); }}
        onChanged={refreshAfterJob}
      />
    </PageContainer>
  );
}
