// src/domains/core/auth/components/Connections/index.tsx
// 連携サービスのセクションコンテナ(/mypage/connections、auth.account、D145 D146 D147 D148 D150 D151 D59 D64 (1) (3))。一覧・つなぐ URL・解く処理は公開 hook useMyConnections。
// つながりは提供元ごとに 1 つ: 開いた提供元を 1 行ずつ(閉じた提供元は行が無い、ログイン以外の用途の提供元も同じ行)。何を出すかは rowView.ts
// - 未連携 = 提供元の名前 +［連携する］(開始の route、画面を移す方式だけ)/ 連携中 = 提供元の名前 + 提供元での名前(設定 showNames の時だけ届く)+［解除］
// - 単独のログイン方法 = ［解除］の代わりに案内(サーバーも 409 で断る)/ 足りない用途がある行は［連携する］(足りない分だけ)と［解除］の両方
// - ［解除］は確認の窓(Overlays の Dialog)を開き、止まる物(付いている用途)を 1 用途 1 行で出す。日付は出さない
// - ［連携する］を出す行にアプリ内ブラウザで使えない提供元があれば InAppBrowserGuide。戻ると ?connection_error= の知らせ
// 文言は設定 authConfig.connectionsDisplay.texts({provider} = 提供元の名前)

"use client";

import { useState } from "react";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Section } from "@/components/Layout/Section";
import { Stack } from "@/components/Layout/Stack";
import { Dialog } from "@/components/Overlays/Dialog";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { InAppBrowserGuide } from "@/domains/core/auth/components/InAppBrowserGuide";
import { authConfig } from "@/domains/core/auth/config";
import { useMyConnections } from "@/domains/core/auth/hooks/useMyConnections";
import type { AccountConnection } from "@/domains/core/auth/services/client/connections";
import type { ConnectionErrorCode } from "@/domains/core/auth/services/server/connections";

import { connectionRowView } from "./rowView";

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
  /** 確認の窓を開いている行 */
  const [confirming, setConfirming] = useState<AccountConnection | null>(null);
  const connectable = connections.filter((connection) => connectionRowView(connection).connect);

  const confirmRemove = async () => {
    if (!confirming) return;
    await disconnect(confirming.provider);
    setConfirming(null);
  };

  return (
    <Section>
      <Stack gap="md">
        {connectionError && (
          <Para tone="destructive" size="sm" className="my-0" role="alert">
            {texts.errors[connectionError]}
          </Para>
        )}
        <InAppBrowserGuide
          providers={connectable.map((connection) => ({ name: connection.provider, label: connection.label, inAppBrowserUsable: connection.inAppBrowserUsable }))}
        />
        {connections.length === 0 ? (
          <Para size="sm" tone="muted" className="my-0">
            {texts.empty}
          </Para>
        ) : (
          <Stack gap="sm">
            {connections.map((connection) => {
              const view = connectionRowView(connection);
              const isDisconnecting = disconnecting === connection.provider;
              return (
                <Block key={connection.provider} className="rounded-xl border border-border bg-card p-4 shadow-sm" data-slot="connection">
                  <Flex align="center" justify="between" gap="sm" wrap="wrap">
                    <Stack gap="none">
                      <Span weight="medium">{connection.label}</Span>
                      {view.displayName && (
                        <Span size="sm" tone="muted">
                          {view.displayName}
                        </Span>
                      )}
                    </Stack>
                    <Flex align="center" justify="end" gap="sm" wrap="wrap">
                      {view.remove === "soleLogin" && (
                        <Span size="xs" tone="muted">
                          {texts.soleLoginNote}
                        </Span>
                      )}
                      {view.remove === "button" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={isDisconnecting}
                          disabled={disconnecting !== null && !isDisconnecting}
                          onClick={() => setConfirming(connection)}
                        >
                          {texts.removeLabel}
                        </Button>
                      )}
                      {view.connect && (
                        <Button size="sm" asChild>
                          {/* eslint-disable-next-line raw-elements/no-raw-element -- 開始の route は副作用のある GET(流れの cookie を書き提供元へ移す)。文書の遷移として 1 回だけ走らせる(LoginEntries と同じ理由: next/link は先読みする) */}
                          <a href={connectHref(connection.provider)}>{texts.connectLabel}</a>
                        </Button>
                      )}
                    </Flex>
                  </Flex>
                </Block>
              );
            })}
          </Stack>
        )}
        {disconnectError && (
          <Para tone="destructive" size="sm" className="my-0" role="alert">
            {disconnectError}
          </Para>
        )}
      </Stack>
      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={confirming ? texts.removeConfirmTitle.replace("{provider}", confirming.label) : undefined}
        description={texts.removeConfirmBody}
        confirmLabel={texts.removeConfirmLabel}
        cancelLabel={texts.removeCancelLabel}
        confirmVariant="destructive"
        onConfirm={confirmRemove}
      >
        {confirming && (
          <Stack gap="xs" data-slot="connection-stops">
            {confirming.stops.map((stop) => (
              <Para key={stop.use} size="sm" className="my-0">
                ・{stop.label}
              </Para>
            ))}
          </Stack>
        )}
      </Dialog>
    </Section>
  );
}
