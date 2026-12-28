// src/domains/core/messaging/components/common/OverrideFieldEditor/index.tsx
// 部品(props だけ): 文言の欄 1 つの編集(欄 = レイアウトの欄、D132)。入力は欄の宣言の型で部品 LayoutFieldInput が描く
// (1行テキスト・段落・複数行テキスト・画像・ボタン・リンク・日付・数・選択肢・並び・組・ラベルと値・ブロックの並び)。
// 欄に入ると onFocusField(プレビューの枠、D80)。
// 印(OverrideFieldMarks: 直した・コードが変わった・使えない・直せなくなった・未保存)・使えない理由・知らない {{鍵}}・
// 保存の誤り(error)・入力の下の 1 行(D239): 『デフォルトの文言』+『表示』(開け閉め。直した欄は初めから開く)+ すぐ右に同じ大きさの『元の文言に戻す』
// (保存してある欄は確かめ 1 回でその場で戻る = onReset の Promise の間 loading、下書きだけの欄は確かめずに下書きを捨てる)。開くとコードの値を同じ入力の部品で読むだけに描く。
// 保存はモーダルの下の帯の 1 回だけ(D132)。直せなくなった欄も元の文言に戻すだけ。レイアウトに無い欄の行(宣言が無い)は保存した値を文字で見せる。
// 見せる値の {{鍵}} → {{別名}}(D133)は呼び手が直した値で渡す(value・codeValue・unknownKeys)

"use client";

import { useState } from "react";

import { SoftBadge } from "@/components/Badge/SoftBadge";
import { Button } from "@/components/Button/Button";
import { Label } from "@/components/Input/Label";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { ConfirmPopover } from "@/components/Overlays/Popover";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import type { MessageFieldShape } from "@/lib/messaging";

import { messageChannelLabel } from "@/domains/core/messaging/constants/channelLabels";
import type { OverrideFieldValue } from "@/domains/core/messaging/hooks/useMessageOverrideEditor";
import type { AdminOverrideField } from "@/domains/core/messaging/services/client/overrideClient";

import { VarTags } from "../VarTags";
import { LayoutFieldInput } from "../LayoutFields";
import { OverrideFieldMarks } from "../OverrideFieldMarks";

/** 1 行の欄か(改行を入れない、D78) */
export function isSingleLineOverrideField(field: Pick<AdminOverrideField, "spec">): boolean {
  return field.spec?.type === "line";
}

/** 欄の見出し(宣言の見出し、無ければ欄の鍵) */
export function overrideFieldLabel(field: Pick<AdminOverrideField, "spec" | "path">): string {
  return field.spec?.label ?? field.path;
}

/** 値を読む形に(段落は空行で区切る。宣言の無い行だけが使う) */
function asText(value: unknown): string {
  if (Array.isArray(value)) return value.map(asText).join("\n\n");
  if (value && typeof value === "object") return Object.values(value).map(asText).filter(Boolean).join(" / ");
  return value === null || value === undefined ? "" : String(value);
}

const NOOP = () => {};

export type OverrideFieldEditorProps = {
  field: AdminOverrideField;
  value: OverrideFieldValue;
  onChange: (value: OverrideFieldValue) => void;
  dirty: boolean;
  /** 下書きの中の知らない {{鍵}} */
  unknownKeys: readonly string[];
  /** 元の文言に戻す(保存してある欄はその場で行を消す Promise、下書きだけの欄は下書きを捨てる) */
  onReset: () => void | Promise<void>;
  /** 戻している最中(ボタンを押せなくする) */
  resetting?: boolean;
  /** 保存の誤り(まとめての保存で、この欄が通らなかった理由) */
  error?: string | null;
  /** 欄に入った時("<欄>[.<部分>|.<番号>]") */
  onFocusField?: (path: string) => void;
  /**
   * 送信チャンネルの印(D117): true = 「全経路で共通」、false = 「<経路>だけ」(field.channels)、省略 = 印なし。
   * 呼び手が連絡の送信チャンネルの全部と field.channels を比べて決める
   */
  commonToAll?: boolean;
  /** デフォルトの文言として見せる値(呼び手が {{鍵}} を別名にした物)。省略 = field.codeValue */
  codeValue?: OverrideFieldValue;
};

export function OverrideFieldEditor({
  field,
  value,
  onChange,
  dirty,
  unknownKeys,
  onReset,
  resetting = false,
  error = null,
  onFocusField,
  commonToAll,
  codeValue,
}: OverrideFieldEditorProps) {
  const id = `override-${field.path.replace(/[^a-zA-Z0-9]/g, "-")}`;
  // 欄の宣言は型の和(MessageFieldShape)に見出しなどを足した物。送信チャンネルの印を除いた型なので入力の形として読む
  const shape = field.spec ? (field.spec as unknown as MessageFieldShape) : null;
  const [codeOpen, setCodeOpen] = useState<boolean | null>(null);
  // 直した欄は初めから開く(押せば閉じる)
  const showCode = codeOpen ?? field.edited;
  return (
    <Stack gap="sm" className="rounded-md border border-border bg-card p-4" data-slot="override-field-editor">
      <Flex align="center" justify="between" gap="md" wrap="wrap">
        <Flex align="center" gap="xs" wrap="wrap">
          <Label htmlFor={id} className="text-sm font-medium">
            {overrideFieldLabel(field)}
          </Label>
          {commonToAll === true ? (
            <SoftBadge variant="outline" size="sm" data-slot="override-field-common-mark">
              すべての送信方法で共通
            </SoftBadge>
          ) : commonToAll === false && field.channels.length > 0 ? (
            <SoftBadge variant="secondary" size="sm" data-slot="override-field-channel-mark">
              {field.channels.map(messageChannelLabel).join("・")}だけ
            </SoftBadge>
          ) : null}
        </Flex>
        <OverrideFieldMarks field={field} dirty={dirty} />
      </Flex>

      {field.unusable && field.problem ? (
        <Para size="sm" tone="destructive" className="my-0">
          {field.problem}
        </Para>
      ) : null}

      {shape && field.editable ? (
        <LayoutFieldInput
          id={id}
          path={field.path}
          shape={shape}
          value={value}
          onChange={onChange}
          placeholder={field.spec?.placeholder}
          onFocusField={onFocusField}
        />
      ) : (
        <Para size="sm" tone="muted" className="my-0 whitespace-pre-wrap">
          {asText(field.value) || "-"}
        </Para>
      )}

      {error ? (
        <Para size="sm" tone="destructive" className="my-0" data-slot="override-field-error">
          {error}
        </Para>
      ) : null}
      {unknownKeys.length > 0 ? <VarTags common={[]} own={[]} unknownNames={unknownKeys} showTitle={false} /> : null}

      {shape || field.edited || dirty ? (
        <Stack gap="2xs" data-slot="override-field-code">
          <Flex align="center" gap="xs" wrap="wrap">
            {shape ? (
              <>
                <Span size="xs" tone="muted">
                  デフォルトの文言
                </Span>
                <Button type="button" size="xs" variant="outline" onClick={() => setCodeOpen(!showCode)} aria-expanded={showCode}>
                  {showCode ? "閉じる" : "表示"}
                </Button>
              </>
            ) : null}
            {field.edited ? (
              <ConfirmPopover
                trigger={
                  <Button type="button" size="xs" variant="outline" disabled={resetting} data-slot="override-field-reset">
                    元の文言に戻す
                  </Button>
                }
                title="元の文言に戻す"
                description="この項目で編集した文言を削除し、デフォルトの文言に戻します。"
                confirmLabel="戻す"
                onConfirm={onReset}
              />
            ) : dirty ? (
              <Button type="button" size="xs" variant="outline" onClick={() => void onReset()} data-slot="override-field-reset">
                元の文言に戻す
              </Button>
            ) : null}
          </Flex>
          {shape && showCode ? (
            <Stack gap="2xs" className="rounded bg-muted/40 p-2">
              <LayoutFieldInput id={`${id}-code`} path={field.path} shape={shape} value={(codeValue === undefined ? field.codeValue : codeValue) ?? ""} onChange={NOOP} readOnly />
            </Stack>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
