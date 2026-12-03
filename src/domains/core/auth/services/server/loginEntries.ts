// src/domains/core/auth/services/server/loginEntries.ts
//
// ログインの入口の読み手(auth.loginEntries)。今使えるログインの組(提供元 × 用途 login、組の一覧 connectionCatalogOf)から、
// 画面に出す入口を返す。項目の読み手 connectionProviderRegistry は呼び手(loader・route)が @/wiring/authBackend から渡す(ドメインは wiring を読まない、D16)。
// - 使える組 = 提供元の鍵が揃い、設定 connections.<提供元>.login が enabled で、用途 login の項目が開いている(組の一覧の判定のまま)
// - 並び: 設定 authConfig.loginEntries が [] なら使える組の全部を設定 connections の順に / 名前を並べたらその名前だけをその順に
//   (使える組でない名前は黙って飛ばす。connectionProviders の項目でもない名前は飛ばして 1 度だけ警告 = 打ち間違い)
// - 入口 = 開始の route /api/auth/connections/<提供元>/start?use=login(画面を移す方式だけ、D64 (1))
// 文言の「〜でログインする」は画面が組み立てる(label はブランド名だけ)

import { authConfig } from "@/domains/core/auth/config";
import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";

import { connectionCatalogOf, type ConnectionPair } from "./connections";

const LOGIN_USE = "login";

/** 画面に出す 1 つの入口 */
export type LoginEntry = {
  /** 提供元の項目の名前 */
  name: string;
  /** 提供元の項目の label(ブランド名) */
  label: string;
  /** 開始の route(戻り先を載せた) */
  href: string;
  /** アプリ内ブラウザで使えるか(提供元の項目の宣言、D64 (2))。使えない入口の上に画面が案内を出す */
  inAppBrowserUsable: boolean;
};

export type ListLoginEntriesOptions = {
  /** ログインの後に戻るサイト内のパス(href に載せる。省略 = 載せない) */
  redirectTo?: string;
  /** 入口の並び(省略 = authConfig.loginEntries。テスト用) */
  names?: readonly string[];
  /** 使えるログインの組(省略 = connectionCatalogOf(registry.list()) の用途 login。テスト用) */
  loginPairs?: readonly Pick<ConnectionPair, "provider" | "use">[];
};

/** 警告を出した名前(同じ打ち間違いを要求ごとに出さない) */
const warnedNames = new Set<string>();

function entryHref(name: string, redirectTo: string | undefined): string {
  const params = new URLSearchParams({ use: LOGIN_USE });
  if (redirectTo) params.set("redirect_after", redirectTo);
  return `/api/auth/connections/${encodeURIComponent(name)}/start?${params.toString()}`;
}

/** 並べる名前: [] なら使える組の全部(組の一覧の順 = 設定 connections の順)、名前があればその順(重なりは 1 回) */
function orderedNames(configured: readonly string[], live: readonly string[]): string[] {
  return [...new Set(configured.length === 0 ? live : configured)];
}

/** 画面に出す入口(使える組でない名前は飛ばす) */
export function listLoginEntries(registry: ConnectionProviderRegistry, options: ListLoginEntriesOptions = {}): LoginEntry[] {
  const pairs = options.loginPairs ?? connectionCatalogOf(registry.list()).pairs;
  const live = pairs.filter((pair) => pair.use === LOGIN_USE).map((pair) => pair.provider);
  const entries: LoginEntry[] = [];
  for (const name of orderedNames(options.names ?? authConfig.loginEntries, live)) {
    const provider = live.includes(name) ? registry.find(name) : null;
    if (provider) {
      entries.push({ name, label: provider.label, href: entryHref(name, options.redirectTo), inAppBrowserUsable: provider.inAppBrowserUsable });
      continue;
    }
    // 結んだ項目で、鍵が揃わない・設定で閉じた・用途が閉じた: 黙って出さない
    if (registry.isKnown(name)) continue;
    if (!warnedNames.has(name)) {
      warnedNames.add(name);
      console.warn(`[auth] loginEntries の "${name}" は connectionProviders の項目でないので出しません`);
    }
  }
  return entries;
}
