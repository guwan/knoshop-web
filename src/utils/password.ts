// 密码策略（与后端 security::validate_password 一致）：
// 至少 8 位，且大写 / 小写 / 数字 / 符号四类中至少满足三类。
export function passwordIssues(password: string): string[] {
  const issues: string[] = [];
  if (password.length < 8) issues.push('长度至少 8 位');
  const categories = [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (categories < 3) issues.push('需包含大写、小写、数字、符号中的至少三类');
  return issues;
}

export function passwordStrength(password: string): number {
  if (!password) return 0;
  let score = 10;
  if (password.length >= 8) score += 25;
  if (password.length >= 12) score += 15;
  const categories = [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  score += categories * 15;
  return Math.min(100, score);
}
