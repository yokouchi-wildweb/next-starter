// scripts/workflow/init/lib.grid.ts
// 端末に出す罫線の表の部品(純関数): 全角を 2 桁に数える displayWidth と、見出し + 行の箱の表 renderGrid。
// 読み手: init status(./lib.status.ts)と pnpm ops setup status(scripts/operations/setup/lib.status.ts)

/** 端末の桁数(全角は 2 桁) */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const wide =
      (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe4f) || (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) || code >= 0x20000;
    width += wide ? 2 : 1;
  }
  return width;
}

const pad = (text: string, width: number) => text + " ".repeat(Math.max(0, width - displayWidth(text)));

/** 罫線だけの表(見出し + 行、全角は 2 桁で揃える) */
export function renderGrid(header: string[], body: string[][]): string {
  const cols = header.map((_, i) => Math.max(...[header, ...body].map((cells) => displayWidth(cells[i] ?? ""))));
  const line = (left: string, mid: string, right: string) => `${left}${cols.map((w) => "─".repeat(w + 2)).join(mid)}${right}`;
  const row = (cells: string[]) => `│ ${cols.map((w, i) => pad(cells[i] ?? "", w)).join(" │ ")} │`;
  return [line("┌", "┬", "┐"), row(header), line("├", "┼", "┤"), ...body.map(row), line("└", "┴", "┘")].join("\n");
}
