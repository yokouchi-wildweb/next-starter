// src/domains/core/auth/components/UserLogin/UserLoginEmailForm.tsx

// メールアドレスとパスワードのログインのフォーム(部品)。入力の状態・送信・休会中の復帰画面への移動を自分で持つ。
// 公開 hook useEmailPasswordLogin を呼ぶ。入口 @/domains/core/auth/components/UserLogin から使う(UserLogin もこれを並べる)
// 失敗は hook の failure を出す(D82 D87: アカウントが無い / パスワードが違う / ロック中は残りの分と抜け道 = 再設定・ほかの方法)。文言は authConfig.login.texts

"use client";

import { useState, type FormEvent } from "react";
import { Link } from "@/components/Navigation/Link";
import { Mail, LockKeyhole } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Label } from "@/components/Input/Label";
import { Input } from "@/components/Input/Input";
import { PasswordInput } from "@/components/Input/PasswordInput";
import { Block } from "@/components/Layout/Block";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";

import { authConfig } from "@/domains/core/auth/config";
import { useEmailPasswordLogin } from "@/domains/core/auth/hooks/useEmailPasswordLogin";
import { reloadTo } from "@/lib/url";
import { log } from "@/utils/log";

export type UserLoginEmailFormProps = {
  /** ログインの後の移り先(休会中の利用者は /reactivate)。再設定のリンクにも運ぶ */
  redirectTo?: string;
  /** ほかのログインの方法(外部の入口)が同じ画面にあるか。ロック中にその案内を出す(既定 false) */
  hasOtherMeans?: boolean;
};

/** 再設定の画面への道(行き先を運ぶ。既定の行き先なら付けない) */
function forgotHref(redirectTo: string): string {
  return redirectTo === DEFAULT_REDIRECT_PATH ? "/forgot-password" : `/forgot-password?${new URLSearchParams({ returnTo: redirectTo }).toString()}`;
}

const DEFAULT_REDIRECT_PATH = "/";

export function UserLoginEmailForm({ redirectTo = DEFAULT_REDIRECT_PATH, hasOtherMeans = false }: UserLoginEmailFormProps) {
  const { signIn, isLoading, failure } = useEmailPasswordLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { texts } = authConfig.login;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isLoading) {
      // 多重送信防止で処理を中断したことを記録
      log(3, "[UserLoginEmailForm] handleSubmit: already submitting");
      return;
    }

    // メールアドレスでのログイン処理開始を記録
    log(3, "[UserLoginEmailForm] handleSubmit: start", {
      email,
      redirectTo,
    });
    try {
      const { requiresReactivation } = await signIn({ email, password });

      // 休会中ユーザーの場合は復帰画面へリダイレクト
      if (requiresReactivation) {
        log(3, "[UserLoginEmailForm] handleSubmit: requires reactivation, redirecting", {
          email,
        });
        reloadTo("/reactivate");
        return;
      }

      // 利用者が替わる: ページの読み直し(D139)
      reloadTo(redirectTo);
      // メールアドレスでのログイン成功を記録
      log(3, "[UserLoginEmailForm] handleSubmit: login success", {
        email,
        redirectTo,
      });
    } catch (unknownError) {
      // メールアドレスでのログイン失敗内容を記録
      // 画面の文は hook の failure(理由ごとの文と抜け道)
      log(3, "[UserLoginEmailForm] handleSubmit: error", {
        email,
        error: unknownError,
      });
    }
  };

  return (
    <form method="dialog" onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Stack gap="xs">
        <Label htmlFor="user-login-email" className="block text-foreground">
          メールアドレス
        </Label>
        <Input
          id="user-login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          leftIcon={<Mail className="size-4" />}
          placeholder="例）maile@example.com"
        />
      </Stack>
      <Stack gap="xs">
        <Label htmlFor="user-login-password" className="block text-foreground">
          パスワード
        </Label>
        <PasswordInput
          id="user-login-password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          leftIcon={<LockKeyhole className="size-4" />}
          placeholder="ご登録のパスワード"
        />
        <Block className="text-right">
          <Link href={forgotHref(redirectTo)} className="text-sm text-primary hover:underline">
            パスワードをお忘れですか？ ▶
          </Link>
        </Block>
      </Stack>
      {failure && (
        <Stack gap="xs" role="alert" data-slot="login-failure" data-kind={failure.kind}>
          <Para tone="destructive" size="sm" className="my-0">
            {failure.message}
          </Para>
          {failure.showReset && (
            <Link href={forgotHref(redirectTo)} className="text-sm text-primary hover:underline">
              {texts.forgotLabel}
            </Link>
          )}
          {failure.showOtherMeans && hasOtherMeans && (
            <Para size="sm" tone="muted" className="my-0">
              {texts.otherMeansHint}
            </Para>
          )}
        </Stack>
      )}
      <Button type="submit" disabled={isLoading} className="w-full">
        {isLoading ? "ログイン処理中..." : "メールアドレスでログイン"}
      </Button>
    </form>
  );
}
