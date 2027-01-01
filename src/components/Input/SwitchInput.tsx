// src/components/Input/SwitchInput.tsx

"use client";

import { useId, type ChangeEvent, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { useTypedBeforeReady } from "@/components/Primitives/Input";
import { cn } from "@/lib/cn";
import { cva } from "class-variance-authority";
import { variantOverrides, variantOverrideClasses, type CheckControlSize, type SwitchInputColor } from "@/lib/variantOverrides";

// 見た目の上書き口: src/config/lib/variantOverrides.config.ts の switchInput.track({ base, size, activeColor, inactiveColor })と
// switchInput.indicator({ base, size })。activeColor はオンの間だけ、inactiveColor はオフの間だけ足す
// (下の compoundVariants の既定の色と同じ効き方)。既定のクラスはここ

const trackVariants = cva(
  "relative inline-flex shrink-0 items-center rounded-full px-0.5 transition-colors duration-200 peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
  {
    variants: {
      checked: {
        false: "border border-border shadow-sm",
        true: "shadow-inner",
      },
      interactive: {
        true: "cursor-pointer",
        false: "cursor-not-allowed",
      },
      size: {
        sm: "h-5 w-9",
        md: "h-6 w-11",
        lg: "h-7 w-14",
      } satisfies Record<CheckControlSize, string>,
      activeColor: {
        primary: "",
        secondary: "",
        accent: "",
        destructive: "",
        muted: "",
        success: "",
        warning: "",
      } satisfies Record<SwitchInputColor, string>,
      inactiveColor: {
        primary: "",
        secondary: "",
        accent: "",
        destructive: "",
        muted: "",
        success: "",
        warning: "",
      } satisfies Record<SwitchInputColor, string>,
    },
    defaultVariants: {
      interactive: true,
      size: "md",
      activeColor: "primary",
      inactiveColor: "muted",
    },
    compoundVariants: [
      // activeColor (checked: true)
      { checked: true, activeColor: "primary", class: "bg-primary" },
      { checked: true, activeColor: "secondary", class: "bg-secondary" },
      { checked: true, activeColor: "accent", class: "bg-accent" },
      { checked: true, activeColor: "destructive", class: "bg-destructive" },
      { checked: true, activeColor: "muted", class: "bg-muted" },
      { checked: true, activeColor: "success", class: "bg-success" },
      { checked: true, activeColor: "warning", class: "bg-warning" },
      // inactiveColor (checked: false)
      { checked: false, inactiveColor: "primary", class: "bg-primary" },
      { checked: false, inactiveColor: "secondary", class: "bg-secondary" },
      { checked: false, inactiveColor: "accent", class: "bg-accent" },
      { checked: false, inactiveColor: "destructive", class: "bg-destructive" },
      { checked: false, inactiveColor: "muted", class: "bg-muted" },
      { checked: false, inactiveColor: "success", class: "bg-success" },
      { checked: false, inactiveColor: "warning", class: "bg-warning" },
    ],
  },
);

const indicatorVariants = cva(
  "inline-block rounded-full bg-background transition-transform duration-200",
  {
    variants: {
      checked: {
        false: "translate-x-0 border border-border shadow",
        true: "border border-transparent shadow",
      },
      size: {
        sm: "size-4",
        md: "size-5",
        lg: "size-6",
      } satisfies Record<CheckControlSize, string>,
    },
    defaultVariants: {
      size: "md",
    },
    compoundVariants: [
      { checked: true, size: "sm", class: "translate-x-4" },
      { checked: true, size: "md", class: "translate-x-5" },
      { checked: true, size: "lg", class: "translate-x-7" },
    ],
  },
);

export type SwitchInputProps<T = boolean> = {
  /** 現在の値 */
  value?: T | null;
  /** フィールド名 */
  name?: string;
  /** 値が変更されたときのコールバック */
  onChange: (value: T) => void;
  /** フォーカスが外れたときのコールバック（値変更後に発火） */
  onBlur?: () => void;
  /** ONのときの値（デフォルト: true） */
  onValue?: T;
  /** OFFのときの値（デフォルト: false） */
  offValue?: T;
  /**
   * スイッチの右側に表示するラベル
   */
  label?: ReactNode;
  /**
   * ラベルの下に表示する補足テキスト
   */
  description?: ReactNode;
  /**
   * スイッチ全体の大きさ
   */
  size?: CheckControlSize;
  /**
   * スイッチがオンのときの背景色(テーマトークン)
   */
  activeColor?: SwitchInputColor;
  /**
   * スイッチがオフのときの背景色(テーマトークン)
   */
  inactiveColor?: SwitchInputColor;
} & Omit<
  ComponentPropsWithoutRef<"input">,
  "type" | "value" | "defaultValue" | "defaultChecked" | "checked" | "onChange" | "size" | "name"
>;

export function SwitchInput<T = boolean>(props: SwitchInputProps<T>) {
  const fallbackId = useId();
  const {
    value,
    name,
    onChange,
    onBlur,
    onValue,
    offValue,
    label,
    description,
    className,
    disabled,
    size,
    activeColor,
    inactiveColor,
    id: idFromProps,
    ["aria-labelledby"]: ariaLabelledbyFromProps,
    ["aria-describedby"]: ariaDescribedbyFromProps,
    ...rest
  } = props;

  // デフォルト値を設定（boolean用）
  const resolvedOnValue = (onValue ?? true) as T;
  const resolvedOffValue = (offValue ?? false) as T;

  // onValue/offValue が指定されている場合は厳密比較、そうでなければ Boolean 変換
  const current = onValue !== undefined ? value === resolvedOnValue : Boolean(value);
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.checked ? resolvedOnValue : resolvedOffValue);
    onBlur?.();
  };
  const { ref, shown } = useTypedBeforeReady<HTMLInputElement, boolean>(undefined, current, handleChange);
  const checked = Boolean(shown);
  const inputId = idFromProps ?? name ?? fallbackId;
  const inputName = name ?? undefined;
  const labelId = label ? `${inputId}-label` : undefined;
  const descriptionId = description ? `${inputId}-description` : undefined;
  const ariaLabelledby = [ariaLabelledbyFromProps, labelId].filter(Boolean).join(" ") || undefined;
  const ariaDescribedby = [ariaDescribedbyFromProps, descriptionId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex items-center gap-3", disabled && "opacity-70", className)}>
      <input
        {...rest}
        ref={ref}
        id={inputId}
        name={inputName}
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        aria-labelledby={ariaLabelledby}
        aria-describedby={ariaDescribedby}
        onChange={handleChange}
      />

      {/* トラック = 押す場所だけ(押すと input が切り替わる)。読み上げからは外す: input の名前は隣の見える文字
          (aria-labelledby = labelId)が持つので、ここに名前の写しを入れると順に読んだとき 2 回読まれ、
          写しが無いと名前の無い label が残る */}
      <label
        htmlFor={inputId}
        aria-hidden="true"
        className={cn(
          trackVariants({ checked, interactive: !disabled, size, activeColor, inactiveColor }),
          ...variantOverrideClasses(variantOverrides.switchInput.track, {
            size: size ?? "md",
            activeColor: checked ? (activeColor ?? "primary") : null,
            inactiveColor: checked ? null : (inactiveColor ?? "muted"),
          }),
        )}
      >
        <span
          className={cn(
            indicatorVariants({ checked, size }),
            ...variantOverrideClasses(variantOverrides.switchInput.indicator, { size: size ?? "md" }),
          )}
        />
      </label>

      {(label || description) && (
        <span className="flex flex-col gap-0.5">
          {label ? (
            <span id={labelId} className="text-sm font-medium text-foreground">
              {label}
            </span>
          ) : null}
          {description ? (
            <span id={descriptionId} className="text-xs text-muted-foreground">
              {description}
            </span>
          ) : null}
        </span>
      )}
    </div>
  );
}
