// src/domains/core/auth/components/Signup/index.tsx
// 新規登録の最初の画面のセクションコンテナ(auth.signupFlow、D41 D86): メールの form(送った・登録済みの案内は同じ画面)・
// 外部の提供元の入口(LoginEntries、アプリ内ブラウザの案内つき)・規約の一言・ログインへのリンク。
// Server Component として描き、メールの form(SignupEmailForm)だけが client
// メールの form は設定 userEmailPassword が true の時だけ(false = 一般の利用者のメール + パスワードを止める、D141)

import { Link } from "@/components/Navigation/Link";

import { SignupEmailForm } from "./EmailForm";
import { LoginEntries } from "@/domains/core/auth/components/LoginEntries";
import { authConfig } from "@/domains/core/auth/config";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Stack } from "@/components/Layout/Stack";
import { Section } from "@/components/Layout/Section";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";

export { SignupEmailForm, type SignupEmailFormProps } from "./EmailForm";
export { LoginEntries, type LoginEntriesProps } from "@/domains/core/auth/components/LoginEntries";

export type SignupProps = {
  /** 登録の後に移るサイト内のパス(loader が returnTo を検めて渡す。省略 = ようこその既定) */
  destination?: string;
  /** 外部のログインの入口(loader が listLoginEntries で作る。無ければ []) */
  loginEntries: readonly LoginEntry[];
};

export function Signup({ destination, loginEntries }: SignupProps) {
  return (
    <Section id="signup">
      <Stack gap="lg">
        {authConfig.userEmailPassword && <SignupEmailForm entry="signup" destination={destination} />}
        <LoginEntries entries={loginEntries} intent="signup" divider={authConfig.userEmailPassword} />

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
