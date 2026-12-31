"use client"

import * as React from "react"
import { Tabs as TabsPrimitive } from "radix-ui"

import { cn } from "@/lib/cn"

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      className={cn("flex flex-col gap-2", className)}
      {...props}
      data-slot="tabs"
    />
  )
}

/** 選んだタブを見える所へ寄せた時に、端に残す幅(px)。隣のタブが少し見え、続きがあると分かる */
const REVEAL_MARGIN = 24

/**
 * 選んだタブが列の見える範囲の外なら、列だけを横に送って中へ入れる。
 * タブと残す幅が見える範囲に入りきらない時は、いつも左端に合わせる: 名前の頭から読め、何度呼んでも同じ所で止まる
 * (端に寄せて残す幅を足すと反対の端からはみ出し、呼ばれるたびに左右を行き来する)。
 * scrollIntoView は使わない(モーダルやページなど、外側の送りまで動かす)。
 */
function revealActiveTab(scroller: HTMLElement) {
  const tab = scroller.querySelector('[role="tab"][data-state="active"], [aria-current="page"]')
  if (!tab) return
  const box = scroller.getBoundingClientRect()
  const rect = tab.getBoundingClientRect()
  // 開く動き(拡大)の途中は見た目の幅が縮んでいるので、送る量を元の大きさに直す
  const scale = box.width / scroller.offsetWidth || 1
  if (rect.width + REVEAL_MARGIN * scale > box.width) {
    scroller.scrollLeft += (rect.left - box.left) / scale
  } else if (rect.left < box.left) {
    scroller.scrollLeft -= (box.left - rect.left) / scale + REVEAL_MARGIN
  } else if (rect.right > box.right) {
    scroller.scrollLeft += (rect.right - box.right) / scale + REVEAL_MARGIN
  }
}

/**
 * タブの列を入れる横送りの箱。入りきる時の見た目は箱が無い時と同じ。
 * - 列の側に min-w-max を付ける(中身より縮まず、あふれた分を箱が送る)。タブに min-w-0 を付けると名前より細く縮んで重なる
 * - 選んだタブは、開いた時・替わった時・幅が変わった時に見える所へ寄せる(入りきらないタブは名前の頭から見せる)
 * - 6px の余白(負の margin で相殺)は、列の枠より高いタブとフォーカスの輪が切れないため。余白の上は押しても下の物に届く
 */
function TabsScroller({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null)

  React.useLayoutEffect(() => {
    const scroller = ref.current
    if (!scroller) return
    const reveal = () => revealActiveTab(scroller)
    reveal()

    // 選んだタブは Radix の中か呼び手の URL が持つので、印の変化で知る
    const marks = typeof MutationObserver === "undefined" ? null : new MutationObserver(reveal)
    marks?.observe(scroller, { subtree: true, attributes: true, attributeFilter: ["data-state", "aria-current"] })
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal)
    sizes?.observe(scroller)

    return () => {
      marks?.disconnect()
      sizes?.disconnect()
    }
  }, [])

  return (
    <div
      ref={ref}
      className="pointer-events-none -m-1.5 flex flex-col overflow-x-auto overflow-y-hidden p-1.5 [scrollbar-width:none] *:pointer-events-auto"
      data-slot="tabs-scroller"
    >
      {children}
    </div>
  )
}

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsScroller>
      <TabsPrimitive.List
        className={cn(
          "inline-flex h-9 w-fit min-w-max items-center justify-center rounded-lg p-[3px]",
          className
        )}
        {...props}
        data-slot="tabs-list"
      />
    </TabsScroller>
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring text-foreground dark:text-muted-foreground inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-3 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
      data-slot="tabs-trigger"
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn("flex-1 outline-none", className)}
      {...props}
      data-slot="tabs-content"
    />
  )
}

export { Tabs, TabsScroller, TabsList, TabsTrigger, TabsContent }
