# Motion identity and plan navigation follow-up

Base: merged main ca4c443148a314cfd17c0d07fcf705e79d6c82e1.

## Reproduced defects and changes

- BE accent folding could resolve accented `tới` to `tôi` when only the pronoun existed. Exact matches and explicit aliases remain supported. Loose matching now accepts only truly accentless input, and remains ambiguous when several accent variants exist. FE additionally clears an accented homograph collision returned by an older deployed API, keeping the missing token visible without playing another word's motion. No replacement pose/video was invented.
- The bounded QT parser now treats `đi tới/đi đến + destination` as a motion predicate, not a separate arrival sign. `Tôi đi tới trường` -> `Tôi trường học đi`. Negation and where-questions are preserved. Standalone `Tôi tới trường` retains the arrival predicate: `Tôi trường học tới`.
- `/plans` now contains only plan comparison with audience and billing-cycle controls. Desktop comparison uses a wider container; mobile cards stack. Selection links to `/plans/checkout?plan=...`, where a user explicitly confirms before creating an order. Contract-only annual plans never create a VNPay payment.
- `/settings/subscription` holds current entitlements, Reward Pro and contribution points. `/settings/organization` holds organization information and explicit creation. Organization creation is separate from checkout, with a link back to the chosen plan.
- An organization API route 404 from an older deployment no longer means an empty membership. Only the BE's documented `You do not belong to any organization` response is treated as no organization. Missing plan APIs show an unavailable state, not fabricated offers/prices. Free navigation remains available.
- Payment BE, auth, organization APIs, plan definitions, prices, schemas, migrations and database are unchanged. No personal annual offer was invented; current BE only supplies personal monthly, business pilot and contract annual.

## Deployment boundary

The user confirmed the newer BE has not been deployed. Deploying only the FE cannot activate the new grammar, topic learning or payment routes. The FE homograph guard works with an old API, but the grammar correction requires the BE service update. Correct arrival motion still requires an actual catalog entry and reviewed asset; a missing word must remain missing. No production data or hosting was modified by this follow-up.

## Validation

- FE: 216 tests across 22 files; TypeScript, ESLint and production build passed.
- BE: 331 tests and 5 subtests passed using the isolated SQLite test database.
- Regression coverage includes homograph identity, distinct arrival/pronoun motion IDs, ambiguity, direction/negation/questions, old route 404 vs no membership, separated selection/confirmation, unsupported yearly pricing, manual contract and obsolete plan handling.
- UI rendering tests run locally. Interactive browser/visual QA could not run in this environment because Chromium was unavailable and its download failed; real camera/motion and production payment E2E remain unverified.

## Design references

Audience comparison and cards: https://chatgpt.com/vi-VN/pricing/ and https://gemini.google/vn/subscriptions/?hl=vi.
Separate selection and subscription management: https://support.google.com/gemini/answer/14517446?hl=en.
