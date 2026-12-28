// src/domains/core/auth/components/Connections/index.tsx
// 連携サービスのセクションコンテナ(/mypage/connections、auth.account、D146 D54 (5) D112)。一覧・つなぐ URL・解く処理は公開 hook useMyConnections。
// つながりは提供元ごとに 1 つ: 開いた提供元を 1 行ずつ。提供元の名前・提供元の側の表示名(設定 connectionsDisplay.showNames の時だけ届く)・
// 解除で止まる物(付いている用途)・足りない用途があれば［連携する］(開始の route、画面を移す方式だけ D64 (1))・付いていれば［解除］
// (soleLogin = 最後のログインの方法は解除できない。サーバーも 409 で断る)。戻ると ?connection_error= の知らせ
// - アプリ内ブラウザで使えない提供元がある時は InAppBrowserGuide(D64 (3))
// 画面の作り直し(確認の窓・文言)は後の段(この形は hook の行に合わせた最小の形)。文言は設定 authConfig.connectionsDisplay.texts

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
import { authConfig } from "@/domains/core/auth/config";
import { useMyConnections } from "@/domains/core/auth/hooks/useMyConnections";
import type { AccountConnection } from "@/domains/core/auth/services/client/connections";
import type { ConnectionErrorCode } from "@/domains/core/auth/services/server/connections";

export type ConnectionsProps = {
  /** loader が読んだ一覧(初回の描画) */
  initialConnections: AccountConnection[];
  /** つないだ後に戻るサイト内のパス(この画面) */
  redirectAfter: string;
  /** つなぐのに失敗して戻った時のコード(loader が ?connection_error= を検めて渡す) */
  connectionError?: ConnectionErrorCode | null;
};

export function Connections({ initialConnections, redirectAfter, connectionError }: ConnectionsProps) {
  const { connections, connectHref, disconnect, disconnecting, disconnectError } = useMyConnections({ initialConnections, redirectAfter });
  const { texts } = authConfig.connectionsDisplay;
  const connectable = connections.filter((connection) => connection.missing.length > 0);

  return (
    <Section>
      <Stack gap="lg">
        {connectionError && (
          <Para tone="destructive" size="sm" className="my-0" role="alert">
            {texts.errors[connectionError]}
          </Para>
        )}
        <InAppBrowserGuide
          providers={connectable.map((connection) => ({ name: connection.provider, label: connection.label, inAppBrowserUsable: connection.inAppBrowserUsable }))}
        />
        <Stack gap="sm">
          <SecTitle as="h2" size="lg">
            {texts.listTitle}
          </SecTitle>
          {connections.length === 0 ? (
            <Para size="sm" tone="muted" className="my-0">
              {texts.empty}
            </Para>
          ) : (
            connections.map((connection) => {
              const isDisconnecting = disconnecting === connection.provider;
              return (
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
                    {connection.stops.length > 0 && (
                      <Para size="xs" tone="muted" className="my-0">
                        {connection.stops.map((stop) => stop.label).join("・")}
                      </Para>
                    )}
                    <Flex align="center" justify="end" gap="sm">
                      {connection.missing.length > 0 && (
                        <Button variant="outline" size="sm" asChild>
                          {/* eslint-disable-next-line raw-elements/no-raw-element -- 開始の route は副作用のある GET(流れの cookie を書き提供元へ移す)。文書の遷移として 1 回だけ走らせる(LoginEntries と同じ理由: next/link は先読みする) */}
                          <a href={connectHref(connection.provider)}>{texts.addLabel.replace("{provider}", connection.label).replace("{use}", "")}</a>
                        </Button>
                      )}
                      {connection.stops.length > 0 &&
                        (connection.soleLogin ? (
                          <Span size="xs" tone="muted">
                            {texts.lastLogin}
                          </Span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={isDisconnecting}
                            disabled={disconnecting !== null && !isDisconnecting}
                            onClick={() => void disconnect(connection.provider)}
                          >
                            {texts.removeLabel}
                          </Button>
                        ))}
                    </Flex>
                  </Stack>
                </Block>
              );
            })
          )}
          {disconnectError && (
            <Para tone="destructive" size="sm" className="my-0" role="alert">
              {disconnectError}
            </Para>
          )}
        </Stack>
      </Stack>
    </Section>
  );
}
