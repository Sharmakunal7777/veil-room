# Veil Room

A VS Code-runnable final-year project prototype: React + TypeScript frontend, Node/Express API, SQLite persistence, and WebSocket updates. No purchase, paid API, extension, external database account, or hosting subscription is needed to run it locally.

## Start in VS Code

1. Install Node.js 22 or newer and VS Code if you do not already have them. This project was checked with Node 22.14.0.
2. In VS Code choose **File → Open Folder**, then open this `veil-room` folder (the folder containing `package.json`).
3. Choose **Terminal → New Terminal**.
4. Run:

   ```sh
   npm install
   npm run dev
   ```

5. Open the Local URL printed by Vite, normally **http://127.0.0.1:5173/**.
6. Use the top switch to choose **Fictional demo** or **Local full stack**.

On Windows, if PowerShell says that `npm.ps1` cannot run, use `npm.cmd install` and `npm.cmd run dev`. You do not need to change your system execution policy. No VS Code extension is required. The included VS Code tasks can also run the project, tests, and build.

Keep the terminal running. Stop with **Ctrl+C**. If port 3001 is busy, stop the other copy of Veil Room before restarting; the Vite proxy expects the API on 3001. If Vite selects a different frontend port, use the printed URL.

## Encrypted chat on this computer

Choose **Local full stack**. Use two separate browser profiles and the same local address every time. Private browsing storage disappears when you close all private windows. Each account uses one browser profile per room. Keep the same browser origin, including the port, to retain key access.

Open **Verify encryption keys** in the room and compare the member list and each fingerprint in person. The first key seen for a guest is trusted automatically. A changed key stops chat. Let every active guest open the room to register their keys before sending. A guest without a registered key can hold up group sends. If necessary, create a fresh room and share its phrase privately.

Your browser stores private keys in IndexedDB. Signing out keeps the keys on this computer. Use separate trusted profiles. Clearing site data loses access to that room. Account recovery resets your password only. If you lose a room key, create a fresh room with new keys.

The server sees room phrases at entry, public keys, membership, timestamps, reply links, delivery recipients and report reasons. This experimental design assumes trusted client code and an honest membership directory on first use. A compromised private key could expose past messages. The implementation has had no independent security review.

## Two distinct modes

| Capability | Fictional demo | Local full stack |
| --- | --- | --- |
| Identity | Simulated session, no password fields | Private username and test password; scrypt hashes |
| Participants | Explicitly fictional fixtures | Actual local test accounts |
| Data | Page memory; refresh resets it | SQLite file; persists through restarts |
| Chat | Local interactions | Authorized API writes and WebSocket refresh |
| Private requests | Simulated accept/decline | Only recipient can accept/decline |
| Blocking | Local room fixture | Account-level personal block across rooms |
| Reporting | Preview only; nothing submitted | Stored locally; no moderation team |
| Encryption | None | Browser encryption and signatures for new room and private messages |

Use only fictional/non-sensitive test content. This is a working local prototype, **not a secure production messenger**. There are no phone/email fields, public profiles, room discovery, recommendations, people search, or admission approval. Room phrases never appear in navigation URLs. A person who knows an active phrase can enter, up to the 20-member room cap.

The hosted Sites version, if published, runs the **fictional demo only**. Its local-full-stack button provides setup instructions; it does not collect credentials or substitute Sites identity for Veil Room accounts.

## Demonstrate the real backend

1. Select **Local full stack**. Create a made-up test account with a new test-only password of at least 12 characters.
2. Create a room with a full phrase (12–80 characters) and choose a 1-hour, 24-hour, or 7-day lifetime. Copy the phrase before refreshing; the server stores a hash rather than the original.
3. Open a **separate browser profile**, a second browser, or an incognito window. A second ordinary tab shares the same sign-in cookie and is not a second account.
4. Open the same local URL, select Local full stack, and create a different test account. Enter the exact phrase.
5. Send a message from either browser. The other receives a live refresh. Reply to a message.
6. Request a private chat. Before acceptance, the sender cannot open or send private messages. Accept in the recipient's browser, then open the private conversation.
7. Block the other guest. Their room messages disappear for you, and private access closes for both parties. Unblocking does not restore consent; a new request is needed.
8. Restart the server, sign back in, and reopen a joined room. Messages remain in SQLite.

The demo mode includes an incoming fictional request, a copyable sample phrase, and **Demo controls** for unavailable connection, expiry, adding a fictional message, blocked-guest management, and reset.

## Commands

```sh
npm run dev       # Start API and Vite together
npm test          # Model + real HTTP/WebSocket/SQLite integration tests
npm run build    # TypeScript check and optimized frontend build
npm start        # Serve built frontend + API at http://127.0.0.1:3001
npm run preview  # Vite static preview only; use npm start for full-stack testing
```

For a clean install from the lockfile, use `npm ci`. Internet is needed for dependency installation. After that, local use requires no external service or API key. No external fonts, analytics, or paid APIs are loaded by the application.

## Where things live

```text
src/App.tsx          Fictional-data demo
src/LiveApp.tsx      Full-stack user interface
src/model.mjs        Shared validation and demo rules
src/style.css        Responsive visual design
server/index.mjs    API, account sessions, SQLite, WebSockets
data/               Generated local database (ignored by Git)
scripts/dev.mjs     Runs both development services
tests/              Repeatable integration and model tests
docs/               Architecture, limits, and academic milestones
```

The database is `data/veil-room.sqlite`. It is created automatically. Do not commit or share it: it contains account hashes, session hashes, reports, room-phrase hashes, public keys, and encrypted messages. Older databases may still contain legacy plaintext. Back it up only after stopping the server. Run exactly one server process per database file. Tests use isolated temporary databases and delete only those temporary test directories.

This small single-process implementation uses SQL.js (SQLite compiled to WebAssembly) and atomically exports the database after changes. It needs no C++ compiler or separately installed database. It is not intended for concurrent server processes or large datasets.

## Limits and next milestones

- Loopback-only server; not configured for public internet use or remote phones. Mobile CSS is included, but use a responsive browser viewport for local mobile demonstrations.
- No multi-device key transfer, forward secrecy, account deletion UI, moderation operations, attachments, voice/video, or push notifications.
- New members receive only messages addressed to them. Legacy plaintext remains hidden and expires under the original retention policy.
- Expiry denies API reads/writes immediately. Expired message content, associated reports, and requests are deleted from SQLite on startup and within one minute while running. Room/membership metadata remains; this is not secure disk erasure or backup deletion.
- Only the latest 200 messages are returned per conversation; pagination is not implemented.
- Rate limits are per-process and reset on restart. Scrypt and whole-database exports are synchronous; this is not a hardened high-load service.
- No claim of perfect anonymity: the local server can correlate accounts, room membership, and message metadata.
- TLS, Secure cookies, deployment authorization review, persistent rate limits, monitoring, backups, and operational abuse handling are required before hosting the backend.

See [architecture](docs/ARCHITECTURE.md), [validation](docs/VALIDATION.md), and [academic roadmap](docs/ACADEMIC_ROADMAP.md).

## GitHub and free hosting

The source is portable; the project does not depend on Sites. No push to your own GitHub repository is claimed. To finish that step, connect your GitHub account and specify the repository owner/name (or provide an authorized empty repository URL). Never paste a token into chat or commit it.

If a Sites source remote exists, it is a separate preview service, not your GitHub repository. Preserve or rename that remote before adding your GitHub remote. The `.openai/hosting.json` file is optional Sites metadata and can be removed in your own independent copy.

The complete local path has no hosted quota or paid-service dependency; capacity is limited by your machine. Future Cloudflare/Supabase deployment is a separate adapter project. It is not configured here, and this Node/SQLite server cannot be uploaded unchanged as a Cloudflare Worker. Provider free tiers have changing storage, requests, connections, and egress limits. Recheck them before opting in; this build enables no billing, paid upgrades, or trial-only dependency. No unlimited-free-scale promise is made.


## Recovery codes

After signing in to Local full stack, open the recovery panel below the main view. Confirm your current test password to generate a recovery code. Save it privately: the server stores only its hash. Generating a replacement invalidates the previous code. When signed out, enter your username, saved code, and a new test password in the recovery panel. A successful reset consumes the code and revokes all existing sessions. Sign in and generate a fresh code. This recovers the local account, not future encryption keys.
