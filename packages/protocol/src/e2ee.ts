import { sha256 } from "js-sha256";
import nacl from "tweetnacl";
import type {
  AttachmentEncryptionMode,
  ContentClass,
  PrekeyBundle,
  ProtectionProfile,
  ReplyMetaPayload,
  RetentionMode,
} from "./index";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();
const MAX_PRNG_CHUNK_BYTES = 65_536;
const ATTACHMENT_FORMAT_V2 = 2;
const ATTACHMENT_BUCKET_BYTES = 4096;
const ATTACHMENT_LENGTH_BYTES = 4;
export const MAX_ATTACHMENT_PLAINTEXT_BYTES = 20 * 1024 * 1024;
export const MAX_ATTACHMENT_CIPHERTEXT_BYTES =
  MAX_ATTACHMENT_PLAINTEXT_BYTES + ATTACHMENT_BUCKET_BYTES;

let naclPrngConfigured = false;

export type StoredDeviceBundle = PrekeyBundle & {
  privateKeyB64: string;
};

export type EncryptedConversationAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  contentClass: ContentClass;
  retentionMode: RetentionMode;
  protectionProfile: ProtectionProfile;
  previewBlurHash?: string | null;
  encryptionMode: AttachmentEncryptionMode;
  fileKeyB64?: string | null;
  fileIvB64?: string | null;
};

export type EncryptedConversationPayload = {
  version: 1;
  kind: "ember_conversation_v1";
  conversationId: string;
  conversationKind: "direct_message" | "group" | "room";
  historyMode: "device_encrypted";
  senderDisplayName: string;
  messageType?: "message" | "reaction" | "delete";
  text?: string | null;
  attachment?: EncryptedConversationAttachment | null;
  replyTo?: ReplyMetaPayload | null;
  targetClientMessageId?: string;
  emoji?: string;
  reactionAction?: "toggle";
  deletedAt?: string;
  createdAt: string;
  clientMessageId: string;
};

type BoxEnvelope = {
  version: 1;
  nonceB64: string;
  boxB64: string;
};

function ensureNaclPrng() {
  if (naclPrngConfigured) {
    return;
  }

  const cryptoObject = globalThis.crypto as
    | {
        getRandomValues?: (array: Uint8Array) => Uint8Array | void;
      }
    | undefined;

  if (!cryptoObject?.getRandomValues) {
    return;
  }

  nacl.setPRNG((target, size) => {
    for (let offset = 0; offset < size; offset += MAX_PRNG_CHUNK_BYTES) {
      const chunk = new Uint8Array(
        Math.min(size - offset, MAX_PRNG_CHUNK_BYTES),
      );
      cryptoObject.getRandomValues?.(chunk);
      target.set(chunk, offset);
    }
  });

  naclPrngConfigured = true;
}

function withSecureRandom<T>(operation: () => T): T {
  ensureNaclPrng();

  try {
    return operation();
  } catch (error) {
    if (error instanceof Error && error.message === "no PRNG") {
      throw new Error(
        "Secure random number generation is unavailable in this runtime.",
      );
    }

    throw error;
  }
}

function base64FromBinary(binary: string): string {
  if (typeof btoa === "function") {
    return btoa(binary);
  }

  const nodeBuffer = (
    globalThis as {
      Buffer?: {
        from(
          input: string,
          encoding: string,
        ): { toString(encoding: string): string };
      };
    }
  ).Buffer;
  if (!nodeBuffer) {
    throw new Error("Base64 encoding is unavailable in this runtime.");
  }

  return nodeBuffer.from(binary, "binary").toString("base64");
}

function binaryFromBase64(value: string): string {
  if (typeof atob === "function") {
    return atob(value);
  }

  const nodeBuffer = (
    globalThis as {
      Buffer?: {
        from(
          input: string,
          encoding: string,
        ): { toString(encoding: string): string };
      };
    }
  ).Buffer;
  if (!nodeBuffer) {
    throw new Error("Base64 decoding is unavailable in this runtime.");
  }

  return nodeBuffer.from(value, "base64").toString("binary");
}

export function encodeBytes(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return base64FromBinary(binary);
}

export function decodeBytes(value: string): Uint8Array {
  const binary = binaryFromBase64(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

export function toUint8Array(value: ArrayBuffer | Uint8Array): Uint8Array {
  if (value instanceof Uint8Array) {
    return value;
  }

  return new Uint8Array(value);
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

export function hashSha256B64(
  value: ArrayBuffer | Uint8Array | string,
): string {
  const bytes =
    typeof value === "string" ? utf8Encoder.encode(value) : toUint8Array(value);
  return encodeBytes(new Uint8Array(sha256.arrayBuffer(bytes)));
}

export function createStoredDeviceBundle(): StoredDeviceBundle {
  const keyPair = withSecureRandom(() => nacl.box.keyPair());
  const publicKeyB64 = encodeBytes(keyPair.publicKey);

  return {
    identityKeyB64: publicKeyB64,
    signedPrekeyB64: publicKeyB64,
    signedPrekeySignatureB64: hashSha256B64(keyPair.publicKey),
    oneTimePrekeysB64: [],
    privateKeyB64: encodeBytes(keyPair.secretKey),
  };
}

export function toPublicPrekeyBundle(
  bundle: StoredDeviceBundle | PrekeyBundle,
): PrekeyBundle {
  return {
    identityKeyB64: bundle.identityKeyB64,
    signedPrekeyB64: bundle.signedPrekeyB64,
    signedPrekeySignatureB64: bundle.signedPrekeySignatureB64,
    oneTimePrekeysB64: bundle.oneTimePrekeysB64,
  };
}

export function isStoredDeviceBundle(
  value: unknown,
): value is StoredDeviceBundle {
  if (!value || typeof value !== "object") {
    return false;
  }

  const bundle = value as Partial<StoredDeviceBundle>;
  return (
    typeof bundle.identityKeyB64 === "string" &&
    typeof bundle.signedPrekeyB64 === "string" &&
    typeof bundle.signedPrekeySignatureB64 === "string" &&
    Array.isArray(bundle.oneTimePrekeysB64) &&
    typeof bundle.privateKeyB64 === "string"
  );
}

export function encryptConversationPayload(
  payload: EncryptedConversationPayload,
  recipientIdentityKeyB64: string,
  senderPrivateKeyB64: string,
): string {
  const nonce = withSecureRandom(() => nacl.randomBytes(nacl.box.nonceLength));
  const ciphertext = nacl.box(
    utf8Encoder.encode(JSON.stringify(payload)),
    nonce,
    decodeBytes(recipientIdentityKeyB64),
    decodeBytes(senderPrivateKeyB64),
  );

  const envelope: BoxEnvelope = {
    version: 1,
    nonceB64: encodeBytes(nonce),
    boxB64: encodeBytes(ciphertext),
  };

  return encodeBytes(utf8Encoder.encode(JSON.stringify(envelope)));
}

export function decryptConversationPayload<T>(
  ciphertext: string,
  senderIdentityKeyB64: string,
  recipientPrivateKeyB64: string,
): T {
  const decodedEnvelope = JSON.parse(
    utf8Decoder.decode(decodeBytes(ciphertext)),
  ) as BoxEnvelope;
  const plaintext = nacl.box.open(
    decodeBytes(decodedEnvelope.boxB64),
    decodeBytes(decodedEnvelope.nonceB64),
    decodeBytes(senderIdentityKeyB64),
    decodeBytes(recipientPrivateKeyB64),
  );

  if (!plaintext) {
    throw new Error("Conversation envelope could not be opened.");
  }

  return JSON.parse(utf8Decoder.decode(plaintext)) as T;
}

function paddedCiphertextLength(byteLength: number): number {
  const required =
    byteLength + ATTACHMENT_LENGTH_BYTES + nacl.secretbox.overheadLength;
  return (
    Math.ceil(required / ATTACHMENT_BUCKET_BYTES) * ATTACHMENT_BUCKET_BYTES
  );
}

// A 24-byte IV identifies a legacy, unpadded secretbox. The longer IV prevents
// older clients from silently presenting the padded frame as file content.
export function isSecretboxAttachmentIv(iv: Uint8Array): boolean {
  return (
    iv.length === nacl.secretbox.nonceLength ||
    (iv.length === nacl.secretbox.nonceLength + 1 &&
      iv[0] === ATTACHMENT_FORMAT_V2)
  );
}

export function encryptAttachmentBytes(value: ArrayBuffer | Uint8Array) {
  const plaintext = toUint8Array(value);
  if (plaintext.byteLength > MAX_ATTACHMENT_PLAINTEXT_BYTES) {
    throw new Error("Attachments must be 20 MiB or smaller.");
  }
  const frame = new Uint8Array(
    paddedCiphertextLength(plaintext.length) - nacl.secretbox.overheadLength,
  );
  new DataView(frame.buffer).setUint32(0, plaintext.length, false);
  frame.set(plaintext, ATTACHMENT_LENGTH_BYTES);
  const fileKey = withSecureRandom(() =>
    nacl.randomBytes(nacl.secretbox.keyLength),
  );
  const fileIv = withSecureRandom(() =>
    nacl.randomBytes(nacl.secretbox.nonceLength),
  );
  const ciphertext = nacl.secretbox(frame, fileIv, fileKey);
  const versionedIv = new Uint8Array(1 + fileIv.length);
  versionedIv[0] = ATTACHMENT_FORMAT_V2;
  versionedIv.set(fileIv, 1);

  return {
    ciphertext: toArrayBuffer(ciphertext),
    ciphertextSha256B64: hashSha256B64(ciphertext),
    fileKeyB64: encodeBytes(fileKey),
    fileIvB64: encodeBytes(versionedIv),
  };
}

export function encryptedAttachmentTicketMetadata(
  encrypted: ReturnType<typeof encryptAttachmentBytes>,
) {
  return {
    encryptionMode: "device_encrypted" as const,
    ciphertextByteLength: encrypted.ciphertext.byteLength,
    ciphertextSha256B64: encrypted.ciphertextSha256B64,
  };
}

export function decryptAttachmentBytes(
  value: ArrayBuffer | Uint8Array,
  fileKeyB64: string,
  fileIvB64: string,
): Uint8Array {
  const iv = decodeBytes(fileIvB64);
  if (!isSecretboxAttachmentIv(iv)) {
    throw new Error("Unsupported attachment encryption format.");
  }
  const padded = iv.length !== nacl.secretbox.nonceLength;
  const ciphertext = toUint8Array(value);
  if (
    padded &&
    (!ciphertext.length ||
      ciphertext.length % ATTACHMENT_BUCKET_BYTES !== 0 ||
      ciphertext.length > MAX_ATTACHMENT_CIPHERTEXT_BYTES)
  ) {
    throw new Error("Invalid padded attachment length.");
  }
  const plaintext = nacl.secretbox.open(
    ciphertext,
    padded ? iv.subarray(1) : iv,
    decodeBytes(fileKeyB64),
  );

  if (!plaintext) {
    throw new Error("Attachment ciphertext could not be opened.");
  }

  if (!padded) {
    return plaintext;
  }
  const byteLength = new DataView(
    plaintext.buffer,
    plaintext.byteOffset,
    plaintext.byteLength,
  ).getUint32(0, false);
  if (
    byteLength > MAX_ATTACHMENT_PLAINTEXT_BYTES ||
    paddedCiphertextLength(byteLength) !== ciphertext.length
  ) {
    throw new Error("Invalid padded attachment length.");
  }
  return plaintext.subarray(
    ATTACHMENT_LENGTH_BYTES,
    ATTACHMENT_LENGTH_BYTES + byteLength,
  );
}
