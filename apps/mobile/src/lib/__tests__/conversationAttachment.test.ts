import { hashSha256B64, type AttachmentTicket } from "@emberchamber/protocol";
import type { AuthSession } from "../../types";
import { resolveAttachmentUri } from "../attachmentManager";
import { uploadConversationAttachment } from "../uploadConversationAttachment";

const mockSource = Uint8Array.of(0, 1, 0, 255);
let mockSavedBytes: Uint8Array | undefined;
jest.mock("expo-file-system", () => ({
  Paths: { cache: "cache" },
  Directory: class {
    exists = false;
    create() {}
  },
  File: class {
    exists: boolean;
    constructor(path: unknown) {
      this.exists = path === "local-file";
    }
    get uri() {
      return "cached-file";
    }
    async bytes() {
      return mockSource;
    }
    create() {}
    write(bytes: Uint8Array) {
      mockSavedBytes = bytes;
    }
  },
}));

const ticket: AttachmentTicket = {
  attachmentId: "photo",
  uploadUrl: "https://example.test/upload",
  downloadUrl: "https://example.test/download",
  expiresAt: "2030-01-01",
  encryptionMode: "device_encrypted",
  maxBytes: 4096,
  contentClass: "image",
  retentionMode: "private_vault",
  protectionProfile: "standard",
};

afterEach(() => {
  jest.restoreAllMocks();
});

it.each(["device_encrypted", "relay_hosted"] as const)(
  "uploads padded ciphertext and opens the original file for %s history",
  async (historyMode) => {
    let ciphertext: ArrayBuffer;
    mockSavedBytes = undefined;
    const relayFetch = jest.fn(
      async (_session: AuthSession, _path: string, _init: RequestInit) =>
        ticket,
    );
    jest.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (url === ticket.uploadUrl && init?.method === "PUT") {
        ciphertext = init.body as ArrayBuffer;
        return { ok: true } as Response;
      }
      if (url === ticket.downloadUrl) {
        return { ok: true, arrayBuffer: async () => ciphertext } as Response;
      }
      throw new Error("Unexpected attachment request");
    });

    const attachment = await uploadConversationAttachment(
      {} as AuthSession,
      { id: "group", epoch: 1, historyMode, sensitiveMediaDefault: false },
      {
        uri: "local-file",
        fileName: "image.png",
        mimeType: "image/png",
        byteLength: mockSource.length,
      },
      relayFetch,
    );
    const [, path, init] = relayFetch.mock.calls[0];
    expect(path).toBe("/v1/attachments/ticket");
    expect(JSON.parse(String(init.body))).toEqual({
      conversationId: "group",
      conversationEpoch: 1,
      fileName: "image.png",
      mimeType:
        historyMode === "relay_hosted"
          ? "image/png"
          : "application/octet-stream",
      contentClass: "image",
      retentionMode: "private_vault",
      protectionProfile: "standard",
      encryptionMode: "device_encrypted",
      ciphertextByteLength: 4096,
      ciphertextSha256B64: hashSha256B64(new Uint8Array(ciphertext!)),
      ...(historyMode === "relay_hosted" && {
        fileKeyB64: attachment.fileKeyB64,
        fileIvB64: attachment.fileIvB64,
      }),
    });
    expect(ciphertext!.byteLength).toBe(4096);
    await resolveAttachmentUri(attachment);
    expect(Array.from(mockSavedBytes!)).toEqual(Array.from(mockSource));
  },
);
