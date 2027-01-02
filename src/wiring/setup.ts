// 生成物・編集不可: pnpm generate extensions が src/lib/setup/extensionPoints.ts から生成する
// setupServices: 差す側の <ドメイン>/plugs/setupServices/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const service(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { SetupService } from "@/lib/setup/points";

import { service as setupServices_clarity_clarity } from "@/lib/clarity/plugs/setupServices/clarity";
import { service as setupServices_cron_cron } from "@/lib/cron/plugs/setupServices/cron";
import { service as setupServices_crypto_encryption } from "@/lib/crypto/plugs/setupServices/encryption";
import { service as setupServices_drizzle_neon } from "@/lib/drizzle/plugs/setupServices/neon";
import { service as setupServices_firebase_firebase } from "@/lib/firebase/plugs/setupServices/firebase";
import { service as setupServices_firebase_firebasePasswordHash } from "@/lib/firebase/plugs/setupServices/firebasePasswordHash";
import { service as setupServices_firebase_gcpServiceAccount } from "@/lib/firebase/plugs/setupServices/gcpServiceAccount";
import { service as setupServices_google_google } from "@/lib/google/plugs/setupServices/google";
import { service as setupServices_googleTag_googleTag } from "@/lib/googleTag/plugs/setupServices/googleTag";
import { service as setupServices_jwt_jwt } from "@/lib/jwt/plugs/setupServices/jwt";
import { service as setupServices_line_line } from "@/lib/line/plugs/setupServices/line";
import { service as setupServices_mail_resend } from "@/lib/mail/plugs/setupServices/resend";
import { service as setupServices_mail_sendgrid } from "@/lib/mail/plugs/setupServices/sendgrid";
import { service as setupServices_mail_smtp } from "@/lib/mail/plugs/setupServices/smtp";
import { service as setupServices_messaging_unsubscribe } from "@/domains/core/messaging/plugs/setupServices/unsubscribe";
import { service as setupServices_phoneVerificationBackend_twilio } from "@/lib/phoneVerificationBackend/plugs/setupServices/twilio";
import { service as setupServices_storage_gcs } from "@/lib/storage/plugs/setupServices/gcs";
import { service as setupServices_url_appBaseUrl } from "@/lib/url/plugs/setupServices/appBaseUrl";
import { service as setupServices_x_x } from "@/lib/x/plugs/setupServices/x";

export const setupServices: { domain: string | null; name: string; requires: readonly string[]; plug: SetupService }[] = [
  { domain: null, name: "clarity", requires: [], plug: setupServices_clarity_clarity },
  { domain: null, name: "cron", requires: [], plug: setupServices_cron_cron },
  { domain: null, name: "encryption", requires: [], plug: setupServices_crypto_encryption },
  { domain: null, name: "neon", requires: [], plug: setupServices_drizzle_neon },
  { domain: null, name: "firebase", requires: [], plug: setupServices_firebase_firebase },
  { domain: null, name: "firebasePasswordHash", requires: [], plug: setupServices_firebase_firebasePasswordHash },
  { domain: null, name: "gcpServiceAccount", requires: [], plug: setupServices_firebase_gcpServiceAccount },
  { domain: null, name: "google", requires: [], plug: setupServices_google_google },
  { domain: null, name: "googleTag", requires: [], plug: setupServices_googleTag_googleTag },
  { domain: null, name: "jwt", requires: [], plug: setupServices_jwt_jwt },
  { domain: null, name: "line", requires: [], plug: setupServices_line_line },
  { domain: null, name: "resend", requires: [], plug: setupServices_mail_resend },
  { domain: null, name: "sendgrid", requires: [], plug: setupServices_mail_sendgrid },
  { domain: null, name: "smtp", requires: [], plug: setupServices_mail_smtp },
  { domain: "messaging", name: "unsubscribe", requires: [], plug: setupServices_messaging_unsubscribe },
  { domain: null, name: "twilio", requires: [], plug: setupServices_phoneVerificationBackend_twilio },
  { domain: null, name: "gcs", requires: [], plug: setupServices_storage_gcs },
  { domain: null, name: "appBaseUrl", requires: [], plug: setupServices_url_appBaseUrl },
  { domain: null, name: "x", requires: [], plug: setupServices_x_x },
];
