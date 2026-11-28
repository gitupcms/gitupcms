# Migration to e2e

Source: Playwright, `e2e/**/*.spec.ts` (guide: https://e2e.tester.army/docs/migrate/playwright.md, engine: https://e2e.tester.army/docs/web.md)
e2e: `e2e.config.ts`, tests `tests/**/*.e2e.ts` (the two runners collect different folders: `e2e/` vs `tests/`)
Start dependencies: none (runs against production; `E2E_BASE` points it at `pnpm dev`)
Run old: `pnpm e2e` (needs `e2e/.auth.json` from `pnpm e2e:login`)
Run new: `pnpm e2e:new`
Harness: done, smoke `tests/sign-in.e2e.ts` (2/2). No model configured: every test is deterministic.
Defect check: off

| Source | e2e | Status | Assertions (source → e2e) | Passing | Defect check | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| e2e/pages.spec.ts | | stays | 3 × 49 → | | | Needs a signed-in session. GitHub sign-in (2FA) cannot be scripted; the Playwright suite uses a saved `storageState`. Port once a test login exists (see Gaps). |
| e2e/redirects.spec.ts | | stays | 5 → | | | Same reason. |
| (new) | tests/sign-in.e2e.ts | ported | n/a → 3 | web 2/2 | not run | New signed-out tests: redirect to sign-in, seven languages offered. |

## Gaps

- No test login for the app (only GitHub OAuth and an emailed code). A seeded test account on a local `pnpm dev` would let the signed-in tests move; until then they `stay`.

## Next

Add a local test-login path (dev only), then port `e2e/redirects.spec.ts`.
