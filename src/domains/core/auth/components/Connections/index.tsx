// src/domains/core/auth/components/Connections/index.tsx
// つないでいる外部のアカウントのセクションコンテナ(/mypage/connections、auth.account、D59 D54 (5) D112)。一覧と外す処理は公開 hook useMyConnections。
// - 一覧: 提供元の名前・提供元の側の表示名と写した時刻(設定 connectionsDisplay.showNames の時だけ届く)・用途ごとの『外す』
//   (removable false = 最後のログインの方法の login は外せない。サーバーも 409 で断る)
// - 足す: loader が作る、まだ持たない使える組(提供元 × 用途)の開始の route へのリンク(画面を移す方式だけ、D64 (1))。戻ると ?connection_error= の知らせ
// - アプリ内ブラウザで使えない提供元がある時は InAppBrowserGuide(D64 (3))

"use client";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Section } from "@/components/Layout/Section";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { Span } from "@/components/TextBlocks/Span";
import { InAppBrowserGuide } from "@/domains/core/auth/components/InAppBrowserGuide";
import { useMyConnections } from "@/domains/core/auth/hooks/useMyConnections";
import type { AccountConnection } from "@/domains/core/auth/services/client/connections";
import type { ConnectionErrorCode } from "@/domains/core/auth/services/server/connections";

/** まだ持たない使える組(loader が作る) */
export type AddableConnection = {
  provider: string;
  providerLabel: string;
  use: string;
  useLabel: string;
  /** 開始の route(戻り先 = この画面) */
  href: string;
  inAppBrowserUsable: boolean;
};

export type ConnectionsProps = {
  /** loader が読んだ一覧(初回の描画) */
  initialConnections: AccountConnection[];
  /** 足せる組 */
  addable: AddableConnection[];
  /** 用途の名前 → 画面の名前(用途の項目の label。無い用途は名前のまま) */
  useLabels: Readonly<Record<string, string>>;
  /** 足すのに失敗して戻った時のコード(loader が ?connection_error= を検めて渡す) */
  connectionError?: ConnectionErrorCode | null;
};

const CONNECTION_ERROR_MESSAGES: Record<ConnectionErrorCode, string> = {
  invalid_state: "つなぐ手続きの有効期限が切れたか、正しくありません。もう一度お試しください。",
  provider_error: "つなぐ先のサービスで問題が起きました。しばらくしてからお試しください。",
  rejected: "つなぐ先のサービスで確認できませんでした。もう一度お試しください。",
  forbidden: "このアカウントではつなげません。",
  held_by_other: "その外部のアカウントは、ほかの利用者につながっています。",
  limit_reached: "この使い方でつなげる数の上限に達しています。",
  not_available: "今はこの組み合わせではつなげません。",
  failed: "つなげませんでした。しばらくしてからお試しください。",
};

const formatTime = (iso: string) => new Date(iso).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" });

export function Connections({ initialConnections, addable, useLabels, connectionError }: ConnectionsProps) {
  const { connections, remove, removing, removeError } = useMyConnections({ initialConnections });
  const labelOf = (use: string) => useLabels[use] ?? use;

  return (
    <Section>
      <Stack gap="lg">
        {connectionError && (
          <Para tone="destructive" size="sm" className="my-0" role="alert">
            {CONNECTION_ERROR_MESSAGES[connectionError]}
          </Para>
        )}

        <Stack gap="sm">
          <SecTitle as="h2" size="lg">
            つないでいるアカウント
          </SecTitle>
          {connections.length === 0 ? (
            <Para size="sm" tone="muted" className="my-0">
              つないでいる外部のアカウントはありません。
            </Para>
          ) : (
            connections.map((connection) => (
              <Block key={connection.provider} className="rounded-xl border border-border bg-card p-4 shadow-sm" data-slot="connection">
                <Stack gap="xs">
                  <Flex align="center" justify="between" gap="sm">
                    <Span weight="medium">{connection.label}</Span>
                    {connection.displayName && (
                      <Span size="sm" tone="muted">
                        {connection.displayName}
                      </Span>
                    )}
                  </Flex>
                  {connection.copiedAt && (
                    <Para size="xs" tone="muted" className="my-0">
                      名前を受け取った日時: {formatTime(connection.copiedAt)}
                    </Para>
                  )}
                  {connection.uses.map((use) => {
                    const isLastLogin = !connection.removable && use.name === "login";
                    const isRemoving = removing?.provider === connection.provider && removing.use === use.name;
                    return (
                      <Flex key={use.name} align="center" justify="between" gap="sm">
                        <Span size="sm">
                          {labelOf(use.name)}
                          <Span size="xs" tone="muted" className="ml-2">
                            {formatTime(use.grantedAt)} から
                          </Span>
                        </Span>
                        {isLastLogin ? (
                          <Span size="xs" tone="muted">
                            最後のログインの方法
                          </Span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={isRemoving}
                            disabled={removing !== null && !isRemoving}
                            onClick={() => void remove(connection.provider, use.name)}
                          >
                            外す
                          </Button>
                        )}
                      </Flex>
                    );
                  })}
                </Stack>
              </Block>
            ))
          )}
          {removeError && (
            <Para tone="destructive" size="sm" className="my-0" role="alert">
              {removeError}
            </Para>
          )}
        </Stack>

        {addable.length > 0 && (
          <Stack gap="sm">
            <SecTitle as="h2" size="lg">
              アカウントをつなぐ
            </SecTitle>
            <InAppBrowserGuide
              providers={addable.map((pair) => ({ name: pair.provider, label: pair.providerLabel, inAppBrowserUsable: pair.inAppBrowserUsable }))}
            />
            {addable.map((pair) => (
              <Button key={`${pair.provider}:${pair.use}`} variant="outline" className="w-full justify-center" asChild>
                {/* eslint-disable-next-line raw-elements/no-raw-element -- 開始の route は副作用のある GET(流れの cookie を書き提供元へ移す)。文書の遷移として 1 回だけ走らせる(LoginEntries と同じ理由: next/link は先読みする) */}
                <a href={pair.href}>
                  {pair.providerLabel}を{pair.useLabel}につなぐ
                </a>
              </Button>
            ))}
          </Stack>
        )}
      </Stack>
    </Section>
  );
}
