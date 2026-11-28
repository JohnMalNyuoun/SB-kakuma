# SkillBridge-2.0
A free global learning management platform supporting online, physical classroom and hybrid education.

## Current implementation status

This repository contains the SkillBridge API and web application in a TypeScript
npm-workspaces monorepo. See the architecture documentation for implemented identity
and authorization behavior.

## Local learner authentication

Local development can opt into immediate learner activation without using demo
mode. Configure the API with `NODE_ENV`, `DEMO_MODE`, `AUTHENTICATION_ENABLED`,
`LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS`, the existing `MONGODB_URI`,
`JWT_SIGNING_SECRET`, and `CORS_ORIGIN`. When the local bypass is enabled,
`MONGODB_URI` must target the existing `SkillBridge2` database; its host may be
the configured MongoDB Atlas cluster. CORS must contain exactly one HTTP origin
on `localhost` or `127.0.0.1`.

For the local frontend copy, set
`VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS`. The API remains authoritative:
new local registrations are activated immediately, while existing pending accounts
are left unchanged. This mode is rejected outside `NODE_ENV=development` and is
separate from demo mode. The API binds to `127.0.0.1` while it is enabled. In
In local Vite development (outside demo mode), the web app stores the
short-lived access token in `sessionStorage` and revalidates it with `/auth/me`
after a page reload. This session persistence is independent of the email
verification bypass. The token is readable by JavaScript, is removed on logout,
and is never persisted this way in production. Local activation does not set `emailVerifiedAt`; the
account remains explicitly unverified. For the restricted local Platform Admin
bootstrap procedure and production requirements, see
[the operations runbook](./docs/first-platform-admin-runbook.md).
