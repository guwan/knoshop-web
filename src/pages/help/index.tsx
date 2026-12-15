import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Space, Tag, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';

interface HelpEntry {
  code: string;
  name: string;
  meaning: string;
  actions: string[];
}

const GROUPS: { title: string; entries: HelpEntry[] }[] = [
  {
    title: '会话与权限',
    entries: [
      {
        code: 'KSH-4010',
        name: '未登录或会话过期',
        meaning: '请求缺少有效会话，或会话已超过会话时长被服务端失效。',
        actions: ['重新登录控制台', '若反复出现，检查系统时间是否正确（影响会话校验）']
      },
      {
        code: 'KSH-4030',
        name: '无权限',
        meaning: '当前会话无权执行该操作，或资源已被服务端拒绝（如初始化页面已初始化后被拒绝）。',
        actions: ['确认使用管理员账号登录', '确认目标资源仍存在且未被禁用']
      }
    ]
  },
  {
    title: '资源与请求',
    entries: [
      {
        code: 'KSH-4040',
        name: '资源不存在',
        meaning: '请求的服务包、作业、服务器或配置不存在，或已被删除。',
        actions: ['刷新列表后重试', '确认服务器切换器指向的目标机正确']
      },
      {
        code: 'KSH-4090',
        name: '状态冲突',
        meaning: '资源当前状态不允许该操作，例如对同一目标机重复安装、重复创建同名配置。',
        actions: ['查看作业详情确认当前状态', '等待进行中的作业结束后重试']
      },
      {
        code: 'KSH-4220',
        name: '参数校验失败',
        meaning: '提交的表单或请求参数不符合要求（缺失、格式错误或超出范围）。',
        actions: ['按提示修正表单项', '检查端口、路径、版本号等输入格式']
      },
      {
        code: 'KSH-4290',
        name: '请求频率受限',
        meaning: '触发频率限制，常见于连续登录失败 5 次后锁定 5 分钟。',
        actions: ['等待锁定期结束再重试', '确认账号密码后再登录，避免继续累计失败次数']
      },
      {
        code: 'KSH-5000',
        name: '内部错误',
        meaning: '执行体内部未分类错误。',
        actions: ['重试该操作', '查看对应作业日志或执行体服务日志（journalctl -u knoshop）定位原因']
      }
    ]
  },
  {
    title: '目标机与连接',
    entries: [
      {
        code: 'KSH-3201',
        name: '目标机不可达',
        meaning: '无法连接目标机：网络不通、SSH 端口错误或 sshd 未运行。',
        actions: ['在服务器管理页执行“测试连接”查看耗时与错误', '确认目标机 IP/端口、防火墙与 sshd 状态', '确认执行体所在机器可出网访问目标机']
      },
      {
        code: 'KSH-3202',
        name: '主机指纹变更',
        meaning: '目标机 SSH host key 与首次记录的指纹不一致，可能重装过系统，也可能存在中间人风险。',
        actions: ['先线下核实目标机确为重装/换机', '核实后在服务器管理页重新“测试连接”更新指纹', '指纹更新前作业会被拦截，这是预期的安全行为']
      },
      {
        code: 'KSH-4404',
        name: '不支持的操作系统',
        meaning: '目标机指纹（os-release + 架构）在中台没有对应的版本映射。',
        actions: ['确认目标机为受支持的 Linux 发行版与架构', '在中台管理端为该 OS/架构补充版本映射后重试']
      }
    ]
  },
  {
    title: '脚本与目录',
    entries: [
      {
        code: 'KSH-4512',
        name: '脚本校验和不匹配',
        meaning: '下载的脚本 sha256 与中台登记值不符，可能下载不完整、镜像源不同步或脚本被篡改。',
        actions: ['重试下载；若使用镜像源，确认镜像已同步到固定 ref', '在中台管理端核对脚本 sha256 登记', '校验和未修正前安装会被拒绝，不要绕过校验']
      },
      {
        code: 'KSH-5301',
        name: '中台目录不可用',
        meaning: '无法访问版本知识中台（网络或中台服务异常）。已退回本地快照时界面会标注“缓存”。',
        actions: ['检查设置页中的中台地址配置', '确认中台服务与网络连通性', '断网时仍可基于本地快照查看与执行作业']
      }
    ]
  },
  {
    title: '作业',
    entries: [
      {
        code: 'KSH-5201',
        name: '作业被锁定',
        meaning: '目标机已有进行中的作业，或该作业已进入终态不可再变更。',
        actions: ['在作业中心等待当前作业完成后再提交', '终态作业只可重试创建新作业，不可直接取消']
      }
    ]
  }
];

export function HelpPage() {
  const navigate = useNavigate();

  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash) {
      const el = document.getElementById(hash);
      if (el) {
        el.scrollIntoView({ block: 'start' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="help-page">
      <Card
        title={
          <Space>
            <Button icon={<ArrowLeftOutlined />} size="small" onClick={() => navigate('/')}>返回控制台</Button>
          </Space>
        }
      >
        <Typography.Title level={3} style={{ marginTop: 0 }}>错误码帮助</Typography.Title>
        <Typography.Paragraph type="secondary">
          控制台报错中的错误码（KSH- 前缀）可点击跳转到本页对应条目。按分组列出含义与处置建议。
        </Typography.Paragraph>
        {GROUPS.map((group) => (
          <section key={group.title}>
            <Typography.Title level={4}>{group.title}</Typography.Title>
            {group.entries.map((entry) => (
              <Card
                key={entry.code}
                id={entry.code}
                size="small"
                style={{ marginBottom: 12 }}
                title={
                  <Space wrap>
                    <Tag color="blue">{entry.code}</Tag>
                    <span>{entry.name}</span>
                  </Space>
                }
              >
                <Typography.Paragraph style={{ marginBottom: 8 }}>{entry.meaning}</Typography.Paragraph>
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {entry.actions.map((action) => (
                    <li key={action}>{action}</li>
                  ))}
                </ul>
              </Card>
            ))}
          </section>
        ))}
        <Alert
          type="info"
          showIcon
          title="找不到对应错误码？"
          description="执行体服务日志通常包含更多上下文：journalctl -u knoshop -n 200。反馈问题时请附上错误码与作业日志最后 20 行。"
        />
      </Card>
    </div>
  );
}
