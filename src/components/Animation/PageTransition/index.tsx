// src/components/Animation/PageTransition/index.tsx

"use client";

import { useState, type ReactNode } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";

import { FrozenRouter } from "./FrozenRouter";

/** 包む layout の下の段(ルートグループ `(x)` は数えない)からページの深さを取得 */
function getDepth(segments: readonly string[]): number {
  return segments.filter((segment) => !(segment.startsWith("(") && segment.endsWith(")"))).length;
}

/** 包む layout の下の段の字面(子の key)。枠の外への移動では変わらない */
function segmentKey(segments: readonly string[]): string {
  return segments.join("/");
}

const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? "100%" : "-100%",
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? "-100%" : "100%",
    opacity: 0,
  }),
};

type PageTransitionProps = {
  children: ReactNode;
  /** アニメーション時間（秒） @default 0.3 */
  duration?: number;
  /**
   * 包む要素に CSS Containment(contain: layout paint)を掛けるか @default true
   * 掛けると popLayout の切り替えのリフローが外へ波及せず、ちらつかない。代わりに包む要素が position: fixed の子孫の
   * 包含ブロックになり、ページの中の fixed の重なり(下に固定のボタン・自前のモーダルなど)が画面でなくこの要素に付く。
   * そうした重なりを持つページでは false にする(ちらつき止めは無くなる)
   */
  contain?: boolean;
};

/**
 * ページ遷移スライドアニメーション
 *
 * layout.tsx で children をラップして使用する。
 * 包む layout の下の段(useSelectedLayoutSegments)の数の差分でスライド方向を自動判定する(枠の外への移動では切り替えない)。
 * （深くなれば右→左、浅くなれば左→右）
 *
 * @example
 * // app/mypage/layout.tsx
 * <PageTransition>{children}</PageTransition>
 * // position: fixed の重なりを持つページ
 * <PageTransition contain={false}>{children}</PageTransition>
 */
export function PageTransition({ children, duration = 0.3, contain = true }: PageTransitionProps) {
  // 子の key と向きは包む layout の下の段で決める(文書全体の道 usePathname は使わない)。cacheComponents では離れた枠が
  // <Activity> に隠れたまま残り、文書の道で決めると枠の外への移動でも新しい子が足され、戻ると前の子と並ぶ(注文 126)
  const segments = useSelectedLayoutSegments();
  const key = segmentKey(segments);
  const currentDepth = getDepth(segments);
  // 深さの差分でスライド方向を決定（1=前進, -1=後退）
  // 段の字面が変わった render で前回の深さと比べて決め、次の遷移まで保持する(render 中に調整する)
  const [transition, setTransition] = useState({ key, depth: currentDepth, direction: 1 });
  let direction = transition.direction;
  if (transition.key !== key) {
    direction = currentDepth >= transition.depth ? 1 : -1;
    setTransition({ key, depth: currentDepth, direction });
  }

  return (
    <div className="overflow-hidden" style={contain ? { contain: "layout paint" } : undefined}>
      <AnimatePresence initial={false} custom={direction} mode="popLayout">
        <motion.div
          key={key}
          custom={direction}
          variants={slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration, ease: "easeInOut" }}
        >
          <FrozenRouter>{children}</FrozenRouter>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
