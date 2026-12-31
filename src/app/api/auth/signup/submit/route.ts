// src/app/api/auth/signup/submit/route.ts
//
// 本登録フォームの送信(auth の submitSignup、auth.signupFlow)。利用者を作るのはここだけ。登録の券は Cookie reg_ticket(フォームは誰かもメールも送らない)。
// 本文 { name, password?(メールで登録する時), agreeToTerms: true, consents?, role?, profileData?, inviteCode? }
// 200 { userId, destination, requiresReactivation, rejoin, inviteCode }(users の行は返さない、T106)+ セッションの Cookie、券の Cookie・流入と招待の Cookie を消す /
// 400 ticket_invalid(券が無い・期限切れ・退会より前に開いた券)・入力の誤り / 409 already_registered { details: { means, providers } }・名前の重複 / 403 withdrawn_refused・email_unavailable(D122)・email_password_closed(メールの券でスイッチ authConfig.userEmailPassword が切)
// 流入経路は proxy が貯めた Cookie をここで復元して渡す(クライアントの申告値ではない)

import { NextResponse } from "next/server";

import { clearTicketCookie, ticketTokenOf } from "@/domains/core/auth/services/server/registrationTicket";
import { signupRejectionRecorder } from "@/domains/core/auth/services/server/signupAudit";
import { submitSignup } from "@/domains/core/auth/services/server/signup";
import { INVITE_LINK_COOKIE_NAME } from "@/domains/core/referral/lib/inviteLinkCookie";
import { ACQUISITION_COOKIE_NAME } from "@/domains/core/userAcquisition/constants";
import { extractGaClientId, parseAttributionCookie, toAcquisitionTouch } from "@/domains/core/userAcquisition/lib/attributionCookie";
import { gate } from "@/featureGate";
import { RECAPTCHA_ACTIONS } from "@/lib/recaptcha";
import { getClientIp } from "@/lib/request";
import { createApiRoute } from "@/wiring/apiRoute";
import { connectionProviderRegistry } from "@/wiring/authBackend";

export const POST = createApiRoute(
  {
    operation: "POST /api/auth/signup/submit",
    operationType: "write",
    access: "public",
    skipForDemo: true,
    rateLimit: "signupRegister",
    rateLimitSubnet: "signupSubnet",
    recaptcha: { action: RECAPTCHA_ACTIONS.REGISTER },
    // 回数制限・reCAPTCHA で断った時も失敗の理由を audit_logs に残す(signupAudit、答えは変えない)
    onRejected: signupRejectionRecorder("register"),
  },
  async (req) => {
    const form = await req.json().catch(() => ({}));
    const ip = await getClientIp();

    // 流入経路(門番の規則 userAcquisition が閉じている間は確定保存もしない)
    const cookieTouches = gate.enabled("userAcquisition") ? parseAttributionCookie(req.cookies.get(ACQUISITION_COOKIE_NAME)?.value) : [];
    const gaClientId = extractGaClientId(req.cookies.get("_ga")?.value);
    const acquisition =
      cookieTouches.length > 0 ? { touches: cookieTouches.map(toAcquisitionTouch), extras: gaClientId ? { gaClientId } : null } : undefined;
    // 招待リンク由来の保留コード(券の印が先)
    const pendingInviteCode = gate.enabled("referral") ? req.cookies.get(INVITE_LINK_COOKIE_NAME)?.value?.trim() || null : null;

    // establishSession が置くセッションの Cookie の運び手(本文の応答へヘッダーごと引き継ぐ。ここでは Cookie を書かない)
    const cookieCarrier = new NextResponse(null);
    const result = await submitSignup({
      token: ticketTokenOf(req.cookies),
      form,
      providers: connectionProviderRegistry.list(),
      responseCookies: cookieCarrier.cookies,
      ip: ip ?? undefined,
      acquisition,
      pendingInviteCode,
    });

    // 応答は画面が使う物だけ(users の行は返さない: 古い列・状態の欄を外へ出さない)
    const body = NextResponse.json(
      {
        userId: result.user.id,
        destination: result.destination,
        requiresReactivation: result.requiresReactivation,
        rejoin: result.isRejoin,
        inviteCode: result.inviteCode,
      },
      { headers: cookieCarrier.headers },
    );
    clearTicketCookie(body.cookies);
    if (cookieTouches.length > 0) body.cookies.delete(ACQUISITION_COOKIE_NAME);
    if (pendingInviteCode) body.cookies.delete(INVITE_LINK_COOKIE_NAME);
    return body;
  },
);
