# Validation record

Automated checks were run locally on 11 December 2026 with Node 22.14.0.

- `npm run build`: TypeScript and Vite production build passed.
- `npm test`: **16 tests passed, 0 failed** in the recovery release, including declined invitations and the development proxy.
- Integration tests start a real Node server and use isolated SQLite files, HTTP requests, and WebSockets. They do not mock the authorization layer.
- The development test caught and verified a fix for Vite host-header rewriting: same-origin signup, room creation, and WebSocket upgrades now pass through the frontend proxy.

Covered: exact phrase match, missing/expired rooms, message validation, no-email accounts, invalid sign-in, duplicate usernames, session checks, membership denial, authenticated live notifications, no usernames/global user IDs in room responses, reply context, retry deduplication, origin rejection, pending private access denial, recipient-only acceptance, private/group separation, personal blocking, local report persistence, leaving, server restart persistence, salted hashes instead of plaintext passwords, expiry denial, and logout revocation.

These tests are not an independent security audit and do not prove E2EE, anonymity, production scalability, or academic approval. Browser preview access from the automated browser tools timed out during initial local QA; visual mobile and keyboard validation must be distinguished from automated API tests.

The optional Sites source synchronization stalled and was stopped. No hosted deployment is verified. The local source, lockfile, build, and tests remain independent of that service. The service registration exists but was not successfully published.

Manual regression script:

1. Demo: copy sample phrase; exact-name enter; invalid case error; create new room; empty state; send/reply.
2. Demo: accept and decline requests; simulate an outgoing decision; block/unblock; report preview; expire; simulate unavailable connection; retry draft; reset.
3. Full stack: create two test accounts in separate browser profiles; exact join; live room messages/replies; accept and decline; DM; block; report; leave; re-enter; restart.
4. At 390 px and desktop widths: ensure no horizontal overflow, reachable controls, readable message text, and usable composer.
5. Keyboard: visible focus, enter/shift-enter behavior, modal Escape, input labels, and status/error announcements.

Recovery regression covers password reauthentication, code rotation, hashed storage, wrong user, weak new password, single-use consumption, and session revocation. Retention regression covers idempotent cleanup and preserving active conversations.

## Encrypted build

The server integration suite exercises the same envelope module used by the browser with independent Node Web Crypto key pairs. It checks plaintext rejection, signature validation, device registration, private consent, visible history, changing membership, stored ciphertext, and authorized decryption. The browser MLS lab used different code. A manual two-profile UI check of this release remains open.

Final encrypted release run: 18 tests passed, zero failures. TypeScript and the Vite production build passed.
