-- The old writer could also copy a plaintext checksum into the ciphertext
-- column through the generic sha256B64 alias. Drop ambiguous values.
-- Existing downloads require neither the original length nor a checksum.
UPDATE attachments
   SET ciphertext_sha256_b64 = iif(ciphertext_sha256_b64 IN (plaintext_sha256_b64, sha256_b64),
                                   NULL, ciphertext_sha256_b64),
       plaintext_byte_length = NULL,
       plaintext_sha256_b64 = NULL,
       sha256_b64 = NULL,
       preview_blur_hash = NULL
 WHERE encryption_mode = 'device_encrypted'
   AND (plaintext_byte_length IS NOT NULL OR plaintext_sha256_b64 IS NOT NULL
        OR sha256_b64 IS NOT NULL OR preview_blur_hash IS NOT NULL);

-- Migrations run before a Worker rollout. Keep old writers from restoring
-- these fields during deployment or a rollback. Current writers skip this.
CREATE TRIGGER scrub_legacy_encrypted_attachment_insert
AFTER INSERT ON attachments
WHEN NEW.encryption_mode = 'device_encrypted'
 AND (NEW.plaintext_byte_length IS NOT NULL OR NEW.plaintext_sha256_b64 IS NOT NULL
      OR NEW.sha256_b64 IS NOT NULL OR NEW.preview_blur_hash IS NOT NULL)
BEGIN
  UPDATE attachments
     SET ciphertext_sha256_b64 = iif(ciphertext_sha256_b64 IN (plaintext_sha256_b64, sha256_b64),
                                     NULL, ciphertext_sha256_b64),
         plaintext_byte_length = NULL,
         plaintext_sha256_b64 = NULL,
         sha256_b64 = NULL,
         preview_blur_hash = NULL
   WHERE id = NEW.id;
END;
