// src/lib/x/connectionProvider/index.ts
// X の提供元の項目の作り手(差す物は ../plugs/connectionProviders/x.ts)

export {
  createXConnectionProvider,
  X_CONNECTION_ENDPOINTS,
  X_DEFAULT_DISPLAY_NAME,
  X_ISSUER,
  X_KEY_SLOT,
  type CreateXConnectionProviderOptions,
  type XConnectionClient,
  type XConnectionEndpoints,
} from "./createXConnectionProvider";
