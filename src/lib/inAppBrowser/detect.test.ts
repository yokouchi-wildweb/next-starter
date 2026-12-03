// src/lib/inAppBrowser/detect.test.ts
//
// アプリ内ブラウザの見分けと開き直す手段の検査(名乗りの文字列の見本の表)。
// - LINE(iOS / Android)= url(openExternalBrowser=1)
// - Instagram・Facebook・X・名前の無い webview の Android = intent(ページの # は落とす)/ iPhone = text(value = ページの URL)
// - 普通のブラウザ(Safari・Chrome・iOS の Chrome・PC)= null
// 実行: pnpm test src/lib/inAppBrowser/detect.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { detectInAppBrowser } from "./detect";

const URL_ = "https://example.com/login?redirect=%2Fmypage#top";

const UA = {
  lineIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.3.0",
  lineAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 Line/14.3.0/IAB",
  instagramIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0 (iPhone15,2; iOS 17_4; ja_JP)",
  instagramAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.0 Android",
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0;FBBV/1]",
  facebookAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/460.0.0;]",
  xIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.40",
  webviewAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36",
  webviewIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  safariIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  chromeIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  chromeDesktop:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
};

test("LINE の中は OS を問わず openExternalBrowser=1 の URL", () => {
  for (const [ua, os] of [
    [UA.lineIos, "ios"],
    [UA.lineAndroid, "android"],
  ] as const) {
    const result = detectInAppBrowser(ua, { url: URL_ });
    assert.equal(result.app, "line");
    assert.equal(result.os, os);
    assert.deepEqual(result.reopen, {
      kind: "url",
      value: "https://example.com/login?redirect=%2Fmypage&openExternalBrowser=1#top",
    });
  }
});

test("ほかのアプリの Android は intent://", () => {
  const intent = "intent://example.com/login?redirect=%2Fmypage#Intent;scheme=https;end";
  for (const [ua, app] of [
    [UA.instagramAndroid, "instagram"],
    [UA.facebookAndroid, "facebook"],
    [UA.webviewAndroid, "other"],
  ] as const) {
    const result = detectInAppBrowser(ua, { url: URL_ });
    assert.equal(result.app, app);
    assert.equal(result.os, "android");
    assert.deepEqual(result.reopen, { kind: "intent", value: intent });
  }
});

test("ほかのアプリの iPhone は文での案内(value = ページの URL)", () => {
  for (const [ua, app] of [
    [UA.instagramIos, "instagram"],
    [UA.facebookIos, "facebook"],
    [UA.xIos, "x"],
    [UA.webviewIos, "other"],
  ] as const) {
    const result = detectInAppBrowser(ua, { url: URL_ });
    assert.equal(result.app, app);
    assert.equal(result.os, "ios");
    assert.deepEqual(result.reopen, { kind: "text", value: URL_ });
  }
});

test("普通のブラウザはアプリ内ブラウザでない", () => {
  for (const ua of [UA.safariIos, UA.chromeIos, UA.chromeAndroid, UA.chromeDesktop, ""]) {
    const result = detectInAppBrowser(ua, { url: URL_ });
    assert.equal(result.app, null, ua);
    assert.equal(result.reopen, null);
  }
});
