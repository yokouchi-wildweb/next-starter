// src/domains/core/messaging/components/common/PreferenceCategoryWideToggle/index.tsx
// 部品(props だけ): カテゴリーまるごと(すべての送信チャンネル)の止め方の切り替え(入 = 止めている)。既定の画面はカテゴリーが最初に出る送信チャンネルの行に 1 回だけ置く
// 広い停止(全部・種別まるごと)の間(stoppedByAll)は本人の状態(stopped)のまま押せない(入に寄せない。外せばそのまま生きる)

"use client";

import { SwitchInput } from "@/components/Input/SwitchInput";

import { messagingConfig } from "@/domains/core/messaging/config";

export type PreferenceCategoryWideToggleProps = {
  /** カテゴリーの表示名(切り替えの読み上げ) */
  categoryLabel: string;
  /** カテゴリーまるごとの行がある(応答の categories[].optedOut) */
  stopped: boolean;
  disabled?: boolean;
  /** もっと広い停止が効いている(応答の allOptedOut、またはこのカテゴリーの種別まるごと)。本人の状態のまま押せなくする */
  stoppedByAll?: boolean;
  /** stop = true でカテゴリーまるごとを止める */
  onChange: (stop: boolean) => void;
  /** 文言(既定 = 設定 preferences.texts.categoryWideLabel) */
  label?: string;
};

export function PreferenceCategoryWideToggle({
  categoryLabel,
  stopped,
  disabled = false,
  stoppedByAll = false,
  onChange,
  label,
}: PreferenceCategoryWideToggleProps) {
  const { texts } = messagingConfig.preferences;
  return (
    <SwitchInput
      value={stopped}
      onChange={(stop) => onChange(stop)}
      disabled={disabled || stoppedByAll}
      size="sm"
      label={label ?? texts.categoryWideLabel}
      aria-label={texts.categoryWideAria.replace("{category}", categoryLabel)}
    />
  );
}
