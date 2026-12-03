// src/domains/core/auth/components/EmailChangeContinue/index.tsx
// メールの変更・登録のリンクの着地のセクションコンテナ(/auth/continue?k=email_change、D65 D81): 開いただけではリンクを使わず、『続ける』を押した時だけ使う。
// 処理は公開 hook useEmailChangeLinkContinue。結果は同じ画面に: 完了(新しいアドレスと移り先へのボタン。セッションは触らない、
// ログインしていない端末では移り先の範囲がログインへ送る)/ 使えないリンク / ほかの人が先に使った

"use client";

import { CheckCircle } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { useEmailChangeLinkContinue } from "@/domains/core/auth/hooks/useEmailChangeLinkContinue";

export type EmailChangeContinueProps = {
  /** リンクの値(URL の t、無ければ null = 使えないリンク) */
  token: string | null;
};

const ACCOUNT_PATH = "/mypage/account";

export function EmailChangeContinue({ token }: EmailChangeContinueProps) {
  const { continueLink, isContinuing, outcome } = useEmailChangeLinkContinue(token);

  if (outcome?.kind === "done") {
    return (
      <Stack gap="md" className="text-center" data-slot="email-change-done">
        <Flex justify="center">
          <Flex align="center" justify="center" className="h-16 w-16 rounded-full bg-success/15">
            <CheckCircle className="h-8 w-8 text-success-text" />
          </Flex>
        </Flex>
        <SecTitle as="h2" size="lg" align="inherit">
          メールアドレスを変更しました
        </SecTitle>
        <Para size="sm" align="center" className="my-0 break-all">
          新しいメールアドレス: {outcome.email}
        </Para>
        <Button asChild className="w-full justify-center">
          <Link href={outcome.next}>アカウントへ</Link>
        </Button>
      </Stack>
    );
  }
  if (outcome?.kind === "invalid" || outcome?.kind === "taken") {
    return (
      <Stack gap="md" data-slot="email-change-continue">
        <Para size="sm" className="my-0">
          {outcome.kind === "invalid"
            ? "このリンクは使えません(期限切れか、使用済みです)。もう一度メールアドレスの変更からやり直してください。"
            : "このメールアドレスはほかのアカウントで使われています。別のメールアドレスでやり直してください。"}
        </Para>
        <Button variant="outline" asChild>
          <Link href={`${ACCOUNT_PATH}/email`}>メールアドレスの変更へ</Link>
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap="md" data-slot="email-change-continue">
      <SecTitle as="h2" size="lg">
        メールアドレスを切り替えます
      </SecTitle>
      <Para size="sm" className="my-0">
        下のボタンを押すと、このメールアドレスに切り替わります。
      </Para>
      {outcome?.kind === "error" && (
        <Para tone="destructive" size="sm" className="my-0">
          {outcome.message}
        </Para>
      )}
      <Button type="button" className="w-full justify-center" onClick={() => void continueLink()} loading={isContinuing}>
        続ける
      </Button>
    </Stack>
  );
}
