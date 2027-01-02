// src/lib/mail/override.ts
// メールの口の差し替え口: send() は getMailAdapter() で選んだ実装を得る。テストは setMailAdapterOverride で偽物(./fake.ts)を入れる(null で戻す)。
// 送れる adapter を外へ出さないため、公開の入口から出すのは差し替える側だけ

import { createBackendOverride } from "@/lib/backends";

import type { MailAdapter } from "./adapter";
import { adapter } from "./extensions/mail";

const slot = createBackendOverride<MailAdapter>(() => adapter);

/** 選択表が選んだ実装(差し替え中はそれ) */
export const getMailAdapter = slot.get;
/** テスト用。null で選んだ実装に戻す */
export const setMailAdapterOverride = slot.set;
