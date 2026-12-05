// src/domains/core/auth/components/SignupGuidance/index.tsx
// 本登録済みの人への案内の部品(D86): 新規登録の最初の画面・リンクの着地・本登録フォームで、同じメールの本登録済みの利用者に当たった時に
// 同じ画面に出す。手段 password = ログインとパスワードの再設定へ / providers = その提供元でログイン /
// none = 使われているとだけ言い、問い合わせの道(設定 withdrawnRefusal.contactPath、在る時だけ)へ = 断りの部品 WithdrawnRefusal で出す。
// ログインのボタンは出さない(手段の無い人・管理者が論理削除した人: ログインも再設定も通らない)。
// 設定 userEmailPassword が false(一般の利用者のメール + パスワードを止める、D141)の時の password は none と同じ案内(パスワードでは入れない)。
// 文言は設定 authConfig.signup.texts。値の props だけ(表示の部品)

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { WithdrawnRefusal } from "@/domains/core/auth/components/WithdrawnRefusal";
import { authConfig } from "@/domains/core/auth/config";

export type SignupGuidanceProps = {
  means: "password" | "providers" | "none";
  /** 外部の提供元(means providers の時) */
  providers: readonly { name: string; label: string }[];
  /** ログインの道(省略 = /login。呼び手がログインの後の行き先を載せる時に渡す) */
  loginHref?: string;
};

export function SignupGuidance({ means, providers, loginHref = "/login" }: SignupGuidanceProps) {
  const { texts } = authConfig.signup;
  if (means === "none" || (means === "password" && !authConfig.userEmailPassword)) {
    return (
      <Stack gap="sm" data-slot="signup-guidance">
        <WithdrawnRefusal message={texts.registeredNone} />
      </Stack>
    );
  }
  const message =
    means === "password"
      ? texts.registeredPassword
      : texts.registeredProviders.replace("{providers}", providers.map((provider) => provider.label).join("、"));

  return (
    <Stack gap="sm" data-slot="signup-guidance">
      <Para size="sm" className="my-0">
        {message}
      </Para>
      <Flex gap="sm" wrap="wrap">
        <Button asChild>
          <Link href={loginHref}>{texts.registeredLoginLabel}</Link>
        </Button>
        {means === "password" && (
          <Button variant="outline" asChild>
            <Link href="/forgot-password">{texts.registeredForgotLabel}</Link>
          </Button>
        )}
      </Flex>
    </Stack>
  );
}
