// src/domains/core/coupon/plugs/adminMenuItems/coupons.ts

import { Ticket } from "lucide-react";

import type { AdminMenuItemDefinition } from "@/domains/core/admin/menu/types";

export const item: AdminMenuItemDefinition = {
  key: "coupons",
  category: "marketing",
  order: 30,
  label: "クーポン",
  href: "/admin/coupons/official",
  icon: Ticket,
};
