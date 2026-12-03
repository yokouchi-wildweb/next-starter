// src/lib/google/index.ts — Google の公開の入口(今は提供元の項目の作り手と設定の型だけ)
// 差す物は plugs/connectionProviders/google.ts。説明: README.md

export type { GoogleConfig, GoogleOverride } from "./config";
export {
  createGoogleConnectionProvider,
  GOOGLE_CONNECTION_ENDPOINTS,
  GOOGLE_DEFAULT_DISPLAY_NAME,
  GOOGLE_ISSUER,
  type CreateGoogleConnectionProviderOptions,
  type GoogleConnectionClient,
  type GoogleConnectionEndpoints,
} from "./connectionProvider";
