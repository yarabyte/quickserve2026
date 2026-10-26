import { authedUpload } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type MediaAsset = {
  asset_id: string;
  ref: string;
  purpose: string;
  url: string;
  expires_at?: string;
  av_status?: string;
};

export function uploadProfileAvatar(input: {
  fileUri: string;
  mimeType: string;
  fileName?: string;
}) {
  return authedUpload<MediaAsset>("/profile/avatar", {
    ...input,
    idempotencyKey: newIdempotencyKey(),
  });
}

export function uploadProfileKycDocument(input: {
  fileUri: string;
  mimeType: string;
  fileName?: string;
}) {
  return authedUpload<MediaAsset>("/profile/kyc/documents", input);
}
