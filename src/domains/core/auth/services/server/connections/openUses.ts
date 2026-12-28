// src/domains/core/auth/services/server/connections/openUses.ts
//
// 提供元ごとの開いた用途(D49)。外部の準備(pnpm ops setup status の need.connection)が「この提供元の鍵が要るか」を知るための純関数。
// 開いた用途 = 設定 connections で enabled ∧ 用途の項目が門番で開いている(項目のドメインと requires が開)。
// 組が使える(./catalog.ts)から「提供元の鍵が揃っている」を除いた物: 鍵こそ準備する物なので数えない。
// 呼び手が渡す: 設定(authConfig.connections)・用途の項目の名前とドメイン(生成された一覧か、字面で読んだ項目)・ドメインの開閉(門番の domainOpen)

import type { ConnectionUseSetting } from "../../../config";

/** 用途の項目の名前と置き場(plugs の点の一覧の 1 行と同じ欄) */
export type ConnectionUseRef = { name: string; domain: string | null; requires: readonly string[] };

export type OpenConnectionUsesInput = {
  connections: Readonly<Record<string, Readonly<Record<string, ConnectionUseSetting>>>>;
  uses: readonly ConnectionUseRef[];
  domainOpen: (domain: string) => boolean;
};

/** 提供元 → 開いた用途の名前(設定の順)。開いた用途が無い提供元は載せない */
export function openConnectionUses(input: OpenConnectionUsesInput): Record<string, string[]> {
  const open = new Set(
    input.uses.filter((use) => use.domain === null || (input.domainOpen(use.domain) && use.requires.every(input.domainOpen))).map((use) => use.name),
  );
  const out: Record<string, string[]> = {};
  for (const [provider, uses] of Object.entries(input.connections)) {
    const names = Object.entries(uses)
      .filter(([use, setting]) => setting.enabled && open.has(use))
      .map(([use]) => use);
    if (names.length > 0) out[provider] = names;
  }
  return out;
}
