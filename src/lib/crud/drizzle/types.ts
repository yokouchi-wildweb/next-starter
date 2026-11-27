// src/lib/crud/drizzle/types.ts

import type { CrudCacheTagsOption } from "./cacheTags";
import type { SQL } from "drizzle-orm";
import type { PgTable, AnyPgColumn } from "drizzle-orm/pg-core";
import type { AuditRecorder } from "@/lib/audit";
import type {
  CrudServiceBaseOptions,
  BelongsToRelation,
  BelongsToManyObjectRelation,
  CountableRelation,
  HasManyRelation,
} from "../types";
import type { db } from "@/lib/drizzle";

import type { CrudCollectionConfig } from "../collections/types";
import type { CrudStorageBinding } from "../storageIntegration/types";

/**
 * Drizzle トランザクション型。
 * db.transaction() のコールバック引数から推論。
 */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * db または tx のどちらでも使える実行コンテキスト型。
 */
export type DbExecutor = typeof db | DbTransaction;

export type BelongsToManyRelationConfig<TData extends Record<string, any>> = {
  /**
   * ドメインエンティティ上で利用するフィールド名。
   * e.g. sampleTagIds
   */
  fieldName: Extract<keyof TData, string>;
  /**
   * 中間テーブルそのもの。
   */
  throughTable: PgTable;
  /**
   * 中間テーブルの現ドメインIDカラム。
   */
  sourceColumn: AnyPgColumn;
  /**
   * 中間テーブルの関連ドメインIDカラム。
   */
  targetColumn: AnyPgColumn;
  /**
   * insert 用に利用する現ドメインIDカラム名。
   */
  sourceProperty: string;
  /**
   * insert 用に利用する関連ドメインIDカラム名。
   */
  targetProperty: string;
};

/**
 * Drizzle固有の追加WHERE条件オプション。
 * search / searchWithDeleted で WhereExpr DSL では表現できない
 * Drizzle SQL条件（サブクエリ、EXISTS、JSONB演算子等）を注入する。
 */
export type ExtraWhereClause = {
  extraWhere?: SQL;
};

/**
 * Drizzle固有の追加ORDER BY条件オプション。
 * search / searchWithDeleted で OrderBySpec（カラム名ベース）では表現できない
 * Drizzle SQL式（COALESCE、CASE等の計算式）によるソートを注入する。
 * 指定時は orderBy より優先され、orderBy はタイブレークとして後続に適用される（searchRank の句があればその後ろ、末尾は id）。
 * サーバー専用（SQL オブジェクトは HTTP で渡せないため /api/[domain]/search には出さない）。
 */
export type ExtraOrderByClause = {
  extraOrderBy?: SQL[];
};

/**
 * bulk 系操作（bulkDeleteByIds / bulkDeleteByQuery / bulkUpdateByIds / bulkUpdate / bulkUpsert）の
 * 監査ログ記録モード。
 *
 * - "aggregate": 件数 + サンプル ID + 条件スナップショットを 1 行に集約（既定）
 * - "detail":    各レコードに対して個別に記録（個別 select が必要なためコスト大）
 * - "off":       bulk 操作については一切記録しない
 *
 * ドメインの性質に応じて選ぶ。重要データ（user / payment 等）は detail、
 * 大量ログ（analytics 等）は aggregate ないし off を選択する。
 */
export type BulkAuditMode = "aggregate" | "detail" | "off";

/**
 * createCrudService に渡す監査ログ設定。
 *
 * 実体の recorder（auditLogger）は domains/core/auditLog 側にあるため、
 * 呼び出し側が DI で渡す（lib→features 違反を回避するため）。
 *
 * - enabled: false の場合は audit hook を一切呼び出さない（性能影響ゼロ）
 * - targetType: audit_logs.target_type に保存される値。ドメイン名と揃える
 * - actionPrefix: action 名の先頭。例: "user" → "user.created" / "user.updated" / "user.deleted"
 * - trackedFields: 差分検出対象の絞り込み。省略時は全フィールド（denylist 適用後）
 * - bulkMode: bulk 操作の記録モード（既定: aggregate）
 * - retentionDays: ログ保持日数（省略時は recorder 既定）
 * - strict:    true（既定）で失敗時 throw、false で dead-letter 退避（best-effort）
 */
export type AuditConfig = {
  enabled: boolean;
  targetType: string;
  actionPrefix: string;
  trackedFields?: readonly string[];
  bulkMode?: BulkAuditMode;
  retentionDays?: number;
  strict?: boolean;
  recorder: AuditRecorder;
};

export type CrudServiceOptions<TData extends Record<string, any>> = CrudServiceBaseOptions<TData> & {
  /**
   * このサービスの登録の身元 = 登録名(登録表 src/registry/serviceRegistry.ts の鍵、entities/<登録名>/ のフォルダ名。
   * 表 1 つのドメインは登録名 = ドメイン名)。必須(D127): 共有の読みの決まり(宣言の表)とキャッシュタグはこの名前で引く。
   * 生成する土台は pnpm generate domain が書き、手書きの土台は自分で書く。空は投げる
   */
  registration: string;
  belongsToManyRelations?: Array<BelongsToManyRelationConfig<TData>>;
  /**
   * withRelations オプション用: belongsTo リレーション設定。
   * 外部キーからリレーション先のオブジェクトを取得する。
   */
  belongsToRelations?: BelongsToRelation[];
  /**
   * withRelations オプション用: belongsToMany のオブジェクト展開設定。
   * 中間テーブルを経由してリレーション先のオブジェクト配列を取得する。
   */
  belongsToManyObjectRelations?: BelongsToManyObjectRelation[];
  /**
   * withRelations オプション用: hasMany リレーション設定。
   * 親→子方向のリレーションを展開し、子レコードの配列を取得する。
   */
  hasManyRelations?: HasManyRelation[];
  /**
   * withCount オプション用: カウント取得対象のリレーション設定。
   */
  countableRelations?: CountableRelation[];
  /**
   * reorder メソッド用: sortOrder カラム。
   * 設定するとドラッグ&ドロップでの並び替えが可能になる。
   * Fractional Indexing（文字列ベース）を使用。
   */
  sortOrderColumn?: AnyPgColumn;
  /**
   * 監査ログ設定。指定すると CRUD 操作が自動的に audit_logs に記録される。
   * recorder は domains/core/auditLog の `auditLogger` を渡す。
   */
  audit?: AuditConfig;
  /**
   * ファイル台帳との連動（storage:// の ref を持つメディア列）。domains/core/storageObject の
   * storageBindingFor(...) を渡す。指定すると、create / update / upsert / 物理削除 / duplicate で
   * 業務行の書き込みと同じ TX の中で台帳に紐付け・解除し、bulkUpdate* / bulkUpsert でメディア列を
   * 変える呼び出しを拒否する。指定しないサービスの挙動は変わらない。
   * 詳細: src/lib/crud/storageIntegration/README.md
   */
  storage?: CrudStorageBinding;
  /**
   * 登録どうしの集まり（主の 1 行に属する従属の登録の行の集まり）。項目ごとに従属のサービス・主への参照列・
   * ref 列・並びの列・最大件数・最小件数を宣言する。指定すると、create / update / upsert で項目の配列（ref の並び）を
   * 主の行の書き込みと同じ TX の中で従属のサービスを通して差分同期し（省略 = 維持、[] = 全部消す、
   * 重複・最大件数の超過・最小件数の不足は 400。minItems の項目は create の省略を [] とみなし、upsert の省略は
   * 書いた後に従属の件数で検査する）、bulkUpdate* / bulkUpsert / replaceByQuery で項目に値を入れる呼び出しを拒否する。
   * 指定しないサービスの挙動は変わらない。単独で同期するときは syncCollection
   */
  collections?: CrudCollectionConfig[];
  /**
   * systemUpdate / systemBulkUpdateByQuery（特権書き込み）で書き込みを許可する
   * カラムの宣言（fail-closed allowlist）。
   * Create/Update Zod スキーマから除外されたシステム管理カラム（ended_at, sort_order 等）を
   * parseUpdate をバイパスしてサービス層から書き込むための唯一の経路。
   * - 未宣言（省略/空）のサービスでは system 系メソッドは常に throw する
   * - 宣言外のキーを渡した呼び出しも throw する（Zod との二重管理はせず、宣言＝自己文書化）
   * - プロパティ名・DB カラム名のどちらでも指定可。存在しないカラム名はサービス生成時に throw
   * - 汎用 HTTP ルート（/api/[domain]）には配線されない。HTTP 入力の安全網は従来どおり Zod strip
   */
  systemColumns?: readonly string[];
  /**
   * リクエストスコープメモ化（既定: false）。
   * true にすると get(id)（オプションなし呼び出しのみ）が同一サーバーリクエスト内で
   * メモ化され、同じ行の重複クエリが1回に圧縮される。全書き込みメソッドは完了時に
   * メモを自動破棄するため read-your-writes は維持される。
   * createCrudService を経由しない生SQL書き込みをした場合のみ
   * `service.invalidateRequestMemo()` を直後に呼ぶこと。
   * リクエストスコープ外（cron / CLI）では自動的に素通しになる。
   * 対象基準・注意点: src/lib/requestMemo/README.md
   */
  requestMemo?: boolean;
  /**
   * 共有の読みのキャッシュタグ(src/lib/cacheTags)を書き込みで積む(既定: 積まない)。
   * domain = キャッシュタグの名前 = 登録名(登録の entity.json の cache の宣言を持つ登録。生成器が書く)。
   * 書き込みのメソッドが終わりに `<domain>` と行のキャッシュタグ `<domain>:<id>`(id の分からない書き込みは行の全部のキャッシュタグ
   * `<domain>:*`)を積み、入口(routeFactory・cron)が要求の終わりにまとめて消す。
   * createCrudService を経由しない生 SQL の書き込みの後は `service.markCacheTags(ids?)` を呼ぶ。
   */
  cacheTags?: CrudCacheTagsOption;
};
