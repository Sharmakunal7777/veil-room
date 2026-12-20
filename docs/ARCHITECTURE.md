# Architecture and trust boundaries

```mermaid
flowchart LR
  A[Browser account A] -->|same-origin HTTP + cookie| API[Node Express API]
  B[Browser account B] -->|same-origin HTTP + cookie| API
  API --> DB[(Local SQLite file)]
  API -->|authorized refresh notification| WS[WebSocket]
  WS --> A
  WS --> B
```

In development, Vite serves React on port 5173 and proxies `/api` and `/live` to port 3001. In the built configuration, Express serves `dist` and the API on port 3001. The server binds only to `127.0.0.1`.

## Identity

Username normalization is lowercase ASCII, 3–24 letters/digits/underscores. Passwords have random per-account salts and use Node's scrypt; session cookies contain random 256-bit values while SQLite stores their SHA-256 hashes. Cookies are HttpOnly, SameSite=Strict, and expire after 24 hours. Secure cookies are not enabled for this loopback HTTP workflow. Recovery-code issuance requires the current password. The server stores only a code hash; successful reset consumes it and revokes existing sessions atomically. This does not recover encryption keys. The managed Supabase username adapter from the blueprint is not implemented or proven by this local account system.

Room responses expose labels and opaque message/room IDs, not usernames or global account IDs. Membership labels are independently assigned per room and remain stable for that membership. The server can still correlate users across rooms internally; personal blocking depends on that mapping.

## Room and conversation authorization

Room phrases use exact case and spacing. A SHA-256 lookup hash is stored, so an offline attacker could still guess common phrases; a server-keyed lookup and online abuse controls are research/hardening work. Phrases are never encryption keys. Joining requires no owner approval. The creator has no special permanent power.

Room routes check the authenticated account, active membership, and expiry. Private routes additionally check accepted consent and blocks in both directions. A sender cannot accept their own request. Declined requests stay closed. Blocking deletes pairwise requests across rooms; unblocking requires new consent. Leaving invalidates room access until exact-phrase re-entry. A block hides content only for its owner in the group, not for everyone.

WebSocket upgrades authenticate cookies, verify browser origin and active membership, and later recheck membership/session/expiry for notifications. Notifications contain only a refresh event. Clients fetch data through normal authorized endpoints. The server sends a periodic refresh to reconcile expiry/session changes; the client reconnects automatically. API authorization remains authoritative even if UI state is stale.

Message IDs support idempotent retries; a conflicting reuse is rejected. Replies must reference a visible message in the same conversation. React renders text as text, not raw HTML. Queries use bound parameters. Request bodies are capped at 16 KB and messages at 2,000 characters. There is no public discovery endpoint.

## Data model

| Table | Purpose |
| --- | --- |
| users | Private usernames and salted password hashes |
| sessions | Hashed cookie tokens and expiry |
| rooms | Opaque IDs, phrase hashes, fixed expiry |
| members | Room/account mapping, guest label, active flag |
| messages | Sender, room, optional private recipient, body, reply, timestamp |
| requests | Directional invitation and pending/accepted/declined status |
| blocks | Personal account block edges |
| reports | Locally stored message references and reasons |

Expired message content, associated reports, and requests are deleted on startup and within one minute while running. Room and membership metadata remains. This does not establish secure disk erasure or deletion from backups. New chat bodies are signed encrypted packets. Report reasons are plaintext. There is no connected moderator or external report delivery.

## Browser encryption

The live client generates non-extractable RSA-OAEP 3072-bit and ECDSA P-256 private keys per account membership. Browser Web Locks serialize registration and IndexedDB stores keys and first-seen fingerprints. The server binds the public keys to the authenticated room label and rejects replacements.

For each send the client uses a new 256-bit AES-GCM key and random 96-bit IV. It wraps the content key with RSA-OAEP SHA-256 for each active guest, or the two private participants. ECDSA SHA-256 covers the version, room, message ID, sender, private target, reply ID, IV, recipient map and ciphertext. The server verifies the signature and current audience. Clients verify the sender and conversation before decryption. The API exposes only packets addressed to the requester. Legacy rows remain hidden until expiry.

The protocol uses standard Web Crypto operations with custom framing. The separate MLS experiment has a different key lifecycle. This version lacks forward secrecy, an authenticated first-contact directory, and device transfer. A malicious host can change delivered JavaScript. Personal blocking hides group messages for the blocker while all active members still receive group keys.

## Intended migration

Keep the React view layer and API behavior; replace local SQL.js with reviewed Postgres migrations and backend authorization, replace transport as appropriate, and prove username-only managed authentication and browser MLS feasibility independently. The prototype does not implement Supabase RLS, Cloudflare Worker compatibility, MLS, key transfer, or forward secrecy. Hosting a static demo does not host this database or API.

