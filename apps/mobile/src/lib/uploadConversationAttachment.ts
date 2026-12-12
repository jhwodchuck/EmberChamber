import {
  encryptAttachmentBytes,
  encryptedAttachmentTicketMetadata,
  type AttachmentTicket,
  type AttachmentTicketRequest,
  type ContentClass,
} from "@emberchamber/protocol";
import { File as ExpoFile } from "expo-file-system";
import type {
  AuthSession,
  GroupMembershipSummary,
  PendingAttachment,
} from "../types";

function getContentClass(mimeType: string): ContentClass {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  return "file";
}

export async function uploadConversationAttachment(
  session: AuthSession,
  group: Pick<
    GroupMembershipSummary,
    "id" | "epoch" | "historyMode" | "sensitiveMediaDefault"
  >,
  attachment: PendingAttachment,
  relayFetch: (
    session: AuthSession,
    path: string,
    init: RequestInit,
  ) => Promise<AttachmentTicket>,
) {
  const file = new ExpoFile(attachment.uri);
  if (!file.exists) {
    throw new Error("That attachment is no longer available on this device.");
  }

  const bytes = await file.bytes();
  const encrypted = encryptAttachmentBytes(bytes);
  const relayHosted = group.historyMode === "relay_hosted";
  const contentClass = getContentClass(attachment.mimeType);
  const request: AttachmentTicketRequest = {
    ...encryptedAttachmentTicketMetadata(encrypted),
    fileName: attachment.fileName,
    mimeType: relayHosted ? attachment.mimeType : "application/octet-stream",
    ...(relayHosted && {
      fileKeyB64: encrypted.fileKeyB64,
      fileIvB64: encrypted.fileIvB64,
    }),
    conversationId: group.id,
    conversationEpoch: group.epoch,
    contentClass,
    retentionMode: "private_vault",
    protectionProfile: group.sensitiveMediaDefault
      ? "sensitive_media"
      : "standard",
  };
  const ticket = await relayFetch(session, "/v1/attachments/ticket", {
    method: "POST",
    body: JSON.stringify(request),
  });
  const upload = await fetch(ticket.uploadUrl, {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: encrypted.ciphertext,
  });
  if (!upload.ok) {
    throw new Error((await upload.text()) || "Attachment upload failed.");
  }

  return {
    id: ticket.attachmentId,
    downloadUrl: ticket.downloadUrl,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    byteLength: bytes.byteLength,
    contentClass,
    retentionMode: ticket.retentionMode,
    protectionProfile: ticket.protectionProfile,
    previewBlurHash: ticket.previewBlurHash ?? null,
    encryptionMode: ticket.encryptionMode,
    fileKeyB64: encrypted.fileKeyB64,
    fileIvB64: encrypted.fileIvB64,
  };
}
