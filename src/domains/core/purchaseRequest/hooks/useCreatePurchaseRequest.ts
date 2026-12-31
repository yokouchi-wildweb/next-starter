// src/domains/core/purchaseRequest/hooks/useCreatePurchaseRequest.ts

"use client";

import { useCreateDomain } from "@/lib/crud";
import { purchaseRequestClient } from "../services/client/purchaseRequestClient";
import type { PurchaseRequest } from "../entities";
import type { PurchaseRequestCreateFields } from "../entities/form";

export const useCreatePurchaseRequest = () =>
  useCreateDomain<PurchaseRequest, PurchaseRequestCreateFields>("purchaseRequests/create", purchaseRequestClient.create, "purchaseRequests");
