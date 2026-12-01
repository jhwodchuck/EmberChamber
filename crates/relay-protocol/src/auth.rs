use chrono::{DateTime, Utc};
use emberchamber_domain::{AccountId, ConversationId, DeviceId, SessionId};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStartRequest {
    pub email: String,
    pub invite_token: Option<String>,
    pub group_id: Option<ConversationId>,
    pub group_invite_token: Option<String>,
    pub device_label: String,
    pub age_confirmed_18: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthCompleteRequest {
    pub completion_token: String,
    pub device_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MagicLinkChallenge {
    pub id: String,
    pub expires_at: DateTime<Utc>,
    pub invite_required: bool,
    pub debug_completion_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthSession {
    pub account_id: AccountId,
    pub device_id: DeviceId,
    pub session_id: SessionId,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: DateTime<Utc>,
    pub passkey_enrollment_suggested: bool,
    pub bootstrap_conversation_id: Option<ConversationId>,
    pub bootstrap_conversation_title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccessTokenClaims {
    pub sub: AccountId,
    pub device_id: DeviceId,
    pub session_id: SessionId,
    pub exp: i64,
    pub iat: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasskeyCredentialRef {
    pub credential_id: String,
    pub transports: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DevicePushTokenRegistration {
    pub provider: String,
    pub platform: String,
    pub token: String,
    pub app_id: Option<String>,
    pub push_environment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DevicePushTokenStatus {
    pub registered: bool,
    pub device_id: DeviceId,
    pub provider: String,
    pub platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DevicePushTokenClearResult {
    pub cleared: bool,
    pub device_id: DeviceId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactCard {
    pub account_id: AccountId,
    pub label: String,
    pub conversation_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentTicketRequest {
    pub file_name: String,
    pub mime_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content_class: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retention_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub protection_profile: Option<String>,
    #[serde(flatten)]
    pub upload: AttachmentUploadMetadata,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "encryptionMode",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum AttachmentUploadMetadata {
    None {
        byte_length: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        sha256_b64: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        preview_blur_hash: Option<String>,
    },
    DeviceEncrypted {
        ciphertext_byte_length: u64,
        ciphertext_sha256_b64: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        conversation_id: Option<ConversationId>,
        #[serde(skip_serializing_if = "Option::is_none")]
        conversation_epoch: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        file_key_b64: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        file_iv_b64: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentTicket {
    pub attachment_id: String,
    pub upload_url: String,
    pub download_url: String,
    pub expires_at: DateTime<Utc>,
    pub max_bytes: u64,
    pub encryption_mode: String,
    pub content_class: String,
    pub retention_mode: String,
    pub protection_profile: String,
    pub preview_blur_hash: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NotificationPreviewMode {
    Discreet,
    Expanded,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeProfile {
    pub id: AccountId,
    pub username: String,
    pub display_name: String,
    pub email: String,
    pub bio: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacySettings {
    pub notification_preview_mode: NotificationPreviewMode,
    pub auto_download_sensitive_media: bool,
    pub allow_sensitive_export: bool,
    pub secure_app_switcher: bool,
    pub oled_dark: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDescriptor {
    pub id: SessionId,
    pub device_label: String,
    pub created_at: DateTime<Utc>,
    pub last_seen_at: DateTime<Utc>,
    pub is_current: bool,
    pub client_platform: Option<String>,
    pub client_version: Option<String>,
    pub client_build: Option<String>,
    pub device_model: Option<String>,
}
