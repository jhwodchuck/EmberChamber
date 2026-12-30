# Relay HTTP API

This is the active beta HTTP surface implemented by `apps/relay`. It is an implementation-aligned
endpoint map for the current Cloudflare Worker runtime, not a full OpenAPI file.

## Base URLs

- Local development: `http://127.0.0.1:8787`
- Production: `https://relay.emberchamber.com`

## Auth Model

- Access tokens are returned by `/v1/auth/complete` and sent as `Authorization: Bearer <token>`.
- Refresh tokens are exchanged through `/v1/auth/refresh`.
- Sessions use a 30-day sliding deadline: completing auth creates a 30-day session, and `/v1/auth/refresh` extends that deadline unless the session was revoked. As an incident recovery guard, a matching refresh token can also recover an unrevoked recently seen session that crossed the old fixed deadline.
- Magic-link challenges currently expire after 10 minutes.
- Current source implements WebAuthn/FIDO2 registration and authentication. Registration requires
  an authenticated session; authentication options and verification are public bootstrap calls.

## Public And Bootstrap Endpoints

| Method | Path                                                       | Purpose                           | Notes                                                                                                 |
| ------ | ---------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`                                                  | Worker health check               | Returns runtime status and timestamp.                                                                 |
| `GET`  | `/ready`                                                   | Binding-aware readiness check     | Verifies D1 plus required bindings and secrets.                                                       |
| `GET`  | `/auth/complete`                                           | Redirect helper                   | Redirects email-link clicks into the public web origin.                                               |
| `POST` | `/v1/auth/start`                                           | Start magic-link auth             | Accepts email plus either a beta invite token or a qualifying group invite for new accounts.          |
| `POST` | `/v1/auth/complete`                                        | Finish magic-link auth            | Creates or resumes account, device, and session.                                                      |
| `POST` | `/v1/auth/refresh`                                         | Refresh access token              | Uses the refresh token stored in the session row and returns the extended `expiresAt`.                |
| `POST` | `/v1/passkeys/auth/options`                                | Start passkey authentication      | Returns a challenge token and WebAuthn request options; an optional account hint narrows credentials. |
| `POST` | `/v1/passkeys/auth/verify`                                 | Finish passkey authentication     | Verifies the assertion, updates the signature counter, and creates a device-bound session.            |
| `GET`  | `/v1/conversations/:conversationId/invites/:token/preview` | Preview group or community invite | Public preview used before sign-in or acceptance.                                                     |
| `GET`  | `/v1/groups/:groupId/invites/:token/preview`               | Preview group invite              | Public preview used before sign-in or acceptance.                                                     |

## Authenticated Account And Device Endpoints

| Method   | Path                                     | Purpose                                                                   |
| -------- | ---------------------------------------- | ------------------------------------------------------------------------- |
| `GET`    | `/v1/me`                                 | Current account profile                                                   |
| `PATCH`  | `/v1/me`                                 | Update display name and bio                                               |
| `GET`    | `/v1/me/privacy`                         | Read privacy defaults                                                     |
| `PATCH`  | `/v1/me/privacy`                         | Update privacy defaults                                                   |
| `GET`    | `/v1/me/passkeys`                        | List passkey credential metadata for the current account                  |
| `POST`   | `/v1/passkeys/register/options`          | Create authenticated passkey registration options                         |
| `POST`   | `/v1/passkeys/register/verify`           | Verify and persist a passkey registration                                 |
| `DELETE` | `/v1/me/passkeys/:credentialId`          | Remove one passkey from the current account                               |
| `GET`    | `/v1/sessions`                           | List active sessions for the current account                              |
| `DELETE` | `/v1/sessions/:sessionId`                | Revoke one session for the current account                                |
| `POST`   | `/v1/devices/register`                   | Upload device-bundle material                                             |
| `POST`   | `/v1/devices/link/start`                 | Start device-link flow                                                    |
| `POST`   | `/v1/devices/link/scan`                  | Scan a target-device QR from a signed-in device                           |
| `POST`   | `/v1/devices/link/claim`                 | Claim a signed-in device QR from a new device                             |
| `GET`    | `/v1/devices/link/status`                | Poll QR state by token and mode                                           |
| `POST`   | `/v1/devices/link/confirm`               | Confirm device-link flow                                                  |
| `POST`   | `/v1/devices/link/complete`              | Mint a session for the approved device                                    |
| `POST`   | `/v1/contacts/card/resolve`              | Resolve a contact-card payload                                            |
| `GET`    | `/v1/me/contact-card`                    | Get the current account contact card                                      |
| `GET`    | `/v1/accounts/:accountId/device-bundles` | Fetch bundle material for the current account or a shared-contact account |

## Authenticated Conversation And Search Endpoints

| Method | Path                                         | Purpose                                          | Notes                                                                                                       |
| ------ | -------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `POST` | `/v1/dm/open`                                | Open or reuse a DM descriptor                    |                                                                                                             |
| `GET`  | `/v1/conversations`                          | List joined conversations with metadata only     | Includes DMs, groups, communities, and rooms the account can currently access.                              |
| `GET`  | `/v1/conversations/:conversationId`          | Read one conversation descriptor plus membership | Used for groups, communities, rooms, and DMs.                                                               |
| `GET`  | `/v1/conversations/:conversationId/messages` | Read relay-hosted conversation messages          | Only valid for relay-hosted groups or rooms. Encrypted conversations return `409 HISTORY_MODE_UNSUPPORTED`. |
| `POST` | `/v1/conversations/:conversationId/messages` | Write a relay-hosted conversation message        | Only valid for relay-hosted groups or rooms.                                                                |
| `GET`  | `/v1/search?q=`                              | Search joined-space metadata and shared contacts |                                                                                                             |

## Authenticated Group, Community, And Invite Endpoints

| Method   | Path                                                                   | Purpose                                            | Notes                                                                                 |
| -------- | ---------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET`    | `/v1/groups`                                                           | List group memberships                             |                                                                                       |
| `POST`   | `/v1/groups`                                                           | Create a group                                     | New groups are created with `historyMode = device_encrypted`.                         |
| `GET`    | `/v1/groups/:groupId/messages`                                         | Read relay-hosted group thread messages            | Compatibility path only. Returns `409 HISTORY_MODE_UNSUPPORTED` for encrypted groups. |
| `POST`   | `/v1/groups/:groupId/messages`                                         | Write a relay-hosted group thread message          | Only valid for `relay_hosted` group history.                                          |
| `GET`    | `/v1/groups/:groupId/invites`                                          | List invite records for a group                    | Legacy group-specific invite surface retained for compatibility.                      |
| `POST`   | `/v1/groups/:groupId/invites`                                          | Create a group invite                              | Legacy group-specific invite surface retained for compatibility.                      |
| `POST`   | `/v1/groups/:groupId/invites/:token/accept`                            | Accept a group invite                              | Legacy group-specific invite surface retained for compatibility.                      |
| `DELETE` | `/v1/groups/:groupId/invites/:inviteId`                                | Revoke a group invite                              | Legacy group-specific invite surface retained for compatibility.                      |
| `POST`   | `/v1/groups/:groupId/members/:accountId/remove`                        | Remove a group member                              |                                                                                       |
| `POST`   | `/v1/communities`                                                      | Create a community container plus its default room | Community and room history remains relay-hosted today.                                |
| `PATCH`  | `/v1/communities/:communityId/policies`                                | Update member-invite and invite-freeze policy      | Organizer-only flow.                                                                  |
| `POST`   | `/v1/communities/:communityId/rooms`                                   | Create a room inside a community                   | Supports `all_members` and `restricted` room access.                                  |
| `POST`   | `/v1/communities/:communityId/rooms/:roomId/members/:accountId/add`    | Grant restricted room access                       | Organizer-only flow.                                                                  |
| `POST`   | `/v1/communities/:communityId/rooms/:roomId/members/:accountId/remove` | Revoke restricted room access                      | Organizer-only flow.                                                                  |
| `POST`   | `/v1/communities/:communityId/members/:accountId/remove`               | Remove a community member                          | Also removes inherited room memberships.                                              |
| `GET`    | `/v1/conversations/:conversationId/invites`                            | List group or community invites                    | Organizer-only for communities and groups.                                            |
| `POST`   | `/v1/conversations/:conversationId/invites`                            | Create a group or community invite                 | Community invites can target the whole conversation or one room.                      |
| `POST`   | `/v1/conversations/:conversationId/invites/:token/accept`              | Accept a group or community invite                 | Auth required.                                                                        |
| `DELETE` | `/v1/conversations/:conversationId/invites/:inviteId`                  | Revoke a group or community invite                 | Organizer-only, except the original inviter can revoke their own conversation invite. |

## Cipher Mailbox And Attachment Endpoints

| Method | Path                                     | Purpose                                                   | Notes |
| ------ | ---------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/v1/messages/batch`                     | Submit ciphertext envelopes to the mailbox path           |
| `GET`  | `/v1/mailbox/sync`                       | Read pending mailbox envelopes for the current device     |
| `POST` | `/v1/mailbox/ack`                        | Ack and delete mailbox envelopes                          |
| `POST` | `/v1/attachments/ticket`                 | Mint signed upload/download URLs plus attachment metadata | Requires `encryptionMode: "device_encrypted"` whenever `conversationId` is set; plaintext (`"none"`) is only accepted for profile media (avatar uploads), which carry no `conversationId`. Returns `encryptionMode`. |
| `GET`  | `/v1/attachments/:attachmentId/access`   | Mint a fresh member-scoped download URL                   |
| `PUT`  | `/v1/attachments/upload/:attachmentId`   | Upload attachment bytes                                   | Verifies byte length and checksum for the declared encryption mode.                                                                                                                                                  |
| `GET`  | `/v1/attachments/download/:attachmentId` | Download attachment bytes                                 |

### Encrypted attachment compatibility

For a conversation upload, send `encryptionMode: "device_encrypted"`,
`ciphertextByteLength` and `ciphertextSha256B64` with the normal ticket metadata.
The relay checks both values against the uploaded bytes. Updated clients use a fresh
key and nonce for each upload, including repeat uploads of the same file. File names,
media categories, declared MIME types, upload times and approximate sizes remain visible.

The padded format stores a four-byte original length and the file bytes inside
the authenticated secretbox payload. Padding rounds the entire ciphertext, including
the authentication tag, up to a multiple of 4,096 bytes. The maximum file is 20 MiB.
The base64-decoded `fileIvB64` contains a version byte (`0x02`) followed by the
24-byte nonce. Recipients authenticate and decrypt before removing padding.
Device-encrypted conversations send the key and IV inside the encrypted message.
Relay-hosted rooms and legacy hosted groups provide the key and IV on the ticket so
the relay can deliver readable history to members. In a hosted thread, the
attachment's `byteLength` reports the stored ciphertext size. In a device-encrypted
message, recipients can read the original size inside the encrypted payload.

Apply D1 migration 0020 and deploy the updated relay before releasing senders.
An older relay requires a plaintext length and will reject the new ticket. Updated
relays accept older encrypted tickets with named ciphertext integrity fields and
discard their plaintext-derived metadata. Older senders can still transmit those
values on the wire. The migration scrubs stored encrypted-attachment metadata and
also covers inserts by an older Worker during rollout. Existing blobs and signed
download flows stay in place. Historical blobs retain their original lengths.
An outstanding encrypted upload ticket with a missing or ambiguous checksum
must be replaced before upload.

Updated clients can read previously supported attachments. Recipients on older
builds need an update to open a new padded attachment. Release and verify web,
mobile and bundled desktop clients before assuming that every participant can
exchange padded files.

## Safety Endpoint

| Method | Path          | Purpose                                |
| ------ | ------------- | -------------------------------------- |
| `POST` | `/v1/reports` | Submit a disclosure-based abuse report |

## Current Caveats

- New groups are created as `device_encrypted`; only legacy relay-hosted group and room compatibility paths still store readable text in D1 `conversation_messages`.
- Community containers and room threads are now active closed-beta surfaces on relay plus web, but they still use relay-hosted history and organizer-managed access policies.
- Current web, mobile, and desktop source encrypts conversation attachment bytes before upload. Device-encrypted conversations keep file keys in encrypted message payloads, while relay-hosted rooms and legacy groups give the relay recoverable key material. Production and published-installer parity require separate verification.
- `CLEANUP_QUEUE` and `PUSH_QUEUE` are now consumed by the worker for retention work and Android wake delivery.
- The browser now uses relay APIs for authenticated messaging, community and room management, search, invite, and settings flows. Legacy channel routes remain intentionally retired placeholders, not the target beta direction.
- Browser DM history is local-first. The relay indexes conversation metadata and transports ciphertext envelopes, but it does not serve plaintext DM history back to the browser.
