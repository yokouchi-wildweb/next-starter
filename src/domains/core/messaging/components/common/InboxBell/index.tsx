// src/domains/core/messaging/components/common/InboxBell/index.tsx
// 部品(props だけ): 通知のベル。ベルのアイコンのリンクと未読の数の印(0 は印なし、100 以上は 99+、読めなかった時は「-」)。
// 読み上げは label(既定「お知らせ」「お知らせ(未読 n 件)」)。出すか・数・行き先は hook useInboxBell(入れ物 InboxHeaderBell)

"use client";

import { Bell } from "lucide-react";

import { Link } from "@/components/Navigation/Link";
import { Span } from "@/components/TextBlocks/Span";
import { cn } from "@/lib/cn";

/** 数の印に出す上限(超えると「99+」) */
export const INBOX_BELL_MAX_COUNT = 99;

export type InboxBellProps = {
  /** 未読の数(0 は印を描かない) */
  count: number;
  /** 未読の数を読めなかった(数の代わりに「-」の印を出し、読み上げでも伝える。既定 false) */
  countFailed?: boolean;
  /** 押した時の行き先(上流は受け取り箱 /messages) */
  href: string;
  /** 読み上げの文(既定 = 「お知らせ」/「お知らせ(未読 n 件)」/「お知らせ(未読の数を取得できませんでした)」) */
  label?: string;
  className?: string;
};

/** 数の印の文(0 以下は null) */
export function inboxBellBadgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > INBOX_BELL_MAX_COUNT ? `${INBOX_BELL_MAX_COUNT}+` : String(count);
}

export function InboxBell({ count, countFailed = false, href, label, className }: InboxBellProps) {
  const badge = countFailed ? "-" : inboxBellBadgeText(count);
  const defaultLabel = countFailed ? "お知らせ(未読の数を取得できませんでした)" : count > 0 ? `お知らせ(未読 ${count} 件)` : "お知らせ";
  return (
    <Link
      href={href}
      aria-label={label ?? defaultLabel}
      className={cn(
        "relative flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
    >
      <Bell className="size-5" aria-hidden />
      {badge !== null && (
        <Span
          size="inherit"
          weight="inherit"
          aria-hidden
          className={cn(
            "absolute top-0 right-0 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-medium",
            countFailed ? "bg-muted text-muted-foreground" : "bg-destructive text-destructive-foreground",
          )}
        >
          {badge}
        </Span>
      )}
    </Link>
  );
}
