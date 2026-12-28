// src/domains/core/auth/services/server/connections/catalog.ts
// 提供元 × 用途の組の一覧(D54 (2)(3))。提供元の項目(lib authBackend の connectionProviders、呼び手 = route・wiring が渡す)と
// 用途の項目(増設点 connectionUses、門番で絞った一覧)と設定 connections から、使える組とその要求を作る。
// - 要求を作るのは片方だけ: 提供元の uses に並ぶ組 = 提供元の buildRequest、用途の requests[提供元] = 用途の側。両方なら投げる
// - 設定で enabled の組を、渡した提供元と用途のどちらも作らなければ投げる(提供元・用途が渡っていない組 = 鍵が無い・閉じたドメイン は飛ばし、unresolved に出す)
// - 組が使える = 提供元が出せる && 設定が enabled && 用途の項目が渡っている(門番で開いている)
// - つながりは提供元ごとに 1 つ(D146): 1 回の許可で提供元の用途を幾つも頼む。要求の合わせ方(requestOf)= 範囲は和(先に出た順)、
//   提供元の値は鍵ごとに合わせ、同じ鍵に違う値を出す組があれば一覧を作る時に投げる(プログラムか設定の誤り。例: LINE の bot_prompt は notify だけが出す)
// 生成器は提供元の項目の中身(関数で組み立てる)を読めないので、この検査は読む時に走る。上流の一覧に当てる試しは catalog.test.ts

import type { ConnectionUseItem } from "@/domains/core/auth/types";
import type { ConnectionProvider, ConnectionRequest } from "@/lib/authBackend/points";

import type { ConnectionUseSetting } from "../../../config";

/** 使える組 1 つ */
export type ConnectionPair = {
  provider: string;
  use: string;
  request: ConnectionRequest;
  /** 要求を作った側 */
  builtBy: "provider" | "use";
  /** 求める情報(設定の info、無ければ用途の infoAsked) */
  info: readonly string[];
  useItem: ConnectionUseItem;
};

export type ConnectionCatalog = {
  pairs: readonly ConnectionPair[];
  find(provider: string, use: string): ConnectionPair | null;
  /** 提供元の使える用途 */
  usesOf(provider: string): readonly ConnectionPair[];
  /** 提供元の使える用途のうち uses に並ぶ物の要求を 1 つに合わせる(範囲は和、値は鍵ごと) */
  requestOf(provider: string, uses: readonly string[]): ConnectionRequest;
  /** 設定で enabled なのに、渡した提供元か用途が無くて組にならなかった物(鍵が無い・閉じたドメイン・名前の誤り) */
  unresolved: readonly { provider: string; use: string; missing: "provider" | "use" }[];
};

/** 提供元 × 用途の要求を両方が作る・どちらも作らない時の誤り(プログラムか設定の誤り) */
export class ConnectionCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectionCatalogError";
  }
}

export type ConnectionCatalogInput = {
  providers: readonly Pick<ConnectionProvider, "name" | "uses" | "buildRequest">[];
  uses: readonly ConnectionUseItem[];
  connections: Readonly<Record<string, Readonly<Record<string, ConnectionUseSetting>>>>;
};

export function buildConnectionCatalog(input: ConnectionCatalogInput): ConnectionCatalog {
  const useByName = new Map(input.uses.map((use) => [use.name, use]));
  const providerByName = new Map(input.providers.map((provider) => [provider.name, provider]));

  // 片方だけ: 提供元が並べる用途を、用途の側も requests で作っていないか
  for (const provider of input.providers) {
    for (const useName of provider.uses) {
      if (useByName.get(useName)?.requests?.[provider.name]) {
        throw new ConnectionCatalogError(
          `提供元 ${provider.name} × 用途 ${useName} の要求を両方が作っている(提供元の uses と用途の requests)。片方だけにする`,
        );
      }
    }
  }

  const pairs: ConnectionPair[] = [];
  const unresolved: { provider: string; use: string; missing: "provider" | "use" }[] = [];
  for (const [providerName, byUse] of Object.entries(input.connections)) {
    for (const [useName, setting] of Object.entries(byUse)) {
      if (!setting.enabled) continue;
      const provider = providerByName.get(providerName);
      const useItem = useByName.get(useName);
      if (!provider || !useItem) {
        unresolved.push({ provider: providerName, use: useName, missing: provider ? "use" : "provider" });
        continue;
      }
      const fromProvider = provider.uses.includes(useName);
      const fromUse = useItem.requests?.[providerName];
      if (!fromProvider && !fromUse) {
        throw new ConnectionCatalogError(
          `設定 connections.${providerName}.${useName} が enabled なのに、要求を作る側が無い(提供元 ${providerName} の uses にも、用途 ${useName} の requests にも無い)`,
        );
      }
      pairs.push({
        provider: providerName,
        use: useName,
        request: fromProvider ? provider.buildRequest(useName) : (fromUse as ConnectionRequest),
        builtBy: fromProvider ? "provider" : "use",
        info: setting.info ?? useItem.infoAsked,
        useItem,
      });
    }
  }

  // 提供元ごとに、開いた用途の全部を合わせて値がぶつからないかを確かめる(どの組み合わせも全部の部分なので、全部が通れば通る)
  for (const providerName of new Set(pairs.map((pair) => pair.provider))) {
    mergeRequests(providerName, pairs.filter((pair) => pair.provider === providerName));
  }

  return {
    pairs,
    requestOf: (provider, uses) => mergeRequests(provider, pairs.filter((pair) => pair.provider === provider && uses.includes(pair.use))),
    find: (provider, use) => pairs.find((pair) => pair.provider === provider && pair.use === use) ?? null,
    usesOf: (provider) => pairs.filter((pair) => pair.provider === provider),
    unresolved,
  };
}

/** 組の要求を 1 つに合わせる: 範囲は和(先に出た順)、値は鍵ごと(同じ鍵に違う値は ConnectionCatalogError) */
function mergeRequests(provider: string, pairs: readonly ConnectionPair[]): ConnectionRequest {
  const scopes: string[] = [];
  const params: Record<string, string> = {};
  const paramOwner: Record<string, string> = {};
  for (const pair of pairs) {
    for (const scope of pair.request.scopes) if (!scopes.includes(scope)) scopes.push(scope);
    for (const [key, value] of Object.entries(pair.request.params ?? {})) {
      if (Object.hasOwn(params, key) && params[key] !== value) {
        throw new ConnectionCatalogError(
          `提供元 ${provider} の用途 ${paramOwner[key]} と ${pair.use} が提供元の値 ${key} に違う値(${params[key]} / ${value})を出す。1 回の許可で合わせられない`,
        );
      }
      params[key] = value;
      paramOwner[key] ??= pair.use;
    }
  }
  return Object.keys(params).length > 0 ? { scopes, params } : { scopes };
}
