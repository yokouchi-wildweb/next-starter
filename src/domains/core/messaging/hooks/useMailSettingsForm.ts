"use client";

// src/domains/core/messaging/hooks/useMailSettingsForm.ts
//
// 管理: メールの共通設定(差出人の名前・返信先・全メール共通の末尾の文、D237)の編集のフォーム(公開の hook)。
// 値の家は setting のキー(messaging/plugs/settingFields の mailFromName・mailReplyTo・mailFooterText、設定の画面には出さない)。
// 読み書きは setting の公開の hook(useSetting・useUpdateSetting = /api/setting/admin)。検証はキーの schema と同じ。
// open の間だけ読む。読めた値で初期化し、保存が通れば onSaved(閉じるのは置き場)。保存の失敗は toast を出して投げ直す

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { err } from "@/lib/errors";
import { useToast } from "@/lib/toast";

import { useSetting } from "@/domains/core/setting/hooks/useSetting";
import { useUpdateSetting } from "@/domains/core/setting/hooks/useUpdateSetting";

import { field as mailFooterText } from "../plugs/settingFields/mailFooterText";
import { field as mailFromName } from "../plugs/settingFields/mailFromName";
import { field as mailReplyTo } from "../plugs/settingFields/mailReplyTo";

// キーの schema は .default("") を持つ(読み手の既定)。フォームは 3 つとも必ず値を持つので、既定を外して入力と出力の型をそろえる
const schema = z.object({
  mailFromName: mailFromName.schema.removeDefault(),
  mailReplyTo: mailReplyTo.schema.removeDefault(),
  mailFooterText: mailFooterText.schema.removeDefault(),
});

export type MailSettingsValues = z.infer<typeof schema>;

const EMPTY: MailSettingsValues = { mailFromName: "", mailReplyTo: "", mailFooterText: "" };

export function useMailSettingsForm(options: { open: boolean; onSaved?: () => void }) {
  const { open, onSaved } = options;
  const { showToast } = useToast();
  const setting = useSetting();
  const update = useUpdateSetting();
  const resolver = useMemo(() => zodResolver(schema), []);
  const form = useForm<MailSettingsValues>({ resolver, defaultValues: EMPTY });
  const loaded = setting.data;

  useEffect(() => {
    if (!open || !loaded) return;
    form.reset({
      mailFromName: loaded.mailFromName ?? "",
      mailReplyTo: loaded.mailReplyTo ?? "",
      mailFooterText: loaded.mailFooterText ?? "",
    });
  }, [open, loaded, form]);

  const onSubmit = async (values: MailSettingsValues) => {
    try {
      await update.trigger({ id: "global", data: values });
      showToast("メールの共通設定を保存しました", "success");
      onSaved?.();
    } catch (error) {
      showToast(err(error, "メールの共通設定を保存できませんでした"), "error");
      throw error;
    }
  };

  return {
    form,
    onSubmit,
    isLoading: setting.isLoading,
    loadError: setting.error ?? null,
    isSaving: update.isMutating,
  };
}
