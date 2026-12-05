// 生成物・編集不可: pnpm generate extensions が src/lib/setup/extensionPoints.ts から生成する
// setupCards: 差す側の <ドメイン>/plugs/setupCards/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const card(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { SetupCard } from "@/lib/setup/points";

import { card as setupCards_cron_cron } from "@/lib/cron/plugs/setupCards/cron";
import { card as setupCards_crypto_encryption } from "@/lib/crypto/plugs/setupCards/encryption";
import { card as setupCards_drizzle_neon } from "@/lib/drizzle/plugs/setupCards/neon";
import { card as setupCards_firebase_firebase } from "@/lib/firebase/plugs/setupCards/firebase";
import { card as setupCards_firebase_gcpServiceAccount } from "@/lib/firebase/plugs/setupCards/gcpServiceAccount";
import { card as setupCards_google_google } from "@/lib/google/plugs/setupCards/google";
import { card as setupCards_jwt_jwt } from "@/lib/jwt/plugs/setupCards/jwt";
import { card as setupCards_line_line } from "@/lib/line/plugs/setupCards/line";
import { card as setupCards_mail_resend } from "@/lib/mail/plugs/setupCards/resend";
import { card as setupCards_mail_sendgrid } from "@/lib/mail/plugs/setupCards/sendgrid";
import { card as setupCards_messaging_unsubscribe } from "@/domains/core/messaging/plugs/setupCards/unsubscribe";
import { card as setupCards_storage_gcs } from "@/lib/storage/plugs/setupCards/gcs";
import { card as setupCards_url_appBaseUrl } from "@/lib/url/plugs/setupCards/appBaseUrl";
import { card as setupCards_x_x } from "@/lib/x/plugs/setupCards/x";

export const setupCards: { domain: string | null; name: string; requires: readonly string[]; plug: SetupCard }[] = [
  { domain: null, name: "cron", requires: [], plug: setupCards_cron_cron },
  { domain: null, name: "encryption", requires: [], plug: setupCards_crypto_encryption },
  { domain: null, name: "neon", requires: [], plug: setupCards_drizzle_neon },
  { domain: null, name: "firebase", requires: [], plug: setupCards_firebase_firebase },
  { domain: null, name: "gcpServiceAccount", requires: [], plug: setupCards_firebase_gcpServiceAccount },
  { domain: null, name: "google", requires: [], plug: setupCards_google_google },
  { domain: null, name: "jwt", requires: [], plug: setupCards_jwt_jwt },
  { domain: null, name: "line", requires: [], plug: setupCards_line_line },
  { domain: null, name: "resend", requires: [], plug: setupCards_mail_resend },
  { domain: null, name: "sendgrid", requires: [], plug: setupCards_mail_sendgrid },
  { domain: "messaging", name: "unsubscribe", requires: [], plug: setupCards_messaging_unsubscribe },
  { domain: null, name: "gcs", requires: [], plug: setupCards_storage_gcs },
  { domain: null, name: "appBaseUrl", requires: [], plug: setupCards_url_appBaseUrl },
  { domain: null, name: "x", requires: [], plug: setupCards_x_x },
];
