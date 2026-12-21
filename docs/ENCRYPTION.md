# Chat protection and recovery

## How to use it

1. Open an accepted direct or group chat. Select **Server-readable · Set up encryption**. Choose a unique, strong encryption passphrase of at least 16 characters. A password manager can generate one. It is separate from your sign-in password.
2. Select **Save protected key** and keep the .cvkey file offline, separate from the passphrase. Test restoration before relying on it. Each person needs their own file. Anyone with both can impersonate that identity and read available encrypted history.
3. Each active participant chooses **Agree to encrypt this chat**. Resolve outstanding invitations first. Until the last agreement, text remains server-readable. A pending agreement may be withdrawn.
4. Compare the entire safety number with all participants through a trusted channel outside ChatVerse. Only select **All participants match** if everyone sees the same number. Stop on any mismatch. A changed roster requires a new comparison.
5. Use **Lock now** to reload and clear the in-memory unlocked key. On a new device use **Restore key file**, select the saved file, enter the encryption passphrase and verify identities again. Password reset does not recover this key.

## What is protected

Human conversations start in server-readable mode. Once all eligible active members agree, the server requires OpenPGP packets for subsequent sends and edits. Earlier records remain clearly marked. Editing a legacy message in an encrypted chat protects the new version but cannot remove old copies. Deleted content may survive on other devices. Roo conversations always use the separate server-side engine. ChatVerse does not send human message bodies to Roo.

[OpenPGP.js](https://docs.openpgpjs.org/) implements the [OpenPGP standard](https://www.rfc-editor.org/rfc/rfc9580). Browsers create version 6 keys with Ed25519 signing and X25519 encryption. The passphrase-protected private key stays in browser storage or an explicitly saved file. Only the public key is registered. Losing all device copies, the passphrase or the protected file can permanently prevent access. Identity replacement is blocked. There is no account support override or automatic key reset.

Each new signed and encrypted payload includes the conversation, sender, roster digest and client send ID or edited message ID. The digest covers the room ID and ordered participant IDs and public keys. Recipients check signatures and context before displaying text. The backend checks the current recipient list within the same write transaction. Leaving members lose history access through the service and are omitted from later sends. Clients can retain data previously delivered. A removed participant may keep earlier keys and messages.

Search filters downloaded pages in the browser. Exports retain encrypted payloads. Selected encrypted messages send a reference only for moderation. Standard chat can share selected excerpts. Client-side safety prompts cannot enforce server content rules on modified clients.

## Boundaries

Account identity, membership, presence, typing, timestamps, size, read state, reactions, game commands, voice signaling and scene suggestions remain server-visible. Suggested scenes are inferred on the sender’s device and may reveal a topic. Voice uses WebRTC separately. Browser storage, screen access, compromised devices, server-supplied code, extensions and local reading tools are part of the trust boundary. Use TLS and a dedicated browser profile.

A verified number is local to that browser. Public key distribution still depends on the service until the independent comparison. This release does not implement a ratchet, forward secrecy for archived messages, post-compromise recovery, a transparency log, guaranteed ordering, complete rollback detection, per-device revocation or independent protocol review. Never treat it as an audited secure messenger. A lost or compromised identity requires an incident response and a separately verified new identity. Public deployment requires review of the browser code, recovery process and group protocol.
