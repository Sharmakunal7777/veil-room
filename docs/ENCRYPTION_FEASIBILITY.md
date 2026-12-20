# Encryption feasibility: first gate

The isolated ts-mls 2.0.0 probe passed in Node and in a user-reported Windows browser run identifying as Chrome 158. The live local build now uses the Web Crypto design described in ARCHITECTURE.md. The MLS probe results apply only to that isolated lab.

## Initial decision

MLS is a plausible protocol for this product. External commits provide a way for a new member to join using authenticated current group information without requiring an existing member to be online. Automatic protocol validation is distinct from human admission approval. The application must authenticate room admission and group state; knowing a phrase alone must not become an encryption key.

Sources: [RFC 9420 external joins](https://www.rfc-editor.org/rfc/rfc9420.html#section-12.4.3.2), [OpenMLS external-commit workflow](https://book.openmls.tech/user_manual/join_from_external_commit.html).

## Candidates

| Candidate | Verified documentary evidence | Remaining gate |
| --- | --- | --- |
| OpenMLS | Supports WebAssembly with JavaScript randomness/time APIs; documents external commits | Build Rust/WASM adapter, browser packaging, persistence and credential validation |
| ts-mls | TypeScript implementation advertises browser support | Verify application credential binding, concurrent joins, durable key storage and additional browser engines |

[OpenMLS WASM documentation](https://book.openmls.tech/user_manual/wasm.html). [ts-mls repository](https://github.com/LukaJCB/ts-mls). Its [security policy](https://github.com/LukaJCB/ts-mls/security) explicitly states that it has not undergone professional security audits. Its [membership-removal advisory](https://github.com/LukaJCB/ts-mls/security/advisories/GHSA-gwp3-968w-m7gv) identifies affected versions below 1.6.4 and a fix in 1.6.4. A patched version is not equivalent to an audited implementation. The lab resolved and pinned version 2.0.0.

No Rust, Cargo, or wasm-pack executable was found by the initial command lookup in this environment. The user subsequently ran the standalone probe and supplied its complete output.

## Required isolated experiment

Use fictional participants and a separate lab directory; do not replace the working messenger until the gate passes.

1. Create a group with independently generated per-room credentials.
2. Add a second participant; encrypt, serialize, deliver, and decrypt a message.
3. Confirm the delivery service sees ciphertext only and has no client secret keys.
4. Join a third participant via external commit while original participants are offline; reconcile their state on return.
5. Confirm the newcomer cannot decrypt pre-join messages.
6. Remove a participant; prove that participant cannot decrypt subsequent messages, including the single-removal regression.
7. Reject tampered messages, replayed commits, stale group information, and unauthorized credentials.
8. Exercise concurrent external joins and define ordering/conflict recovery.
9. Reload browser state, revoke a device, and test lost-key behavior.
10. Run in actual browsers; Node-only success is not a browser pass.

Room chat and consent-based private chat require separate groups/keys. Private groups are created only after acceptance. Personal blocking is not group removal: blocking cannot promise to hide group messages from someone who remains an authorized room member. Account password recovery must not silently grant old encryption keys to a new device.

## Release boundary

The supplied run reported a secure context and available Web Crypto. All six checks passed: encrypted wire round trip, external join with pre-join history rejected, membership reconciliation and subsequent decryption, tamper rejection, single-member removal and subsequent access checks, and serialization and restoration of client state in memory. The original probe printed an obsolete browser caveat after these assertions.

Next, test authenticated device admission and concurrent joins in separate browser profiles. Secure storage across browser restarts, other browser engines and independent review remain open.
