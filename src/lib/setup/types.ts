// src/lib/setup/types.ts
// 外部サービスのセットアップ定義(SetupService)の型。定義は字面だけで書き、道具が構文木で読む(実行しない)。値は持たない

import type { SETUP_CATEGORIES } from "./categories.mjs";

/** 定義が出る条件。どれにも当たらない定義は「使っていない」として出す(印なし) */
export type SetupNeed = {
  /** 選択表で選ばれていれば出す実装の名前 "<口>.<実装>"(例 "mail.resend") */
  backend?: readonly `${string}.${string}`[];
  /** 開いていれば出す機能(機能を閉じる規則の名前、src/featureGate/rules/<名前>.ts) */
  feature?: readonly string[];
  /** 常に出す(どのリポも要るサービス) */
  always?: true;
  /**
   * 用途が 1 つでも開いていれば出す外部の提供元の名前(lib authBackend の増設点 connectionProviders の項目の名前、例 "google")。
   * 開いた用途の判定は auth の持ち物で、lib は名前だけ持つ(事実は pnpm ops setup status が集めて渡す)
   */
  connection?: readonly string[];
  /**
   * 入っていれば出す messaging の送信チャンネル(点 messagingChannels の項目の名前 = 鍵)。"<鍵>"(例 "push")か、送る業者まで絞る "<鍵>.<業者>"(例 "sms.twilio"。
   * 業者 = 送信チャンネルの項目の provider。業者を替えたリポでは出ない)。入っているかは messaging の持ち物で、lib は名前だけ持つ(事実は pnpm ops setup status が集めて渡す)
   */
  messagingChannel?: readonly string[];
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
  /** この段の env ファイルでは値が無くても足りないとしない(無ければ別の値に落ちる物)。落ち先は fallback に書く */
  optionalIn?: readonly SetupEnvStage[];
  /** この段の env ファイルで手元の URL(localhost・127.0.0.1 など)を指す値は足りないとする(公開の URL が要る物) */
  publicUrlIn?: readonly SetupEnvStage[];
  /** optionalIn の段で値が無い時に出す注意 1 行(何に落ちるか) */
  fallback?: string;
};

/** env ファイルの段: .env.development = development、.env.production = production */
export type SetupEnvStage = "development" | "production";

/** セットアップ定義の区分(状況の表の行)。名前の正は語彙 ./categories.mjs の SETUP_CATEGORIES で、ここはそこから導くだけ */
export type SetupCategory = (typeof SETUP_CATEGORIES)[number]["id"];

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
  /** 表の採用サービスに出す短い名前(例 "Neon"・"Resend")。title は長い見出しで、未設定の内訳に出す */
  label: string;
  /** 区分(状況の表の行。語彙 SETUP_CATEGORIES のどれか) */
  category: SetupCategory;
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
