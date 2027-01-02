// src/domains/core/messaging/constants/deliveryErrors.ts
//
// 失敗した配達の理由の符号(AdminDeliveryRow.errorCode = last_error の「符号: 文」の符号の部分)の文。
// 管理の送信の詳細が「なぜ失敗したか」を出す。provider の生の文は返さない(dispatchDto の決まり)ので、符号と文だけ。
// 文の無い符号は共通の文(DELIVERY_ERROR_FALLBACK)。server を import しない(client の部品からも読むため)

export const DELIVERY_ERROR_TEXT: Readonly<Record<string, string>> = {
  unsubscribe_key_missing: "配信停止リンクの設定がないため、配信停止リンクが必要なメールを送信しませんでした",
  send_threw: "送信処理でエラーが発生しました",
  no_result: "送信結果を受け取れませんでした",
  delivery_missing: "送信状況の記録が見つかりませんでした",
  definition_invalid: "通知の設定に誤りがあります",
  dispatch_missing: "送信が見つかりませんでした",
  render_failed: "メールの本文を作成できませんでした",
  render_fallback: "本文を作成できなかったため、既定の形式で送信しました",
  rate_limited: "送信サービスの送信数の上限に達しました",
  invalid_address: "宛先の形式が正しくありません",
  timeout: "送信サービスから時間内に応答がありませんでした",
  // 予約・後回しの送信をその記録から組み直せなかった(D128)
  values_missing: "送信の内容が記録に残っていないため、予約・後回しの送信を作成できませんでした",
  layout_missing: "送信に使うレイアウトが見つからないため、送信を作成できませんでした",
  layout_unreadable: "送信に使ったレイアウトの版が新しい版に読み替えられないため、送信を作成できませんでした",
  // SMS(plugs/messagingChannels/sms/)
  sms_user_required: "SMSは電話番号を確認したユーザーにだけ送れます",
  sms_number_check_failed: "宛先の電話番号を確かめられなかったため、送信しませんでした",
  sms_number_changed: "電話番号が変わったか、確認済みでなくなったため、送信しませんでした",
  sms_empty_text: "本文が空のため、送信しませんでした",
  sms_text_too_long: "本文がSMSの長さの上限に収まらないため、送信しませんでした",
  sms_country_not_allowed: "SMSの送信を許可していない国の電話番号です",
  sms_interval: "同じ内容のSMSを送ったばかりのため、送信を見合わせました",
  sms_limit_number: "この電話番号への1日のSMSの上限に達したため、送信しませんでした",
  sms_limit_user: "このユーザーへの1日のSMSの上限に達したため、送信しませんでした",
  sms_limit_total: "サービス全体の1日のSMSの上限に達したため、送信しませんでした",
  sms_limit_check_failed: "SMSの上限を確かめられなかったため、送信しませんでした",
  sms_not_configured: "SMSの送信サービスの設定がないため、送信しませんでした",
  sms_invalid_number: "SMSを受け取れない電話番号です",
  sms_rate_limited: "SMSの送信サービスの上限に達しました",
  sms_unavailable: "SMSの送信サービスに断られたか、接続できませんでした",
  sms_timeout: "SMSの送信サービスから時間内に応答がなく、届いたか分かりません",
  sms_connection_lost: "SMSの送信サービスとの接続が途中で切れ、届いたか分かりません",
  sms_server_error: "SMSの送信サービスでエラーが起き、届いたか分かりません",
};

/** 符号の文が無い時の文 */
export const DELIVERY_ERROR_FALLBACK = "送信できませんでした";

/** 符号の文。末尾が業者の誤りの番号の符号(例 sms_unavailable_21408)は、番号を除いた符号の文に番号を添える */
export function deliveryErrorText(code: string): string {
  const [, base, number] = /^(.+)_(\d+)$/.exec(code) ?? [];
  const text = DELIVERY_ERROR_TEXT[code] ?? (base ? DELIVERY_ERROR_TEXT[base] : undefined);
  if (!text) return DELIVERY_ERROR_FALLBACK;
  return number && !DELIVERY_ERROR_TEXT[code] ? `${text}(エラー番号 ${number})` : text;
}
