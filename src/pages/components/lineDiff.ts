export interface LineDiff {
  added: string[];
  removed: string[];
}

// 规模超限时退回集合对比，避免 O(n*m) 内存爆炸（2_250_000 ≈ 1500×1500）。
const MAX_CELLS = 2_250_000;

function setDiff(leftLines: string[], rightLines: string[]): LineDiff {
  const leftSet = new Set(leftLines);
  const rightSet = new Set(rightLines);
  return {
    added: rightLines.filter((line) => !leftSet.has(line)),
    removed: leftLines.filter((line) => !rightSet.has(line))
  };
}

// 基于 LCS 的行 diff：输出右侧相对左侧新增/移除的行；重复行比集合对比更精确。
// 空字符串视为零行（尚无配置 → 全部为新增）。
export function lineDiff(left: string, right: string): LineDiff {
  const leftLines = left === '' ? [] : left.split('\n');
  const rightLines = right === '' ? [] : right.split('\n');
  const n = leftLines.length;
  const m = rightLines.length;
  if (n === 0 || m === 0 || n * m > MAX_CELLS) return setDiff(leftLines, rightLines);

  // dp[i][j] = left[i..] 与 right[j..] 的公共子序列长度
  const dp = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[at(i, j)] = leftLines[i] === rightLines[j]
        ? dp[at(i + 1, j + 1)] + 1
        : Math.max(dp[at(i + 1, j)], dp[at(i, j + 1)]);
    }
  }

  const added: string[] = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (leftLines[i] === rightLines[j]) {
      i += 1;
      j += 1;
    } else if (dp[at(i + 1, j)] >= dp[at(i, j + 1)]) {
      removed.push(leftLines[i]);
      i += 1;
    } else {
      added.push(rightLines[j]);
      j += 1;
    }
  }
  while (i < n) { removed.push(leftLines[i]); i += 1; }
  while (j < m) { added.push(rightLines[j]); j += 1; }
  return { added, removed };
}
