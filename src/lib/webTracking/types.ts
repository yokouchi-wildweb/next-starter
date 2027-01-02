// src/lib/webTracking/types.ts
// ブラウザの解析の区分・関門の値・送り先の約束の型(業者を知らない)

/** 送る物の区分。送り先はどれか 1 つに属し、その区分の許可だけに従う */
export type WebTrackingCategory = "measurement" | "ads" | "recording";

/** 区分の関門の値: 送らない / 同意を待って送る / 同意を待たずに送る */
export type WebTrackingRule = "off" | "consent" | "always";

export type WebTrackingRules = Record<WebTrackingCategory, WebTrackingRule>;

export type WebTrackingConfig = WebTrackingRules & {
  /** 値が鍵(使い捨てのリンクの値など)の引数の名前。送り先へ渡す URL から消す */
  secretParams: string[];
};

/** 区分ごとの同意の状態。unknown = まだ回答が無い(送らない側として扱う) */
export type WebTrackingConsent = "granted" | "denied" | "unknown";

/** 見られたページ 1 回分。URL からは鍵の引数(設定 secretParams)を消してある */
export type WebTrackingPage = {
  /** パスと ? の後(例 /items?page=2) */
  path: string;
  /** 完全な URL(# の後は含まない) */
  location: string;
  /** 届ける時点の題名。移った直後でまだ無ければ start には空で渡り、pageView は題名が入るまで待って渡る(2 秒で無ければ空) */
  title: string;
  /**
   * 前のページの完全な URL(無ければ空)。その送り先に初めて届くページでは document.referrer
   * (同意が後から出ても、外のどこから来たかが分かるように)
   */
  referrer: string;
};

/** 始める時に中心が渡す物(送り先は webTracking の設定を自分で読まない) */
export type WebTrackerStartOptions = {
  /** 値が鍵の引数の名前(上流の既定とフォークが足した分)。自分で URL を読む業者に、伏せる名前として教える */
  secretParams: readonly string[];
};

/**
 * 送り先 1 つ。呼ぶのは中心(./hub.ts)だけで、許可の判定も中心がする(送り先は許可を読まない)。
 * 順: start は 1 回だけ → stop と resume を 0 回以上。pageView と event は動いている間だけ。start の後に同じページの pageView が来る(題名を待つ時は少し後)
 */
export type WebTracker = {
  /** 送り先の名前(全体で一意) */
  name: string;
  category: WebTrackingCategory;
  /**
   * 業者の script が自分で今の URL(location・document.referrer)を読み、渡す値を替えられない時に true。
   * 鍵の載った画面では始めず、動いていれば止める。アプリの中の移動では業者が先に URL を読みうるので、伏せる名前(start の secretParams)も業者に教える
   */
  readsUrl?: boolean;
  /** ID などの設定が揃っているか。false の間は何も呼ばれない */
  isConfigured(): boolean;
  /**
   * 区分が初めて許された時。script はここで初めて読み込む。業者の側の自動の page_view は切る。
   * 渡されるページの URL を、script が自分で URL を読む前に業者へ教える
   */
  start(page: WebTrackingPage, options: WebTrackerStartOptions): void;
  /** 許可が取り消された時(と、readsUrl の送り先が鍵の載った画面へ来た時)。以後、業者の script が自分で送る物も止める */
  stop(): void;
  /** 止めた後に、また送ってよくなった時 */
  resume(): void;
  pageView?(page: WebTrackingPage): void;
  /** trackEvent の届け先(届くのは区分 measurement の送り先だけ) */
  event?(name: string, params?: Record<string, unknown>): void;
};
