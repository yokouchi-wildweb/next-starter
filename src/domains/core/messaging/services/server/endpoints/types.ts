// src/domains/core/messaging/services/server/endpoints/types.ts

import type { DbTransaction } from "@/lib/crud/server";

import type { MessageEndpoint, MessageEndpointInsert } from "../../../entities/model";

/** 端末の帳簿の DB の読み書き(テストは偽物を渡す) */
export type MessageEndpointStore = {
  findByChannelAddress: (channel: string, address: string) => Promise<MessageEndpoint | null>;
  /** 行を入れる。同じ (channel, address) の行が先にあれば入れずに null */
  insert: (values: MessageEndpointInsert) => Promise<MessageEndpoint | null>;
  /** 持ち主が ownerUserId のままの時だけ書き替える(付け替えは patch の user_id)。行が消えた・持ち主が替わった時は null */
  updateOwned: (id: string, ownerUserId: string, patch: Partial<MessageEndpointInsert>) => Promise<MessageEndpoint | null>;
  /** 本人の行を消す(消した行が無ければ false) */
  deleteOwn: (userId: string, id: string) => Promise<boolean>;
  listOwn: (userId: string) => Promise<MessageEndpoint[]>;
  deleteAllOfUser: (userId: string, tx: DbTransaction) => Promise<void>;
};
