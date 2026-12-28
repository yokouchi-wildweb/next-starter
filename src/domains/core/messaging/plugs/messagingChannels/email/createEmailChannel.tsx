// src/domains/core/messaging/plugs/messagingChannels/email/createEmailChannel.tsx
//
// メールの送信チャンネルの項目を部品から作る(本物の部品は index.tsx、テストは偽物を渡す)。
// - 宛先: users.email(自前の帳簿。端末の帳簿は使わない)
// - 描き方(D124): 送る口が組んだ中身(MessageLayoutContent: 題・レイアウト・段・欄の中身・要約)を、段に従って宛先ごとに描く(rendersAtSend:
//   宛先ごとの停止のリンクを本文に入れるため)。layout = レイアウトのメールの描き方(layouts の受け口 layoutEmails)/ channel = 汎用(genericView.tsx、
//   レイアウトの email の欄を宣言の順に)/ summary = 要約から。中身の形が違う・レイアウトや描き方が無い・描けない = コードの誤り → 送らず permanent(reason render_failed)
// - 送信: 宛先ごとに描き(件名 = 中身の題)、React のフォールバックの印があれば送らず permanent(L2.1)、
//   無ければ描いた html を lib/mail send() に渡す(描くのは 1 回。冪等の鍵 = 配達の id、宛先が複数なら <id>:<番号>)
// - MailSendError の分類(transient / permanent / unknown)をそのまま結果に写す。それ以外の例外は unknown
// - preview: 管理の送信のプレビュー。送る時と同じ描き方で HTML を返す(停止のリンクは好みのページか見本の URL)
// - webhook(D36・D44): resend / sendgrid の verify(鍵は env、無ければ WebhookNotConfiguredError)+ normalize(lib/mail/webhooks)
// - 配信停止(D35・D57): 宛先に category がある = 好みに従う連絡(promotion・activity)。
//   List-Unsubscribe のヘッダもあれば、ヘッダを lib/mail に渡し本文の最後に停止のリンクを出す。
//   本文のリンクの先 = 好みのページ(門 messagingPreferences が開 = deps.preferencesPageUrl() が値を返す時)、閉ならワンクリックの URL。
//   ヘッダ(List-Unsubscribe・List-Unsubscribe-Post)は門に関わらずワンクリックの URL のまま
//   category があるのに List-Unsubscribe が無い = 送る側に署名の鍵(MESSAGING_UNSUBSCRIBE_SECRET)が無い →
//   送らず permanent(reason unsubscribe_key_missing)。category の無い連絡(取引・required)はヘッダなしで送る
// - 共通の頭と末尾(D236): 3 つの描き方(レイアウト・汎用・要約)とも本文だけを描き、ここで全メール共通の枠 MailFrame に包む。
//   頭 = deps.header()(事業のロゴとサービス名)、末尾 = 共通設定の末尾の文 + 配信停止のリンク。下見の文 = 要約の短い本文
// - 共通設定(D237): deps.mailSettings()(差出人の名前・返信先・末尾の文、空 = 使わない)を send の 1 回・プレビューの 1 回で 1 度読む。
//   差出人の名前・返信先は lib/mail send() へ(空なら渡さず lib/mail の既定)。読めない = その回の宛先は送らず transient(reason settings_read_failed)
// - 受信者(recipient): レイアウトの描き方に利用者の宛先の表示名を渡す(任意の props。上流の見た目は使わず、宛名は fork の .replace が出す)。
//   send の 1 回で利用者 id をまとめて 1 度引く(引けない = その回の宛先は送らず transient、reason recipient_lookup_failed)。
//   プレビュー・利用者の居ない宛先・汎用と要約の描き方には渡さない

import type { ReactElement, ReactNode } from "react";

import {
  fieldsForChannel,
  isMessageLayoutContent,
  type ChannelAddress,
  type ChannelSendResult,
  type ChannelWebhook,
  type ChannelWebhookEvent,
  type MessageChannel,
  type MessageLayout,
  type MessageLayoutContent,
  type MessageLayoutEmailRecipient,
  type MessageLayoutEmailRenderer,
  type MessageLayoutFields,
} from "@/lib/messaging";
import {
  MailFrame,
  MailSendError,
  normalizeResendWebhook,
  normalizeSendGridWebhook,
  verifyResendWebhook,
  verifySendGridWebhook,
  type MailFrameHeader,
  type MailTheme,
  type MailWebhookEvent,
  type SendGridWebhookEvent,
  type SendMailOptions,
  type SendMailResult,
  type VerifiedResendWebhook,
} from "@/lib/mail";

import { unsubscribePageUrlOf } from "@/domains/core/messaging/services/server/unsubscribe/token";
import { WebhookNotConfiguredError } from "@/domains/core/messaging/services/server/webhooks/errors";

import { GenericEmailView, SummaryEmailView } from "./genericView";
import { hasRenderFallbackMarker } from "./fallback";

export type EmailChannelDeps = {
  /** レイアウトの受け口(server の一覧 layouts。汎用の描き方がレイアウトの email の欄を引く) */
  layouts: Readonly<Record<string, MessageLayout>>;
  /** レイアウトのメールの描き方(server の一覧 layoutEmails、鍵 = レイアウトの鍵) */
  layoutEmails: Readonly<Record<string, MessageLayoutEmailRenderer>>;
  render: (element: ReactElement) => Promise<string>;
  send: (options: SendMailOptions) => Promise<SendMailResult>;
  findEmails: (userIds: readonly string[]) => Promise<ChannelAddress[]>;
  /** 受信者の表示名(利用者 id → recipient。居ない利用者は入れない)。無ければレイアウトの描き方に recipient を渡さない */
  findRecipients?: (userIds: readonly string[]) => Promise<ReadonlyMap<string, MessageLayoutEmailRecipient>>;
  theme: MailTheme;
  /** 全メール共通の頭(ロゴ / サービス名)。無ければ頭を出さない */
  header?: () => MailFrameHeader | null;
  /** メールの共通設定(管理画面で直す値。無ければ全部空 = 使わない) */
  mailSettings?: () => Promise<MailSettings>;
  /** 好みのページの URL(門 messagingPreferences が開の時だけ値。null = 本文のリンクもワンクリックの URL) */
  preferencesPageUrl?: () => string | null;
  /** provider の webhook の鍵(env。無ければ null → 受け口は 503) */
  webhookKeys: { resendSecret: () => string | null; sendgridPublicKey: () => string | null };
};

/** メールの共通設定(D237)。空の値は使わない */
export type MailSettings = {
  /** 差出人の名前(空 = lib/mail の既定の送信者名) */
  fromName: string;
  /** 返信先のアドレス(空 = 付けない) */
  replyTo: string;
  /** 全メール共通の末尾の文(空 = 出さない) */
  footerText: string;
};

const EMPTY_MAIL_SETTINGS: MailSettings = { fromName: "", replyTo: "", footerText: "" };

/** プレビューで出す停止のリンクの見本(好みのページが閉の時) */
export const PREVIEW_UNSUBSCRIBE_URL = "#unsubscribe";

/** 送る時に provider のタグで渡す配達の id の名前(webhook の事件で読み戻す) */
export const DELIVERY_ID_TAG = "delivery_id";

/**
 * lib/mail の正規化した事件 → 送信チャンネルの事件。種類の語彙(メールの送信チャンネル):
 * sent / delivered / deferred / bounced_hard / bounced_soft / complained / opened / clicked / dropped / unsubscribed / other
 */
export function toChannelWebhookEvent(event: MailWebhookEvent): ChannelWebhookEvent {
  return {
    provider: event.provider,
    providerMessageId: event.providerMessageId,
    providerEventId: event.providerEventId,
    type: event.type === "bounced" ? (event.bounce === "hard" ? "bounced_hard" : "bounced_soft") : event.type,
    address: event.address,
    occurredAt: event.occurredAt,
    raw: event.raw,
    deliveryId: event.tags?.[DELIVERY_ID_TAG] ?? null,
  };
}

function emailWebhooks(deps: EmailChannelDeps): Record<string, ChannelWebhook> {
  return {
    resend: {
      verify: ({ rawBody, headers }) => {
        const secret = deps.webhookKeys.resendSecret();
        if (!secret) throw new WebhookNotConfiguredError("resend");
        return verifyResendWebhook({ rawBody, headers, secret });
      },
      normalize: (verified) => normalizeResendWebhook(verified as VerifiedResendWebhook).map(toChannelWebhookEvent),
    },
    sendgrid: {
      verify: ({ rawBody, headers }) => {
        const publicKey = deps.webhookKeys.sendgridPublicKey();
        if (!publicKey) throw new WebhookNotConfiguredError("sendgrid");
        return verifySendGridWebhook({ rawBody, headers, publicKey });
      },
      normalize: (verified) => normalizeSendGridWebhook(verified as SendGridWebhookEvent[]).map(toChannelWebhookEvent),
    },
  };
}

/** 本文を全メール共通の枠(頭・末尾・配信停止のリンク)で包む */
function framed(
  deps: EmailChannelDeps,
  settings: MailSettings,
  body: ReactNode,
  preview: string | undefined,
  unsubscribeUrl: string | undefined,
): ReactElement {
  const header = deps.header?.() ?? undefined;
  const text = settings.footerText.trim() ? settings.footerText : undefined;
  return (
    <MailFrame
      theme={deps.theme}
      preview={preview}
      header={header}
      footer={{ ...(text ? { text } : {}), ...(unsubscribeUrl ? { unsubscribeUrl } : {}) }}
    >
      {body}
    </MailFrame>
  );
}

/**
 * 組んだ中身を段に従って描く要素にする(描けない = 投げる。呼び手が render_failed にする)
 */
function emailElement(
  deps: EmailChannelDeps,
  settings: MailSettings,
  content: MessageLayoutContent,
  unsubscribeUrl: string | undefined,
  recipient?: MessageLayoutEmailRecipient,
): ReactElement {
  if (content.from === "layout") {
    const renderer = deps.layoutEmails[content.layout];
    if (!renderer) throw new Error(`レイアウト ${content.layout} のメールの描き方がありません`);
    const Component = renderer.Component as unknown as (props: Record<string, unknown>) => ReactElement;
    return framed(
      deps,
      settings,
      <Component values={content.values} summary={content.summary} theme={deps.theme} {...(recipient ? { recipient } : {})} />,
      content.summary.shortBody,
      unsubscribeUrl,
    );
  }
  if (content.from === "channel") {
    const layout = deps.layouts[content.layout];
    if (!layout) throw new Error(`レイアウト ${content.layout} がありません`);
    const fields = fieldsForChannel(layout, "email") as MessageLayoutFields;
    return framed(deps, settings, <GenericEmailView fields={fields} values={content.values} theme={deps.theme} />, content.summary.shortBody, unsubscribeUrl);
  }
  return framed(deps, settings, <SummaryEmailView summary={content.summary} theme={deps.theme} />, content.summary.shortBody, unsubscribeUrl);
}

/** 共通設定を読む(口が無ければ全部空) */
async function readMailSettings(deps: EmailChannelDeps): Promise<MailSettings> {
  return deps.mailSettings ? await deps.mailSettings() : EMPTY_MAIL_SETTINGS;
}

function layoutContentOf(content: unknown): MessageLayoutContent {
  if (!isMessageLayoutContent(content)) throw new Error("メールの中身がレイアウトの中身の形ではありません");
  return content;
}

export function createEmailChannel(deps: EmailChannelDeps): MessageChannel {
  return {
    key: "email",
    label: "メール",
    addressing: "user",
    // 宣伝のメールは門 messagingPromotionEmail と利用者の同意で絞る(特定電子メール法の事前の同意、D229)
    promotionConsent: true,
    resolveAddresses: (userIds) => deps.findEmails(userIds),
    webhooks: emailWebhooks(deps),
    // レイアウトの描き方(D124): 汎用 = 欄の型とブロックを宣言の順に描く(全部の型を描ける)/ 要約 = 題・本文・画像・行き先
    async renderGeneric({ fields, values }) {
      const settings = await readMailSettings(deps);
      return { html: await deps.render(framed(deps, settings, <GenericEmailView fields={fields} values={values} theme={deps.theme} />, undefined, undefined)) };
    },
    summaryRenderable: true,
    async renderFromSummary(summary) {
      const settings = await readMailSettings(deps);
      return { html: await deps.render(framed(deps, settings, <SummaryEmailView summary={summary} theme={deps.theme} />, summary.shortBody, undefined)) };
    },
    // 送る時に宛先ごとに描く(停止のリンク)。送る口は描かずに MessageLayoutContent を渡す
    rendersAtSend: true,
    // プレビュー: 送る時と同じ描き方で HTML を描く。停止のリンクは見本の URL
    async preview({ content, category }) {
      const unsubscribeUrl = category ? (deps.preferencesPageUrl?.() ?? PREVIEW_UNSUBSCRIBE_URL) : undefined;
      const settings = await readMailSettings(deps);
      const html = await deps.render(emailElement(deps, settings, layoutContentOf(content), unsubscribeUrl));
      return { html };
    },
    async send(targets) {
      const results: ChannelSendResult[] = [];
      // 共通設定(send の 1 回で 1 度)。読めなければこの回は送らず transient(差出人・末尾の違うメールを黙って送らない)
      let settings: MailSettings;
      try {
        settings = await readMailSettings(deps);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return targets.map((t) => ({ address: t.address, kind: "transient" as const, reason: "settings_read_failed", message }));
      }
      // 受信者の表示名(send の 1 回で 1 度)。引けなければこの回は送らず transient(宛名の無いメールを黙って送らない)
      let recipients: ReadonlyMap<string, MessageLayoutEmailRecipient> = new Map();
      const userIds = [...new Set(targets.flatMap((t) => (t.userId ? [t.userId] : [])))];
      if (deps.findRecipients && userIds.length > 0) {
        try {
          recipients = await deps.findRecipients(userIds);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return targets.map((t) => ({ address: t.address, kind: "transient" as const, reason: "recipient_lookup_failed", message }));
        }
      }
      for (const target of targets) {
        const listUnsubscribe = target.headers?.["List-Unsubscribe"];
        if (target.category && !listUnsubscribe) {
          // 停止のヘッダを付けられない promotion・activity のメールは送らない(D57)
          results.push({ address: target.address, kind: "permanent", reason: "unsubscribe_key_missing" });
          continue;
        }
        // 本文のリンク(人が開く): 好みのページが開いていればそちら、無ければ同じトークンの確認のページ /unsubscribe(ヘッダは One-Click の API のまま)
        const unsubscribeUrl = listUnsubscribe
          ? (deps.preferencesPageUrl?.() ?? unsubscribePageUrlOf(listUnsubscribe) ?? listUnsubscribe.replace(/^<|>$/g, ""))
          : undefined;
        let html: string;
        let subject: string;
        try {
          const content = layoutContentOf(target.content);
          subject = content.title;
          html = await deps.render(emailElement(deps, settings, content, unsubscribeUrl, target.userId ? recipients.get(target.userId) : undefined));
        } catch (error) {
          results.push({
            address: target.address,
            kind: "permanent",
            reason: "render_failed",
            message: error instanceof Error ? error.message : String(error),
          });
          continue;
        }
        if (hasRenderFallbackMarker(html)) {
          // 部品の誤りで空に近いメールになる。送らない(L2.1)
          results.push({ address: target.address, kind: "permanent", reason: "render_fallback" });
          continue;
        }
        try {
          const sent = await deps.send({
            to: target.address,
            subject,
            ...(settings.fromName.trim() ? { fromName: settings.fromName.trim() } : {}),
            ...(settings.replyTo.trim() ? { replyTo: settings.replyTo.trim() } : {}),
            // 描いた html をそのまま渡す(lib/mail の側でもう一度描かない)
            html,
            idempotencyKey: target.idempotencyKey,
            // 配達の id(冪等の鍵の ":" より前)を provider のタグで渡し、webhook の事件で配達を引けるようにする(D36)
            tags: { [DELIVERY_ID_TAG]: target.idempotencyKey.split(":")[0] },
            ...(target.headers ? { headers: { ...target.headers } } : {}),
          });
          results.push({
            address: target.address,
            kind: "sent",
            provider: sent.provider,
            providerMessageId: sent.providerMessageId,
          });
        } catch (error) {
          if (error instanceof MailSendError) {
            results.push({
              address: target.address,
              kind: error.kind,
              reason: error.status !== null ? `http_${error.status}` : "mail_send_error",
              message: error.message,
              provider: error.provider,
            });
          } else {
            results.push({
              address: target.address,
              kind: "unknown",
              reason: "send_threw",
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }
      return results;
    },
  };
}
