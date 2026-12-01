import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import nacl from "tweetnacl";
import {
  decodeBytes,
  decryptAttachmentBytes,
  encodeBytes,
  encryptAttachmentBytes,
  encryptedAttachmentTicketMetadata,
  MAX_ATTACHMENT_CIPHERTEXT_BYTES,
  MAX_ATTACHMENT_PLAINTEXT_BYTES,
} from "../dist/index.js";

function open(encrypted) {
  return decryptAttachmentBytes(
    encrypted.ciphertext,
    encrypted.fileKeyB64,
    encrypted.fileIvB64,
  );
}

test("encrypting the same file twice produces different relay-visible digests", () => {
  const file = new TextEncoder().encode("The same file on both uploads");
  const first = encryptAttachmentBytes(file);
  const second = encryptAttachmentBytes(file);
  const ticket = encryptedAttachmentTicketMetadata(first);
  assert.deepEqual(ticket, {
    encryptionMode: "device_encrypted",
    ciphertextByteLength: 4096,
    ciphertextSha256B64: createHash("sha256")
      .update(new Uint8Array(first.ciphertext))
      .digest("base64"),
  });
  assert.notEqual(
    ticket.ciphertextSha256B64,
    encryptedAttachmentTicketMetadata(second).ciphertextSha256B64,
  );
  assert.notEqual(first.fileKeyB64, second.fileKeyB64);
  assert.notEqual(first.fileIvB64, second.fileIvB64);
  assert.deepEqual(open(first), file);
  assert.deepEqual(open(second), file);
});

test("only the 4 KiB ciphertext bucket is exposed, including at the file size limit", () => {
  for (const [fileSize, wireSize] of [
    [0, 4096],
    [1, 4096],
    [4076, 4096],
    [4077, 8192],
    [4096, 8192],
    [MAX_ATTACHMENT_PLAINTEXT_BYTES, MAX_ATTACHMENT_CIPHERTEXT_BYTES],
  ]) {
    const file = new Uint8Array(fileSize).fill(0xa5);
    const encrypted = encryptAttachmentBytes(file);
    assert.equal(encrypted.ciphertext.byteLength, wireSize);
    assert.deepEqual(open(encrypted), file);
  }
  assert.throws(
    () =>
      encryptAttachmentBytes(
        new Uint8Array(MAX_ATTACHMENT_PLAINTEXT_BYTES + 1),
      ),
    /20 MiB/,
  );
});

test("new clients can read legacy unpadded secretbox attachments", () => {
  const file = Uint8Array.of(42, 0, 1, 0);
  const key = nacl.randomBytes(nacl.secretbox.keyLength);
  const legacyIv = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(file, legacyIv, key);
  assert.deepEqual(
    decryptAttachmentBytes(ciphertext, encodeBytes(key), encodeBytes(legacyIv)),
    file,
  );
});

test("padded attachments require a compatible reader and authenticate their framing", () => {
  const encrypted = encryptAttachmentBytes(Uint8Array.of(9, 0, 0));
  const ciphertext = new Uint8Array(encrypted.ciphertext);
  const key = decodeBytes(encrypted.fileKeyB64);
  const iv = decodeBytes(encrypted.fileIvB64);
  assert.throws(() => nacl.secretbox.open(ciphertext, iv, key), /nonce/);

  ciphertext[ciphertext.length - 1] ^= 1;
  assert.throws(() => open(encrypted), /could not be opened/);

  const inconsistentFrame = new Uint8Array(
    4096 - nacl.secretbox.overheadLength,
  );
  new DataView(inconsistentFrame.buffer).setUint32(0, 4096);
  const invalid = nacl.secretbox(inconsistentFrame, iv.subarray(1), key);
  assert.throws(
    () =>
      decryptAttachmentBytes(
        invalid,
        encrypted.fileKeyB64,
        encrypted.fileIvB64,
      ),
    /Invalid padded attachment length/,
  );
});
