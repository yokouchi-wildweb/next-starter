// src/lib/authBackend/extensionPoints.ts
// src/lib/authBackend の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 提供元の項目の増設点(D106・D54 (1)): 外部の提供元(LINE・X・Google …)でのログインとつなぐ用途はこの点の項目だけを通す。
  // 項目 = <lib>/plugs/connectionProviders/<名前>.ts の export const provider(lib の plugs にだけ置く。DB を持たない)。
  // 一覧と結び目は生成物 src/wiring/authBackend.ts(lib は一覧を読まない)。上流の項目は line・x・google
  connectionProviders: {
    change: "add",
    plugs: true,
    export: "provider",
    type: { from: "@/lib/authBackend/points", name: "ConnectionProviderItem" },
    side: "server",
    target: "wiring",
  },
};

// 結び目: src/wiring/authBackend.ts の connectionProviderRegistry = wireConnectionProviders({ connectionProviders: 門番で絞った一覧 })。
// 読み手は route・wiring の呼び手で、ドメイン認証へ引数で渡す(ドメインは wiring を読まない)
export const wire = { name: "wireConnectionProviders", export: "connectionProviderRegistry", side: "server" };
