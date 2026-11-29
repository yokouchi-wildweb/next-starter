// src/app/guard.ts
//
// root の範囲(全ページを覆う)。子の範囲の guard.ts は最寄りの親の extend で作る(親子 AND、狭めるだけ)。
// 方針の値は export しない(export は Guard / createLoader / guardMetadata / extend の 4 つ)。設計: src/lib/pageGuard/README.md
// 2 つ目の引数 = 範囲の守りを待つ間の既定(全部の範囲が継ぐ。ScreenWait の 1 行スイッチ、fork は .replace で替える、D148)

import "server-only";

import { ScreenWait } from "@/app/_layout/ScreenWait";
import { defineRootGuard } from "@/wiring/pageGuard";

export const { Guard, createLoader, guardMetadata, extend } = defineRootGuard({ access: "public" }, { wait: ScreenWait });
