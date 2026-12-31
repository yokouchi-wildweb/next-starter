// src/domains/core/purchaseRequest/hooks/usePurchaseRequestList.ts

"use client";

import { useDomainList } from "@/lib/crud";
import { purchaseRequestClient } from "../services/client/purchaseRequestClient";
import type { PurchaseRequest } from "../entities";
import type { SWRConfiguration } from "swr";

export const usePurchaseRequestList = (config?: SWRConfiguration) =>
  useDomainList<PurchaseRequest>("purchaseRequests", purchaseRequestClient.getAll, config);
