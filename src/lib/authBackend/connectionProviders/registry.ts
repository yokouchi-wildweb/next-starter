// src/lib/authBackend/connectionProviders/registry.ts
// 提供元の項目の結び目の作り手(D31・D106): 生成物 src/wiring/authBackend.ts が門番で絞った一覧を渡し、
// 名前つきの読み手 connectionProviderRegistry を作る(宣言 ../extensionPoints.ts の wire)。lib は一覧を自分で読まない。
// 読み込みで止める物: 2 つの項目が同じ issuer を名乗る・証しの無い項目が用途 login を並べる(どちらも配線の読み込み = 起動・テストで止まる)

import { LOGIN_USE, type ConnectionProvider, type ConnectionProviderItem } from "./types";

/** 生成の一覧の 1 行(名前 = 項目のファイル名) */
type ConnectionProviderEntry = { name: string; plug: ConnectionProviderItem };

/** 提供元の項目の読み手(isConfigured が false の項目は出さない。呼ぶたびに尋ねる) */
export type ConnectionProviderRegistry = {
  /** 設定の揃った全部(並び = 生成の一覧の順) */
  list(): ConnectionProvider[];
  /** 名前(項目のファイル名)で引く。無い・設定が揃っていなければ null */
  find(name: string): ConnectionProvider | null;
  /** issuer で引く。無い・設定が揃っていなければ null */
  findByIssuer(issuer: string): ConnectionProvider | null;
  /** 結んだ項目の名前か(設定に依らない。入口の並びの打ち間違いと設定の無い項目を分ける) */
  isKnown(name: string): boolean;
  /**
   * webhook を受ける項目を名前で引く。webhook の無い・webhook の設定(webhook.isConfigured)が揃わない項目は null。
   * ログインのチャネルの設定(isConfigured)には依らない(通知だけ使う fork も受けられる)
   */
  findWebhook(name: string): ConnectionProvider | null;
  /** webhook を受けられる項目の全部(後で流す側が読む。並び = 生成の一覧の順) */
  listWebhooks(): ConnectionProvider[];
};

/** 項目の宣言の誤り(読み込みで止める) */
export function connectionProviderProblems(providers: readonly ConnectionProvider[]): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const provider of providers) {
    const other = seen.get(provider.issuer);
    if (other) problems.push(`項目 ${other} と ${provider.name} が同じ issuer "${provider.issuer}" を名乗っている`);
    seen.set(provider.issuer, provider.name);
    if (provider.proof === null && provider.uses.includes(LOGIN_USE)) {
      problems.push(`項目 ${provider.name} は証し(proof)が無いのに用途 ${LOGIN_USE} を並べている(証しの無い提供元ではログインできない)`);
    }
    for (const slot of provider.keySlots) {
      if (!slot) problems.push(`項目 ${provider.name} の鍵の枠に空の名前がある`);
    }
  }
  return problems;
}

/** 一覧から読み手を作る。宣言の誤り(issuer の重なり・証しの無い login)があれば投げる */
export function wireConnectionProviders({
  connectionProviders,
}: {
  connectionProviders: readonly ConnectionProviderEntry[];
}): ConnectionProviderRegistry {
  const providers: ConnectionProvider[] = connectionProviders.map(({ name, plug }) => ({ ...plug, name }));
  const problems = connectionProviderProblems(providers);
  if (problems.length > 0) throw new Error(`connectionProviders: ${problems.join(" / ")}`);
  const isConfigured = (provider: ConnectionProvider) => provider.isConfigured?.() ?? true;
  const hasWebhook = (provider: ConnectionProvider) => Boolean(provider.webhook) && (provider.webhook?.isConfigured?.() ?? true);
  const configured = (provider: ConnectionProvider | undefined) => (provider && isConfigured(provider) ? provider : null);
  return {
    list: () => providers.filter(isConfigured),
    find: (name) => configured(providers.find((candidate) => candidate.name === name)),
    findByIssuer: (issuer) => configured(providers.find((candidate) => candidate.issuer === issuer)),
    isKnown: (name) => providers.some((provider) => provider.name === name),
    findWebhook: (name) => {
      const provider = providers.find((candidate) => candidate.name === name);
      return provider && hasWebhook(provider) ? provider : null;
    },
    listWebhooks: () => providers.filter(hasWebhook),
  };
}
