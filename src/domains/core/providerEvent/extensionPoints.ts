// src/domains/core/providerEvent/extensionPoints.ts
// 提供元の出来事の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md
// 増設点は持たない(汎用の受け口と処理の項目は 02-5)

// 常設(どの機能の規則にも載らず常に開く、明示の宣言): 連絡の webhook は門を持たず(連絡は常設)、決済・LINE の webhook も
// 受け取りの記録をこの表に書くので、どれか 1 つでも開いている間は表が要る。規則の domains に載せると地区の地図の生成で止まる
export const alwaysOpen = true;
