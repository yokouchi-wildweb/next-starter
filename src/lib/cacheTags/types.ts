// src/lib/cacheTags/types.ts — 共有の読みの決まりの表の型(生成物 src/registry/cacheRuleRegistry.ts、pnpm generate cache が全部の宣言から書く)。
// 宣言の置き場(D156): 登録の標準の読み = entities/<登録名>/entity.json の cache、ドメインの手書きの読み = domain.json の cache.reads。
// キャッシュタグは 2 段(D155): 登録 "<登録>"・行 "<登録>:<id>"・登録の全部の行 "<登録>:*"。表は登録の名前だけを持ち、段は lib が組む。

/** tagged = 書き込みでキャッシュタグを消す / ttl = 書き込みで消さず寿命で切れる */
export type CacheRuleKind = "tagged" | "ttl";

/** cacheLife の preset か秒の寿命(expire 必須)。寿命の上限は config の maxLifeSeconds */
export type CacheRuleLife = "minutes" | "hours" | "days" | "weeks" | "max" | { stale?: number; revalidate?: number; expire: number };

/** 1 つの読みの決まり */
export type CacheRule = {
  kind: CacheRuleKind;
  life: CacheRuleLife;
  /** この読みを消す書き込みの登録(広げた後、名前順。登録の標準の読みは自分が先頭)。ttl は空 */
  tags: readonly string[];
};

export type CacheRuleTable = {
  /** 登録名 → その登録の標準の読み(get・list・search・count)の決まり */
  registrations: Readonly<Record<string, CacheRule & { domain: string }>>;
  /** "<ドメイン>.<名>" → ドメインの手書きの読み(cached.define)の決まり */
  reads: Readonly<Record<string, CacheRule>>;
  /** 書き込みでキャッシュタグを投げる登録(どれかの tagged の読みの tags に名のある登録、名前順) */
  invalidated: readonly string[];
  /** 全部の登録 → その登録のドメイン(宣言の無い登録も。cached.define が "<ドメイン>.<名>" を引く) */
  owners: Readonly<Record<string, string>>;
  /** SQL の表の名前 → その登録(Neon の全部の登録、結びの登録も)。db の入口が書いた表の名前から登録を引く(D163) */
  tables: Readonly<Record<string, string>>;
  /**
   * 外部キーの連鎖(onDelete・onUpdate の CASCADE・SET NULL・SET DEFAULT)の親の登録 → 子の登録(孫まで、名前順)。
   * 親の書き込みの印が子の登録と子の全部の行の印も積む(D170)
   */
  cascades: Readonly<Record<string, readonly string[]>>;
};
