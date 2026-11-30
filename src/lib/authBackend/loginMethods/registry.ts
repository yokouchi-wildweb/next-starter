// src/lib/authBackend/loginMethods/registry.ts
// 外部ログインの項目の結び目の作り手(D31): 生成物 src/wiring/authBackend.ts が門番で絞った一覧を渡し、
// 名前つきの読み手 loginMethodRegistry を作る(宣言 ../extensionPoints.ts の wire)。lib は一覧を自分で読まない

import type { LoginMethod, LoginMethodItem } from "./types";

/** 生成の一覧の 1 行(名前 = 項目のファイル名) */
type LoginMethodEntry = { name: string; plug: LoginMethodItem };

/** 外部ログインの項目の読み手(isConfigured が false の項目は出さない。呼ぶたびに尋ねる) */
export type LoginMethodRegistry = {
  /** 設定の揃った全部(並び = 生成の一覧の順) */
  list(): LoginMethod[];
  /** 名前(項目のファイル名)で引く。無い・設定が揃っていなければ null */
  find(name: string): LoginMethod | null;
  /** 結んだ項目の名前か(設定に依らない。入口の並びの打ち間違いと設定の無い項目を分ける) */
  isKnown(name: string): boolean;
};

/** 一覧から読み手を作る。2 つの項目が同じ issuer を名乗れば投げる(issuer は身元の一意の鍵の片方、D4) */
export function wireLoginMethods({ loginMethods }: { loginMethods: readonly LoginMethodEntry[] }): LoginMethodRegistry {
  const methods: LoginMethod[] = loginMethods.map(({ name, plug }) => ({ ...plug, name }));
  const seen = new Map<string, string>();
  for (const method of methods) {
    const other = seen.get(method.issuer);
    if (other) throw new Error(`loginMethods: 項目 ${other} と ${method.name} が同じ issuer "${method.issuer}" を名乗っている`);
    seen.set(method.issuer, method.name);
  }
  const isConfigured = (method: LoginMethod) => method.isConfigured?.() ?? true;
  return {
    list: () => methods.filter(isConfigured),
    find: (name) => {
      const method = methods.find((candidate) => candidate.name === name);
      return method && isConfigured(method) ? method : null;
    },
    isKnown: (name) => methods.some((method) => method.name === name),
  };
}
