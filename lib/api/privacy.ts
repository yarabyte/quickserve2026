import { authedRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type PrivacyRequestKind =
  | "access"
  | "erasure"
  | "rectification"
  | "portability";

export function createPrivacyRequest(kind: PrivacyRequestKind) {
  return authedRequest<{ id?: string; due_at?: string; kind?: string }>(
    "/privacy/requests",
    {
      method: "POST",
      body: { kind },
      idempotencyKey: newIdempotencyKey(),
    }
  );
}
