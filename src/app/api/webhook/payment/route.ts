// src/app/api/webhook/payment/route.ts

import { NextResponse } from "next/server";

import { createApiRoute } from "@/wiring/apiRoute";
import { eventIdOfBody, payloadOfBody, providerEventService } from "@/domains/core/providerEvent/services/server";
import { purchaseRequestService } from "@/domains/core/purchaseRequest/services/server/purchaseRequestService";
import { isDomainError } from "@/lib/errors";
import {
  getPaymentProvider,
  type PaymentProviderName,
} from "@/domains/core/purchaseRequest/services/server/payment";
import { purchaseRequestConfig } from "@/domains/purchaseRequest/config";

/**
 * 設定済みプロバイダ名の集合（purchaseRequest/config.ts の payment から動的に導出）
 * Webhook URL の `?provider=<name>` バリデーションに使用する。
 */
const CONFIGURED_PROVIDER_NAMES = new Set<string>(Object.keys(purchaseRequestConfig.payment.providers));

/**
 * Webhook 署名を検証
 * @returns 署名が有効な場合は署名文字列、無効な場合は null、検証不要な場合は undefined
 */
async function verifySignature(
  request: Request,
  providerName: PaymentProviderName
): Promise<{ valid: boolean; signature?: string }> {
  const signatureHeader = purchaseRequestConfig.payment.webhook.signatureHeaders[providerName];

  // 署名検証が不要なプロバイダ（dummy など）
  if (signatureHeader === null || signatureHeader === undefined) {
    return { valid: true };
  }

  // 署名ヘッダーを取得
  const signature = request.headers.get(signatureHeader);
  if (!signature) {
    console.warn(`Webhook missing signature header: ${signatureHeader}`);
    return { valid: false };
  }

  // プロバイダの署名検証メソッドを呼び出し
  const provider = getPaymentProvider(providerName);
  if (!provider.verifyWebhookSignature) {
    // 署名検証メソッドが未実装の場合は署名があれば有効とみなす
    console.warn(`Provider ${providerName} has no verifyWebhookSignature method`);
    return { valid: true, signature };
  }

  const isValid = await provider.verifyWebhookSignature(request.clone(), signature);
  return { valid: isValid, signature: isValid ? signature : undefined };
}

/**
 * 決済プロバイダからの Webhook。
 * 認可: 呼び手は利用者でなくプロバイダなので access "public"。真正性はハンドラで provider の署名を検証して確かめる
 * （署名が無効なら何もしない）。利用者の決済の確定はここと status route（本人照合 + provider 照会）が守る。
 * 署名の後に受け取りの記録（providerEvent、provider "payment:<提供元>"）を書いてから処理する。決済の契約は出来事の id を渡さないので
 * 出来事の id = 生の本文の sha256（同じ本文の再送 = 重複。契約が出来事の id を持てば置き換える）。処理済みの重複は処理せず 200。
 * 処理を終えた（200 で答えた）記録に処理済みの印を付け、500（提供元に送り直させる）は付けない。厳しい段でも処理する（決済の完了、"always"）
 */
export const POST = createApiRoute(
  {
    operation: "POST /api/webhook/payment",
    // 決済の完了の通知は止めない: 厳しい段（切り替えの凍結）でも受ける（止めると進行中の支払いの完了を取りこぼす。D24）
    maintenance: "always",
    operationType: "write",
    access: "public",
    skipForDemo: false,
  },
  async (req) => {
    // Webhook URL は ?provider=<name> クエリで配信元プロバイダを必ず指定すること。
    // 各プロバイダのダッシュボードに登録する Webhook URL に含める運用。
    const providerParam = req.nextUrl.searchParams.get("provider");
    if (!providerParam || !CONFIGURED_PROVIDER_NAMES.has(providerParam)) {
      console.warn(
        `[webhook] provider クエリが未指定または未知の値: provider=${providerParam ?? "(none)"}`,
      );
      return NextResponse.json(
        {
          success: false,
          error: "invalid_provider",
          message: "provider クエリパラメータの指定が必要です。",
        },
        { status: 400 },
      );
    }
    const providerName = providerParam as PaymentProviderName;

    // 1. 署名検証
    const signatureResult = await verifySignature(req.clone(), providerName);
    if (!signatureResult.valid) {
      console.error(`Webhook signature verification failed for provider: ${providerName}`);
      return NextResponse.json(
        { success: false, error: "invalid_signature", message: "署名の検証に失敗しました。" },
        { status: 401 }
      );
    }

    // 2. 受け取りの記録（処理済みの重複は処理しない）
    const rawBody = await req.clone().text();
    const receipt = await providerEventService.recordReceipt({
      provider: `payment:${providerName}`,
      eventId: eventIdOfBody(rawBody),
      payload: payloadOfBody(rawBody),
    });
    if (receipt.processed) {
      return NextResponse.json({ success: true, message: "処理済みの通知です。" }, { status: 200 });
    }

    // 3. Webhook 処理（200 で答えた物に処理済みの印）
    try {
      const result = await purchaseRequestService.handleWebhook({
        request: req.clone(),
        providerName,
        webhookSignature: signatureResult.signature,
      });
      await providerEventService.markProcessed(receipt.id);
      return result;
    } catch (error) {
      // Webhook は全ケースで 200 を返す（プロバイダーのリトライストームを防止）
      if (isDomainError(error)) {
        await providerEventService.markProcessed(receipt.id);
        if (error.status === 404) {
          console.warn("Webhook received for unknown session");
          return NextResponse.json(
            { success: true, message: "セッションが見つかりませんでした。" },
            { status: 200 }
          );
        }
        console.error(`[webhook] DomainError: ${error.status} ${error.message}`);
        return NextResponse.json(
          { success: false, error: "processing_error", message: error.message },
          { status: 200 }
        );
      }
      // DB障害等の500系エラーはプロバイダーにリトライさせる
      console.error("[webhook] Unexpected error:", error);
      return NextResponse.json(
        { success: false, error: "internal_error", message: "内部エラーが発生しました" },
        { status: 500 }
      );
    }
  }
);
