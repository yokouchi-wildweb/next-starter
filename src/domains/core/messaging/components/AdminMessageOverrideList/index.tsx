// src/domains/core/messaging/components/AdminMessageOverrideList/index.tsx
// セクションコンテナ(管理: テキストの編集ができる連絡の一覧)。adminEditable を宣言した定義だけ(数は小さく固定なので一度に取る)。
// 行 = 連絡の名前・種別 / カテゴリーの表示名(鍵は見せない、D46)・いつ送られるかの説明・直した数・印(コードが変わった・使えない)・書き換えてある連絡の最終編集の日時と人(D247)。直せる欄の数・件名は出さない(D246・D247)。行を押すと直すモーダル(AdminMessageOverrideModal。D87)。
// 流れ(一覧・モーダルの開き先)は hook useAdminMessageOverrideList。下流が複製したら部品の import は入口へ向ける(CLAUDE.md core_ui)

"use client";

import { SoftBadge } from "@/components/Badge/SoftBadge";
import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";

import { dispatchKindLabel } from "@/domains/core/messaging/components/common/DispatchRow";
import { formatAdminDateTime } from "@/domains/core/messaging/components/common/DispatchRow";
import { ChannelsMeta, KindCategoryMeta, RowDateMeta } from "@/domains/core/messaging/components/common/MessageRowMeta";
import { AdminMessageOverrideModal } from "@/domains/core/messaging/components/AdminMessageOverrideModal";
import { useAdminMessageOverrideList } from "@/domains/core/messaging/hooks/useAdminMessageOverrideList";

export function AdminMessageOverrideList() {
  const { items, isLoaded, error, isLoading, revalidate, modal } = useAdminMessageOverrideList();

  // 読めた後の読み直しの失敗では、出ている一覧を消さない
  if (!isLoaded) {
    return (
      <LoadPendingNotice
        isLoading={isLoading}
        error={error}
        fallbackMessage="文言の一覧を取得できませんでした"
        onReload={() => void revalidate()}
      />
    );
  }
  if (items.length === 0) {
    return (
      <Para tone="muted" align="center">
        文言を編集できる通知はありません
      </Para>
    );
  }

  return (
    <Stack gap="xs">
      {items.map((item) => (
        <Button
          key={item.key}
          type="button"
          variant="none"
          onClick={() => modal.openMessage(item.key)}
          className="block h-auto w-full whitespace-normal rounded-md border border-border bg-card px-4 py-3 text-left hover:bg-muted/40"
          slot="override-message-row"
        >
          {/* 行の形は送信一覧・テンプレートと同じ: 1 段目 = 名前・印の札 … 右に最終編集(書き換えてある連絡だけ、D247)/ いつ送られるかの説明(D247)/
              3 段目 = 種別 › カテゴリー・送信方法(『編集できる項目 n』・件名は出さない、D246・D247) */}
          <Stack gap="xs">
            <Flex align="center" justify="between" gap="md" wrap="wrap">
              <Flex align="center" gap="xs" wrap="wrap" className="min-w-0">
                <Span weight="semiBold">{item.label}</Span>
                {item.editedCount > 0 ? (
                  <SoftBadge variant="info" size="sm">
                    編集済み {item.editedCount}
                  </SoftBadge>
                ) : null}
                {item.codeChangedCount > 0 ? (
                  <SoftBadge variant="warning" size="sm">
                    デフォルトの文言が変わった {item.codeChangedCount}
                  </SoftBadge>
                ) : null}
                {item.unusableCount > 0 ? (
                  <SoftBadge variant="destructive" size="sm">
                    使えない編集 {item.unusableCount}
                  </SoftBadge>
                ) : null}
              </Flex>
              {item.editedCount > 0 && item.lastEditedAt ? (
                <RowDateMeta
                  text={["最終編集", formatAdminDateTime(item.lastEditedAt), item.lastEditedBy].filter(Boolean).join(" ")}
                  label="最終編集"
                />
              ) : null}
            </Flex>
            {item.description ? (
              <Span size="sm" tone="muted" data-slot="override-message-description">
                {item.description}
              </Span>
            ) : null}
            <Flex align="center" gap="lg" wrap="wrap">
              <KindCategoryMeta kindLabel={dispatchKindLabel(item.kind)} categoryLabel={item.categoryLabel} />
              <ChannelsMeta labels={item.channels.map((channel) => channel.label)} />
            </Flex>
          </Stack>
        </Button>
      ))}
      <AdminMessageOverrideModal open={modal.open} onOpenChange={modal.setOpen} messageKey={modal.messageKey} />
    </Stack>
  );
}
