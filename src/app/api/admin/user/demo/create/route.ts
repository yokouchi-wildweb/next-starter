// src/app/api/admin/user/demo/create/route.ts

import { NextResponse } from "next/server";
import { z } from "zod";

import { createApiRoute } from "@/wiring/apiRoute";
import { createDemoUser } from "@/domains/core/user/services/server/creation/console";
import { USER_ROLES } from "@/domains/core/user/constants";
import { passwordRuleSchema } from "@/lib/passwordHash/rule";

const CreateDemoUserPayloadSchema = z.object({
  name: z.string(),
  email: z
    .string()
    .trim()
    .min(1, { message: "メールアドレスを入力してください" })
    .email({ message: "メールアドレスの形式が不正です" }),
  role: z.enum(USER_ROLES),
  // パスワードの決まりは lib passwordHash の 1 か所(値は削らない)
  localPassword: passwordRuleSchema,
  profileData: z.record(z.unknown()).optional(),
});

export const POST = createApiRoute(
  {
    operation: "POST /api/admin/user/demo/create",
    operationType: "write",
    access: { roleCategories: ["admin"] },
    skipForDemo: false,
  },
  async (req) => {
    const json = await req.json();
    const parsed = CreateDemoUserPayloadSchema.safeParse(json);

    if (!parsed.success) {
      const errorMessage = parsed.error.errors[0]?.message ?? "入力値が不正です。";
      return NextResponse.json({ message: errorMessage }, { status: 400 });
    }

    const user = await createDemoUser(parsed.data);

    return NextResponse.json(user);
  },
);
