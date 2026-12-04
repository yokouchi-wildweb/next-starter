// src/lib/inAppBrowser/index.ts
// アプリ内ブラウザの見分けと通常のブラウザで開き直す手段(純粋な関数だけ。client と server のどちらでも読める)。詳細: ./README.md
export {
  detectInAppBrowser,
  type InAppBrowserApp,
  type InAppBrowserDetection,
  type InAppBrowserOs,
  type InAppBrowserReopen,
} from "./detect";
export { REOPEN_PARAM, stripReopenMark, withReopenMark } from "./reopenMark";
