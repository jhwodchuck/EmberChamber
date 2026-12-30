import { mock } from "node:test";
import { expect, test } from "@playwright/test";
import { encodeBytes, hashSha256B64 } from "@emberchamber/protocol";
import {
  readRelayAttachmentBlob,
  uploadConversationAttachment,
} from "../src/lib/relay-workspace";

const metadata = {
  fileName: "note.txt",
  mimeType: "text/plain",
  contentClass: "file",
  retentionMode: "private_vault",
  protectionProfile: "standard",
  encryptionMode: "device_encrypted",
} as const;

test.describe("Web and bundled desktop attachment transport", () => {
  test.afterEach(() => mock.restoreAll());

  for (const historyMode of ["device_encrypted", "relay_hosted"] as const) {
    test(`uploads only ciphertext integrity metadata for ${historyMode} history`, async () => {
      let ticketBody: unknown;
      let uploaded: ArrayBuffer;
      mock.method(
        globalThis,
        "fetch",
        async (url: string, init?: RequestInit) => {
          if (url.endsWith("/v1/attachments/ticket")) {
            ticketBody = JSON.parse(String(init?.body));
            return Response.json({
              ...metadata,
              attachmentId: "id",
              uploadUrl: "https://example.test/upload",
            });
          }
          if (url.endsWith("/upload") && init?.method === "PUT") {
            uploaded = init.body as ArrayBuffer;
            return Response.json({ uploaded: true });
          }
          if (url.endsWith("/id/access"))
            return Response.json({
              downloadUrl: "https://example.test/download",
            });
          if (url.endsWith("/download")) return new Response(uploaded);
          throw new Error(`Unexpected request ${url}`);
        },
      );

      const file = new File(["hello"], metadata.fileName, {
        type: metadata.mimeType,
      });
      const attachment = await uploadConversationAttachment(file, {
        id: "conversation",
        epoch: 4,
        historyMode,
      });
      expect(ticketBody).toEqual({
        ...metadata,
        mimeType:
          historyMode === "relay_hosted"
            ? file.type
            : "application/octet-stream",
        conversationId: "conversation",
        conversationEpoch: 4,
        ciphertextByteLength: 4096,
        ciphertextSha256B64: hashSha256B64(new Uint8Array(uploaded!)),
        ...(historyMode === "relay_hosted" && {
          fileKeyB64: attachment.fileKeyB64,
          fileIvB64: attachment.fileIvB64,
        }),
      });
      expect(uploaded!.byteLength).toBe(4096);
      expect(await (await readRelayAttachmentBlob(attachment)).text()).toBe(
        "hello",
      );
    });
  }

  test("still opens legacy AES-GCM attachments", async () => {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      key,
      "AES-GCM",
      false,
      ["encrypt"],
    );
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      cryptoKey,
      new TextEncoder().encode("old file"),
    );
    mock.method(globalThis, "fetch", async (url: string) =>
      url.endsWith("/access")
        ? Response.json({ downloadUrl: "https://example.test/download" })
        : new Response(ciphertext),
    );
    const blob = await readRelayAttachmentBlob({
      ...metadata,
      id: "id",
      fileKeyB64: encodeBytes(key),
      fileIvB64: encodeBytes(iv),
    });
    expect(await blob.text()).toBe("old file");
  });
});
