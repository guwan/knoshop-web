import { useState } from 'react';
import { Alert, App, Button, Typography } from 'antd';
import { CopyOutlined } from '@ant-design/icons';

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 结构化错误展示：标题行 + 多行详情（可滚动、保留换行）+ 一键复制。
 * 适合包含网络自诊断等长文本的后端报错，替代单行 message.error toast。
 */
export function ErrorDetailAlert({
  title,
  error,
  onClose
}: {
  /** 标题（如「一键自动配置失败」）；缺省取错误首行 */
  title?: string;
  error: unknown;
  onClose?: () => void;
}) {
  const { message } = App.useApp();
  const [copied, setCopied] = useState(false);
  const text = errorText(error);
  const lines = text.split('\n');
  const summary = title ?? lines[0] ?? '发生错误';
  const detail = (title ? text : lines.slice(1).join('\n')).trim();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      message.success('错误详情已复制到剪贴板');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      message.error('复制失败，请手动选择文本复制');
    }
  };

  return (
    <Alert
      type="error"
      showIcon
      closable={!!onClose}
      onClose={onClose}
      message={
        <span>
          {summary}
          <Button
            size="small"
            type="text"
            icon={<CopyOutlined />}
            onClick={copy}
            style={{ marginLeft: 8 }}
          >
            {copied ? '已复制' : '复制详情'}
          </Button>
        </span>
      }
      description={
        detail ? (
          <Typography.Paragraph
            style={{
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
              marginBottom: 0,
              maxHeight: 280,
              overflow: 'auto',
              fontSize: 12,
              lineHeight: 1.7
            }}
          >
            {detail}
          </Typography.Paragraph>
        ) : undefined
      }
    />
  );
}
