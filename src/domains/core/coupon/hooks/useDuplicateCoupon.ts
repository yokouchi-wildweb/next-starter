// src/domains/core/coupon/hooks/useDuplicateCoupon.ts

"use client";

import { useDuplicateDomain } from "@/lib/crud";
import { couponClient } from "../services/client/couponClient";

export const useDuplicateCoupon = () => useDuplicateDomain("coupons/duplicate", couponClient.duplicate!, "coupons");
