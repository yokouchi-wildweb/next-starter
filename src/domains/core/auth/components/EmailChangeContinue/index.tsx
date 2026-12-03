// src/domains/core/auth/components/EmailChangeContinue/index.tsx
// メールの変更・登録のリンクの着地のセクションコンテナ(/auth/continue?k=email_change、D65 D81): 開いただけではリンクを使わず、『続ける』を押した時だけ使う。
// 処理は公開 hook useEmailChangeLinkContinue。結果は同じ画面に: 完了(新しいアドレスと移り先へのボタン。セッションは触らない、
// ログインしていない端末では移り先の範囲がログインへ送る)/ 使えないリンク / ほかの人が先に使った。文言は設定 authConfig.account.texts の continue*

"use client";

import { CheckCircle } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { authConfig } from "@/domains/core/auth/config";
import { useEmailChangeLinkContinue } from "@/domains/core/auth/hooks/useEmailChangeLinkContinue";

export type EmailChangeContinueProps = {
  /** リンクの値(URL の t、無ければ null = 使えないリンク) */
  token: string | null;
};

const ACCOUNT_PATH = "/mypage/account";

export function EmailChangeContinue({ token }: EmailChangeContinueProps) {
  const { continueLink, isContinuing, outcome } = useEmailChangeLinkContinue(token);
  const { texts } = authConfig.account;

  if (outcome?.kind === "done") {
    return (
      <Stack gap="md" className="text-center" data-slot="email-change-done">
        <Flex justify="center">
          <Flex align="center" justify="center" className="h-16 w-16 rounded-full bg-success/15">
            <CheckCircle className="h-8 w-8 text-success-text" />
          </Flex>
        </Flex>
        <SecTitle as="h2" size="lg" align="inherit">
          {texts.continueDoneTitle}
        </SecTitle>
        <Para size="sm" align="center" className="my-0 break-all">
          {texts.continueDoneBody.replace("{email}", outcome.email)}
        </Para>
        <Button asChild className="w-full justify-center">
          <Link href={outcome.next}>{texts.continueDoneLabel}</Link>
        </Button>
      </Stack>
    );
  }
  if (outcome?.kind === "invalid" || outcome?.kind === "taken") {
    return (
      <Stack gap="md" data-slot="email-change-continue">
        <Para size="sm" className="my-0">
          {outcome.kind === "invalid" ? texts.continueLinkInvalid : texts.continueTaken}
        </Para>
        <Button variant="outline" asChild>
          <Link href={`${ACCOUNT_PATH}/email`}>{texts.continueRetryLabel}</Link>
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap="md" data-slot="email-change-continue">
      <SecTitle as="h2" size="lg">
        {texts.continueTitle}
      </SecTitle>
      <Para size="sm" className="my-0">
        {texts.continueBody}
      </Para>
      {outcome?.kind === "error" && (
        <Para tone="destructive" size="sm" className="my-0">
          {outcome.message}
        </Para>
      )}
      <Button type="button" className="w-full justify-center" onClick={() => void continueLink()} loading={isContinuing}>
        {texts.continueLabel}
      </Button>
    </Stack>
  );
}
