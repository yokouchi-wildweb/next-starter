// src/lib/domain/types/cache.ts
// 共有の読みの宣言 cache の型(D126・D155・D156)。置き場は読みの持ち主の宣言:
// - 登録の標準の読み(get・list・search・count)= entities/<登録名>/entity.json の "cache"(fork は entity.override.ts の cache で丸ごと差し替える)
// - ドメインの手書きの読み(cached.define)= domain.json の "cache": { reads: { <名>: … } }
// 語彙・上限・広げ方の正: scripts/structure/domain/spec/cache.mjs、検査: scripts/structure/domain/checks/cache.mjs、
// 生成器が全部の宣言から書く表の型: @/lib/cacheTags の CacheRuleTable。規則: src/domains/README.md「cache(共有の読みのキャッシュの宣言)」

/** tagged = 書き込みでキャッシュタグを消す / ttl = 書き込みで消さず寿命で切れる */
export type DomainCacheKind = "tagged" | "ttl";

/** cacheLife の preset("default" は寿命が無限、"seconds" は覚えないので書けない)か、秒の寿命(expire 必須)。上限は @/lib/cacheTags の config maxLifeSeconds */
export type DomainCacheLife =
  | "minutes"
  | "hours"
  | "days"
  | "weeks"
  | "max"
  | { stale?: number; revalidate?: number; expire: number };

/** 登録の entity.json の cache(その登録の標準の読みの全部に当たる) */
export type DomainCacheDeclaration = {
  kind: DomainCacheKind;
  life: DomainCacheLife;
  /** この読みが読む他の表(ドメイン名 = その全部の登録、か登録名)。その書き込みでも消える(自分は必ず付く) */
  readsFrom?: string[];
};

/** domain.json の cache.reads.<名>(ドメインの手書きの読み 1 つ。ドメインの既定は無いので kind・life は読みごとに書く) */
export type DomainCacheReadDeclaration = {
  kind: DomainCacheKind;
  life: DomainCacheLife;
  /** 自分のドメインの全部の登録に足して読む表(ドメイン名か登録名) */
  readsFrom?: string[];
};

/** domain.json の cache */
export type DomainCacheReadsDeclaration = {
  reads?: Record<string, DomainCacheReadDeclaration>;
};
