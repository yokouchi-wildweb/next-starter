// scripts/workflow/agent-terminal/statusLine.mjs — .claude/settings.json の statusLine(入力欄の下の 1 行)
//
// Claude Code が標準入力に渡す会話の JSON から「<フォルダ名> · ctx <使用率>%」を出す。使用率 = context_window.used_percentage
// (最初の返答の前・圧縮の直後は null → 「-」)。端末(AGENT_TERMINAL)に関係なく出し、何も記録しない。読めない入力でも exit 0。
// 会話を束ねる道具は --settings の statusLine で自分の行に替えられる(プロジェクトの設定より優先)。
// 説明: scripts/workflow/agent-terminal/README.md「ステータス行」

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 会話の JSON(文字列)→ 出す 1 行 */
export function statusLineText(raw, cwd = process.cwd()) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    input = null;
  }
  const dir = input?.workspace?.project_dir || cwd;
  const used = input?.context_window?.used_percentage;
  return `${path.basename(dir)} · ctx ${Number.isFinite(used) ? Math.trunc(used) : "-"}%`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let raw = "";
  try {
    if (!process.stdin.isTTY) raw = readFileSync(0, "utf8");
  } catch {
    // 読めないだけ。使用率は「-」で出す
  }
  process.stdout.write(statusLineText(raw));
}
