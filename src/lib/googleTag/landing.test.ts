// src/lib/googleTag/landing.test.ts
// 最初に開いた画面から決まる GA4 の登録の値の検査(既定の一覧で)。招待などの判別そのものは userAcquisition の classifyVisit.test.ts も同じ表で見る
import { before, test } from "node:test";
import assert from "node:assert/strict";

import { landingParams, type GoogleTagChannelDefinition } from "./landing";

const channels: GoogleTagChannelDefinition[] = [
  { param: "gclid", kind: "clickId", channel: null },
  { param: "invite", kind: "link", channel: { source: "invite", medium: "invite" } },
];
let ignore: { paths: string[]; domains: string[] };
before(async () => {
  const { googleTagConfigDef } = await import("./config");
  const defaults = googleTagConfigDef.compose({});
  ignore = { paths: defaults.ignoreReferrerPaths, domains: defaults.ignoreReferrerDomains };
});

const at = (pathname: string, search = "", referrer = "") => landingParams({ pathname, search, referrer }, channels, ignore);

test("決済から戻る画面と、途中の画面のドメイン(サブドメインも)は参照元を無視する", () => {
  for (const path of ["callback", "complete", "failed", "complete/more"]) assert.deepEqual(at(`/wallet/coin/purchase/${path}`), { ignore_referrer: true }, path);
  for (const host of ["stripe.com", "checkout.stripe.com", "x.firebaseapp.com", "access.line.me"]) assert.deepEqual(at("/", "", `https://${host}/a`), { ignore_referrer: true }, host);
});

test("ほかの画面・本物の流入は無視しない", () => {
  for (const path of ["/", "/wallet/coin/purchase", "/wallet//purchase/complete", "/wallet/coin/purchase/completed"]) assert.deepEqual(at(path), {}, path);
  for (const referrer of ["https://line.me/", "https://notstripe.com/", "壊れた値"]) assert.deepEqual(at("/", "", referrer), {}, referrer);
});

test("招待の印だけの流入は流入元を付けて参照元を無視し、UTM か クリック ID があれば付けない", () => {
  assert.deepEqual(at("/", "?invite=ABC", "https://t.co/x"), { campaign_source: "invite", campaign_medium: "invite", ignore_referrer: true });
  assert.deepEqual(at("/", "?invite=ABC&utm_source=x"), {});
  assert.deepEqual(at("/", "?invite=ABC&gclid=1"), {});
});
