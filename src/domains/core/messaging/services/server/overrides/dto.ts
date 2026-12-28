// src/domains/core/messaging/services/server/overrides/dto.ts
//
// テキストの編集の返す形と入力(型だけ。client の service も型で読む)。
// 送信チャンネル = 連絡のカテゴリーの送信チャンネル(fork のカテゴリーの上書きの後)。欄 = 連絡のレイアウトの欄のうちカテゴリーの送信チャンネルで使う物の全部(既定で全部直せる、D132)を
// レイアウトの宣言の順に平たく並べ、欄ごとに使う送信チャンネルを持つ(送信チャンネルのタブは欄の channels で絞る)

import type { MessageVarEntry, MessageFieldSpec, MessageLayoutSummary } from "@/lib/messaging";

/** 連絡の送信チャンネル 1 つ(カテゴリーの送信チャンネルの順) */
export type AdminOverrideChannel = {
  key: string;
  /** 送信チャンネルの表示名(送信チャンネルの受け口の label) */
  label: string;
};

/** 編集できる連絡の一覧の 1 行 */
export type AdminOverrideMessageSummary = {
  key: string;
  /** 連絡の名前(定義の label、fork の上書きの後。画面は鍵でなくこれを出す、D46) */
  label: string;
  /** いつ送られるかの短い説明(定義の description、無ければ null。D247) */
  description: string | null;
  /** 最後に編集した日時(その連絡の行の updatedAt の最新、ISO。行が無ければ null。D247) */
  lastEditedAt: string | null;
  /** 最後に編集した人の表示名(引けない・システムの書き込みは null) */
  lastEditedBy: string | null;
  kind: string;
  /** カテゴリー(取引の連絡は無い = null) */
  category: string | null;
  /** カテゴリーの表示名(受け口の label。受け口に無ければ null) */
  categoryLabel: string | null;
  /** カテゴリーの送信チャンネル(届ける送信チャンネル) */
  channels: AdminOverrideChannel[];
  /** 直せる欄の数 */
  editableCount: number;
  /** 直した欄の数(使えない行も含む) */
  editedCount: number;
  /** 使えない行の数(版を移せない・今の検査を通らない。送る時はコードの値、行は残る) */
  unusableCount: number;
  /** コードが直した後に変わった欄の数 */
  codeChangedCount: number;
};

/** 欄の宣言(レイアウトの欄の宣言から送信チャンネルの印を除いた物: 型・見出し・仮の文・必須と型ごとの約束) */
export type AdminOverrideFieldSpec = Omit<MessageFieldSpec, "channels">;

/** 欄 1 つ(直せる欄 = レイアウトの欄のうちカテゴリーの送信チャンネルで使う物の全部(adminEditableOnly があればその中)、または使えない・直せなくなった行) */
export type AdminOverrideField = {
  /** 欄の道(レイアウトの欄の鍵。使えない行は保存した時の鍵のまま) */
  path: string;
  /** 欄の宣言(レイアウトに無い欄の行は null) */
  spec: AdminOverrideFieldSpec | null;
  /** この欄を使う送信チャンネル(カテゴリーの送信チャンネルの中、カテゴリーの送信チャンネルの順。使えない行は空) */
  channels: string[];
  /** 今も直せる欄か(false = 直せなくなった・使えない行。既定に戻すだけできる) */
  editable: boolean;
  /** 今のコードの値(定義の values の欄、fork の override を重ねた後) */
  codeValue: unknown;
  /** 管理画面の値(行が無ければ null) */
  value: unknown;
  /** 送る時に使う値(当てられる管理画面の値、無ければコードの値) */
  effective: unknown;
  /** 行がある */
  edited: boolean;
  /** 直した時のコードの値と今のコードの値が違う */
  codeChanged: boolean;
  /** 行を当てられない(レイアウトの版を移せない・今の検査を通らない。送る時はコードの値) */
  unusable: boolean;
  /** 使えない理由 */
  problem: string | null;
  updatedAt: string | null;
};

export type AdminOverrideMessageDetail = {
  key: string;
  /** 連絡の名前(定義の label、fork の上書きの後。画面は鍵でなくこれを出す、D46) */
  label: string;
  kind: string;
  /** カテゴリー(取引の連絡は無い = null) */
  category: string | null;
  /** カテゴリーの表示名(受け口の label。受け口に無ければ null) */
  categoryLabel: string | null;
  /** 使ってよい {{鍵}}(vars は秘密を除く・共通の文脈・provides) */
  allowedKeys: string[];
  /**
   * 埋め込み情報の一覧(部品 VarTags が読む): 共通 + 当たる enrichers(日本語の別名つき)+ この連絡の vars(秘密を除く。
   * source "own"、別名なし = 鍵で書く)
   */
  vars: MessageVarEntry[];
  /** カテゴリーの送信チャンネル(届ける送信チャンネル、欄はこの順) */
  channels: AdminOverrideChannel[];
  fields: AdminOverrideField[];
};

/** まとめての保存の 1 欄(fieldPath = 今の版の欄の鍵): 値を入れるか、元の文言に戻す(reset) */
export type SaveMessageOverrideFieldChange = { fieldPath: string; value: unknown } | { fieldPath: string; reset: true };

/** まとめての保存(D132 の 1 回の保存。1 つの取引で、どれかが誤りなら何も書かない) */
export type SaveMessageOverrideInput = { fields: SaveMessageOverrideFieldChange[] };

/** まとめての保存の 400 の details(code override_fields_invalid): 欄の鍵 → 理由 */
export type SaveMessageOverrideErrorDetails = { fields: Record<string, string> };

/**
 * プレビューの結果(D86)。html = 連絡の描き方で描いた HTML(文字の欄に data-field="<欄の鍵>")、送信チャンネルにプレビューが無ければ null。
 * layout / values / summary = レイアウトの鍵・その送信チャンネルが使う欄の中身(保存した値と下書きを重ねた物、印なし、{{鍵}} のまま)・要約
 * (お知らせは client のレイアウトの描き方 layoutInApps で描く)。要約を作れなければ summary null と cannotRender に理由
 */
export type MessageOverridePreview = {
  channel: string;
  html: string | null;
  text: string | null;
  layout: string;
  values: Record<string, unknown>;
  summary: MessageLayoutSummary | null;
  cannotRender: string | null;
};
