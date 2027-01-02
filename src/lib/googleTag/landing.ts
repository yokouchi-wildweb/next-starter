// src/lib/googleTag/landing.ts
// 最初に開いた画面から決まる、GA4 の登録の値: 参照元を無視するか・独自のリンク(招待など)の流入元(純関数)

/**
 * 流入経路の判別表の 1 行（lib 自身の型。userAcquisition の AcquisitionChannelDefinition と同じ形）
 * - clickId: GA / 広告が自分で判別するクリック ID（あれば手動のキャンペーン値は送らない）
 * - link: GA が判別しない独自のリンクの印（招待など。UTM もクリック ID も無いとき channel を送る）
 */
export type GoogleTagChannelDefinition = {
  param: string;
  kind: "clickId" | "link";
  channel: { source: string; medium: string } | null;
};

/** 点 googleTagChannels(./extensionPoints.ts)の項目: 判別表の行を返す(描くたびに読む。上流は userAcquisition) */
export type GoogleTagChannelSource = {
  definitions: () => GoogleTagChannelDefinition[];
};

// パスの型("/wallet/*/purchase/complete"、* = 1 区切り分)に前方一致するか(型の字が comment の終わりの印になるので、行の comment で書く)
function matchesPath(pathname: string, pattern: string): boolean {
  const parts = pathname.split("/");
  return pattern.split("/").every((part, i) => (part === "*" ? Boolean(parts[i]) : part === parts[i]));
}

/**
 * 参照元を無視するか
 * - パス: 外の画面を通る決済から戻る画面を開いた(参照元が取れない環境でも効く)
 * - ドメイン: 途中の画面(認証・決済)から戻って来た
 */
function shouldIgnoreReferrer(
  landing: { pathname: string; referrer: string },
  ignore: { paths: readonly string[]; domains: readonly string[] },
): boolean {
  if (ignore.paths.some((pattern) => matchesPath(landing.pathname, pattern))) return true;
  if (!landing.referrer) return false;
  let host: string;
  try {
    host = new URL(landing.referrer).hostname;
  } catch {
    return false;
  }
  return ignore.domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/**
 * 独自のリンクの印（判別表の link の行。既定は招待リンク ?invite=CODE）だけで流入した場合の
 * GA4 手動キャンペーン値を解決する。
 *
 * 背景: GA4 は utm_* / クリック ID しか流入元判定に使わず、独自の invite
 * パラメータは無視される。X 等でシェアされた招待リンクからの流入が
 * 「t.co / referral」や「(direct) / (none)」に分類されてしまうため、
 * campaign_source / campaign_medium を config で明示し、独自チャンネル
 * （既定: invite / invite）としてセッションを分類させる。
 *
 * 優先順位はサービス側 DB 解析（userAcquisition の classifyVisit）と同一:
 * UTM > クリック ID > link の行。UTM またはクリック ID がある場合は
 * GA 本来の判定（あるいは招待リンクへの utm 併記）を尊重して何もしない。
 * 判別表は呼び出し側が渡す（userAcquisition の getChannelDefinitions と同じ表）。
 *
 * 注意: これはセッションの参照元/メディアの割り当てまで。GA4 のチャンネル
 * グループ表示で「invite」を独自チャンネルとしてまとめたい場合は、GA 側で
 * source=invite を条件にしたカスタムチャンネルグループを別途作成する（任意）。
 */
export function resolveLinkCampaign(
  search: string,
  channels: GoogleTagChannelDefinition[]
): { campaign_source: string; campaign_medium: string } | null {
  const params = new URLSearchParams(search);
  const has = (param: string) => Boolean(params.get(param)?.trim());

  // 値のある link の行のうち表の先の行（channel の無い行は補わない）
  const link = channels.find((row) => row.kind === "link" && row.channel && has(row.param));
  if (!link?.channel) return null;

  // UTM 明示指定が最優先（招待リンクに utm を併記する運用も尊重）
  if (params.get("utm_source") || params.get("utm_medium") || params.get("utm_campaign")) {
    return null;
  }
  // クリック ID があれば広告流入として GA / Ads の自動判定に任せる
  if (channels.some((row) => row.kind === "clickId" && params.get(row.param))) return null;

  return {
    campaign_source: link.channel.source,
    campaign_medium: link.channel.medium,
  };
}

/** GA4 の登録に付ける値。セッションの流入元は最初に開いた画面で決まるので、同意が後から出てもこの値を使う */
export function landingParams(
  landing: { pathname: string; search: string; referrer: string },
  channels: GoogleTagChannelDefinition[],
  ignore: { paths: readonly string[]; domains: readonly string[] },
): Record<string, unknown> {
  const campaign = resolveLinkCampaign(landing.search, channels);
  // 独自のリンクの流入は、参照元(t.co など)に上書きされないよう参照元も無視する
  if (campaign) return { ...campaign, ignore_referrer: true };
  return shouldIgnoreReferrer(landing, ignore) ? { ignore_referrer: true } : {};
}
