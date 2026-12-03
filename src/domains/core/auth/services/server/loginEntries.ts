// src/domains/core/auth/services/server/loginEntries.ts
//
// ログインの入口の読み手(auth.loginEntries)。設定 authConfig.loginEntries の並びの順に、画面に出す入口を返す。
// 項目の読み手 connectionProviderRegistry は呼び手(loader・route)が @/wiring/authBackend から渡す(ドメインは wiring を読まない、D16)。
// - 名前が connectionProviders の項目 → 項目の label、/api/auth/connections/<名前>/start?use=login へ(同じ名前の Firebase の入口より項目が勝つ)
// - Firebase の OAuth の入口(google | yahoo | facebook | twitter)→ 決まったブランド名、/signup/oauth へ(oauthFlow が popup なら
//   画面は href を使わず providerType で小窓を開く)。Firebase の OAuth の入口はシート 02 で退役する
// - 設定の揃わない項目は黙って出さない(秘密が無い = 切) / 項目でも Firebase の名前でもない名前は出さず、1 度だけ警告する(打ち間違い)
// 文言の「〜でログインする」は画面が組み立てる(label はブランド名だけ)

import { authConfig } from "@/domains/core/auth/config";
import { FIREBASE_LOGIN_ENTRIES, type FirebaseLoginEntry } from "@/domains/core/auth/constants/loginEntries";
import type { UserProviderType } from "@/domains/core/user/types";
import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";

/** 画面に出す 1 つの入口 */
export type LoginEntry =
  | { name: string; label: string; kind: "method"; href: string }
  | { name: FirebaseLoginEntry; label: string; kind: "firebase"; href: string; providerType: UserProviderType };

export type ListLoginEntriesOptions = {
  /** ログインの後に戻るサイト内のパス(href に載せる。省略 = 載せない) */
  redirectTo?: string;
  /** 入口の並び(省略 = authConfig.loginEntries。テスト用) */
  names?: readonly string[];
};

/** Firebase の OAuth の入口のブランド名 */
const FIREBASE_LABELS: Record<FirebaseLoginEntry, string> = {
  google: "Google",
  yahoo: "Yahoo! JAPAN",
  facebook: "Facebook",
  twitter: "X",
};

const isFirebaseLoginEntry = (name: string): name is FirebaseLoginEntry => Object.hasOwn(FIREBASE_LOGIN_ENTRIES, name);

/** 警告を出した名前(同じ打ち間違いを要求ごとに出さない) */
const warnedNames = new Set<string>();

function methodHref(name: string, redirectTo: string | undefined): string {
  const params = new URLSearchParams({ use: "login" });
  if (redirectTo) params.set("redirect_after", redirectTo);
  return `/api/auth/connections/${encodeURIComponent(name)}/start?${params.toString()}`;
}

function firebaseHref(providerType: string, redirectTo: string | undefined): string {
  const params = new URLSearchParams({ provider: providerType });
  if (redirectTo) params.set("returnTo", redirectTo);
  return `/signup/oauth?${params.toString()}`;
}

/** 設定の並びの順の入口(出せない名前は飛ばす) */
export function listLoginEntries(registry: ConnectionProviderRegistry, options: ListLoginEntriesOptions = {}): LoginEntry[] {
  const names = options.names ?? authConfig.loginEntries;
  const entries: LoginEntry[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) continue;
    seen.add(name);

    const method = registry.find(name);
    if (method) {
      entries.push({ name, label: method.label, kind: "method", href: methodHref(name, options.redirectTo) });
      continue;
    }
    // 結んだ項目で設定が揃わない: 黙って出さない(同じ名前の Firebase の入口にも落とさない。項目が勝つ)
    if (registry.isKnown(name)) continue;

    if (isFirebaseLoginEntry(name)) {
      const providerType = FIREBASE_LOGIN_ENTRIES[name];
      entries.push({
        name,
        label: FIREBASE_LABELS[name],
        kind: "firebase",
        href: firebaseHref(providerType, options.redirectTo),
        providerType,
      });
      continue;
    }

    if (!warnedNames.has(name)) {
      warnedNames.add(name);
      console.warn(`[auth] loginEntries の "${name}" は connectionProviders の項目でも Firebase の入口でもないので出しません`);
    }
  }
  return entries;
}
