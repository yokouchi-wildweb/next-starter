// 管理の画面の表示名の表の検査。
// - 種別の表示名(config の kindLabels)= lib の MESSAGE_KINDS と同じ 7 つ・同じ順(送信の一覧の種別の絞りがこの順で出す)。管理画面は adminLabel、無ければ label
// - 送信チャンネルの表示名 MESSAGE_CHANNEL_LABELS = 上流の送信チャンネルの受け口の label と同じ(送る・一括送信のモーダルと同じ言葉)
// 実行: pnpm test src/domains/core/messaging/constants/labels.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { MESSAGE_KINDS } from "@/lib/messaging";

import { createInAppChannel } from "@/domains/core/messaging/plugs/messagingChannels/inApp/createInAppChannel";
import { createLineChannel } from "@/domains/core/messaging/plugs/messagingChannels/line/createLineChannel";
import { createSmsChannel } from "@/domains/core/messaging/plugs/messagingChannels/sms/createSmsChannel";
import { MESSAGE_CHANNEL_LABELS, messageChannelLabel } from "./channelLabels";
import { messagingConfig, messagingConfigDef } from "../config";
import { messageKindAdminLabel, messageKindAdminOptions, messageKindLabel } from "../presenters";

test("種別の表示名は MESSAGE_KINDS と同じ 7 つ・同じ順、管理画面は adminLabel ?? label、知らない種別は鍵のまま", () => {
  assert.deepEqual(Object.keys(messagingConfig.kindLabels), [...MESSAGE_KINDS]);
  assert.deepEqual(messageKindAdminOptions().map((option) => option.value), [...MESSAGE_KINDS]);
  // 上流の既定の名前は持ち主の既定値で見る(fork は messaging.config.ts の kindLabels で名前を変えてよい)
  assert.equal(messagingConfigDef.defaults.kindLabels.transactional.label, "手続き通知");
  const transactional = messagingConfig.kindLabels.transactional;
  assert.equal(messageKindLabel("transactional"), transactional.label);
  assert.equal(messageKindAdminLabel("transactional"), transactional.adminLabel ?? transactional.label);
  assert.equal(messageKindLabel("nope"), "nope");
  assert.equal(messageKindAdminLabel("nope"), "nope");
});

test("送信チャンネルの表示名は受け口の label と同じ、知らない送信チャンネルは鍵のまま", () => {
  assert.equal(MESSAGE_CHANNEL_LABELS.inApp, createInAppChannel({} as never).label);
  assert.equal(MESSAGE_CHANNEL_LABELS.line, createLineChannel({} as never).label);
  assert.equal(MESSAGE_CHANNEL_LABELS.sms, createSmsChannel({ sender: {} } as never).label);
  assert.equal(messageChannelLabel("push"), "push");
});
