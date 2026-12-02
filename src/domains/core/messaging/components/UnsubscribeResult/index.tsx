// src/domains/core/messaging/components/UnsubscribeResult/index.tsx
// 部品(props だけ): 配信停止の結果。done = 止めた(通知の設定のページへの案内。門で閉じていれば棚の Link が描かない)/ invalid = リンクが正しくない

import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";

import { MESSAGE_PREFERENCES_PAGE_PATH } from "@/domains/core/messaging/constants/preferences";

export type UnsubscribeResultProps = {
  status: "done" | "invalid";
  /** 止めたカテゴリーの表示名(done の時) */
  categoryLabel?: string;
  /** 宣伝のメールの停止(宣伝のメールが全部止まった文。省略 = false) */
  promotionEmail?: boolean;
};

export function UnsubscribeResult({ status, categoryLabel, promotionEmail = false }: UnsubscribeResultProps) {
  if (status === "invalid") {
    return (
      <Stack gap="xs">
        <Para weight="bold">リンクが正しくありません</Para>
        <Para size="sm" tone="muted">
          メールのリンクをもう一度ご確認ください。
        </Para>
      </Stack>
    );
  }
  return (
    <Stack gap="xs">
      <Para weight="bold">配信を停止しました</Para>
      <Para size="sm" tone="muted">
        {promotionEmail
          ? "宣伝のメールは今後届きません。ほかのお知らせは変わりません。"
          : categoryLabel
            ? `「${categoryLabel}」のお知らせは今後届きません。`
            : "このお知らせは今後届きません。"}
      </Para>
      <Para size="sm">
        <Link href={MESSAGE_PREFERENCES_PAGE_PATH} className="underline">
          通知設定を見る
        </Link>
      </Para>
    </Stack>
  );
}
