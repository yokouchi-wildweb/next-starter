// src/domains/core/messaging/components/PromotionConsentCheckbox/index.tsx
// 部品(props だけ): 宣伝のメールの同意のチェック 1 つ(D231・D232)。規約のチェックと別に置く・既定オフは呼び手の値。
// 使い道: 写した登録のフォーム(form の値に結ぶ)と、後から同意を取る fork の画面(hook usePromotionConsent の text・grant と組む)。
// 上流の画面・枠には置かない。文言は呼び手が渡す(hook の text = 設定の値 promotionConsent.label。記録する文言と同じにする)

"use client";

import type { ReactNode } from "react";

import { BooleanCheckboxInput } from "@/components/Input/BooleanCheckboxInput";
import { Block } from "@/components/Layout/Block";

export type PromotionConsentCheckboxProps = {
  /** チェックの値(既定オフにするのは呼び手) */
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** 文言(hook の text か設定の値。記録する文言と同じにする) */
  label: ReactNode;
  /** フォームの欄の名前 */
  name?: string;
  disabled?: boolean;
};

export function PromotionConsentCheckbox({ checked, onCheckedChange, label, name, disabled = false }: PromotionConsentCheckboxProps) {
  return (
    <Block data-slot="promotion-consent-checkbox">
      <BooleanCheckboxInput value={checked} onChange={onCheckedChange} label={label} name={name} disabled={disabled} />
    </Block>
  );
}
