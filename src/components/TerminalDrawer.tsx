import { useEffect, useRef, useState } from 'react';
import { Drawer, Space, Tag, Typography } from 'antd';
import { CloseCircleOutlined } from '@ant-design/icons';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

interface ServerInfoLite {
  id: string;
  name: string;
  host: string;
  kind: string;
}

/**
 * Web Terminal 抽屉：WebSocket ↔ 执行体 /api/terminal。
 * 协议与服务端 src/http/terminal.rs 一致：input/resize 上行，output/exit/error 下行。
 */
export function TerminalDrawer({
  server,
  open,
  onClose
}: {
  server?: ServerInfoLite;
  open: boolean;
  onClose: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket>(undefined);
  const termRef = useRef<Terminal>(undefined);
  const [status, setStatus] = useState<'connecting' | 'open' | 'closed' | 'error'>('connecting');
  const [errorText, setErrorText] = useState<string>();

  useEffect(() => {
    if (!open || !server) return;
    setStatus('connecting');
    setErrorText(undefined);

    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
      cursorBlink: true,
      scrollback: 5000,
      theme: { background: '#101828' }
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current!);
    termRef.current = term;
    try { fit.fit(); } catch { /* 容器尚未布局时忽略 */ }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(
      `${protocol}//${window.location.host}/api/terminal?serverId=${encodeURIComponent(server.id)}`
    );
    wsRef.current = ws;

    const send = (payload: Record<string, unknown>) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    };

    ws.onopen = () => {
      setStatus('open');
      term.focus();
    };
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data));
        if (data.type === 'output') {
          term.write(String(data.data));
        } else if (data.type === 'exit') {
          term.write('\r\n\x1b[33m[会话已结束]\x1b[0m\r\n');
          setStatus('closed');
        } else if (data.type === 'error') {
          term.write(`\r\n\x1b[31m${String(data.message)}\x1b[0m\r\n`);
          setStatus('error');
          setErrorText(String(data.message));
        }
      } catch { /* 忽略非 JSON 帧 */ }
    };
    ws.onclose = () => {
      setStatus((prev) => (prev === 'error' ? prev : 'closed'));
      term.write('\r\n\x1b[33m[连接已关闭]\x1b[0m\r\n');
    };
    ws.onerror = () => setStatus('error');

    const onTermData = term.onData((data) => send({ type: 'input', data }));
    const onResize = () => {
      try {
        fit.fit();
        send({ type: 'resize', cols: term.cols, rows: term.rows });
      } catch { /* 忽略布局异常 */ }
    };
    window.addEventListener('resize', onResize);
    const resizeTimer = window.setTimeout(onResize, 200);

    return () => {
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      onTermData.dispose();
      ws.close();
      term.dispose();
      wsRef.current = undefined;
      termRef.current = undefined;
    };
  }, [open, server]);

  return (
    <Drawer
      title={server ? `终端 · ${server.name}（${server.host}）` : '终端'}
      width={880}
      open={open}
      onClose={onClose}
      extra={
        <Space size={4}>
          {status === 'open' ? <Tag color="success">已连接</Tag> : null}
          {status === 'connecting' ? <Tag color="processing">连接中…</Tag> : null}
          {status === 'closed' ? <Tag>已结束</Tag> : null}
          {status === 'error' ? <Tag color="error" icon={<CloseCircleOutlined />}>错误</Tag> : null}
        </Space>
      }
    >
      {server?.kind === 'local' ? (
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          本机为管道 shell（无伪终端），vim/top 等全屏交互程序受限；远程服务器为完整 PTY。
        </Typography.Paragraph>
      ) : null}
      {errorText ? (
        <Typography.Paragraph type="danger" style={{ marginTop: 0 }}>
          {errorText}
        </Typography.Paragraph>
      ) : null}
      <div
        ref={hostRef}
        style={{ background: '#101828', borderRadius: 8, padding: '8px 8px 4px', minHeight: 420 }}
      />
    </Drawer>
  );
}
