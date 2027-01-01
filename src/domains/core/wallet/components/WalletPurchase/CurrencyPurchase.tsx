// src/domains/core/wallet/components/WalletPurchase/CurrencyPurchase.tsx

"use client";

import { useState, useCallback, useMemo } from "react";
import { Stack } from "@/components/Layout/Stack";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { useCoinPurchase } from "@/domains/core/purchaseRequest/hooks/useCoinPurchase";
import type { WalletType } from "@/domains/wallet/config";
import type { PurchaseDiscountEffect } from "@/domains/core/purchaseRequest/types/couponEffect";
import { setActiveCoupon, clearActiveCoupon } from "@/domains/core/wallet/utils/couponParam";
import { useActiveBankTransfer } from "@/domains/core/bankTransferReview/hooks/useActiveBankTransfer";
import { getVisiblePaymentMethods } from "@/domains/purchaseRequest/utils/paymentMethods";
import { useGate } from "@/featureGate/client";
import { usePurchaseBonuses } from "@/domains/core/wallet/hooks/usePurchaseBonuses";

import { SupportedPaymentMethods, type BlockedPaymentMethod } from "../common/SupportedPaymentMethods";

// purchaseRequest の config.ts の payment. paymentMethods[].id と一致させる（自社銀行振込のメソッド ID）
const INHOUSE_BANK_TRANSFER_METHOD_ID = "bank_transfer_inhouse";

import { PurchaseButton } from "./PurchaseButton";
import { PurchaseSummaryCard } from "./PurchaseSummaryCard";
import { CouponInput } from "./CouponInput";

type CurrencyPurchaseProps = {
  /** 購入する数量 */
  purchaseAmount: number;
  /** 支払い金額（円） */
  paymentAmount: number;
  /** 現在の残高 */
  currentBalance: number;
  /** ウォレット種別 */
  walletType: WalletType;
};

/** 決済の機能が閉じていれば描かない(購入・振込の hook を呼ばない。購入の住所は門番が閉じるので通常は来ない) */
export function CurrencyPurchase(props: CurrencyPurchaseProps) {
  const gate = useGate();
  if (!gate.enabled("payment")) return null;
  return <CurrencyPurchaseBody {...props} />;
}

function CurrencyPurchaseBody({
  purchaseAmount,
  paymentAmount,
  currentBalance,
  walletType,
}: CurrencyPurchaseProps) {
  // クーポン状態
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [couponEffect, setCouponEffect] = useState<PurchaseDiscountEffect | null>(null);

  // 支払い方法の選択状態（未選択 = null）
  // 未選択時は購入ボタンを非活性にし、選択を強制する
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string | null>(null);

  // 進行中の自社銀行振込を取得し、ある場合は bank_transfer_inhouse を選択不可化する
  // （サーバー側の validateInitiation が並行ブロックする仕様の UI 反映）
  // クリックで進行中セッションの redirectUrl へ復帰させる
  // 読んでいる間は「進行中は無い」と言えないので選べない。読めなかった時は注意書きを出して選べるままにする:
  // 振込だけの構成でも購入が止まらず、進行中があればサーバーが新しい申し込みを断って既存の振込へ案内する
  const {
    data: activeBankTransfer,
    error: activeBankTransferError,
    isLoading: isActiveBankTransferLoading,
    mutate: reloadActiveBankTransfer,
  } = useActiveBankTransfer();
  const activeRedirectUrl = activeBankTransfer?.active?.redirectUrl ?? null;
  const isCheckingBankTransfer = activeBankTransfer === undefined && !activeBankTransferError;
  const isBankTransferUnknown =
    activeBankTransfer === undefined &&
    Boolean(activeBankTransferError) &&
    getVisiblePaymentMethods().some((m) => m.id === INHOUSE_BANK_TRANSFER_METHOD_ID && m.status === "available");

  const blockedMethods = useMemo<BlockedPaymentMethod[]>(() => {
    if (isCheckingBankTransfer) {
      return [
        {
          id: INHOUSE_BANK_TRANSFER_METHOD_ID,
          badge: "確認中",
          message: "お振込み中のご購入があるか確認しています",
        },
      ];
    }
    if (!activeRedirectUrl) return [];
    return [
      {
        id: INHOUSE_BANK_TRANSFER_METHOD_ID,
        badge: "進行中",
        message: "現在お振込み中のご購入があります",
        redirectUrl: activeRedirectUrl,
      },
    ];
  }, [activeRedirectUrl, isCheckingBankTransfer]);

  // 選択中のメソッドが後からブロック対象になった場合は未選択に戻す（押下できないボタンが選択状態のまま残るのを防ぐ）
  // render 中に調整する(effect で戻すと、ブロック済みのメソッドが選択された状態で 1 度描画される)
  if (selectedPaymentMethod && blockedMethods.some((b) => b.id === selectedPaymentMethod)) {
    setSelectedPaymentMethod(null);
  }

  // 購入の特典の表示(点 walletPurchaseBonuses。提供元が 0 なら空 = 今まで通り)
  const purchaseBonuses = usePurchaseBonuses();
  const summaryBonuses = purchaseBonuses.forPurchase({
    walletType,
    purchaseAmount,
    paymentMethod: selectedPaymentMethod,
  });
  const { forPaymentMethod } = purchaseBonuses;
  const methodBonuses = useCallback(
    (method: string) => forPaymentMethod({ walletType, method }),
    [forPaymentMethod, walletType],
  );

  // 実際の支払い金額（割引適用後）
  const actualPaymentAmount = couponEffect?.finalPaymentAmount ?? paymentAmount;

  // 決済プロバイダに渡す商品名（UIには表示されない）
  // 通貨種別を含めない汎用表記にしてプロバイダ側のレシート/管理画面でも中立的に表示
  const itemName = `商品購入 ${purchaseAmount.toLocaleString()}`;

  const { purchase, isLoading, error } = useCoinPurchase({
    walletType,
    amount: purchaseAmount,
    paymentAmount,
    paymentMethod: selectedPaymentMethod ?? "",
    itemName,
    couponCode: couponCode ?? undefined,
  });

  const handleCouponApply = useCallback((code: string, effect: PurchaseDiscountEffect) => {
    setCouponCode(code);
    setCouponEffect(effect);
    setActiveCoupon(code);
  }, []);

  const handleCouponClear = useCallback(() => {
    setCouponCode(null);
    setCouponEffect(null);
    clearActiveCoupon();
  }, []);

  return (
    <Stack gap="lg">
      <PurchaseSummaryCard
        purchaseAmount={purchaseAmount}
        paymentAmount={actualPaymentAmount}
        currentBalance={currentBalance}
        walletType={walletType}
        discountAmount={couponEffect?.discountAmount}
        originalPaymentAmount={couponEffect ? paymentAmount : undefined}
        bonuses={summaryBonuses}
      />
      <CouponInput
        paymentAmount={paymentAmount}
        purchaseAmount={purchaseAmount}
        onApply={handleCouponApply}
        onClear={handleCouponClear}
      />
      <SupportedPaymentMethods
        value={selectedPaymentMethod}
        onChange={setSelectedPaymentMethod}
        blockedMethods={blockedMethods}
        methodBonuses={methodBonuses}
      />
      {isBankTransferUnknown && (
        <Stack gap="2xs">
          <LoadPendingNotice
            size="sm"
            isLoading={isActiveBankTransferLoading}
            error={activeBankTransferError}
            fallbackMessage="お振込み中のご購入があるか確認できませんでした。"
            onReload={() => void reloadActiveBankTransfer()}
          />
          <Para size="xs" tone="muted" className="my-0">
            銀行振込も選べますが、お振込み中のご購入があるときは新しくお申し込みいただけません。
          </Para>
        </Stack>
      )}
      <PurchaseButton
        onPurchase={purchase}
        isLoading={isLoading}
        error={error}
        disabled={selectedPaymentMethod === null}
        disabledLabel="決済方法が未選択"
      />
    </Stack>
  );
}
