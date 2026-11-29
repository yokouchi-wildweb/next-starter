// src/domains/core/phoneVerification/plugs/rootMounts/recaptchaSlot.tsx
// 根の常駐の部品(点 rootMounts、D362): Firebase Phone Auth の reCAPTCHA の置き場。モーダルの外(根)に 1 つ置く必要がある(札 pv_recaptcha_slot)。
// 閉じた phoneVerification では門番が外す(使う hook も閉じる)

"use client";

import type { RootMount } from "@/app/_layout/points";
import { Block } from "@/components/Layout/Block";

import { PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID } from "../../constants";

function RecaptchaSlot() {
  return <Block id={PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID} />;
}

export const mount: RootMount = RecaptchaSlot;
