// src/domains/core/auth/config.ts
// 認証の設定(既定 + 上書き)。上書きは src/config/domains/auth.config.ts(このファイルだけが読む)。
// 置き方: src/config/README.md。合成: @/lib/defineConfig。fork 独自の鍵は上書きで `export type Extra = { <鍵>: <型> }` を宣言して値を書く(authConfig.<鍵> で読める)
// ほかの置き場: サインアップの入切 = 門番の規則 signup・mode = user/config.ts の signupMode・セッション Cookie = lib/jwt・メールチェック = lib/spamGuard・
// reCAPTCHA の閾値 = lib/routeFactory の設定(src/lib/routeFactory/config.ts、上書き src/config/lib/routeFactory.config.ts)

import override, { type Extra } from "@/config/domains/auth.config";
import type { LoginFailureCode } from "@/domains/core/auth/constants/loginFailure";
import type { RoleCategory } from "@/domains/core/user/constants";
import { defineConfig, type OverrideOf, type WithExtra } from "@/lib/defineConfig";

/**
 * Hide My Email（Apple「メールを非公開」）検知時のアクション
 * - disabled: チェックなし
 * - block: 検知時にサイレントブロック（メール送信しない）
 * - challenge: 検知時にreCAPTCHA v2チャレンジを要求
 */
export type HideMyEmailAction = "disabled" | "block" | "challenge";

/**
 * 退会した人が戻った時(D63、全入口に共通の 1 か所の判断。本人を確かめた後):
 * - rejoin: 同じ利用者(同じ users.id)に戻す。本登録フォーム(前の名前が初期値・規約の同意は取り直し・宣伝の同意は新しく聞く)を通る
 * - refuse: 断る(文言 withdrawnRefusal と問い合わせの道)
 */
export type WithdrawnPolicy = "rejoin" | "refuse";

/** 提供元 × 用途の設定 1 つ(D54 (3)): enabled = 入切、info = 求める情報(省略 = 用途の項目の infoAsked) */
export type ConnectionUseSetting = { enabled: boolean; info?: readonly string[] };

export type AuthConfig = {
  /**
   * ログインの入口の並び(画面に出す順)。名前 = connectionProviders の項目の名前(項目のファイル名)。
   * [] = 使えるログインの組(鍵が揃い connections.<提供元>.login が enabled)の全部を connections の順に。
   * 名前を並べたらその名前だけをその順に(使えない名前は出ない、項目でない名前は警告。読み手 services/server/loginEntries.ts)
   */
  loginEntries: readonly string[];
  signup: {
    /** 認証完了後の遷移先パス */
    afterVerificationPath: string;
    /** 本登録ページに進捗インディケーターを表示する */
    showRegistrationSteps: boolean;
    /** パスワード入力モード: "single"=確認なし, "double"=確認あり */
    passwordInputMode: "single" | "double";
    /** 本登録画面でロール選択を表示するか */
    showRoleSelection: boolean;
    /**
     * 本登録画面で選択可能なロール
     * user カテゴリかつ enabled: true のロールのみ指定可能
     * @see src/domains/core/user/roles/
     */
    allowedRoles: readonly string[];
    /** ロール選択非表示時のデフォルトロール（allowedRoles に含まれている必要あり） */
    defaultRole: string;
    /** ようこその画面の『はじめる』の既定の行き先(登録の流れが行き先を持たない時。サイト内のパス) */
    welcomeDestination: string;
    /**
     * 新規登録の画面の文言(D42 D63、fork の値)。{email} = 送った宛先 / {providers} = 外部の提供元の名前(「、」区切り)
     * - start*: 最初の画面 / sent*: リンクを送った後(同じ画面) / registered*: 本登録済みの人への案内(同じ画面、D86)
     * - continue*: リンクの着地(『続ける』、D65) / linkInvalid: 使えないリンク / register*: 本登録フォーム / rejoin*: 退会者の戻り(D63)
     * - welcome*: ようこそ(D41 D42) / entry*: 事前登録(/entry、D91 (e))
     */
    texts: {
      startEmailLabel: string;
      startSubmitLabel: string;
      sentTitle: string;
      sentBody: string;
      sentRetryLabel: string;
      registeredPassword: string;
      registeredProviders: string;
      registeredNone: string;
      registeredLoginLabel: string;
      registeredForgotLabel: string;
      continueTitle: string;
      continueBody: string;
      continueLabel: string;
      linkInvalid: string;
      backToStartLabel: string;
      registerSubmitLabel: string;
      termsAgreement: string;
      rejoinTitle: string;
      rejoinBody: string;
      welcomeTitle: string;
      welcomeBody: string;
      welcomeLabel: string;
      entryTitle: string;
      entrySubmitLabel: string;
      entrySentBody: string;
    };
    /** Hide My Email 検知時のアクション */
    hideMyEmailAction: HideMyEmailAction;
  };
  /**
   * 自前のパスワード(local の資格、POST /api/auth/local/login)で入れるロールの区分。
   * 既定は管理者の区分だけ。["admin", "user"] で一般の利用者も入れる(ロック・状態・パスワードの確かめは同じ)
   */
  ownPasswordRoleCategories: readonly RoleCategory[];
  /** 退会した人が戻った時の扱い(全入口: メールのリンク・外部ログイン・パスワードのログイン) */
  withdrawn: WithdrawnPolicy;
  /** withdrawn refuse の時に出す文言(message)と問い合わせの道(contactPath、サイト内のパス。null = 出さない) */
  withdrawnRefusal: { message: string; contactPath: string | null };
  /**
   * 外部の提供元のつながりの設定(D54 (3)): 鍵 = 提供元の項目の名前(connectionProviders の項目のファイル名)→ 用途の名前(connectionUses の項目の名前)。
   * 組が使えるのは、提供元がその用途を出せて(提供元の uses か用途の requests)、ここが enabled で、用途の項目のドメインが開いている時だけ。
   * 書いていない組は閉。鍵・秘密は env(提供元の項目の lib の設定)で、ここには書かない。読み手 services/server/connections/catalog.ts
   */
  connections: Readonly<Record<string, Readonly<Record<string, ConnectionUseSetting>>>>;
  /**
   * つないでいるアカウントの一覧の見せ方(D59)。showNames = 提供元の側でのその人の名前(LINE の表示名など、写した時刻つき)を出すか。
   * false = 提供元と結んだ日だけ。読み手 services/server/account/connections.ts
   */
  connectionsDisplay: { showNames: boolean };
  /**
   * アプリ内ブラウザ(LINE・Instagram などの埋め込みの webview)の案内(D64 (3)-(5))。見分けは lib inAppBrowser
   * - banner: ページ全体の案内の帯(根の常駐の項目 plugs/rootMounts/inAppBrowserBanner)を出すか
   * - texts.guide: 今のブラウザで使えない方法の上の案内(部品 InAppBrowserGuide)。{providers} = 使えない方法の名前(「、」区切り)
   * - texts.banner: 帯の文 / texts.reopenLabel: 『外のブラウザで開く』の文言 / texts.iosSteps: 移る手段の無い時(iPhone ほか)の手順の文
   */
  inAppBrowser: {
    banner: boolean;
    texts: {
      guide: string;
      banner: string;
      reopenLabel: string;
      iosSteps: string;
    };
  };
  /**
   * 確かめのリンク(auth.verificationLinks、D8 D83): 新規登録・パスワードの再設定(メールの変更は 02-7)。読み手 services/server/verificationLinks
   * - ttlMinutes: リンクの寿命(分) / resendGapSeconds: 同じ宛先 × 種類の送り直しをあける秒
   * - perEmail: 宛先のメールごとの送る回数の制限(windowSeconds 秒に limit 回、種類ごと)。IP ごとの制限はルートの rateLimit(signupEmail・passwordReset)
   */
  links: {
    ttlMinutes: number;
    resendGapSeconds: number;
    perEmail: { windowSeconds: number; limit: number };
  };
  /** 登録の券(auth.registrationTicket、D77 D91 (b) D83): ttlMinutes = 券と Cookie の寿命(分)。読み手 services/server/registrationTicket */
  registrationTicket: {
    ttlMinutes: number;
  };
  /** 重複登録の警告モーダルの文言(本文は行ごと) */
  rateLimitWarning: {
    title: string;
    bodyLines: readonly string[];
  };
  /**
   * メール + パスワードのログインの文言(D82 D87、fork の値)。応答の code(constants/loginFailure.ts)ごとの文
   * - failures: account_not_found / wrong_password(自前のログインの 401・account-status・再設定の 404 もこの文を返す)
   * - locked: 一時のロック中({minutes} = 残りの分、切り上げ)/ lockedNoTime: 残りの分が分からないロック(選んだ実装の提供元のロック)/
   *   lockedPermanent: 永続のロック(security_locked、再設定では戻らない)。ロック中は wrong_password を出さない
   * - failed: 理由の分からない失敗 / forgotLabel: 再設定への道 / otherMeansHint: ほかの方法(外部のログインの入口)への案内
   */
  login: {
    texts: {
      failures: Record<LoginFailureCode, string>;
      locked: string;
      lockedNoTime: string;
      lockedPermanent: string;
      failed: string;
      forgotLabel: string;
      otherMeansHint: string;
    };
  };
  /**
   * パスワードの再設定の画面の文言(D79 D80、fork の値)。{email} = 送った宛先 / {seconds} = 送り直しまでの秒
   * - forgot*: 再設定のリンクを送る画面 / sent*: 送った後 / resendTooSoon: 送り直しが早い / emailLimited: 宛先ごとの回数の上限 /
   *   notFoundSignupLabel: アカウントが無い時の新規登録への道
   * - reset*: リンクの着地(新しいパスワード、送ると今の端末でログインして行き先へ)/ linkInvalid: 使えないリンク / retryLabel: 送り直しへ
   */
  passwordReset: {
    texts: {
      forgotTitle: string;
      forgotBody: string;
      forgotSubmitLabel: string;
      sentTitle: string;
      sentBody: string;
      resendTooSoon: string;
      emailLimited: string;
      notFoundSignupLabel: string;
      backToLoginLabel: string;
      resetTitle: string;
      resetBody: string;
      resetSubmitLabel: string;
      linkInvalid: string;
      retryLabel: string;
    };
  };
};

const defaults: AuthConfig = {
  loginEntries: [],
  signup: {
    afterVerificationPath: "/signup/register",
    showRegistrationSteps: true,
    passwordInputMode: "single",
    showRoleSelection: false,
    allowedRoles: ["user"],
    defaultRole: "user",
    welcomeDestination: "/",
    texts: {
      startEmailLabel: "メールアドレス",
      startSubmitLabel: "メールアドレスで登録",
      sentTitle: "確認のメールを送りました",
      sentBody: "{email} に登録の続きのリンクを送りました。メールのリンクを開いて登録を続けてください。",
      sentRetryLabel: "別のメールアドレスで登録する",
      registeredPassword: "このメールアドレスは登録済みです。パスワードでログインしてください。",
      registeredProviders: "このメールアドレスは登録済みです。{providers}でログインしてください。",
      registeredNone: "このメールアドレスは登録済みです。",
      registeredLoginLabel: "ログインへ",
      registeredForgotLabel: "パスワードを忘れた方",
      continueTitle: "登録を続けます",
      continueBody: "下のボタンを押すと、登録の手続きに進みます。",
      continueLabel: "続ける",
      linkInvalid: "このリンクは使えません(期限切れか、使用済みです)。もう一度最初からやり直してください。",
      backToStartLabel: "新規登録へ戻る",
      registerSubmitLabel: "登録を完了",
      termsAgreement: "利用規約とプライバシーポリシーに同意する",
      rejoinTitle: "以前のアカウントで再開します",
      rejoinBody: "退会した時に消えたものは戻りません:",
      welcomeTitle: "ようこそ",
      welcomeBody: "ご登録ありがとうございます。さっそくはじめましょう。",
      welcomeLabel: "はじめる",
      entryTitle: "事前登録はこちら",
      entrySubmitLabel: "メールアドレスで事前登録",
      entrySentBody: "{email} に事前登録の続きのリンクを送りました。メールのリンクを開いて登録を続けてください。",
    },
    hideMyEmailAction: "challenge",
  },
  ownPasswordRoleCategories: ["admin"],
  withdrawn: "rejoin",
  withdrawnRefusal: { message: "退会済みのため利用できません。", contactPath: null },
  // 鍵の揃わない提供元は項目の isConfigured が隠す(ここで閉じなくてよい)
  connections: {
    line: { login: { enabled: true }, notify: { enabled: true } },
    x: { login: { enabled: false }, api: { enabled: true } },
    google: { login: { enabled: true } },
  },
  connectionsDisplay: { showNames: true },
  inAppBrowser: {
    banner: false,
    texts: {
      guide: "アプリの中のブラウザでは{providers}でログインできません。外のブラウザで開いてください。",
      banner: "アプリの中のブラウザで開いています。外のブラウザで開くと、すべての機能を使えます。",
      reopenLabel: "外のブラウザで開く",
      iosSteps: "画面のメニュー(「…」や共有のボタン)から「Safari で開く」/「ブラウザで開く」を選ぶか、このページの URL を写して Safari に貼り付けてください。",
    },
  },
  links: {
    ttlMinutes: 60,
    resendGapSeconds: 60,
    perEmail: { windowSeconds: 3600, limit: 5 },
  },
  registrationTicket: {
    ttlMinutes: 60,
  },
  rateLimitWarning: {
    title: "重複したユーザー登録が確認されました。",
    bodyLines: ["同一人物による複数アカウントの作成は", "重大な利用規約違反となります。"],
  },
  login: {
    texts: {
      failures: {
        account_not_found: "このメールアドレスのアカウントはありません",
        wrong_password: "パスワードが違います",
      },
      locked: "ログインの試行回数が多すぎます。{minutes}分後にもう一度お試しください。パスワードの再設定もできます。",
      lockedNoTime: "ログインの試行回数が多すぎます。しばらくしてからもう一度お試しください。パスワードの再設定もできます。",
      lockedPermanent: "セキュリティ上の理由でアカウントがロックされています。サポートまでご連絡ください。",
      failed: "ログインに失敗しました。しばらくしてからもう一度お試しください。",
      forgotLabel: "パスワードを再設定する",
      otherMeansHint: "下のほかの方法でもログインできます。",
    },
  },
  passwordReset: {
    texts: {
      forgotTitle: "パスワードをお忘れですか？",
      forgotBody: "ご登録のメールアドレスを入力してください。パスワードを再設定するリンクをお送りします。",
      forgotSubmitLabel: "再設定のリンクを送る",
      sentTitle: "メールを送りました",
      sentBody: "{email} にパスワードの再設定のリンクを送りました。メールのリンクを開いて、新しいパスワードを設定してください。届かない時は迷惑メールのフォルダもご確認ください。",
      resendTooSoon: "少し時間をおいてから({seconds}秒後)もう一度お試しください。",
      emailLimited: "このメールアドレスへの送信の回数が上限に達しました。しばらくしてからお試しください。",
      notFoundSignupLabel: "新規登録へ",
      backToLoginLabel: "ログイン画面に戻る",
      resetTitle: "新しいパスワードを設定",
      resetBody: "新しいパスワードを入れて『続ける』を押すと、パスワードを変えてログインします。",
      resetSubmitLabel: "続ける",
      linkInvalid: "このリンクは使えません(期限切れか、使用済みです)。もう一度再設定のリンクを送ってください。",
      retryLabel: "再設定のリンクを送り直す",
    },
  },
};

export const authConfigDef = defineConfig(defaults, { label: "auth" });

/** 上書きのファイルの型(`export default { ... } satisfies AuthOverride`)。fork 独自の鍵は上書きの `export type Extra` */
export type AuthOverride<E extends object = Record<never, never>> = OverrideOf<typeof authConfigDef, E>;

/** 合成済みの設定(上流の値 + 上書き、fork が Extra で足した鍵も入る) */
export const authConfig: WithExtra<AuthConfig, Extra> = authConfigDef.compose<Extra>(override);
