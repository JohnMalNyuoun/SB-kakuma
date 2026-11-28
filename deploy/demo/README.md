# Isolated SkillBridge demo on Azure App Service

This configuration is for a separate demo deployment, not production. Use two
dedicated Linux App Service apps (API and web) and a separately provisioned
MongoDB database named `skillbridge2_demo`. Do not reuse production app settings,
database credentials, JWT signing keys, or imported user data.

Use [app-service.settings.example.json](./app-service.settings.example.json) as
the app-setting reference. The angle-bracketed values are placeholders, not
deployable values. Store `DEMO_MONGODB_URI` and `DEMO_JWT_SIGNING_SECRET` as
protected App Service settings or Key Vault references; do not commit them. The
demo API must not have `MONGODB_URI`, `JWT_SIGNING_SECRET`, Resend settings, or
production secrets configured.

Build the API from the monorepo root so its shared workspace dependency is
included. Build the web workspace with `VITE_DEMO_MODE=true` and
`VITE_API_BASE_URL` set to the demo API's `/api/v1` origin. Deploy the web
workspace with its generated `dist` directory and `server.mjs`; its start
command is `npm start`. The API start command is
`npm run start --workspace apps/api`.

Before starting the demo API, set `NODE_ENV=demo`, `DEMO_MODE=true`,
`DEMO_DATABASE_NAME=skillbridge2_demo`, `AUTHENTICATION_ENABLED=true`, the demo
MongoDB URI, a demo-only JWT signing secret, and the exact demo web origin for
both `DEMO_WEB_APP_ORIGIN` and `CORS_ORIGIN`. Demo verification returns a
single-use token link through the demo UI and never calls Resend. The API's
readiness response reports its mode; a demo web build refuses API requests
unless it reaches a ready demo API.

To create an account with your own email and password, run
`npm run demo:create-account --workspace apps/api -- --confirm` from the
monorepo root with `DEMO_DATABASE_NAME=skillbridge2_demo`,
`AUTHENTICATION_ENABLED=true`, and the dedicated `DEMO_MONGODB_URI` and
`DEMO_JWT_SIGNING_SECRET` settings. This command uses only the demo URI, so it
does not require `DEMO_MODE` or `NODE_ENV=demo`; it refuses to run when
`NODE_ENV=production` and never falls back to `MONGODB_URI`. The command
prompts for the role, name, and email, masks password entry, and requires a
final confirmation. It refuses to connect to a database other than
`skillbridge2_demo`; it does not expose a public role-registration endpoint.
New local accounts are active and verified. Platform administrator
creation records an audit reason, while an institution administrator receives
active, institution-scoped permissions on the approved SkillBridge Demo
Institute. The command requires transaction-capable MongoDB and an
authentication-ready database.

The fixed-account seed remains available if needed:
`npm run demo:seed --workspace apps/api -- --confirm`. It requires four
distinct `DEMO_SEED_*_PASSWORD` variables through a protected operator
environment and does not read a local `.env` file. It only creates missing
accounts and memberships, never changes existing passwords or deletes data,
and fails if existing demo records conflict with the required roles or scoped
permissions.

This repository configuration does not provision App Service resources or a
MongoDB service. Create those separately in a demo-only resource group and
verify that the App Service settings point only to the isolated demo database
before deploying or running either account command.

## Transaction readiness

The API transaction integration suite uses `mongodb-memory-server-core` to
start an ephemeral one-node MongoDB replica set and a unique
`skillbridge2_transaction_test_*` database. Run it from the monorepo root with:

```powershell
npm run test:transactions --workspace apps/api
```

The default API test command excludes this database-backed suite. The first
integration-test run may download a MongoDB server binary; this repository
setup does not start that server or connect to a database automatically.

The intended demo MongoDB deployment has **not** been verified by this
repository change. An operator must run the separate deployment probe after
checking the deployment isolation:

1. In the Azure portal, confirm that the demo API and MongoDB deployment are
   in dedicated demo resources and that the API's protected database setting
   targets `skillbridge2_demo`. Compare resource identities with the known
   production deployment and confirm that the database service, credentials,
   and network boundary are demo-only. Do not copy or display secret values.
2. Provide `NODE_ENV=demo`, `DEMO_MODE=true`, the protected
   `DEMO_MONGODB_URI`, and a separate protected `DEMO_TRANSACTION_TEST_URI` in
   the trusted operator environment. The latter must use the same MongoDB
   deployment host but target the dedicated `skillbridge2_demo_txverify`
   database, with permission to create and delete its own probe documents.
   Keep `MONGODB_URI` unset. Inject the URIs from a protected secret store or
   trusted operator environment; do not put them in source control or print
   them in logs. The script validates the demo and verification database names
   and requires both URIs to use the same host.
3. Inject both protected URIs into a trusted PowerShell operator session, then
   from the monorepo root run:

   ```powershell
   $env:NODE_ENV = "demo"
   $env:DEMO_MODE = "true"
   if ([string]::IsNullOrWhiteSpace($env:DEMO_MONGODB_URI)) { throw "DEMO_MONGODB_URI is required." }
   if ([string]::IsNullOrWhiteSpace($env:DEMO_TRANSACTION_TEST_URI)) { throw "DEMO_TRANSACTION_TEST_URI is required." }
   if (-not [string]::IsNullOrWhiteSpace($env:MONGODB_URI)) { throw "MONGODB_URI must be unset." }
   npm run demo:verify-transactions --workspace apps/api
   ```

The probe checks that the target reports a replica set or sharded-cluster
topology, then performs real commit, intentional rollback/no-partial-write,
and concurrent conditional-transition checks. It only deletes records bearing
its unique run ID; it does not drop the database or collections. Its output
reports the topology and pass/fail results, never a connection URI or
credential. A successful local integration suite does not establish that the
intended demo deployment is transaction-capable; that remains unverified until
the operator completes the deployment probe.
