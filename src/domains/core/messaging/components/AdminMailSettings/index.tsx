// src/domains/core/messaging/components/AdminMailSettings/index.tsx
// セクションコンテナ(管理: メールの共通設定、D237 D242)。
// - AdminMailSettingsModal: 差出人の名前・返信先・全メール共通の末尾の文を直すモーダル。開閉は置き場が持つ(open・onOpenChange)。
//   流れは公開の hook useMailSettingsForm(値は setting のキー、設定の画面には出さない)。開いた時だけ中身を描いて読む
// - AdminMailSettingsButton: 『共通設定』のボタンとモーダルの組(メッセージ管理のタブの画面のヘッダーの右、AdminPage の actions)
// 部品は公開の部品と hook だけなので、fork は自分の画面にも同じモーダルを置ける

"use client";

import { useState } from "react";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { InlineLoader } from "@/components/Overlays/Loading";
import Modal from "@/components/Overlays/Modal";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { err } from "@/lib/errors";
import { AppForm, ControlledEmailInput, ControlledField, ControlledTextarea, ControlledTextInput } from "@/lib/formSuite";

import { useMailSettingsForm } from "@/domains/core/messaging/hooks/useMailSettingsForm";

export type AdminMailSettingsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const fieldLabel = (text: string) => <Span size="sm" weight="medium">{text}</Span>;

export function AdminMailSettingsModal({ open, onOpenChange }: AdminMailSettingsModalProps) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="メールの共通設定" maxWidth="640px">
      {open ? <MailSettingsBody onClose={() => onOpenChange(false)} /> : null}
    </Modal>
  );
}

function MailSettingsBody({ onClose }: { onClose: () => void }) {
  const { form, onSubmit, isLoading, loadError, isSaving } = useMailSettingsForm({ open: true, onSaved: onClose });
  if (isLoading) return <InlineLoader />;
  if (loadError) return <Para tone="muted" align="center">{err(loadError, "メールの共通設定を取得できませんでした")}</Para>;
  return (
    <AppForm methods={form} onSubmit={onSubmit} pending={isSaving} className="flex flex-col gap-4" noValidate data-slot="mail-settings-form">
      <Para size="sm" tone="muted" className="my-0">
        送信するすべてのメールに使います。保存すると、次に送信するメールから反映されます。
      </Para>
      <ControlledField
        control={form.control}
        name="mailFromName"
        label={fieldLabel("差出人の名前")}
        description={{ text: "受信したメールの差出人に表示される名前です。空欄のときはサービス名を使います。" }}
        renderInput={(field) => <ControlledTextInput field={field} maxLength={80} />}
      />
      <ControlledField
        control={form.control}
        name="mailReplyTo"
        label={fieldLabel("返信先のメールアドレス")}
        description={{ text: "受信した人がメールに返信したときの宛先です。空欄のときは送信元のアドレスに返信されます。" }}
        renderInput={(field) => <ControlledEmailInput field={field} />}
      />
      <ControlledField
        control={form.control}
        name="mailFooterText"
        label={fieldLabel("メールの末尾に入れる文章")}
        description={{ text: "すべてのメールの末尾に表示します(会社名・連絡先など)。空欄のときは何も表示しません。" }}
        renderInput={(field) => <ControlledTextarea field={field} rows={5} maxLength={2000} />}
      />
      <Flex align="center" justify="end" gap="md">
        <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
          キャンセル
        </Button>
        <Button type="submit" size="sm" variant="primary" loading={isSaving}>
          保存
        </Button>
      </Flex>
    </AppForm>
  );
}

/** 『共通設定』のボタンとモーダルの組 */
export function AdminMailSettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)} data-slot="mail-settings-open">
        共通設定
      </Button>
      <AdminMailSettingsModal open={open} onOpenChange={setOpen} />
    </>
  );
}
