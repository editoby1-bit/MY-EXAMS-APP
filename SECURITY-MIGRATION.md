# My Exams App security migration (batches 153–154)
 
This branch is a coordinated security preview, not a production release. New individual and school checkout is disabled on this branch while the staged API contract is deployed and validated. Do not enable checkout with live credentials in a test preview. Existing main branch is unchanged.

- Paid Student Pass uses the backend's exact expiry and payer/token status; renewal never calculates extra days in the browser.
- Link an existing token with the original payment email without a charge or restore slot. Restore with the latest receipt explicitly uses the existing restoration quota; retries reuse a request ID.
- School grants use the canonical class seat and exact expiry. An active direct pass is preserved when joining a class. Leaving an active school pass clears its local access.
- MEA demo grants use a persisted redemption secret and are scoped to MEA; they are not shared with Better Scores.
- Paid and school access can share the same token and balance with Better Scores on the existing same-origin setup. Different origins still require an explicit receipt recovery/link flow; this is not cross-origin storage synchronization.
- Signed access verification is implemented but advisory. The trusted public key must be pinned in both clients after controlled provisioning. Do not set SIGNED_MEA_ACCESS_REQUIRED until migration/legacy handling and offline checks are validated. A temporary network fault must not erase valid signed offline access.
- The old JAMB-only checkout link and local zero-day upgrade do not create payment attempts on MEA; direct users to Better Scores or the unified Student Pass as appropriate.
- No payment amounts, allowance constants, restore quota or production feature flags were changed. Tests use mocked network and storage, not real Paystack/Redis.

Run: `node --test tests/mea-pass-migration.test.cjs`. Coordinate with security/prelaunch-hardening in MY-JAMB-APP and editoby-api. Backend must be compatible before the MEA client is released. Perform a controlled test-key checkout, receipt restore, demo and school rejoin, same-origin shared balance and offline expiry check before production approval.
