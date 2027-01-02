// src/lib/webTracking/types.ts
// ブラウザの解析の区分・関門の値・送り先の約束の型(業者を知らない)

/** 送る物の区分。送り先はどれか 1 つに属し、その区分の許可だけに従う */
export type WebTrackingCategory = "measurement" | "ads" | "recording";

/** 区分の関門の値: 送らない / 同意を待って送る / 同意を待たずに送る */
export type WebTrackingRule = "off" | "consent" | "always";

export type WebTrackingRules = Record<WebTrackingCategory, WebTrackingRule>;

/** 区分ごとの同意の状態。unknown = まだ回答が無い(送らない側として扱う) */
export type WebTrackingConsent = "granted" | "denied" | "unknown";

/** 見られたページ 1 回分 */
export type WebTrackingPage = {
  /** パスと ? の後(例 /items?page=2) */
  path: string;
  /** 完全な URL(# の後は含まない) */
  location: string;
  /** 届ける時点の題名 */
  title: string;
  /** 前のページの完全な URL。最初の表示では document.referrer(無ければ空) */
  referrer: string;
};

/**
 * 送り先 1 つ。呼ぶのは中心(./hub.ts)だけで、許可の判定も中心がする(送り先は許可を読まない)。
 * 順: start は 1 回だけ → stop と resume を 0 回以上。pageView と event は動いている間だけ
 */
export type WebTracker = {
  /** 送り先の名前(全体で一意) */
  name: string;
  category: WebTrackingCategory;
  /** ID などの設定が揃っているか。false の間は何も呼ばれない */
  isConfigured(): boolean;
  /** 区分が初めて許された時。script はここで初めて読み込む。業者の側の自動の page_view は切る */
  start(): void;
  /** 許可が取り消された時。以後、業者の script が自分で送る物も止める */
  stop(): void;
  /** 取り消しの後に、また許された時 */
  resume(): void;
  pageView?(page: WebTrackingPage): void;
  /** trackEvent の届け先(届くのは区分 measurement の送り先だけ) */
  event?(name: string, params?: Record<string, unknown>): void;
};
