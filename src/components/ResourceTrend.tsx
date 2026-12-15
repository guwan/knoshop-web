import { Empty, Space, Tag, Typography } from 'antd';
import type { OverviewTrendPoint } from '../types';

/**
 * 资源趋势（自绘 SVG，不引图表库）：内存 / 磁盘使用率双折线，0–100% 统一坐标。
 */
export function ResourceTrend({ points }: { points: OverviewTrendPoint[] }) {
  const valid = points.filter(
    (p) => p.memTotalMb != null && p.memTotalMb > 0 && p.diskTotalGb != null && p.diskTotalGb > 0
  );
  if (valid.length < 2) {
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="暂无趋势数据；指标采集后每次访问概况会自动采样（≥60s 一条）"
      />
    );
  }

  const W = 640;
  const H = 180;
  const PAD_L = 34;
  const PAD_R = 8;
  const PAD_T = 10;
  const PAD_B = 20;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const pct = (used?: number, total?: number) =>
    used != null && total != null && total > 0 ? Math.min(100, (used / total) * 100) : null;

  const memSeries = valid.map((p) => pct(p.memUsedMb, p.memTotalMb));
  const diskSeries = valid.map((p) => pct(p.diskUsedGb, p.diskTotalGb));
  const x = (index: number) =>
    PAD_L + (valid.length === 1 ? innerW / 2 : (index / (valid.length - 1)) * innerW);
  const y = (value: number) => PAD_T + innerH - (value / 100) * innerH;
  const toPath = (series: (number | null)[]) => {
    const segments: string[] = [];
    let open = false;
    series.forEach((value, index) => {
      if (value == null) {
        open = false;
        return;
      }
      segments.push(`${open ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`);
      open = true;
    });
    return segments.join(' ');
  };

  const last = valid[valid.length - 1];
  const lastMem = pct(last.memUsedMb, last.memTotalMb);
  const lastDisk = pct(last.diskUsedGb, last.diskTotalGb);
  const grid = [0, 50, 100];

  return (
    <Space orientation="vertical" size={4} style={{ width: '100%' }}>
      <Space size={8} wrap>
        <Tag color="blue">内存 {lastMem != null ? `${lastMem.toFixed(0)}%` : '—'}</Tag>
        <Tag color="green">磁盘 {lastDisk != null ? `${lastDisk.toFixed(0)}%` : '—'}</Tag>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {valid.length} 个采样点 · {new Date(valid[0].ts).toLocaleTimeString()} → {new Date(last.ts).toLocaleTimeString()}
        </Typography.Text>
      </Space>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}>
        {grid.map((value) => (
          <g key={value}>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(value)} y2={y(value)} stroke="#e7eaf0" strokeWidth={1} />
            <text x={PAD_L - 6} y={y(value) + 4} textAnchor="end" fontSize={10} fill="#98a2b3">
              {value}
            </text>
          </g>
        ))}
        <path d={toPath(memSeries)} fill="none" stroke="#2563eb" strokeWidth={2} />
        <path d={toPath(diskSeries)} fill="none" stroke="#12b76a" strokeWidth={2} />
        <text x={PAD_L} y={H - 6} fontSize={10} fill="#98a2b3">{new Date(valid[0].ts).toLocaleTimeString()}</text>
        <text x={W - PAD_R} y={H - 6} textAnchor="end" fontSize={10} fill="#98a2b3">{new Date(last.ts).toLocaleTimeString()}</text>
      </svg>
    </Space>
  );
}
