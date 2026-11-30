// src/domains/core/auth/components/LoginEntries/index.tsx
// ログインの入口の一覧の部品(外部のログインの手段)。入口はサーバーの読み手 listLoginEntries が loader で作り、props で受ける。
// - 入口の項目(kind method): 開始の route(/api/auth/methods/<名前>/start)へ移るリンク
// - Firebase の OAuth の入口(kind firebase): 設定 oauthFlow が redirect なら /signup/oauth へ移る(今の流れ)、popup なら小窓で済ませて
//   本登録へ(遷移ガード経由)/ ログインした = ページの読み直しで戻り先(休会中は復帰画面)。Firebase の入口はシート 02 で退役する
// 入口が無ければ何も描かない(既定の設定 loginEntries [] = 今と同じ見た目)

"use client";

import { useState } from "react";
import { FaGoogle, FaYahoo, FaFacebook, FaXTwitter } from "react-icons/fa6";
import { LogInIcon } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/auth/config";
import type { FirebaseLoginEntry } from "@/domains/core/auth/constants/loginEntries";
import { resolveOAuthTransition } from "@/domains/core/auth/hooks/oauth/transition";
import {
  isPopupBlockedError,
  isPopupClosedByUserError,
  useFirebaseOAuthLogin,
} from "@/domains/core/auth/hooks/oauth/useFirebaseOAuthLogin";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";
import { useRouter } from "@/lib/unsavedGuard";
import { useGuardedNavigation } from "@/lib/transitionGuard";
import { reloadTo } from "@/lib/url";

export type LoginEntriesProps = {
  /** 画面に出す入口(loader が listLoginEntries で作る。並びはそのまま) */
  entries: readonly LoginEntry[];
  /** 登録済みの利用者が小窓でログインした後の戻り先(既定 "/")。リンクの戻り先は entries の href に載っている */
  redirectTo?: string;
};

const DEFAULT_REDIRECT_PATH = "/";
const POPUP_BLOCKED_MESSAGE = "ログインの小窓を開けませんでした。ブラウザのポップアップの許可を確かめてください。";
const POPUP_FAILED_MESSAGE = "ログインに失敗しました。しばらくしてからお試しください。";

type EntryLook = { icon: React.ComponentType<{ className?: string }>; iconColor: string };

/** Firebase の OAuth の入口のアイコンとブランド色 */
const FIREBASE_LOOKS: Record<FirebaseLoginEntry, EntryLook> = {
  // eslint-disable-next-line style-tokens/no-raw-palette -- 外部サービスのブランド色(テーマに追従させない)
  google: { icon: FaGoogle, iconColor: "text-[#4285F4]" },
  // eslint-disable-next-line style-tokens/no-raw-palette -- 外部サービスのブランド色
  yahoo: { icon: FaYahoo, iconColor: "text-[#FF0033]" },
  // eslint-disable-next-line style-tokens/no-raw-palette -- 外部サービスのブランド色
  facebook: { icon: FaFacebook, iconColor: "text-[#1877F2]" },
  twitter: { icon: FaXTwitter, iconColor: "text-foreground" },
};

/** 入口の項目(OIDC 等)の仮のアイコン(項目ごとの見た目は Designer が決める) */
const METHOD_LOOK: EntryLook = { icon: LogInIcon, iconColor: "text-foreground" };

const lookOf = (entry: LoginEntry): EntryLook => (entry.kind === "firebase" ? FIREBASE_LOOKS[entry.name] : METHOD_LOOK);

function EntryContent({ entry }: { entry: LoginEntry }) {
  const { icon: Icon, iconColor } = lookOf(entry);
  return (
    <>
      <Icon className={`size-5 ${iconColor} group-hover:text-accent-foreground`} />
      <Span inline weight="normal" tone="muted" className="group-hover:text-accent-foreground">
        {entry.label}でログインする
      </Span>
    </>
  );
}

const BUTTON_CLASS = "group w-full justify-center border-muted-foreground/50";

export function LoginEntries({ entries, redirectTo = DEFAULT_REDIRECT_PATH }: LoginEntriesProps) {
  const router = useRouter();
  const { guardedPush } = useGuardedNavigation();
  const { oauthFlow, loginWithPopup } = useFirebaseOAuthLogin();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (entries.length === 0) {
    return null;
  }

  // 小窓の方式: 押した時に開き(小窓は利用者の操作の中でしか開けない)、結果で次の画面へ移す(/signup/oauth の流れと同じ行き先)
  const loginByPopup = async (entry: Extract<LoginEntry, { kind: "firebase" }>) => {
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await loginWithPopup(entry.providerType);
      const transition = resolveOAuthTransition(
        result.outcome,
        result.outcome === "alreadyRegistered" && result.requiresReactivation,
        { afterVerificationPath: authConfig.signup.afterVerificationPath, redirectTo },
      );
      if (!transition) return;
      if (transition.kind === "push") guardedPush(transition.path);
      else reloadTo(transition.path);
    } catch (error) {
      if (isPopupClosedByUserError(error)) return;
      setErrorMessage(isPopupBlockedError(error) ? POPUP_BLOCKED_MESSAGE : POPUP_FAILED_MESSAGE);
    } finally {
      setPending(false);
    }
  };

  return (
    <Block>
      <Flex align="center" gap="md">
        <Block className="flex-1 border-t border-muted-foreground" />
        <Span size="sm" tone="muted">または</Span>
        <Block className="flex-1 border-t border-muted-foreground" />
      </Flex>
      <Stack gap="sm">
        {entries.map((entry) =>
          entry.kind === "method" ? (
            // 開始の route はサーバーが提供元へ移す: 画面の遷移でなく普通のリンクで移る(先読みしない)
            <Button key={entry.name} variant="outline" className={BUTTON_CLASS} asChild>
              <a href={entry.href}>
                <EntryContent entry={entry} />
              </a>
            </Button>
          ) : (
            <Button
              key={entry.name}
              type="button"
              variant="outline"
              className={BUTTON_CLASS}
              disabled={pending}
              onClick={() => {
                if (oauthFlow === "popup") {
                  void loginByPopup(entry);
                  return;
                }
                router.push(entry.href);
              }}
            >
              <EntryContent entry={entry} />
            </Button>
          ),
        )}
        {errorMessage && (
          <Para tone="destructive" size="sm" align="center" className="my-0">
            {errorMessage}
          </Para>
        )}
      </Stack>
    </Block>
  );
}
