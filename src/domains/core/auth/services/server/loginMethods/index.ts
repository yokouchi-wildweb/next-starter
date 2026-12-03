// src/domains/core/auth/services/server/loginMethods/index.ts
// 外部ログイン(lib authBackend の増設点 connectionProviders の項目)の流れ(auth.loginFlow)。route GET /api/auth/methods/[name]/start・callback が呼ぶ

export { startLoginMethod, type StartLoginMethodParams } from "./startLoginMethod";
export {
  completeLoginMethod,
  LOGIN_METHOD_ERROR_CODES,
  LOGIN_METHOD_ERROR_PATH,
  LOGIN_METHOD_REACTIVATE_PATH,
  type CompleteLoginMethodParams,
  type CompleteLoginMethodResult,
  type LoginMethodErrorCode,
} from "./completeLoginMethod";
export { LOGIN_FLOW_MAX_AGE_SECONDS } from "./flowState";
