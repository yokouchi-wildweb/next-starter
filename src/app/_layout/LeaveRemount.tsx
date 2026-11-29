"use client";

// src/app/_layout/LeaveRemount.tsx — 離れたら外す包み(D137・D141・D142・D151)。上流の 2 か所の専用(画面の作り手 createScreen と
// FrameParts。fork のコードから使う部品ではない、D142: FrameParts に乗らない自前の枠は FrameParts に揃える)。
// cacheComponents の Next は離れた画面を <Activity> に残し、隠すと effect を片付け、表に出すと effect を走らせ直す。
// この包みはその片付けで中身を外し(DOM から消え、body への portal も消える)、走らせ直しで中身を作り直す(前の state・ref は残らない)。
// 初めの値は「出ている」: server の描画・直の読み込みの HTML に本文が入る。key={bfcacheId} や id の鍵は足さない(D141・D145)。
// createScreen には結び目 src/wiring/screen.tsx が渡し、作り手が Suspense の外側に置く(内側は #185 の無限の描き直し、D151)

import { useLayoutEffect, useState, type ReactNode } from "react";

export function LeaveRemount({ children }: Readonly<{ children: ReactNode }>) {
  const [shown, setShown] = useState(true);
  useLayoutEffect(() => {
    // 表に出た(最初の mount では既に true なので描き直さない)。<Activity> の見える・隠れるに合わせる同期で、
    // その合図は effect の走らせ直しと片付けしか無い(描画の中では分からない)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- <Activity> の表に出た合図(effect の走らせ直し)に中身を合わせる
    setShown(true);
    // 隠れる(<Activity> の片付け)・外れる時に中身を外す。外れる時の setState は捨てられるだけ
    return () => setShown(false);
  }, []);
  return shown ? <>{children}</> : null;
}
