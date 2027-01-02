// src/config/lib/googleTag.config.ts
// Google タグの設定の上書き(@lib-config/googleTag)。キーと既定: src/lib/googleTag/config.ts
// - ID は process.env.NEXT_PUBLIC_* をこの形のまま書く(client ではビルド時に埋め込まれる。変数を介すと埋め込まれない)
// - ID を入れただけでは送らない。送ってよいかは src/config/lib/webTracking.config.ts の区分で開ける
// - conversions に 1 行足すと自分の広告の成果になる(予約の完了・資料請求など)。例: reservation: process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_RESERVATION
//   送る所では useGoogleAdsConversion の fire("reservation")
import type { GoogleTagOverride } from "@/lib/googleTag";

export default {
  measurementId: process.env.NEXT_PUBLIC_GOOGLE_TAG_ID,
  adsId: process.env.NEXT_PUBLIC_GOOGLE_ADS_ID,
  conversions: {
    signup: process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_SIGNUP,
    coinPurchase: process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_COIN_PURCHASE,
  },
} satisfies GoogleTagOverride;
