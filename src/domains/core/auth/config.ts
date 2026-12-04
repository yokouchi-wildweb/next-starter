// src/domains/core/auth/config.ts
// 認証の設定(既定 + 上書き)。上書きは src/config/domains/auth.config.ts(このファイルだけが読む)。
// 置き方: src/config/README.md。合成: @/lib/defineConfig。fork 独自の鍵は上書きで `export type Extra = { <鍵>: <型> }` を宣言して値を書く(authConfig.<鍵> で読める)
// ほかの置き場: サインアップの入切 = 門番の規則 signup・mode = user/config.ts の signupMode・セッション Cookie = lib/jwt・メールチェック = lib/spamGuard・
// reCAPTCHA の閾値 = lib/routeFactory の設定(src/lib/routeFactory/config.ts、上書き src/config/lib/routeFactory.config.ts)

import override, { type Extra } from "@/config/domains/auth.config";
import type { LoginFailureCode } from "@/domains/core/auth/constants/loginFailure";
import type { ConnectionErrorCode } from "@/domains/core/auth/services/server/connections/flow/errors";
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
    /** /entry(事前登録)から来た人のようこその『entryWelcomeLabel』の既定の行き先(D91 (e)。サイト内のパス) */
    entryWelcomeDestination: string;
    /**
     * 新規登録の画面の文言(D42 D63、fork の値)。{email} = 送った宛先 / {providers} = 外部の提供元の名前(「、」区切り)
     * - start*: 最初の画面 / sent*: リンクを送った後(同じ画面) / registered*: 本登録済みの人への案内(同じ画面、D86)
     * - emailUnavailable: 管理者が削除した(論理削除の)利用者のメールで登録しようとした時の断り(D122、問い合わせの道 = withdrawnRefusal.contactPath)
     * - continue*: リンクの着地(『続ける』、D65) / linkInvalid: 使えないリンク / register*: 本登録フォーム / rejoin*: 退会者の戻り(D63)
     * - welcome*: ようこそ(D41 D42) / entry*: 事前登録(/entry、D91 (e)) / entryWelcome*: /entry から来た人のようこそ(D91 (e))
     * - step*: 本登録フォームの進み具合(showRegistrationSteps。どの入口も 本人確認 → 本登録フォーム → 完了 の 1 本)/ stepsRemaining の {count} = 残りの段の数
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
      emailUnavailable: string;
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
      entryWelcomeTitle: string;
      entryWelcomeBody: string;
      entryWelcomeLabel: string;
      stepIdentityLabel: string;
      stepFormLabel: string;
      stepDoneLabel: string;
      stepsRemaining: string;
      stepsNavLabel: string;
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
   * texts = つないでいるアカウントの画面(部品 Connections)と『ログインしてつなぐ』(部品 ConnectionClaim)の文言(fork の値)。
   *   {time} = 日時 / {provider} = 提供元の名前 / {use} = 用途の名前。errors = 足すのに失敗して戻った時(?connection_error=)のコードごとの文
   */
  connectionsDisplay: {
    showNames: boolean;
    texts: {
      listTitle: string;
      empty: string;
      receivedAt: string;
      grantedSince: string;
      lastLogin: string;
      removeLabel: string;
      removeLastLogin: string;
      removeNotFound: string;
      removeFailed: string;
      addTitle: string;
      addLabel: string;
      errors: Record<ConnectionErrorCode, string>;
      claimTitle: string;
      claimBody: string;
      claimLabel: string;
      claimSkipLabel: string;
      claimInvalid: string;
      claimHeldByOther: string;
      claimLimit: string;
      claimFailed: string;
    };
  };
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
   * - accountUnavailable: 退会した利用者のログイン(メール + パスワード・外部の提供元)を断る文(D124。券もセッションも出さない、戻るのは登録の道だけ)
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
      accountUnavailable: string;
    };
  };
  /**
   * マイページのアカウントの画面の文言(02-7、fork の値)。{email} = 宛先・新しいアドレス / {seconds} = 送り直しまでの秒
   * - details*: アカウント基本情報のメールとパスワードの項目(画面が部品 AccountDetails に値で渡す。タイトル・プロフィール・電話は user の account.texts)
   * - email*: メールの変更・登録(部品 EditEmail と hook useEmailChange の誤りの文)/ continue*: リンクの着地(部品 EmailChangeContinue)
   * - password*: パスワードの設定・変更(部品 EditPassword と hook useSetOwnPassword / useChangeOwnPassword の誤りの文)
   */
  account: {
    texts: {
      detailsEmailLabel: string;
      detailsEmailUnset: string;
      detailsPasswordLabel: string;
      detailsPasswordChange: string;
      detailsPasswordSet: string;
      detailsPasswordNeedsEmail: string;
      backLabel: string;
      emailChangeTitle: string;
      emailRegisterTitle: string;
      emailCurrentLabel: string;
      emailNewLabel: string;
      emailRegisterLabel: string;
      emailPlaceholder: string;
      emailChangeHint: string;
      emailRegisterHint: string;
      emailSubmitLabel: string;
      emailSentTitle: string;
      emailSentBody: string;
      emailRetryLabel: string;
      emailUnchanged: string;
      emailTaken: string;
      emailResendTooSoon: string;
      emailLimited: string;
      emailSendFailed: string;
      continueTitle: string;
      continueBody: string;
      continueLabel: string;
      continueDoneTitle: string;
      continueDoneBody: string;
      continueDoneLabel: string;
      continueLinkInvalid: string;
      continueTaken: string;
      continueRetryLabel: string;
      continueFailed: string;
      passwordSetTitle: string;
      passwordChangeTitle: string;
      passwordLabel: string;
      passwordConfirmLabel: string;
      passwordCurrentLabel: string;
      passwordNewLabel: string;
      passwordNewConfirmLabel: string;
      passwordPlaceholder: string;
      passwordConfirmPlaceholder: string;
      passwordSetSubmitLabel: string;
      passwordChangeSubmitLabel: string;
      passwordSetDone: string;
      passwordChangeDone: string;
      passwordBackLabel: string;
      passwordExists: string;
      passwordEmailRequired: string;
      passwordAccountTaken: string;
      passwordWrongCurrent: string;
      passwordSetFailed: string;
      passwordChangeFailed: string;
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
  /**
   * 切り替えの命令 auth:switch(D61 (2)、services/server/identity/switchCommand.ts)。drainSeconds = 厳しい段に上げた後に待つ秒
   * (配備先の要求の時間の上限 = 走っている要求を流し切る時間。Vercel の関数の最大の実行時間に合わせる。設定の読みのメモの期限は命令が足す)
   */
  switch: {
    drainSeconds: number;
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
    entryWelcomeDestination: "/",
    texts: {
      startEmailLabel: "メールアドレス",
      startSubmitLabel: "メールアドレスで登録",
      sentTitle: "確認のメールを送りました",
      sentBody: "{email} に登録の続きのリンクを送りました。メールのリンクを開いて登録を続けてください。",
      sentRetryLabel: "別のメールアドレスで登録する",
      registeredPassword: "このメールアドレスは登録済みです。パスワードでログインしてください。",
      registeredProviders: "このメールアドレスは登録済みです。{providers}でログインしてください。",
      registeredNone: "このメールアドレスは使われています。お心当たりが無い場合はお問い合わせください。",
      emailUnavailable: "このメールアドレスはご利用いただけません",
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
      entryWelcomeTitle: "事前登録が完了しました",
      entryWelcomeBody: "事前登録ありがとうございます。始まりましたらお知らせします。",
      entryWelcomeLabel: "トップへ",
      stepIdentityLabel: "アカウント認証",
      stepFormLabel: "プロフィール入力",
      stepDoneLabel: "登録完了",
      stepsRemaining: "完了まで 残り{count}ステップ",
      stepsNavLabel: "登録の進捗",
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
  connectionsDisplay: {
    showNames: true,
    texts: {
      listTitle: "つないでいるアカウント",
      empty: "つないでいる外部のアカウントはありません。",
      receivedAt: "名前を受け取った日時: {time}",
      grantedSince: "{time} から",
      lastLogin: "最後のログインの方法",
      removeLabel: "外す",
      removeLastLogin: "最後のログインの方法なので外せません。ほかのログインの方法を足してから外してください。",
      removeNotFound: "このつながりはもうありません。",
      removeFailed: "つながりを外せませんでした",
      addTitle: "アカウントをつなぐ",
      addLabel: "{provider}を{use}につなぐ",
      errors: {
        invalid_state: "つなぐ手続きの有効期限が切れたか、正しくありません。もう一度お試しください。",
        provider_error: "つなぐ先のサービスで問題が起きました。しばらくしてからお試しください。",
        rejected: "つなぐ先のサービスで確認できませんでした。もう一度お試しください。",
        forbidden: "このアカウントではつなげません。",
        held_by_other: "その外部のアカウントは、ほかの利用者につながっています。",
        limit_reached: "この使い方でつなげる数の上限に達しています。",
        not_available: "今はこの組み合わせではつなげません。",
        auth_switch_pending: "ただいまメンテナンス中です。しばらくしてからもう一度お試しください。",
        failed: "つなげませんでした。しばらくしてからお試しください。",
      },
      claimTitle: "外部のアカウントをつなぐ",
      claimBody: "さきほどログインに使った外部のアカウントを、このアカウントにつなぎます。次からはそのアカウントでもログインできます。",
      claimLabel: "つなぐ",
      claimSkipLabel: "つながずに進む",
      claimInvalid: "つなぐ手続きの有効期限が切れたか、もう済んでいます。もう一度、外部のアカウントでログインからやり直してください。",
      claimHeldByOther: "その外部のアカウントは、ほかの利用者につながっています。",
      claimLimit: "この使い方でつなげる数の上限に達しています。",
      claimFailed: "アカウントをつなげませんでした",
    },
  },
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
      accountUnavailable: "このアカウントは利用できません",
    },
  },
  account: {
    texts: {
      detailsEmailLabel: "メールアドレス",
      detailsEmailUnset: "未設定(メールを登録)",
      detailsPasswordLabel: "パスワード",
      detailsPasswordChange: "パスワードを変更",
      detailsPasswordSet: "パスワードを設定",
      detailsPasswordNeedsEmail: "メールを登録すると設定できます",
      backLabel: "戻る",
      emailChangeTitle: "メールアドレスを変更",
      emailRegisterTitle: "メールアドレスを登録",
      emailCurrentLabel: "今のメールアドレス",
      emailNewLabel: "新しいメールアドレス",
      emailRegisterLabel: "メールアドレス",
      emailPlaceholder: "example@example.com",
      emailChangeHint: "入力したアドレスに確認のメールを送ります。メールのリンクを開いて『続ける』を押すと変更が終わります。",
      emailRegisterHint: "入力したアドレスに確認のメールを送ります。メールのリンクを開いて『続ける』を押すと登録が終わります。",
      emailSubmitLabel: "確認のメールを送る",
      emailSentTitle: "確認のメールを送りました",
      emailSentBody: "{email} に確認のリンクを送りました。メールのリンクを開いて『続ける』を押すと切り替わります。",
      emailRetryLabel: "別のメールアドレスにする",
      emailUnchanged: "今と同じメールアドレスです。",
      emailTaken: "このメールアドレスはほかのアカウントで使われています。",
      emailResendTooSoon: "少し時間をおいてから({seconds}秒後)もう一度お試しください。",
      emailLimited: "このメールアドレスへの送信の回数が上限に達しました。しばらくしてからお試しください。",
      emailSendFailed: "確認のメールの送信に失敗しました",
      continueTitle: "メールアドレスを切り替えます",
      continueBody: "下のボタンを押すと、このメールアドレスに切り替わります。",
      continueLabel: "続ける",
      continueDoneTitle: "メールアドレスを変更しました",
      continueDoneBody: "新しいメールアドレス: {email}",
      continueDoneLabel: "アカウントへ",
      continueLinkInvalid: "このリンクは使えません(期限切れか、使用済みです)。もう一度メールアドレスの変更からやり直してください。",
      continueTaken: "このメールアドレスはほかのアカウントで使われています。別のメールアドレスでやり直してください。",
      continueRetryLabel: "メールアドレスの変更へ",
      continueFailed: "メールアドレスを変更できませんでした",
      passwordSetTitle: "パスワードを設定",
      passwordChangeTitle: "パスワードを変更",
      passwordLabel: "パスワード",
      passwordConfirmLabel: "パスワード(確認)",
      passwordCurrentLabel: "今のパスワード",
      passwordNewLabel: "新しいパスワード",
      passwordNewConfirmLabel: "新しいパスワード(確認)",
      passwordPlaceholder: "8文字以上",
      passwordConfirmPlaceholder: "同じパスワードを入力",
      passwordSetSubmitLabel: "パスワードを設定",
      passwordChangeSubmitLabel: "パスワードを変更",
      passwordSetDone: "パスワードを設定しました。次からメールアドレスとパスワードでもログインできます。",
      passwordChangeDone: "パスワードを変更しました。ほかの端末ではログインし直してください。",
      passwordBackLabel: "アカウントへ戻る",
      passwordExists: "パスワードはもう設定されています。",
      passwordEmailRequired: "先にメールアドレスを登録してください。",
      passwordAccountTaken: "このメールアドレスのアカウントはほかの方が使っています。",
      passwordWrongCurrent: "今のパスワードが違います。",
      passwordSetFailed: "パスワードの設定に失敗しました",
      passwordChangeFailed: "パスワードの変更に失敗しました",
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
  switch: {
    drainSeconds: 300,
  },
};

export const authConfigDef = defineConfig(defaults, { label: "auth" });

/** 上書きのファイルの型(`export default { ... } satisfies AuthOverride`)。fork 独自の鍵は上書きの `export type Extra` */
export type AuthOverride<E extends object = Record<never, never>> = OverrideOf<typeof authConfigDef, E>;

/** 合成済みの設定(上流の値 + 上書き、fork が Extra で足した鍵も入る) */
export const authConfig: WithExtra<AuthConfig, Extra> = authConfigDef.compose<Extra>(override);
