// src/domains/core/messaging/services/server/sweep/testHelpers.ts
//
// 掃き出し・保持の単体テストの部品: 送る口のメモリの store に、掃き出しと保持の操作を足す(SQL と同じ規則)。テストだけが読む。

import type { MessageDelivery, MessageDispatch, MessageDeliveryInsert, MessageInboxItemInsert } from "../../../entities/model";
import { MESSAGE_EXPAND_DONE } from "../../../constants/domain";
import { createDeps, createMemoryStore, type MemoryStore } from "../sendMessage/testHelpers";
import { boundInboxImageRefs } from "../inbox/imageBinding";
import type { MessageSendDeps } from "../sendMessage/types";
import type { MessageRetentionStore, MessageSweepDeps, MessageSweepStore } from "./types";

export type MemoryWorld = {
  store: MemoryStore;
  sweepStore: MessageSweepStore;
  retentionStore: MessageRetentionStore;
  inboxDispatchIds: Set<string>;
  movedKeyRows: { idempotency_key: string; dispatch_id: string; createdAt: Date }[];
  events: { id: string; createdAt: Date; seq?: number }[];
  inboxItems: MessageInboxItemInsert[];
  /** 保持の掃除が送信から外した画像の参照(本物は storageObjectService.detach) */
  detachedImageRefs: string[];
  /** グループの一員(固定の 1 文の代わり: freeze.groupId の一員のうち店の利用者で線以前の登録を一覧へ書く) */
  groupMembers: Map<string, string[]>;
  /** true = 固定の 1 文が時間の上限を超えたことにする */
  freezeTimesOut: boolean;
};

/** 送る時刻が来ていて、いま取れる行(本物は store.ts の dueDeliveryWhere) */
const isDue = (row: MessageDelivery, now: Date) =>
  row.next_attempt_at !== null &&
  row.next_attempt_at <= now &&
  (row.status === "queued" || row.status === "sent") &&
  (!row.locked_until || row.locked_until < now);

const time = (value: Date | null | undefined) => (value ? value.getTime() : null);

export function createMemoryWorld(): MemoryWorld {
  const store = createMemoryStore();
  const inboxDispatchIds = new Set<string>();
  const movedKeyRows: MemoryWorld["movedKeyRows"] = [];
  const events: MemoryWorld["events"] = [];
  const inboxItems: MessageInboxItemInsert[] = [];
  const detachedImageRefs: string[] = [];
  const groupMembers = new Map<string, string[]>();
  const dispatches = () => store.dispatches as unknown as MessageDispatch[];

  const sweepStore: MessageSweepStore = {
    async activateScheduled(now, limit) {
      const due = dispatches()
        .filter((d) => d.status === "scheduled" && d.scheduled_at && d.scheduled_at <= now)
        .slice(0, limit);
      for (const d of due) d.status = "processing";
      return due.length;
    },
    async expandOne(dispatchId, step) {
      const target = dispatches().find(
        (d) =>
          d.status === "processing" &&
          d.layout &&
          d.expand_cursor !== MESSAGE_EXPAND_DONE &&
          (!dispatchId || d.id === dispatchId),
      );
      if (!target) return false;
      const write = await step({ ...target });
      if (write.freeze) {
        if (world.freezeTimesOut) {
          Object.assign(target, write.freeze.timeoutPatch);
          return true;
        }
        const line = write.freeze.createdBefore;
        for (const userId of groupMembers.get(write.freeze.groupId) ?? []) {
          const user = store.users.find((row) => row.id === userId);
          if (!user || (user.createdAt && user.createdAt > line)) continue;
          if (!store.recipients.some((row) => row.dispatch_id === target.id && row.user_id === userId)) {
            store.recipients.push({ dispatch_id: target.id, user_id: userId });
          }
        }
        Object.assign(target, write.patch);
        return true;
      }
      await store.insertDeliveries(write.rows as MessageDeliveryInsert[], write.eventsFor);
      if (write.inboxItem) inboxItems.push(write.inboxItem);
      Object.assign(target, write.patch);
      return true;
    },
    async countOverdue(now) {
      const byChannel = new Map<string, { channel: string; overdue: number; oldestDueAt: Date }>();
      for (const row of store.deliveries.filter((item) => isDue(item, now))) {
        const entry = byChannel.get(row.channel) ?? { channel: row.channel, overdue: 0, oldestDueAt: row.next_attempt_at! };
        entry.overdue += 1;
        if (row.next_attempt_at! < entry.oldestDueAt) entry.oldestDueAt = row.next_attempt_at!;
        byChannel.set(row.channel, entry);
      }
      return [...byChannel.values()];
    },
    async claimDue({ now, limit, leaseUntil, lockToken, dispatchId }) {
      const due = store.deliveries
        .filter((row) => isDue(row, now) && (!dispatchId || row.dispatch_id === dispatchId))
        .sort((a, b) => time(a.next_attempt_at)! - time(b.next_attempt_at)!)
        .slice(0, limit);
      for (const row of due) Object.assign(row, { status: "sending", locked_until: leaseUntil, lock_token: lockToken });
      return due.map((row) => ({ ...row }));
    },
    async updateClaimed(id, lockToken, patch, events) {
      const row = store.deliveries.find((item) => item.id === id && item.lock_token === lockToken);
      if (row) {
        Object.assign(row, patch);
        if (events) store.events.push(...events);
      }
    },
    async markStaleSending(now) {
      const stale = store.deliveries.filter((row) => row.status === "sending" && row.locked_until && row.locked_until < now);
      for (const row of stale) {
        Object.assign(row, { status: "unknown", last_error: "stale_sending", next_attempt_at: null, locked_until: null, lock_token: null });
      }
      return stale.length;
    },
    async findDispatches(ids) {
      return dispatches().filter((d) => ids.includes(d.id)).map((d) => ({ ...d }));
    },
    async findCompletable(limit, dispatchId) {
      return dispatches()
        .filter(
          (d) =>
            d.status === "processing" &&
            d.expand_cursor === MESSAGE_EXPAND_DONE &&
            (!dispatchId || d.id === dispatchId) &&
            !store.deliveries.some(
              (row) =>
                row.dispatch_id === d.id &&
                (row.status === "queued" || row.status === "sending" || row.next_attempt_at !== null),
            ),
        )
        .slice(0, limit)
        .map((d) => ({ ...d }));
    },
    async aggregateDeliveries(dispatchId) {
      const counts = new Map<string, { channel: string; status: string; reason: string | null; count: number }>();
      for (const row of store.deliveries.filter((item) => item.dispatch_id === dispatchId)) {
        const key = `${row.channel}|${row.status}|${row.reason ?? ""}`;
        const entry = counts.get(key) ?? { channel: row.channel, status: row.status, reason: row.reason ?? null, count: 0 };
        entry.count += 1;
        counts.set(key, entry);
      }
      return [...counts.values()];
    },
    async updateDispatch(id, patch, events) {
      await store.updateDispatch(id, patch, events);
    },
  };

  const take = <T>(rows: T[], limit: number) => rows.slice(0, limit);
  const retentionStore: MessageRetentionStore = {
    async deleteEventsBefore(cutoff, limit, maxSeq) {
      const gone = take(events.filter((e) => e.createdAt < cutoff && (maxSeq === null || (e.seq ?? 0) <= maxSeq)), limit);
      for (const e of gone) events.splice(events.indexOf(e), 1);
      return gone.length;
    },
    async clearDeliveryContentBefore(cutoff, limit) {
      const cleared = take(
        store.deliveries.filter(
          (row) =>
            (row.body != null || row.vars != null) &&
            row.createdAt < cutoff &&
            row.status !== "queued" &&
            row.status !== "sending",
        ),
        limit,
      );
      for (const row of cleared) Object.assign(row, { body: null, vars: null });
      return cleared.length;
    },
    async deleteDeliveriesBefore(cutoff, limit) {
      const gone = take(
        store.deliveries.filter((row) => row.createdAt < cutoff && row.status !== "queued" && row.status !== "sending"),
        limit,
      );
      store.deliveries = store.deliveries.filter((row) => !gone.includes(row));
      return gone.length;
    },
    async deleteDispatchesBefore(cutoff, limit) {
      const gone = take(
        dispatches().filter(
          (d) =>
            d.createdAt < cutoff && d.status !== "processing" && d.status !== "scheduled" && !inboxDispatchIds.has(d.id),
        ),
        limit,
      );
      let movedKeys = 0;
      let detachedImages = 0;
      for (const d of gone) {
        const refs = boundInboxImageRefs(d.metadata);
        detachedImageRefs.push(...refs);
        detachedImages += refs.length;
        if (d.idempotency_key && !store.movedKeys.has(d.idempotency_key)) {
          store.movedKeys.add(d.idempotency_key);
          movedKeyRows.push({ idempotency_key: d.idempotency_key, dispatch_id: d.id, createdAt: cutoff });
          movedKeys += 1;
        }
      }
      const ids = new Set(gone.map((d) => d.id));
      store.dispatches = store.dispatches.filter((d) => !ids.has(d.id));
      // 送信を消すと配達の行も消える(FK CASCADE)
      store.deliveries = store.deliveries.filter((row) => !ids.has(row.dispatch_id));
      return { deleted: gone.length, movedKeys, detachedImages };
    },
    async deleteIdempotencyKeysBefore(cutoff, limit) {
      const gone = take(movedKeyRows.filter((row) => row.createdAt < cutoff), limit);
      for (const row of gone) {
        movedKeyRows.splice(movedKeyRows.indexOf(row), 1);
        store.movedKeys.delete(row.idempotency_key);
      }
      return gone.length;
    },
  };

  const world: MemoryWorld = {
    store,
    sweepStore,
    retentionStore,
    inboxDispatchIds,
    movedKeyRows,
    events,
    inboxItems,
    detachedImageRefs,
    groupMembers,
    freezeTimesOut: false,
  };
  return world;
}

export function createSweepDeps(
  world: MemoryWorld,
  overrides: Partial<Omit<MessageSendDeps, "store">> = {},
): MessageSweepDeps & { slept: number[]; setNow: (date: Date) => void } {
  let now = new Date("2026-11-10T00:00:00.000Z");
  let token = 0;
  const base = createDeps({ ...overrides, store: world.store });
  return {
    ...base,
    now: () => now,
    setNow: (date: Date) => {
      now = date;
    },
    sweepStore: world.sweepStore,
    newToken: () => `token-${(token += 1)}`,
  };
}
