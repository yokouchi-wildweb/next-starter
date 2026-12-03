// src/lib/google/connectionProvider/index.ts
// Google の提供元の項目の作り手(差す物は ../plugs/connectionProviders/google.ts)

export {
  createGoogleConnectionProvider,
  GOOGLE_CONNECTION_ENDPOINTS,
  GOOGLE_DEFAULT_DISPLAY_NAME,
  GOOGLE_ISSUER,
  type CreateGoogleConnectionProviderOptions,
  type GoogleConnectionClient,
  type GoogleConnectionEndpoints,
} from "./createGoogleConnectionProvider";
