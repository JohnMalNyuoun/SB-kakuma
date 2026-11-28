# First Platform Admin provisioning runbook

This is a future operator procedure. Do not run it until the change is approved.
The CLI connects to MongoDB and changes one account role.

## Required approvals and safeguards

1. Obtain a tracked change/ticket reference and approval from an authorized
   reviewer who is not the operator executing the grant.
2. Confirm the named account belongs to the intended person and is the intended
   first Platform Admin. Do not use shared accounts or default credentials.
3. Use the existing API `.env` and existing `MONGODB_URI`. Never paste, print,
   attach, or log the URI or any credentials. The CLI rejects a URI whose
   database path is not exactly `SkillBridge2`, pins Mongoose to that name, and
   the provisioning service checks the connected database name again.
4. Confirm the target is an existing `active` learner. The CLI does not create
   an account, activate a learner, or overwrite an account with another role.
5. Confirm backup/recovery arrangements through an approved operational
   process. After connection, the CLI verifies transaction support and refuses
   to provision unless MongoDB reports a replica set or mongos deployment.

## Provisioning command

The intended first administrator login identifier is
`skillbridgeadmin@gmail.com`. Supply it to the CLI at execution time; it is
not a default, is not embedded in application source, and does not cause an
account to be created. The target must already exist as an eligible active
learner.

This requirement is not provisioning approval. Do not run the command until
implementation is complete, the security review is approved, and separate
explicit user approval to provision this account has been recorded.

For production, the target learner must have completed normal email
verification. The command requires a meaningful reason, an approval reference,
and explicit confirmation:

```powershell
npm run provision:platform-admin --workspace=api -- --email "skillbridgeadmin@gmail.com" --reason "<specific purpose for the grant>" --approval-reference "<approved change reference>" --confirm
```

Run it from the repository root using the existing API workspace configuration.
The command records the OS username/host as operator attribution, along with
the target account, approval reference, reason, and timestamp. This local
username/host attribution is not proof of identity; the independent approval
must be retained in the referenced change system.

The update is a transaction. It changes only an active learner matching the
requested normalized email, increments `authVersion` to invalidate existing
tokens, and records the provisioning event. A mismatch, a database name other
than `SkillBridge2`, missing transaction support, or non-eligible account fails
closed. The command must not be run in demo mode.

## Local development authentication

Local development may opt in to
`LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS=true` only with the validated
development configuration: `NODE_ENV=development`, authentication enabled,
demo mode off, one localhost CORS origin, loopback listener, and the existing
`SkillBridge2` database on a loopback MongoDB endpoint (`localhost`,
`127.0.0.1`, or `::1`). Remote hosts, SRV URIs, and multi-host URIs are
rejected. Do not change the learner registration experience or
set `emailVerifiedAt` to simulate verification. Local registrations are active
and can log in, but remain unverified in persisted data.

In this restricted mode only, provision an active local learner using the same
approved CLI and approval arguments. The local administrator can sign in and
open `/admin`; each API request still requires the persisted `platform_admin`
role and active status. The validated local exception allows that unverified
account to use the local Admin API; it does not mark the account as verified.
Production continues to require persisted email verification for every Admin
endpoint. Never enable the local bypass in production, demo, or a remotely
accessible development environment.

## Platform Admin MFA

Every Platform Admin must complete TOTP enrollment before receiving a full
access token. Set `PLATFORM_ADMIN_MFA_ENCRYPTION_KEY` in the API environment
before enabling the first administrator. It must be canonical base64url
encoding of 32 cryptographically random bytes. Production startup validation
requires it; local development may start without it, but Platform Admin login
fails closed until it is configured. Keep the key in an approved secret store,
back it up separately, and never place its value in source control, logs, or
support tickets. The existing API `.env` and MongoDB URI are not changed by
this implementation.

After password verification, a first-time administrator receives a five-minute
enrollment challenge and a TOTP setup key. The account must use an
authenticator app and verify a six-digit code before access is issued. In
production, the account must have completed normal email verification first.
The local exception does not set or imply `emailVerifiedAt`. The setup secret is
encrypted at rest with AES-256-GCM and is never returned after enrollment.

Enrollment displays ten one-time recovery codes. Store them securely and
separately from the authenticator; they are not retrievable later. TOTP codes
are accepted for the current 30-second step and one adjacent step, and an
already-used step is rejected. Five failed MFA attempts trigger a 15-minute
account lockout. Enrollment and recovery-code use are recorded in the
administrative activity log. Protected Admin API requests independently
require the persisted MFA-enabled flag in addition to the persisted active
`platform_admin` role.

## After provisioning and recovery

- Have the administrator sign in through the configured application and verify
  access to `/admin/applications`. The frontend route is a convenience; the API
  independently checks the persisted account role and status on each request.
- Store the approval reference and provisioning result in the approved
  operational record. Do not record credentials, tokens, or the database URI.
- Another active Platform Admin can suspend or reactivate an Admin account
  from the Users page. The change requires a reason, is audited, and increments
  `authVersion`. The actor cannot change their own status, and a serialized
  database guard prevents suspending the last active administrator.
- If the only Admin is compromised or inaccessible, obtain a separate approved
  change and use the provisioning CLI to promote another existing eligible
  learner. In production that account must be active and email-verified. The
  new administrator can then suspend or reactivate the original account using
  the audited Admin workflow. Never use ad hoc database edits or bypass the
  database-target and transaction checks.
- Admin status changes do not demote an account. If demotion is needed, use a
  separately reviewed recovery procedure; do not treat suspension as role
  removal.

## MFA recovery limitation

If the authenticator and all recovery codes are unavailable, do not edit the
account directly in MongoDB or disable MFA through an unreviewed route. Use an
independently approved provisioning action to establish a second Admin, secure
the inaccessible account through the audited status workflow, and obtain a
separately reviewed MFA reset/re-enrollment procedure before restoring that
account. Loss of `PLATFORM_ADMIN_MFA_ENCRYPTION_KEY` makes stored authenticator
secrets and recovery-code hashes unusable; restore the backed-up key rather
than replacing it.
