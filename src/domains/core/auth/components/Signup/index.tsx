// src/domains/auth/components/Signup/index.tsx

// サインアップ画面全体を表すセクションコンテナです。
// Server Component として機能し、個別のサインアップ手段は子コンポーネントに委譲します。

import { Link } from "@/components/Navigation/Link";

import { VerificationEmailSendForm } from "./EmailVarification/sendForm";
import { LoginEntries } from "@/domains/core/auth/components/LoginEntries";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Stack } from "@/components/Layout/Stack";
import { Section } from "@/components/Layout/Section";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";

export { EarlyRegistrationSendForm } from "./EarlyRegistration/SendForm";
export { LoginEntries, type LoginEntriesProps } from "@/domains/core/auth/components/LoginEntries";
export { VerificationEmailSendForm } from "./EmailVarification/sendForm";

export type SignupProps = {
  urlAfterEmailSent: string;
  /** 外部のログインの入口(loader が listLoginEntries で作る。無ければ []) */
  loginEntries: readonly LoginEntry[];
};

export function Signup({ urlAfterEmailSent, loginEntries }: SignupProps) {
  return (
    <Section id="signup">
      <Stack gap="lg">
        <VerificationEmailSendForm urlAfterEmailSent={urlAfterEmailSent} />
        <LoginEntries entries={loginEntries} />

        <Para size="xs" tone="muted" align="center" className="my-0">
          <Link href="/terms" className="text-primary hover:underline">利用規約</Link>
          、
          <Link href="/privacy-policy" className="text-primary hover:underline">プライバシーポリシー</Link>
          に
          <br />
          同意の上、ご登録ください。
        </Para>

        <Block className="mt-6 border-t border-muted-foreground pt-6">
          <Button variant="outline" asChild className="w-full border-primary text-primary hover:bg-primary hover:text-primary-foreground">
            <Link href="/login">
              ログインはこちら <Span size="xs" weight="inherit" className="ml-1">▶</Span>
            </Link>
          </Button>
        </Block>
      </Stack>
    </Section>
  );
}
