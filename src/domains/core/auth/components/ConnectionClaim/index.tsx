// src/domains/core/auth/components/ConnectionClaim/index.tsx
// 『そのアカウントでログインしてつなぐ』の画面のセクションコンテナ(/mypage/connections/claim、auth.account、D91 (c))。処理は公開 hook useClaimTicket。
// 外部ログインのメールが本登録済みの人に当たり、その人がいつもの方法でログインした後に来る。『つなぐ』を押した時だけ券を本人に結び、行き先へ移る。
// 失敗(券が無い・ほかの人の外部アカウント・上限)は同じ画面に文と行き先へのリンク

"use client";

import { Button } from "@/components/Button/Button";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { useClaimTicket, type ClaimTicketOutcome } from "@/domains/core/auth/hooks/useClaimTicket";

export type ConnectionClaimProps = {
  /** つないだ後に移るサイト内のパス(loader が ?next= を検めて渡す) */
  next: string;
};

const failureMessage = (outcome: ClaimTicketOutcome): string | null => {
  switch (outcome.kind) {
    case "invalid":
      return "つなぐ手続きの有効期限が切れたか、もう済んでいます。もう一度、外部のアカウントでログインからやり直してください。";
    case "heldByOther":
      return "その外部のアカウントは、ほかの利用者につながっています。";
    case "limit":
      return "この使い方でつなげる数の上限に達しています。";
    case "error":
      return outcome.message;
    default:
      return null;
  }
};

export function ConnectionClaim({ next }: ConnectionClaimProps) {
  const { claim, isClaiming, outcome } = useClaimTicket({ next });
  const failure = outcome ? failureMessage(outcome) : null;

  return (
    <Stack gap="md" data-slot="connection-claim">
      <SecTitle as="h2" size="lg">
        外部のアカウントをつなぐ
      </SecTitle>
      <Para size="sm" className="my-0">
        さきほどログインに使った外部のアカウントを、このアカウントにつなぎます。次からはそのアカウントでもログインできます。
      </Para>
      {failure ? (
        <Stack gap="sm">
          <Para tone="destructive" size="sm" className="my-0" role="alert">
            {failure}
          </Para>
          <Button variant="outline" asChild>
            <Link href={next}>つながずに進む</Link>
          </Button>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Button type="button" className="w-full justify-center" loading={isClaiming || outcome?.kind === "done"} onClick={() => void claim()}>
            つなぐ
          </Button>
          <Button variant="ghost" asChild>
            <Link href={next}>つながずに進む</Link>
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
