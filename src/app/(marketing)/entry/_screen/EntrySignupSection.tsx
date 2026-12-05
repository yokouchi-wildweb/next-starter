// src/app/(marketing)/entry/_screen/EntrySignupSection.tsx
// 事前登録フォームセクション(新規登録と同じ流れ、入口 entry: D91 (e))。送った・登録済みの案内は同じ画面(SignupEmailForm)。文言は設定 authConfig.signup.texts
// メールの form は設定 userEmailPassword が true の時だけ(D141。外部の入口は残る)

import { Link } from "@/components/Navigation/Link";

import { Section } from "@/components/Layout/Section";
import { Stack } from "@/components/Layout/Stack";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { Para } from "@/components/TextBlocks/Para";
import { LoginEntries, SignupEmailForm } from "@/domains/core/auth/components/Signup";
import { authConfig } from "@/domains/core/auth/config";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";

export type EntrySignupSectionProps = {
  /** 外部のログインの入口(loader が listLoginEntries で作る) */
  loginEntries: readonly LoginEntry[];
};

export function EntrySignupSection({ loginEntries }: EntrySignupSectionProps) {
  return (
    <Section id="entry-signup" paddingBlock={{ base: "md", sm: "lg" }}>
      <Stack gap="lg" className="mx-auto max-w-md">
        <SecTitle as="h2" size="lg" align="center">
          {authConfig.signup.texts.entryTitle}
        </SecTitle>

        <Stack gap="lg">
          {authConfig.userEmailPassword && <SignupEmailForm entry="entry" />}
          <LoginEntries entries={loginEntries} intent="signup" divider={authConfig.userEmailPassword} />

          <Para size="xs" tone="muted" align="center" className="my-0">
            <Link href="/terms" className="text-primary hover:underline">利用規約</Link>
            、
            <Link href="/privacy-policy" className="text-primary hover:underline">プライバシーポリシー</Link>
            に
            <br />
            同意の上、ご登録ください。
          </Para>
        </Stack>
      </Stack>
    </Section>
  );
}
