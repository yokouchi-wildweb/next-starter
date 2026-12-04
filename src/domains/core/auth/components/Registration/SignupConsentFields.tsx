// src/domains/core/auth/components/Registration/SignupConsentFields.tsx
//
// 本登録フォームの同意の差し込みの欄(増設点 signupConsents の開いた項目、D48 D110・宣伝の同意 D231 D234)。
// 項目ごとにチェック 1 つ(既定は外れ = フォームの既定 consents.<name> false、規約とは別)を form の consents.<name> に結ぶ。
// 上流の本登録フォーム(./Form.tsx)が使い、写したフォームも 1 行で置ける: <SignupConsentFields control={form.control} slots={consentSlots} />
// 置き場所は規約の欄の後・送信ボタンの近く。出す項目は loader の signupConsentSlots が決める(門が閉の項目は来ない)ので、この部品は描くだけ

"use client";

import type { Control, FieldValues, Path } from "react-hook-form";

import type { SignupConsentSlot } from "@/domains/core/auth/hooks/useSignupRegistrationForm";
import { ControlledField, ControlledSingleCardCheckbox } from "@/lib/formSuite";

export type SignupConsentFieldsProps<TFieldValues extends FieldValues> = {
  /** フォームの control(値 consents.<name> を持つフォーム。useSignupRegistrationForm の form) */
  control: Control<TFieldValues>;
  /** 開いている同意の差し込み(useSignupRegistrationForm の consentSlots) */
  slots: readonly SignupConsentSlot[];
};

export function SignupConsentFields<TFieldValues extends FieldValues>({ control, slots }: SignupConsentFieldsProps<TFieldValues>) {
  return (
    <>
      {slots.map((slot) => (
        <ControlledField
          key={slot.name}
          control={control}
          name={`consents.${slot.name}` as Path<TFieldValues>}
          renderInput={(field) => <ControlledSingleCardCheckbox field={field} label={slot.label} />}
        />
      ))}
    </>
  );
}
