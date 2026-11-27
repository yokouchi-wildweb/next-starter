// src/domains/core/interactionTracking/services/server/interactionEventBase.ts

import { InteractionEventTable } from "@/domains/core/interactionTracking/entities/drizzle";
import {
  InteractionEventCreateSchema,
  InteractionEventUpdateSchema,
} from "@/domains/core/interactionTracking/entities/schema";
import { createCrudService } from "@/lib/crud/server";
import type { CrudServiceOptions } from "@/lib/crud/server";
import type { z } from "zod";

const baseOptions = {
  registration: "interactionEvent",
  idType: "uuid",
  useCreatedAt: true,
  useUpdatedAt: false,
  defaultSearchFields: ["targetType", "targetId", "action"],
  defaultOrderBy: [["createdAt", "DESC"]],
} satisfies CrudServiceOptions<
  z.infer<typeof InteractionEventCreateSchema>
>;

// NOTE: interactionEventBase ではスキーマの parse/validation のみに責務を限定すること。
// 原子加算（record）・集計読み取り（getCounts / getCountsBulk）などのドメインロジックは
// src/domains/core/interactionTracking/services/server/wrappers/ 以下に実装すること。

export const interactionEventBase = createCrudService(InteractionEventTable, {
  ...baseOptions,
  parseCreate: (data) => InteractionEventCreateSchema.parse(data),
  parseUpdate: (data) => InteractionEventUpdateSchema.parse(data),
  parseUpsert: (data) => InteractionEventCreateSchema.parse(data),
});
