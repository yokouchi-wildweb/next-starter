// src/domains/core/demo/extensionPoints.ts
// src/domains/core/demo の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md
// 拡張点は持たない(新しいデモ利用者に行を足すのは user の点 userLifecycle の項目、節目 created で event.via === "demo")。
// 常設(どの機能の規則にも載らず常に開く、明示の宣言 D22・D53)。規則の domains に載せると地区の地図の生成で止まる

export const alwaysOpen = true;
