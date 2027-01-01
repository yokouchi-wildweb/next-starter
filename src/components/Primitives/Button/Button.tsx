// src/components/Primitives/Button/Button.tsx

import * as React from "react";
import { Slot } from "radix-ui";

import { cn } from "@/lib/cn/index";

const baseButtonClassName =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

/** 中の svg に大きさの class(size-*)が無いとき 16px に揃える token。iconSizing="none" で外す */
const iconSizeClassName = "[&_svg:not([class*='size-'])]:size-4";

/** 中のアイコンの大きさ: auto(既定) = size-* の無い svg を 16px に揃える / none = 呼び手が付けた大きさ(h-* w-* や style)のまま */
export type ButtonIconSizing = "auto" | "none";

/**
 * Carousel に貸す印の名前(前後のボタン)。印の持ち主は Carousel。
 * Carousel は Button を読むので、ここから Carousel を読まない(型でも単位の輪になる)。字面で書く
 */
type CarouselButtonSlot = "carousel-previous" | "carousel-next";

/**
 * 枠に貸す印の名前(下のナビのメニュー項目 BottomNavMenuEntry が渡す)。印の持ち主は枠(src/app/(user)/_layout/README.md の一覧)で、
 * Primitives の一覧には載せない(export しないので slots.mjs の型つきの値の読み手も数えない)。Primitives は src/app を読まないので字面で書く
 */
type FrameButtonSlot = "bottom-nav-item";

/**
 * 表の部品 tableSuite に貸す印の名前(セルのクリックの押し口 cell-click-overlay)。印の持ち主は tableSuite で、Primitives の一覧には載せない。
 * Primitives は lib を読まないので字面で書く
 */
type TableSuiteButtonSlot = "cell-click-overlay";

/**
 * 印(data-slot)の名前。どの文字列でもよい: 画面・ドメインの部品と fork は自分のボタンに自分の名前を渡す(持ち主は渡す側。ここに名前を足さない)。
 * 並べた名前はエディタの候補に出る物(既定の button と、Carousel・枠・tableSuite に貸す名前)
 */
export type ButtonSlot = "button" | CarouselButtonSlot | FrameButtonSlot | TableSuiteButtonSlot | (string & {});

const Button = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ComponentPropsWithoutRef<"button">, "slot"> & {
    asChild?: boolean;
    /** 印(data-slot)の名前 @default "button"。props の data-slot は上書きされて出ないので、名前はここに渡す */
    slot?: ButtonSlot;
    /** 中のアイコンの大きさを揃えるか @default "auto" */
    iconSizing?: ButtonIconSizing;
  }
>(({ className, asChild = false, slot = "button", iconSizing = "auto", ...props }, ref) => {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      ref={ref}
      {...props}
      data-slot={slot}
      // className は分割代入で props から外してあるので、広げの後ろでも呼び手の値を落とさない(属性の並びを前と同じ data-slot → class に保つ)
      className={cn(
        iconSizing === "none" ? baseButtonClassName.replace(` ${iconSizeClassName}`, "") : baseButtonClassName,
        className,
      )}
    />
  );
});

Button.displayName = "Button";

export { Button, baseButtonClassName };
