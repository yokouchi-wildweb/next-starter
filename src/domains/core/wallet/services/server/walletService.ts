// src/domains/core/wallet/services/server/walletService.ts

import type { Wallet } from "@/domains/core/wallet/entities";
import type { WalletTypeValue } from "@/domains/core/wallet/types/walletField";
import type {
  AdjustWalletParams,
  ReserveWalletParams,
  ReleaseReservationParams,
  ConsumeReservationParams,
  DebitBalanceParams,
  WalletAdjustmentResult,
  WalletOperationOptions,
  AdjustBalanceOptions,
  GetWalletOptions,
  TotalBalanceByType,
  TotalBalancesByTypeOptions,
  BulkAdjustByTypeParams,
  BulkAdjustByTypeResult,
  ExpiringLotsSummary,
  UserExpiringAmount,
  FindUsersWithExpiringLotsParams,
  FindUsersWithExpiringLotsResult,
  ListExpirationResultsParams,
  ListExpirationResultsResult,
} from "@/domains/core/wallet/services/types";
import { walletBase } from "./walletBase";
import { getExpiringLots, getExpiringSummaryByUsers } from "./lots/getExpiringLots";
import { findUsersWithExpiringLots } from "./lots/findUsersWithExpiringLots";
import { listExpirationResults } from "./lots/listExpirationResults";
import { adjustBalance } from "./wrappers/adjustBalance";
import { bulkAdjustByType } from "./wrappers/bulkAdjustByType";
import { bulkAdjustByUsers, type BulkAdjustByUsersParams } from "./wrappers/bulkAdjustByUsers";
import { bulkGrant } from "./wrappers/bulkGrant";
import type { BulkGrantParams, BulkGrantResult } from "../types";
import { consumeReservedBalance } from "./wrappers/consumeReservedBalance";
import { debitBalance } from "./wrappers/debitBalance";
import { releaseReservation } from "./wrappers/releaseReservation";
import { reserveBalance } from "./wrappers/reserveBalance";
import { reverseHistory, type ReverseHistoryParams, type ReverseHistoryResult } from "./wrappers/reverseHistory";
import { getTotalBalancesByType } from "./wrappers/getTotalBalancesByType";
import { getWallet, runWithTransaction, type TransactionClient } from "./wrappers/utils";

export const walletService = {
  ...walletBase,

  /** ウォレットを取得（オプションで自動作成） */
  getWallet: (
    userId: string,
    walletType: WalletTypeValue,
    tx?: TransactionClient,
    options?: GetWalletOptions,
  ): Promise<Wallet | null> =>
    runWithTransaction(tx, (trx) => getWallet(trx, userId, walletType, options)),

  /** 残高を調整（増減・設定） */
  adjustBalance: (
    params: AdjustWalletParams,
    tx?: TransactionClient,
    options?: AdjustBalanceOptions,
  ): Promise<WalletAdjustmentResult> => adjustBalance(params, tx, options),

  /** 残高を予約（ロック） */
  reserveBalance: (
    params: ReserveWalletParams,
    tx?: TransactionClient,
    options?: WalletOperationOptions,
  ) => reserveBalance(params, tx, options),

  /** 取引の取り消し: 履歴の行(id か request_batch_id)を逆向きの調整で打ち消す(1 transaction、dryRun あり。README「取引の取り消し」) */
  reverseHistory: (params: ReverseHistoryParams, tx?: TransactionClient): Promise<ReverseHistoryResult> =>
    reverseHistory(params, tx),

  /** 予約を解除 */
  releaseReservation: (
    params: ReleaseReservationParams,
    tx?: TransactionClient,
    options?: WalletOperationOptions,
  ) => releaseReservation(params, tx, options),

  /** 予約済み残高を確定消費 */
  consumeReservedBalance: (
    params: ConsumeReservationParams,
    tx?: TransactionClient,
    options?: WalletOperationOptions,
  ) => consumeReservedBalance(params, tx, options),

  /** TX内で残高を即時引き落とし（予約不要な単一TX用） */
  debitBalance: (
    params: DebitBalanceParams,
    tx?: TransactionClient,
    options?: { wallet?: Wallet },
  ): Promise<WalletAdjustmentResult> => debitBalance(params, tx, options),

  /** 通貨種別ごとの全ユーザー合計残高を取得（roleでフィルタ可能） */
  getTotalBalancesByType: (options?: TotalBalancesByTypeOptions): Promise<TotalBalanceByType[]> =>
    getTotalBalancesByType(options),

  /** 特定の通貨種別に対し、全ユーザーのウォレット残高を一括操作 */
  bulkAdjustByType: (
    params: BulkAdjustByTypeParams,
    tx?: TransactionClient,
  ): Promise<BulkAdjustByTypeResult> => bulkAdjustByType(params, tx),

  /** 指定ユーザーIDリストに対してウォレット残高を一括調整（バッチジョブ用） */
  bulkAdjustByUsers: (
    tx: TransactionClient,
    userIds: string[],
    params: BulkAdjustByUsersParams,
  ) => bulkAdjustByUsers(tx, userIds, params),

  /** 一括付与と補填: 複数のユーザーに同じ額か人ごとの額を 1 transaction で付ける(dryRun・notify あり。README「一括付与と補填」) */
  bulkGrant: (params: BulkGrantParams): Promise<BulkGrantResult> => bulkGrant(params),

  /** 失効間近ロットを失効日ごとに集約して取得（有効期限が無効な通貨では常に空） */
  getExpiringLots: (
    userId: string,
    walletType: WalletTypeValue,
    withinDays: number,
  ): Promise<ExpiringLotsSummary> => getExpiringLots(userId, walletType, withinDays),

  /** 複数ユーザーの失効間近合計額を取得（通知バッチ・管理一覧用） */
  getExpiringSummaryByUsers: (
    userIds: string[],
    walletType: WalletTypeValue,
    withinDays: number,
  ): Promise<UserExpiringAmount[]> => getExpiringSummaryByUsers(userIds, walletType, withinDays),

  /** 指定窓内に失効するロットを持つユーザーを keyset ページングで抽出（失効予告の通知バッチ用） */
  findUsersWithExpiringLots: (
    params: FindUsersWithExpiringLotsParams,
  ): Promise<FindUsersWithExpiringLotsResult> => findUsersWithExpiringLots(params),

  /** 失効スイープのユーザー単位の結果を keyset ページングで取得（失効後の通知バッチ用） */
  listExpirationResults: (
    params?: ListExpirationResultsParams,
  ): Promise<ListExpirationResultsResult> => listExpirationResults(params),
};
