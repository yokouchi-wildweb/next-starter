// src/components/Overlays/DetailModal/types.ts

import { ReactNode } from "react";

import type { BadgeVariant } from "@/components/Badge/badge-variants";

export type DetailModalCell = {
  label: ReactNode;
  value: ReactNode;
};

export type DetailModalRow = DetailModalCell[] | ReactNode[];

export type DetailModalBadge = {
  text: string;
  /** バッジの色(SolidBadge の variant) @default "success" */
  variant?: BadgeVariant;
};

export type DetailModalMedia = {
  type?: "image" | "video";
  url: string;
  alt?: string;
  poster?: string;
};

export type DetailModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  titleSrOnly?: boolean;
  badge?: DetailModalBadge;
  media?: DetailModalMedia;
  /** カスタムメディアノード。指定時はmediaより優先して表示 */
  mediaNode?: ReactNode;
  rows?: DetailModalRow[];
  footer?: ReactNode;
  className?: string;
  /** 開いた直後の自動フォーカス制御（Modal 経由で Radix に透過） */
  onOpenAutoFocus?: (event: Event) => void;
  /** 閉じた後のフォーカス制御（Modal 経由で Radix に透過） */
  onCloseAutoFocus?: (event: Event) => void;
};
