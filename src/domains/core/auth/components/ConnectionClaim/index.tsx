// src/domains/core/auth/components/ConnectionClaim/index.tsx
// 『そのアカウントでログインして連携する』の画面のセクションコンテナ(/mypage/connections/claim、auth.account、D91 (c))。処理は公開 hook useClaimTicket。
// 外部ログインのメールが本登録済みの人に当たり、その人がいつもの方法でログインした後に来る。『連携する』を押した時だけ券を本人に結び、行き先へ移る。
// 失敗(券が無い・ほかの人の外部アカウント・上限)は同じ画面に文と行き先へのリンク。文言は設定 authConfig.connectionsDisplay.texts の claim*

"use client";

import { Button } from "@/components/Button/Button";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { authConfig } from "@/domains/core/auth/config";
import { useClaimTicket, type ClaimTicketOutcome } from "@/domains/core/auth/hooks/useClaimTicket";

export type ConnectionClaimProps = {
  /** つないだ後に移るサイト内のパス(loader が ?next= を検めて渡す) */
  next: string;
  /** 見出し(texts.claimTitle)を描くか(省略 = 描く。画面が AccountPageHeader で同じ見出しを置く時は false、D143) */
  showTitle?: boolean;
};

const failureMessage = (outcome: ClaimTicketOutcome): string | null => {
  const { texts } = authConfig.connectionsDisplay;
  switch (outcome.kind) {
    case "invalid":
      return texts.claimInvalid;
    case "heldByOther":
      return texts.claimHeldByOther;
    case "limit":
      return texts.claimLimit;
    case "error":
      return outcome.message;
    default:
      return null;
  }
};

export function ConnectionClaim({ next, showTitle = true }: ConnectionClaimProps) {
  const { claim, isClaiming, outcome } = useClaimTicket({ next });
  const failure = outcome ? failureMessage(outcome) : null;
  const { texts } = authConfig.connectionsDisplay;

  return (
    <Stack gap="md" data-slot="connection-claim">
      {showTitle && (
        <SecTitle as="h2" size="lg">
          {texts.claimTitle}
        </SecTitle>
      )}
      <Para size="sm" className="my-0">
        {texts.claimBody}
      </Para>
      {failure ? (
        <Stack gap="sm">
          <Para tone="destructive" size="sm" className="my-0" role="alert">
            {failure}
          </Para>
          <Button variant="outline" asChild>
            <Link href={next}>{texts.claimSkipLabel}</Link>
          </Button>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Button type="button" className="w-full justify-center" loading={isClaiming || outcome?.kind === "done"} onClick={() => void claim()}>
            {texts.claimLabel}
          </Button>
          <Button variant="ghost" asChild>
            <Link href={next}>{texts.claimSkipLabel}</Link>
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
