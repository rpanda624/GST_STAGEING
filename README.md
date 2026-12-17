# CRGST

CRGST is a Next.js application with a MySQL database accessed through Prisma. Laravel is no longer needed to serve the frontend, API, payment synchronization, or webhooks.

## Local development

1. Start MySQL in XAMPP and make sure the existing CRGST database is available on `127.0.0.1:3306`.
2. Create `.env.local` from `.env.example`. Set `DATABASE_URL`, SMTP settings, and the Stripe/PayPal credentials for the configured organization short names (`CR` and `MS`). Do not commit `.env.local`.
3. Install dependencies and generate Prisma:

   ```powershell
   npm ci
   npm run prisma:generate
   ```

4. Start Next.js:

   ```powershell
   npm run dev
   ```

The application is available at `http://localhost:3000`. To make provider webhooks reachable during local development, expose port 3000 through an HTTPS tunnel and configure the provider URLs as `/api/webhooks/stripe` and `/api/webhooks/paypal`.

## Existing MySQL database and Prisma migrations

The baseline migration describes the existing Laravel-created schema. It must not be executed against a database that already contains that schema.

Prisma CLI reads `DATABASE_URL` from the process environment (Next.js reads `.env.local`). Load it before running a migration command:

```powershell
$databaseLine = Get-Content .env.local | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
$env:DATABASE_URL = $databaseLine.Substring($databaseLine.IndexOf('=') + 1).Trim().Trim('"')
```

For an existing database whose tables have been checked against the baseline:

```powershell
npm exec -- prisma migrate resolve --applied 20261215120000_baseline_existing_schema
npm exec -- prisma migrate deploy
```

The first command records the baseline in Prisma's migration ledger without changing existing tables or rows. The second applies only later additive migrations. For a new empty database, use `npm exec -- prisma migrate deploy` without resolving the baseline; it creates the schema from the migration files.

Clear the temporary process variable when finished:

```powershell
Remove-Item Env:DATABASE_URL
```

Do not use `prisma migrate reset` with application data.

## Production

Set the environment variables in the deployment platform, including `APP_URL` and `FRONTEND_URL`, build with `npm run build`, and start with `npm run start`. Use an HTTPS public origin for provider webhooks.
