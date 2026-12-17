# Laravel-to-Next.js Migration Status

Updated 2026-12-16.

## Current state

- The Laravel application under `backend/`, root `artisan` shim, and Laravel webhook proxy have been removed. The Next.js application has no Laravel API fallback.
- Next.js Route Handlers now serve authentication/setup/password recovery, organization and user administration, payment CRUD/listing, Stripe and PayPal synchronization, payout summaries, and provider webhooks. Prisma is the MySQL data layer.
- The configured local MySQL database was compared against the Prisma schema. The original schema matched; Prisma's baseline was registered without executing its generated table-creation SQL. The only application-schema changes were the new `webhook_events` table and its `updated_at` default. The final Prisma schema diff is empty.
- Existing MySQL application rows were not reset, copied, or deleted. The five existing organization logos were copied to `storage/app/private/organization-logos` and SHA-256 verified before Laravel storage was removed.
- Local credentials were transferred to the ignored root `.env.local`; secrets are not included in this repository.

## Existing behavior retained

- Authentication remains organization-scoped and accepts existing Laravel bcrypt hashes, including the `$2y$` prefix. OTP, password recovery, sessions, CSRF, and admin role/organization checks are implemented in Next.js.
- Payment routes preserve organization scoping, manual create, bulk delete, and defaults. No payment-update endpoint existed in the audited Laravel API.
- Stripe synchronization imports charges/PaymentIntents, associates payouts, and preserves manually entered fields on matching records.
- PayPal synchronization imports configured payment and withdrawal event types, resumes historical searches, reconciles by direct reference then currency/date-bounded FIFO, and invalidates reversed/stale allocations.
- Webhook handlers verify provider signatures and cover the existing handled Stripe and PayPal event types. The new event ledger provides deduplication and retry tracking.
- The existing application has no dedicated subscription/invoice management module. Its dashboard catch-all includes sample/template statistics; those are not represented as production business records.

## Verification completed

- `npm run prisma:generate` — passed.
- `npm run typecheck` — passed.
- `npm test` — 9 tests passed.
- `prisma migrate status` — database up to date; final schema diff against local MySQL is empty.
- Local Next.js smoke test: `/api/auth/csrf` and `/api/auth/organizations` returned HTTP 200; unauthenticated `/api/payments` returned HTTP 401 as expected.
- Laravel's reference test suite previously reported 28 passed and one stock `ExampleTest` failure because it expects `/` to return HTTP 200 while the Next.js app redirects it. This is a framework-specific root-route expectation, not a payment/auth behavior test.

## Not verified / deployment requirements

- No authenticated end-to-end CRUD test was run because no test account credentials were supplied. No Stripe/PayPal sandbox calls or provider webhook deliveries were made.
- Configure production MySQL, SMTP, Stripe/PayPal credentials, `APP_URL`, and `FRONTEND_URL` in the deployment environment. Point the public HTTPS webhook endpoints to `/api/webhooks/stripe` and `/api/webhooks/paypal`.
- Keep private logo storage on a persistent volume in deployment; the local `storage/app/private` directory is ignored by Git.
- The source audit found no first-party scheduled job or queue workflow. Confirm any external operational process before removing corresponding infrastructure.

## Data-safe Prisma setup

The migration `20261215120000_baseline_existing_schema` describes the pre-existing schema. For an existing database already matching that baseline, mark it applied before deploying later migrations; do not execute the baseline SQL against it. For a new empty database, deploy all migrations normally. See the project [README](../README.md) for PowerShell commands.

Do not run `prisma migrate reset` against application data.
