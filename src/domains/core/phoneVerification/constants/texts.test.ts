// src/domains/core/phoneVerification/constants/texts.test.ts
//
// 次に送れる時までの待ち時間の文(秒・分・時間の境と切り上げ)
// 実行: pnpm test src/domains/core/phoneVerification/constants/texts.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { sendAgainText } from "./texts";

const NOW = new Date("2030-01-01T00:00:00Z");
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

test("待ち時間は 1 分未満は秒、1 時間未満は分、ほかは時間で、切り上げて言う(0 とは言わない)", () => {
  const cases: [number, string][] = [
    [-5 * SECOND, "1秒後"],
    [0, "1秒後"],
    [1, "1秒後"],
    [29.2 * SECOND, "30秒後"],
    [59 * SECOND, "59秒後"],
    [59.5 * SECOND, "約1分後"],
    [MINUTE, "約1分後"],
    [MINUTE + 1, "約2分後"],
    [59 * MINUTE, "約59分後"],
    [59 * MINUTE + SECOND, "約1時間後"],
    [HOUR, "約1時間後"],
    [HOUR + SECOND, "約2時間後"],
    [24 * HOUR, "約24時間後"],
  ];
  for (const [wait, expected] of cases) {
    assert.equal(sendAgainText(new Date(NOW.getTime() + wait), NOW), `続けて送信できません。${expected}にもう一度お試しください。`);
  }
});
