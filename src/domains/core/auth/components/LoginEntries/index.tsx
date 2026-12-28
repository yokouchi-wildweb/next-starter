// src/domains/core/auth/components/LoginEntries/index.tsx
// ログインの入口の一覧の部品(外部のログインの手段)。入口はサーバーの読み手 listLoginEntries が loader で作り、props で受ける。
// - 入口 = 開始の route(connectionStartUrl、/api/auth/connections/<提供元>/start)へ移るリンク(画面を移す方式だけ、D64 (1))。登録の画面は intent="signup" で &intent=signup を足す(D124)
// - アプリ内ブラウザで使えない入口がある時は、上に案内と『通常ブラウザで開く』(InAppBrowserGuide、D64 (3))。ボタンは押せるまま
// 入口が無ければ何も描かない

"use client";

import { LogInIcon } from "lucide-react";
import { FaGoogle, FaLine, FaXTwitter } from "react-icons/fa6";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Span } from "@/components/TextBlocks/Span";
import { InAppBrowserGuide } from "@/domains/core/auth/components/InAppBrowserGuide";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";

export type LoginEntriesProps = {
  /** 画面に出す入口(loader が listLoginEntries で作る。並びはそのまま) */
  entries: readonly LoginEntry[];
  /** 入口の意図(省略 = login。/signup・/entry の登録の画面は signup) */
  intent?: "login" | "signup";
  /** 上の「または」の区切りを描くか(省略 = 描く。上に何も無い時 = メール + パスワードを止めた画面は false、D141) */
  divider?: boolean;
};

type EntryLook = { icon: React.ComponentType<{ className?: string }>; iconColor: string };

/** 上流の提供元の項目のアイコンとブランド色(知らない項目は仮のアイコン。項目ごとの見た目は Designer が決める) */
const PROVIDER_LOOKS: Readonly<Record<string, EntryLook>> = {
  // eslint-disable-next-line style-tokens/no-raw-palette -- 外部サービスのブランド色(テーマに追従させない)
  line: { icon: FaLine, iconColor: "text-[#06C755]" },
  // eslint-disable-next-line style-tokens/no-raw-palette -- 外部サービスのブランド色
  google: { icon: FaGoogle, iconColor: "text-[#4285F4]" },
  x: { icon: FaXTwitter, iconColor: "text-foreground" },
};

const FALLBACK_LOOK: EntryLook = { icon: LogInIcon, iconColor: "text-foreground" };

const lookOf = (entry: LoginEntry): EntryLook => PROVIDER_LOOKS[entry.name] ?? FALLBACK_LOOK;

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

/** 開始の route に入口の意図を足す(signup = 登録の画面の入口。退会者の身元に戻った時だけ分かれる、D124) */
const withIntent = (href: string, intent: LoginEntriesProps["intent"]) =>
  intent === "signup" ? `${href}${href.includes("?") ? "&" : "?"}intent=signup` : href;

export function LoginEntries({ entries, intent, divider = true }: LoginEntriesProps) {
  if (entries.length === 0) {
    return null;
  }

  return (
    <Block>
      {divider && (
        <Flex align="center" gap="md">
          <Block className="flex-1 border-t border-muted-foreground" />
          <Span size="sm" tone="muted">または</Span>
          <Block className="flex-1 border-t border-muted-foreground" />
        </Flex>
      )}
      <Stack gap="sm">
        <InAppBrowserGuide providers={entries} />
        {entries.map((entry) => (
          // 開始の route はサーバーが提供元へ移す: 画面の遷移でなく普通のリンクで移る(先読みしない)
          <Button key={entry.name} variant="outline" className={BUTTON_CLASS} asChild>
            {/* eslint-disable-next-line raw-elements/no-raw-element -- 開始の route は副作用のある GET(state の cookie を書き提供元へ移す)で、文書の遷移として 1 回だけ走らせる。Navigation/Link(next/link)は prefetch={false} でも hover で先読みし、押すと RSC の取得で移るので合わない */}
            <a href={withIntent(entry.href, intent)}>
              <EntryContent entry={entry} />
            </a>
          </Button>
        ))}
      </Stack>
    </Block>
  );
}
