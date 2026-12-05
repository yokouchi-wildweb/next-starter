// src/lib/setup/types.ts
// 外部サービスのセットアップ定義(SetupService)の型。定義は字面だけで書き、道具が構文木で読む(実行しない)。値は持たない

/** 定義が出る条件。どれにも当たらない定義は「使っていない」として出す(印なし) */
export type SetupNeed = {
  /** 選択表で選ばれていれば出す実装の名前 "<口>.<実装>"(例 "mail.resend") */
  backend?: readonly `${string}.${string}`[];
  /** 開いていれば出す機能(機能を閉じる規則の名前、src/featureGate/rules/<名前>.ts) */
  feature?: readonly string[];
  /** 常に出す(どのリポも要るサービス) */
  always?: true;
};

/** 環境変数の値の手に入れ方 */
export type SetupEnvHow =
  /** 手元で作る値(乱数の鍵など) */
  | "generated"
  /** 定義の run の命令で取ってくる値 */
  | "run"
  /** サービスの管理画面で人が写す値 */
  | "console";

/** 定義が名指す環境変数 1 つ */
export type SetupEnvEntry = {
  /** 値の手に入れ方 */
  how: SetupEnvHow;
  /** 秘密の値か(true = 画面やログに出さない) */
  secret: boolean;
};

/** 人にしかできない場面(エージェントが代われない所) */
export type HumanOnlyScene =
  /** サービスへのログイン・アカウント作成 */
  | "login"
  /** 本人確認 */
  | "identity"
  /** 支払いの登録 */
  | "payment"
  /** 規約などへの同意 */
  | "consent";

/** 外部サービス 1 つのセットアップ定義。定義の名前 = 項目のファイル名(<持ち主>/plugs/setupServices/<サービス>.ts) */
export type SetupService = {
  /** 定義の見出し(1 行) */
  title: string;
  /** 定義が出る条件 */
  need: SetupNeed;
  /** この定義の前に済ませる定義の名前 */
  after?: readonly string[];
  /** 準備で埋める環境変数: 名前 → 手に入れ方と秘密か */
  env: Readonly<Record<string, SetupEnvEntry>>;
  /** 値を取ってくる命令(無ければ人が写す) */
  run?: string;
  /** 準備が済んだかを確かめる命令 */
  check?: string;
  /** サービスの管理画面の URL */
  console?: string;
  /** 人にしかできない場面(無ければ空の配列) */
  humanOnly: readonly HumanOnlyScene[];
  /** 手順の文書の住所 docs/setup/services/<サービス>.md(#見出し を付けてもよい) */
  guide: string;
};
