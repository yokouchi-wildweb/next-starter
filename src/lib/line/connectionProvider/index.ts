// src/lib/line/connectionProvider/index.ts
// LINE の提供元の項目の作り手(差す物は ../plugs/connectionProviders/line.ts)

export {
  createLineConnectionProvider,
  LINE_LOGIN_DEFAULT_DISPLAY_NAME,
  LINE_FRIEND_RECEIVED_KEY,
  LINE_LOGIN_ENDPOINTS,
  LINE_TOKEN_ISSUER,
  lineIssuerOf,
  type CreateLineConnectionProviderOptions,
  type LineBotPrompt,
  type LineLoginChannel,
  type LineLoginEndpoints,
  type LineMessagingChannel,
} from "./createLineConnectionProvider";
