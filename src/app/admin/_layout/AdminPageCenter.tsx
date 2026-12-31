// src/app/admin/_layout/AdminPageCenter.tsx

"use client";

import type { ReactNode } from "react";

import { Block } from "@/components/Layout/Block";
import { useMediaQuery } from "@/lib/viewport";

export type AdminPageCenterProps = {
  /** header = ヘッダーの行の中央(sm 以上)/ body = 本文の題の下の行(sm 未満) */
  readonly place: "header" | "body";
  readonly children: ReactNode;
};

/**
 * AdminPage の center の置き場所。AdminPage が同じ中身を両方の場所に渡し、画面の幅に合う方だけが描く(境目 = sm、40rem)。
 * サーバーと hydration の間は幅が分からない(どちらの問い合わせも false)ので、両方を描いて CSS が合わない方を隠す
 * = 最初の表示から最後の場所にある。その直後に合わない方は消え、中身は 1 つだけ残る。
 * 幅が境目をまたぐと中身は作り直される(中だけで持つ値は消える。./README.md)
 */
export function AdminPageCenter({ place, children }: AdminPageCenterProps) {
  const phone = useMediaQuery("(width < 40rem)");
  const wide = useMediaQuery("(width >= 40rem)");

  if (place === "header") return phone ? null : <Block className="hidden sm:contents">{children}</Block>;
  return wide ? null : <Block className="mb-6 sm:hidden">{children}</Block>;
}
