// src/domains/core/auth/services/server/registrationTicket/ticket.test.ts
// 登録の券(偽物の表・時計、DB 不要)
// 実行: pnpm test src/domains/core/auth/services/server/registrationTicket/ticket.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { RegistrationTicketStore, TicketRow } from "./store";
import { createRegistrationTickets } from "./ticket";

function setup() {
  let clock = new Date("2026-12-03T00:00:00Z");
  const rows: TicketRow[] = [];
  const store: RegistrationTicketStore = {
    async insert(row, now) {
      const inserted = {
        id: `id${rows.length + 1}`,
        token_hash: row.token_hash,
        email: row.email ?? null,
        entry: row.entry,
        identity: row.identity ?? null,
        destination: row.destination ?? null,
        marks: row.marks ?? null,
        expires_at: row.expires_at,
        created_at: now,
      } as TicketRow;
      rows.push(inserted);
      return inserted;
    },
    async findLive(tokenHash, now) {
      return rows.find((r) => r.token_hash === tokenHash && r.expires_at > now) ?? null;
    },
    async remove(id) {
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
  };
  const tickets = createRegistrationTickets({
    store,
    ttlMinutes: () => 60,
    newToken: () => "ticket-token",
    hashToken: (token) => `h(${token})`,
    now: () => clock,
  });
  return { tickets, rows, advance: (seconds: number) => (clock = new Date(clock.getTime() + seconds * 1000)) };
}

test("開く: 値はハッシュだけ、メールは正規化、行き先は同じオリジンの相対パスだけ、寿命 60 分", async () => {
  const { tickets, rows } = setup();
  const { token, ticket } = await tickets.openTicket({
    email: " Hanako@Example.com",
    entry: "signup",
    destination: "/shop?x=1",
    marks: { invite: "INV1" },
  });
  assert.equal(token, "ticket-token");
  assert.equal(rows[0]?.token_hash, "h(ticket-token)");
  assert.equal(ticket.email, "hanako@example.com");
  assert.equal(ticket.destination, "/shop?x=1");
  assert.deepEqual(ticket.marks, { invite: "INV1" });
  assert.equal(ticket.expiresAt.toISOString(), "2026-12-03T01:00:00.000Z");

  const external = await tickets.openTicket({
    email: null,
    entry: "signup",
    destination: "https://evil.example/",
    identity: { issuer: "https://access.line.me", subject: "U1", received: { name: "太郎" } },
  });
  assert.equal(external.ticket.destination, null);
  assert.equal(external.ticket.email, null);
  assert.deepEqual(external.ticket.identity, { issuer: "https://access.line.me", subject: "U1", received: { name: "太郎" } });
});

test("読む: 期限内だけ、無い値・空は null。閉じたら読めない", async () => {
  const { tickets, advance } = setup();
  const { token, ticket } = await tickets.openTicket({ email: "a@example.com", entry: "entry" });
  assert.equal((await tickets.readTicket(token))?.id, ticket.id);
  assert.equal(await tickets.readTicket("other"), null);
  assert.equal(await tickets.readTicket(null), null);
  assert.equal(await tickets.closeTicket(ticket.id), true);
  assert.equal(await tickets.closeTicket(ticket.id), false, "2 回目は消せない");
  assert.equal(await tickets.readTicket(token), null);

  const second = await tickets.openTicket({ email: "a@example.com", entry: "entry" });
  advance(3601);
  assert.equal(await tickets.readTicket(second.token), null);
});
