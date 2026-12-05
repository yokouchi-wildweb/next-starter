// src/domains/core/user/components/AccountDetails.tsx
// セクションコンテナ(アカウント基本情報)。下流が複製したら部品の import は入口へ向ける(CLAUDE.md core_ui)
// メールの項目: あれば変更、無ければ『メールを登録』(同じ画面)。パスワードの項目は資格の要約で分ける(資格の置き場で分けない):
// 持つ(selfPasswordChange)= 変更 / 持たずメールがある = 設定 / 持たずメールも無い = 先にメールを登録(メールの画面へ)。props passwordOpen が false(メール + パスワードを止めた一般の利用者)ならパスワードの項目を出さない
// 文言: タイトル・プロフィール・電話 = userConfig.account.texts / メールとパスワードの項目 = props credentialTexts(画面が auth の account.texts から渡す)

import { Link } from "@/components/Navigation/Link";
import { UserPenIcon, MailIcon, LockIcon, CheckCircleIcon, PhoneIcon, ChevronRightIcon } from "lucide-react";

import { Section } from "@/components/Layout/Section";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Grid } from "@/components/Layout/Grid";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { gate } from "@/featureGate";
import { userConfig } from "@/domains/user/config";
import type { User } from "@/domains/core/user/entities";
import type { CredentialSummary } from "@/domains/core/auth/services/client/credentialSummary";
import { formatForDisplay } from "@/domains/core/user/utils/phoneNumber";
import { isAccountItemEditable } from "@/domains/core/user/utils/accountItems";

import { AccountAvatarSection } from "@/domains/core/user/components/common/AccountAvatarSection";
import { AccountPageHeader } from "@/domains/core/user/components/common/AccountPageHeader";

export type AccountDetailsProps = {
  user: User;
  /** 本人の資格の要約(auth の getCredentialSummary / useCredentialSummary)。パスワードの項目は selfPasswordChange・hasPassword で出し分ける */
  credentialSummary: CredentialSummary;
  /** メールとパスワードの項目の文(画面が auth の設定 account.texts から渡す) */
  credentialTexts: AccountCredentialTexts;
  /** パスワードの項目を出すか(画面が auth の判断 emailPasswordOpenFor から渡す。省略 = 出す。false = メール + パスワードを止めた一般の利用者、D141) */
  passwordOpen?: boolean;
};

/** メールとパスワードの項目の文 */
export type AccountCredentialTexts = {
  emailLabel: string;
  emailUnset: string;
  passwordLabel: string;
  passwordChange: string;
  passwordSet: string;
  passwordNeedsEmail: string;
};

type AccountDetailItemProps = {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
};

function AccountDetailItem({ href, icon: Icon, label, value }: AccountDetailItemProps) {
  return (
    <Link
      href={href}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-card px-5 py-4 text-left shadow-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Flex align="center" className="gap-3">
        <Flex align="center" justify="center" className="h-10 w-10 rounded-full bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </Flex>
        <Block>
          <Para size="sm" weight="medium" tone="default" align="inherit" className="my-0">{label}</Para>
          <Para size="xs" tone="muted" weight="inherit" align="inherit" className="my-0 flex items-center gap-1.5">
            {value}
          </Para>
        </Block>
      </Flex>
      <ChevronRightIcon className="h-5 w-5 text-muted-foreground" />
    </Link>
  );
}

/** パスワードの項目の行き先と文(持つ = 変更 / 持たずメールあり = 設定 / メールも無い = 先にメールを登録) */
function passwordRow(user: User, summary: CredentialSummary, texts: AccountCredentialTexts): { href: string; value: string } {
  if (summary.selfPasswordChange) return { href: "/mypage/account/password", value: texts.passwordChange };
  if (user.email) return { href: "/mypage/account/password", value: texts.passwordSet };
  return { href: "/mypage/account/email", value: texts.passwordNeedsEmail };
}

export function AccountDetails({ user, credentialSummary, credentialTexts, passwordOpen = true }: AccountDetailsProps) {
  const { texts } = userConfig.account;
  const password = passwordRow(user, credentialSummary, credentialTexts);
  return (
    <Section>
      <Stack gap="md">
        <AccountPageHeader title={texts.title} backHref="/mypage" />
        {userConfig.avatarEnabled && (
          <AccountAvatarSection user={user} />
        )}
        <Grid columns="one" className="gap-3">
          {isAccountItemEditable("profile") && (
            <AccountDetailItem
              href="/mypage/account/profile"
              icon={UserPenIcon}
              label={texts.profileLabel}
              value={user.name ?? texts.nameUnset}
            />
          )}
          {isAccountItemEditable("email") && (
            <AccountDetailItem
              href="/mypage/account/email"
              icon={MailIcon}
              label={credentialTexts.emailLabel}
              value={
                user.email ? (
                  <>
                    {user.email}
                    <CheckCircleIcon className="h-3.5 w-3.5 text-success-text" />
                  </>
                ) : (
                  credentialTexts.emailUnset
                )
              }
            />
          )}
          {isAccountItemEditable("phone") && (
            <AccountDetailItem
              href="/mypage/account/phone"
              icon={PhoneIcon}
              label={texts.phoneLabel}
              value={
                user.phoneNumber ? (
                  <>
                    {formatForDisplay(user.phoneNumber)}
                    {user.phoneVerifiedAt ? (
                      <CheckCircleIcon className="h-3.5 w-3.5 text-success-text" />
                    ) : (
                      gate.enabled("phoneVerification") && texts.phoneUnverifiedSuffix
                    )}
                  </>
                ) : (
                  gate.enabled("phoneVerification") ? texts.phoneUnverified : texts.phoneUnset
                )
              }
            />
          )}
          {passwordOpen && isAccountItemEditable("password") && (
            <AccountDetailItem
              href={password.href}
              icon={LockIcon}
              label={credentialTexts.passwordLabel}
              value={password.value}
            />
          )}
        </Grid>
      </Stack>
    </Section>
  );
}
