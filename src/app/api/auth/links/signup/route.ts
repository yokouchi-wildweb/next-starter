// src/app/api/auth/links/signup/route.ts
//
// 新規登録の確かめのリンクを送る(auth.verificationLinks の issueLink、kind signup)。D86: 送る前に同じメールの利用者を必ず確かめ、
// 本登録済みならメールを送らず、その画面のまま案内の中身(当たった人のログインの手段)を返す。退会済みだけの時はリンクを送る
// (戻す / 断るは身元を確かめた後の判断)。応答:
// - 200 { status: "sent" } | { status: "registered", means: "password" | "providers" | "none", providers: [{ name, label }] }(none = 手段を持たない利用者、登録済みだけを出す)
// - 403 { message, code: "email_unavailable", details: { contactPath } }(管理者が削除した(論理削除の)利用者のメール、D122。メールを送らない。断りの形は退会者の断り D63 と同じ)
// - 403 { message, code: "email_password_closed" }(スイッチ authConfig.userEmailPassword が切: メールでの新規登録を受けない。送らない、D141)
// - 宛先ごとの回数は 429 { message, code: "link_email_limited" }(送り直しの間は無い、D139)
// IP ごとの回数はルートの rateLimit signupEmail。使い捨てのメール・Hide My Email(block)は送らずに sent を返し、記録だけ残す(今までと同じ)

import { NextResponse } from "next/server";
import { z } from "zod";

import { authConfig } from "@/domains/auth/config";
import { findAccountsByEmail } from "@/domains/core/auth/services/server/duplicates";
import { EmailPasswordClosedError, emailSignupOpen } from "@/domains/core/auth/services/server/emailPassword";
import { EmailUnavailableError } from "@/domains/core/auth/services/server/signup";
import { recordSignupFailure, signupRejectionRecorder } from "@/domains/core/auth/services/server/signupAudit";
import { issueLink, SIGNUP_ENTRIES } from "@/domains/core/auth/services/server/verificationLinks";
import { INVITE_LINK_COOKIE_NAME } from "@/domains/core/referral/lib/inviteLinkCookie";
import { gate } from "@/featureGate";
import { RECAPTCHA_ACTIONS } from "@/lib/recaptcha";
import { RECAPTCHA_V2_INTERNALS } from "@/lib/recaptcha/server";
import { isDisposableEmail, isHideMyEmail } from "@/lib/spamGuard";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

const RequestSchema = z.object({
  email: z.string().trim().email("有効なメールアドレスを入力してください"),
  entry: z.enum(SIGNUP_ENTRIES).optional(),
  destination: z.string().max(2048).nullish(),
});

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/links/signup",
    operationType: "write",
    access: "public",
    skipForDemo: true,
    rateLimit: "signupEmail",
    recaptcha: { action: RECAPTCHA_ACTIONS.SEND_EMAIL_LINK },
    // 回数制限・reCAPTCHA で断った時も失敗の理由を audit_logs に残す(signupAudit、答えは変えない)
    onRejected: signupRejectionRecorder("email_link"),
  },
  async (req) => {
    // メールでの新規登録を一般の利用者に開いていない(設定の断り。監査の失敗には数えない)
    if (!emailSignupOpen()) {
      const refusal = new EmailPasswordClosedError();
      return NextResponse.json({ message: refusal.message, code: refusal.code }, { status: refusal.status });
    }
    const parsed = RequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      await recordSignupFailure({ flow: "email_link", reason: "invalid_email", email: null });
      return NextResponse.json({ message: parsed.error.errors[0]?.message ?? "メールアドレスが不正です" }, { status: 400 });
    }
    const { email, entry = "signup", destination } = parsed.data;

    // 使い捨てメール(送らずに成功を返す。記録だけ残す)
    if (await isDisposableEmail(email)) {
      await recordSignupFailure({ flow: "email_link", reason: "disposable_email", email });
      return { status: "sent" as const };
    }

    // Hide My Email: block = 送らずに成功を返す / challenge = reCAPTCHA v2 を求める(済ませていれば通す)
    const { hideMyEmailAction } = authConfig.signup;
    if (hideMyEmailAction !== "disabled" && isHideMyEmail(email)) {
      if (hideMyEmailAction === "block") {
        await recordSignupFailure({ flow: "email_link", reason: "hide_my_email_blocked", email });
        return { status: "sent" as const };
      }
      if (hideMyEmailAction === "challenge" && !req.headers.get("X-Recaptcha-V2-Token") && RECAPTCHA_V2_INTERNALS.enabled) {
        await recordSignupFailure({ flow: "email_link", reason: "hide_my_email_challenge", email });
        return NextResponse.json(
          { message: "追加の認証が必要です", requireV2Challenge: true, recaptchaV2SiteKey: RECAPTCHA_V2_INTERNALS.siteKey },
          { status: 428 },
        );
      }
    }

    // 重複(D86): 本登録済みならメールを送らず案内の中身を返す
    const duplicate = await findAccountsByEmail(email, { providers: connectionProviderRegistry.list() });
    // 管理者が削除した利用者のメール(D122): 送らずに断る(戻さない・作り直さない)
    if (duplicate.unavailable) {
      const refusal = new EmailUnavailableError();
      return NextResponse.json({ message: refusal.message, code: refusal.code, details: refusal.details }, { status: refusal.status });
    }
    if (duplicate.registered) {
      return { status: "registered" as const, means: duplicate.means, providers: duplicate.providers };
    }

    // 招待リンク由来の保留コードをリンクの値として運ぶ(紹介の機能が開いている時だけ。メールを別のブラウザで開いても届く)
    const invite = gate.enabled("referral") ? req.cookies.get(INVITE_LINK_COOKIE_NAME)?.value?.trim() || null : null;

    await issueLink({ kind: "signup", email, context: { entry, destination: destination ?? null, invite } });
    return { status: "sent" as const };
  },
);
