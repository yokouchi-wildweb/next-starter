/**
 * ボトムナビゲーションの状態を提供するhook
 *
 * 項目は枠の描画用の設定 ../config.ui.ts の bottomMenu、高さは ../config.ts の bottomMenu.height
 * バッジは項目の badge で渡す
 * 差した項目: 点 userMenuItems(menu "bottomNav")を設定の項目に重ねる。閉じた機能への項目は外す(../hooks/dropHiddenItems.ts)
 */

"use client";

import { useMemo } from "react";

import { useFrameSession } from "@/app/_layout/useFrameSession";
import { useLinkHiddenJudge } from "@/components/Navigation/Link";

import { userLayoutConfig } from "../config";
import { userLayoutUiConfig } from "../config.ui";
import { dropHiddenItems } from "../hooks/dropHiddenItems";
import { mergeMenuItems } from "../hooks/mergeMenuItems";
import { usePluggedMenuItems } from "../hooks/usePluggedMenuItems";

export const useBottomNavItems = () => {
  const { isAuthenticated } = useFrameSession().useSession();

  const plugged = usePluggedMenuItems("bottomNav");
  const isHidden = useLinkHiddenJudge();
  const items = useMemo(
    () =>
      dropHiddenItems(
        mergeMenuItems(
          isAuthenticated ? userLayoutUiConfig.bottomMenu.authenticatedMenuItems : userLayoutUiConfig.bottomMenu.guestMenuItems,
          plugged,
          isAuthenticated,
        ),
        isHidden,
      ),
    [isAuthenticated, isHidden, plugged],
  );

  return {
    items,
    height: userLayoutConfig.bottomMenu.height,
  };
};
