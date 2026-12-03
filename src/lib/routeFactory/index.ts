// src/lib/routeFactory/index.ts
// 汎用版。値を import してよいのは src/wiring/** だけ（route は @/wiring/apiRoute の設定済み版を使う）。型は誰でも可

export { createRouteFactories, type RouteFactories } from "./createRouteFactories";
export type { RouteRejection } from "./createApiRoute";
export type { RouteFactoryConfig, RouteFactoryOverride } from "./config";
export type {
  RouteAccessDecision,
  RouteAuthenticatedDevice,
  RouteDeviceDeps,
  RouteFactoryDeps,
  RouteGateDeps,
  RouteMaintenanceDeclaration,
  RouteMaintenanceEffect,
  RouteMaintenanceDeps,
  RouteMaintenanceLevel,
  RouteRateLimitDeps,
  RouteRateLimitResult,
  RouteServerErrorDeps,
  RouteServerErrorInput,
  RouteUserBase,
  RouteUserDeps,
} from "./deps";
export type {
  AnyRouteDevicePlug,
  AnyRouteMaintenancePlug,
  AnyRouteRateLimitPlug,
  AnyRouteUserPlug,
  AuthenticatedDeviceOf,
  CategoryOf,
  DeviceKindOf,
  DeviceOfKind,
  DevicesOf,
  PlugOfMap,
  RouteDevicePlug,
  RouteMaintenancePlug,
  RouteRateLimitPlug,
  RouteUserPlug,
  StatusOf,
  UserOf,
} from "./plugs";
export { ROUTE_USER_UNAVAILABLE_CODE, RouteUserUnavailableError } from "./routeUser";
export {
  type ApiRouteBaseConfig,
  type ApiRouteConfig,
  type ApiRouteContext,
  type ApiRouteHandler,
  type ApiRouteUser,
  type ApiRouteUserResolutionConfig,
  type NextRouteHandler,
  type OperationType,
  type RecaptchaConfig,
  type RouteAccess,
} from "./createApiRoute";
export type { AccessDenialContext, EnforceAccessOptions, EnforceAccessRule } from "./enforceAccess";
export {
  type DomainRouteConfig,
  type DomainRouteContext,
} from "./createDomainRoute";
export {
  ownerWhere,
  type MeRouteConfig,
  type MeRouteContext,
  type MeRouteHandler,
} from "./createMeRoute";
export {
  type DeviceRouteConfig,
  type DeviceOrUserRouteConfig,
  type DeviceRouteHandler,
  type DeviceOrUserRouteHandler,
  type DevicePrincipalContext,
  type UserPrincipalContext,
} from "./createDeviceRoute";
