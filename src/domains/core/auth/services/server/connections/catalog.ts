// src/domains/core/auth/services/server/connections/catalog.ts
// 提供元 × 用途の組の一覧(D54 (2)(3))。提供元の項目(lib authBackend の connectionProviders、呼び手 = route・wiring が渡す)と
// 用途の項目(増設点 connectionUses、門番で絞った一覧)と設定 connections から、使える組とその要求を作る。
// - 要求を作るのは片方だけ: 提供元の uses に並ぶ組 = 提供元の buildRequest、用途の requests[提供元] = 用途の側。両方なら投げる
// - 設定で enabled の組を、渡した提供元と用途のどちらも作らなければ投げる(提供元・用途が渡っていない組 = 鍵が無い・閉じたドメイン は飛ばし、unresolved に出す)
// - 組が使える = 提供元が出せる && 設定が enabled && 用途の項目が渡っている(門番で開いている)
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

  return {
    pairs,
    find: (provider, use) => pairs.find((pair) => pair.provider === provider && pair.use === use) ?? null,
    usesOf: (provider) => pairs.filter((pair) => pair.provider === provider),
    unresolved,
  };
}
