// src/lib/dataMigration/components/DataMigrationModal/types.ts
// データ移行モーダル関連の型定義

import type { ExportField } from "../ExportSettingsModal";

// ----------------------------------------------------------------------------
// インポート処理関連
// ----------------------------------------------------------------------------

/** チャンク単位のインポート結果 */
export type ChunkResult = {
  chunkName: string;
  domain: string;
  success: boolean;
  recordCount: number;
  error?: string;
  /** サーバーの返事が届かなかった失敗（書き込みは終わっていて、DB に入っているかもしれない） */
  maybeWritten?: true;
};

/** ドメイン単位のインポート結果 */
export type DomainImportResult = {
  domain: string;
  totalRecords: number;
  successfulChunks: number;
  failedChunks: number;
};

/** ドメインの種類（取り込みの順: related → main → hasMany → junction） */
export type ImportDomainType = "main" | "related" | "junction" | "hasMany";

/** 途中で止まったために流さなかったチャンク */
export type NotRunChunk = {
  domain: string;
  chunkName: string;
};

/** インポート全体の結果 */
export type ImportResultData = {
  /** DB に入ったレコード数（成功したチャンクの合計） */
  totalRecords: number;
  successfulChunks: number;
  failedChunks: number;
  chunkResults: ChunkResult[];
  domainResults?: DomainImportResult[];
  isMultiDomain?: boolean;
  /** 止まった原因のチャンク（最初に失敗したチャンクで全体を止める。全部成功なら null か省略） */
  stoppedAt?: ChunkResult | null;
  /** 止まったために流さなかったチャンク */
  notRunChunks?: NotRunChunk[];
};

/** インポート進捗状態 */
export type ImportProgress = {
  currentDomain?: string;
  currentDomainIndex?: number;
  totalDomains?: number;
  currentChunk: number;
  totalChunks: number;
  currentChunkName: string;
};

// ----------------------------------------------------------------------------
// マニフェスト
// ----------------------------------------------------------------------------

/** マニフェスト v1.0（単一ドメイン） */
export type ManifestV1 = {
  version: "1.0";
  domain: string;
  totalRecords: number;
  chunkCount: number;
};

/** マニフェストのドメイン情報（v1.1） */
export type ManifestDomainInfo = {
  name: string;
  type: ImportDomainType;
  totalRecords: number;
  chunkCount: number;
};

/** マニフェスト v1.1（複数ドメイン） */
export type ManifestV1_1 = {
  version: "1.1";
  mainDomain: string;
  domains: ManifestDomainInfo[];
};

// ----------------------------------------------------------------------------
// コンポーネント Props
// ----------------------------------------------------------------------------

/** hasMany ドメイン情報 */
export type HasManyDomainInfo = {
  /** ドメイン名（snake_case） */
  domain: string;
  /** ラベル */
  label: string;
};

/** DataMigrationModal の Props */
export type DataMigrationModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** ドメイン名（API 呼び出し用） */
  domain: string;
  /** フィールド情報 */
  fields: ExportField[];
  /** ドメインの表示名 */
  domainLabel: string;
  /** 検索パラメータ（URL クエリ文字列形式） */
  searchParams?: string;
  /** インポートで DB が変わったときのコールバック（途中で止まった場合も、入ったか入ったかもしれないチャンクがあれば呼ぶ。一覧の再取得用） */
  onImportSuccess?: () => void;
  /** リレーションが存在するか（エクスポート時に「リレーションを含める」オプションを表示） */
  hasRelations?: boolean;
  /** hasMany ドメイン情報（エクスポート時に選択可能） */
  hasManyDomains?: HasManyDomainInfo[];
  /** 取り込み中のページの移動・再読み込みを未保存の守り(lib/unsavedGuard)で止めるか(既定 true) */
  guardUnsaved?: boolean;
};

/** ExportTabContent の Props */
export type ExportTabContentProps = {
  domain: string;
  fields: ExportField[];
  searchParams?: string;
  onOpenChange: (open: boolean) => void;
  hasRelations?: boolean;
  hasManyDomains?: HasManyDomainInfo[];
};

/** ImportTabContent の Props */
export type ImportTabContentProps = {
  domain: string;
  imageFields: string[];
  fields: ExportField[];
  onOpenChange: (open: boolean) => void;
  onImportSuccess?: () => void;
  /** 取り込み中の未保存の守り(既定 true) */
  guardUnsaved?: boolean;
};

// Re-export for convenience
export type { ExportField };
