# Final-year project milestones

This is an implementation foundation for a B.Tech Computer Science project. It does not establish faculty approval, originality, publication acceptance, or completion of the secure messenger vision. Understand and explain the code, and follow your institution's rules for attribution and AI-assisted work.

## Implemented increment

Responsive React/TypeScript interface; a fictional-data demonstration; actual local accounts; persisted SQLite data; exact-name room admission; room-scoped labels; text/replies; authorized live notifications; recipient-only private consent; personal blocks; local reports; expiry authorization; reproducible tests.

## Suggested evaluation work

1. Reproduce the test run and record Node version, hardware, commit, and results.
2. Demonstrate two independent browser sessions, including a refused private send before consent and successful send after consent.
3. Measure message delivery latency, reconnect behavior, storage growth, and bounded concurrent test load using fictional traffic. Report measured values rather than invented throughput.
4. Perform keyboard and mobile viewport reviews. Include screenshots and known accessibility limitations.
5. Explain the distinction between room-entry secrecy, anonymous-to-members labels, authentication, authorization, and encryption.

## Next engineering gates

| Milestone | Evidence needed before calling it complete |
| --- | --- |
| Managed username authentication | Signup, recovery, account deletion, session revocation, bypass prevention |
| Database/API hardening | Reviewed schema migrations, cross-account tests, backup/restore, persistent rate limits |
| Retention and reporting | Physical cleanup, defined report retention, reviewed moderation workflow |
| Encryption feasibility | Browser library proof, independent keys, key lifecycle, multi-device and new-member history tests |
| Free hosted pilot | Provider compatibility, current quotas, no billing upgrades, HTTPS, secrets, operational controls |
| Academic evaluation | Reproducible benchmarks, threat model, limitations, test evidence, faculty-agreed scope |

Keep campus features secondary. Do not introduce people search, identity rewards, student tracking, public friend graphs, or guessed location features.
