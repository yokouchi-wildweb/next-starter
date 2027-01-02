// src/config/lib/webTracking.config.ts
// ブラウザの解析の関門の設定の上書き(@lib-config/webTracking)。値はリテラルで書く。キーと既定: src/lib/webTracking/config.ts
// 区分 measurement(計測)・ads(広告の成果)・recording(画面の録画)に "off" | "consent" | "always" を書く
// URL に載る自分の鍵の引数があれば secretParams に名前を足す(解析の業者へ渡す URL から消える)
// 例: `export default { measurement: "consent" } satisfies WebTrackingOverride;`
import type { WebTrackingOverride } from "@/lib/webTracking";

export default {} satisfies WebTrackingOverride;
