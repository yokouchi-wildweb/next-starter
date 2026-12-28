// src/domains/core/messaging/components/AdminDispatchDetailModal/index.tsx
// セクションコンテナ(管理: 送信 1 件のモーダル、D130)。送信一覧の上に重ねる(詳細の別の画面は無い)。
// 開き先は呼び手(一覧)が持つ: dispatchId があれば開き、閉じると onClose(一覧は URL の ?dispatch を外す = hook useDispatchDetailParam)。
// 本文 = 左右 2 つのペイン(D248、システム通知の書き換えのモーダルと同じ幅・高さ・形): 左 = プレビュー、右 = タブ 基本情報 / 送信状況 / 既読した利用者
// (サービス内通知を含む送信だけ、開いた時だけ取る、D210)。下の帯 = 横 1 列: 左 = 状態の文、右 = 送信の操作・予約を編集・「同じ内容で送る」(自由連絡の送信だけ、D193)。
// 中身は AdminDispatchDetail の入口の物(DispatchDetailPanes・DispatchActions)。
// 流れは hook useAdminDispatchDetail。削除が通ったら onDeleted(一覧は行を消す)、予約を編集で保存できたら onChanged(一覧は行を置き換える)

"use client";

import Modal from "@/components/Overlays/Modal";

import {
  DispatchActions,
  DispatchDetailLoading,
  DispatchDetailMissing,
  DispatchDetailPanes,
} from "@/domains/core/messaging/components/AdminDispatchDetail";
import { dispatchHeading } from "@/domains/core/messaging/components/common/DispatchRow";
import { useAdminDispatchCategories } from "@/domains/core/messaging/hooks/useAdminDispatchCategories";
import { useAdminDispatchDetail } from "@/domains/core/messaging/hooks/useAdminDispatchDetail";
import type { AdminDispatchDetail as AdminDispatchDetailDto } from "@/domains/core/messaging/services/client/adminMessagingClient";

export type AdminDispatchDetailModalProps = {
  /** 開く送信(null = 閉じている) */
  dispatchId: string | null;
  onClose: () => void;
  /** 削除が通った後(一覧は取り直す。モーダルは onClose で閉じる) */
  onDeleted?: () => void;
  /** 予約を編集で保存できた後(返った送信 1 件。一覧は行を置き換える) */
  onChanged?: (dispatch: AdminDispatchDetailDto) => void;
};

// 幅・高さはシステム通知の書き換えのモーダルにそろえる(左右 2 つのペイン)
const MODAL_WIDTH = "1200px";
const MODAL_HEIGHT = "85vh";
const OBSERVER_OPTIONS: IntersectionObserverInit = { rootMargin: "0px 0px 160px 0px", threshold: 0.1 };

export function AdminDispatchDetailModal({ dispatchId, onClose, onDeleted, onChanged }: AdminDispatchDetailModalProps) {
  if (!dispatchId) return null;
  // 送信ごとに作り直す(前の送信のタブ・絞りを持ち越さない)
  return (
    <DispatchDetailModalBody
      key={dispatchId}
      dispatchId={dispatchId}
      onClose={onClose}
      onDeleted={onDeleted}
      onChanged={onChanged}
    />
  );
}

function DispatchDetailModalBody({
  dispatchId,
  onClose,
  onDeleted,
  onChanged,
}: Pick<AdminDispatchDetailModalProps, "onClose" | "onDeleted" | "onChanged"> & { dispatchId: string }) {
  const detail = useAdminDispatchDetail(dispatchId, {
    observerOptions: OBSERVER_OPTIONS,
    onDeleted: () => {
      onDeleted?.();
      onClose();
    },
  });
  const categories = useAdminDispatchCategories();
  const { dispatch, error, isLoading } = detail;
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
  };

  if (!dispatch) {
    return (
      <Modal
        open
        onOpenChange={onOpenChange}
        title="送信の詳細"
        maxWidth={MODAL_WIDTH}
        maxHeight={MODAL_HEIGHT}
        height={MODAL_HEIGHT}
      >
        {isLoading ? <DispatchDetailLoading /> : <DispatchDetailMissing error={error} />}
      </Modal>
    );
  }

  return (
    <Modal
      open
      onOpenChange={onOpenChange}
      title={`送信の詳細: ${dispatchHeading(dispatch)}`}
      maxWidth={MODAL_WIDTH}
      maxHeight={MODAL_HEIGHT}
      height={MODAL_HEIGHT}
      footer={<DispatchActions detail={detail} onEdited={onChanged} />}
    >
      <DispatchDetailPanes detail={detail} categoryLabel={categories.labelOf(dispatch.category)} />
    </Modal>
  );
}
