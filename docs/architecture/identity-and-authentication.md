# SkillBridge 2.0 Identity and Authentication

- **Status:** Approved architecture; Phases 4.3.1–4.3.6 implemented, later phases remain staged
- **Scope:** Phase 4 identity, account onboarding, authentication, sessions, and authorization foundation

## 1. Goals and design constraints

This design adds identity and authentication to the existing Express, TypeScript, MongoDB modular monolith. It preserves one versioned REST API and module-owned persistence. It does not propose a separate identity service or microservices.

The security and product invariants are:

1. Every human account has exactly one global account role: `learner`, `instructor`, `institution_admin`, or `platform_admin`.
2. Public registration requests cannot choose their role. The learner endpoint assigns `learner`; the dedicated individual-instructor endpoint assigns `instructor`.
3. An institution is an organization record, never a login account.
4. An instructor's affiliation with an institution is a membership/relationship, not another account role.
5. Individual instructors receive the `instructor` role at registration and do not require an application or platform-admin approval. Institution applications continue to require platform-admin review before institution-scoped access is granted.
6. Role and security-relevant account-state changes update the same account identity, preserve history, increment `authVersion`, and invalidate previously issued access tokens.
7. Passwords and raw refresh/one-time tokens are never stored. Tokens, credentials, and sensitive request bodies are never logged.
8. Authorization is enforced by API services and policies, not by client UI or JWT role claims.
9. Email verification is not required for account access or platform features. Password authentication, role authorization, account status restrictions, and Platform Admin MFA remain enforced.

### Approved security decisions

- The only global account roles are `learner`, `instructor`, `institution_admin`, and `platform_admin`. Institution memberships and scoped permissions never add or imply another global role.
- `platform_admin` accounts are created through controlled provisioning, never public registration.
- Platform Admins must complete TOTP MFA before receiving an access token.
- Phase 4.3 uses email/password authentication, Argon2id verification, and HS256 access JWTs signed with `jose`. The configured issuer and audience are validated, and access tokens expire after no more than 600 seconds. Refresh sessions are explicitly deferred to a later phase.
- The protected header contains `alg: "HS256"`, `typ: "JWT"`, and the configured `kid`. Required access-token claims are `iss`, `aud`, `sub`, `role`, `av`, `iat`, and `exp`. The role claim is informational only and never authoritative; the current database account determines role and status. Authentication compares `av` exactly with the current `authVersion`. Do not include email, password, verification status, or a placeholder `sid`.
- `authVersion` defaults to `0`; authentication middleware compares token claim `av` with the current MongoDB account value. Missing or mismatched values are rejected.
- `pending_verification` and `active` accounts can log in and use their role-authorized features without email verification. `suspended`, `disabled`, and `closed` accounts cannot log in.
- Phase 4.3.7 will use shared managed Redis for distributed authentication rate limiting; that phase is not implemented. A process-local limiter is not sufficient. Redis outages fail closed with HTTP `503` only for operations that require Redis-backed authentication rate limiting. Ordinary authenticated API requests that do not use Redis-backed throttling are not made Redis-dependent solely by this design.
- Safe Pino request serialization, header redaction, and sanitized error logging are in place for bearer-token authentication.
- Email is sent through a dedicated service abstraction with provider adapters; identity workflows do not depend directly on a vendor SDK.
- Before implementation, verify transaction support against the actual MongoDB deployment. Do not assume it from a connection string or local configuration.

The approved detailed rollout, migration, test criteria, and exclusions for Phase 4.3 are in the [Phase 4.3 implementation plan](./phase-4.3-login-access-tokens-plan.md). The staged access-token decision is recorded in [ADR 0004](../decisions/0004-staged-access-token-authentication.md).

## 2. Account and role model

### Human account

The existing `Account` model/`accounts` collection is the canonical identity for one person. Earlier conceptual references to a `User` mean this same account, not a second identity collection. Use a single `role` field with a required enum, never a role array or a role inferred from institution membership. Normalize email consistently and enforce one account per normalized email with a unique database index.

| Field | Proposed meaning |
| --- | --- |
| `_id` | Stable identity referenced by courses, applications, enrollments, audit events, and sessions |
| `email` | User-facing email address |
| `normalizedEmail` | Canonical lookup form; unique |
| `displayName` | Profile display name, not an authorization input |
| `passwordHash` | Argon2id PHC-format hash; never the password |
| `role` | Exactly one of the four approved global roles |
| `status` | `pending_verification`, `active`, `suspended`, `disabled`, or `closed` |
| `emailVerifiedAt` | Verification timestamp or null |
| `passwordChangedAt` | Security event timestamp |
| `authVersion` | Integer token-revocation version; defaults to `0` |
| `createdAt`, `updatedAt` | Mongoose timestamps |

`role` and `status` are server-owned fields. Public profile-update and registration DTOs omit them and reject unknown fields. MongoDB schema validation and service invariants should both constrain the role enum.

Account status policy:

| Status | Meaning | Login policy |
| --- | --- | --- |
| `pending_verification` | Legacy account awaiting email verification. | Login and role-authorized access are permitted; verification status does not gate features. |
| `active` | Account in good standing. | Login permitted with normal role-based permissions. |
| `suspended` | Temporary restriction, for example a review or abuse hold. | Login denied until the suspension is resolved. |
| `disabled` | Administratively deactivated until an authorized administrator explicitly re-enables the account. | Login denied; distinct from a temporary suspension or permanent/retention-governed closure. |
| `closed` | Account closure subject to retention and deletion policy. | Login denied; closure is not an administrative disable switch. |

`authVersion` is account-wide revocation, not per-device session management. Increment it atomically with the associated account change for:

- Password changes and password resets.
- Global role changes.
- The `pending_verification` to `active` transition.
- Every transition into or out of `suspended`.
- Every transition into or out of `disabled`.
- Every applicable transition involving `closed` account status.

The version increment and account change must commit together; a partial update is not permitted. Existing accounts require a controlled, idempotent backfill to `0` before login/token issuance is enabled; see the migration plan.

### Organizations and affiliations

- `Institution` is an organization with its own status and profile. It has no password, login session, or user role.
- A person authorized to administer an institution has a human `institution_admin` account and an approved institution-admin membership.
- Instructors retain the single `instructor` account role and may have memberships at zero or more approved institutions.
- Membership permissions are scoped capabilities such as `course.edit_assigned` or `institution.manage_members`. A membership must not create another global account role.
- `platform_admin` is a human account. No public registration or application endpoint creates one.

### Global roles, memberships, permissions, and course participation

These are separate authorization concepts:

| Concept | Scope and purpose | Example |
| --- | --- | --- |
| Global account role | Exactly one platform-wide account classification | `instructor` |
| Institution membership | A user's relationship with one institution, with its own state | Active instructor affiliation at Institution A |
| Institution-scoped permission | An allowed action within one institution, granted through an authorized membership | `institution.manage_members` or `course.teach` at Institution A |
| Resource ownership | The instructor account that owns a course; institution association is separate | `ownerAccountId` and optional `institutionId` on the Milestone 2.2 course model |
| Course assignment | A specific responsibility on a course; it grants no additional global role | User 42 assigned to teach Course 17 |
| Course participation | A user's relationship to a course, independent of global role | Enrollment in Course 17 |

An enrollment is a course-user relationship keyed by stable `userId` and `courseId`, with its own status, progress, and dates. It is not a role and does not change the account's global role. Any active account may participate as a learner where course policy permits, including an instructor or institution administrator, without acquiring a second role.

Course ownership and teaching assignments are also distinct. The Milestone 2.2 course model stores an instructor owner in `ownerAccountId` and an optional institution association in `institutionId`; membership alone does not grant ownership. A separate course-assignment record for teaching or delegated management remains a future extension. Neither assignment nor permission changes the user's global role.

Enrollment, assessment attempts, progress events, course assignments, and issued certificates remain linked to the same stable user ID. A certificate records its recipient, course, enrollment or completion evidence, award time, and criteria; a later role change must not revoke or rewrite an already issued certificate. A role transition may change current permissions, but it must preserve relevant learning history and certificate records. Historical participation is not reclassified or deleted.

### Registration and approval workflow

**Public registration**

- `POST /api/v1/auth/register` strictly validates learner details, rejects caller-supplied roles, and assigns `role = learner`.
- `POST /api/v1/auth/register/instructor` strictly validates the instructor's name, email, password, professional title, biography, optional teaching experience, and teaching subjects. The service assigns `role = instructor`; the client cannot select a different role. Individual instructor registration creates no application and requires no administrator decision.
- Both routes normalize email, hash passwords with Argon2id, and use the same normalized-email uniqueness controls. New accounts are active immediately; email verification is not required for login or feature access.

Legacy email-verification endpoints remain available outside local-development bypass mode for compatibility, but email verification does not gate login or platform features.

**Explicit local development exception**

`LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS=true` is an opt-in available only when `NODE_ENV=development`, `DEMO_MODE=false`, and `AUTHENTICATION_ENABLED=true`. It uses the existing `MONGODB_URI`, whose database path must be exactly `SkillBridge2`; the database name is also passed explicitly to Mongoose. No alternate local database URI or fallback is used.
The MongoDB host is not required to be loopback; a configured Atlas URI is supported without changing its host or credentials.

In this mode, learner and individual-instructor registration persist accounts as `active` with `emailVerifiedAt = null` and no verification token. This matches the normal account-access policy: email verification is not required in any environment. Password hashing, normalized-email uniqueness, JWT checks, `authVersion`, account status checks, role authorization, and Platform Admin MFA remain enforced. The verification and resend routes are not mounted.

The local API accepts exactly one HTTP CORS origin on `localhost` or `127.0.0.1` and binds its listener to `127.0.0.1`. The server-side bypass flag is an optional development setting that controls legacy verification routes; it does not change account access. Production configuration rejects that flag. This setting is independent of demo mode and is rejected outside development.

Authentication remains opt-in outside production. Production configuration must explicitly set `AUTHENTICATION_ENABLED=true`; configuration validation rejects production startup when it is false. When enabled, startup still requires a valid JWT signing secret and successful authVersion migration readiness verification before the HTTP listener starts.

The response should be indistinguishable for an already-used email and a newly accepted registration, to reduce account enumeration.

**Individual instructor access**

Individual instructors use the direct registration endpoint above and can sign in to the instructor workspace immediately after the applicable email-verification policy is satisfied. Courses they create are published immediately and can be edited directly. Institution-associated courses are also published immediately, with creation and editing scoped by institution membership permissions. Platform Admins can archive published courses and inspect historical review records.

**Institution registration**

1. An authenticated applicant submits organization details and evidence. This creates a pending institution/application record, not an institution login.
2. The applicant's current role remains unchanged during review.
3. A platform administrator verifies and approves or rejects the organization.
4. If approval designates the applicant as its administrator, one transaction approves the institution, creates the administrator membership, changes the same human account to `institution_admin`, increments `authVersion`, revokes any sessions when session support exists, and records the decision and role change.
5. The institution becomes usable only after approval. Additional administrators must be existing human accounts with the required account role and institution-scoped authorization.

An instructor applying to become an institution administrator is a role transition, not an additional role. Existing affiliations, ownership, and assignment history remain linked to the same user; current permissions are recalculated after the transition.

The individual instructor workspace uses persisted course, enrollment, learner-progress, physical-class, attendance, announcement, and profile APIs. Institution administration remains a separate membership-scoped workspace and does not inherit independent instructor privileges.

**Platform administrator provisioning**

Bootstrap a production `platform_admin` through the operator-only `provision:platform-admin` CLI, never public registration. Production provisioning requires an active, verified learner, `--confirm`, a meaningful reason, and an approved change reference. Before connecting, the CLI validates that the existing `MONGODB_URI` targets exactly `SkillBridge2`; it then pins Mongoose to that database. The service independently checks the connected database name. Neither path displays the URI. The transaction changes only the specified learner's role, increments `authVersion`, and records operator, approval reference, reason, and time in the provisioning audit collection. It does not create, activate, or overwrite accounts and exposes no public role-change endpoint.

After connecting, the CLI also verifies the connected database name and checks MongoDB's `hello` response for replica-set or mongos transaction support. It fails closed if either check fails. The application performs the same runtime transaction-capability check for administrative write readiness; transaction availability is not assumed from the URI or local configuration.

In the explicitly validated local-development bypass, the CLI may provision an active learner whose `emailVerifiedAt` is null. It does not set or synthesize an email-verification timestamp. Local application-review authorization permits this unverified account only while the restricted development configuration is enabled. Production configuration rejects that bypass and retains verified-account requirements. Follow the [first Platform Admin operations runbook](../first-platform-admin-runbook.md).

### Suspension and role transitions

Suspension, disablement, and closure change account status and increment `authVersion`; they do not rewrite the account role or delete history. An account in any of these three states cannot log in. Every authenticated request checks current account status and `authVersion`, so security-relevant state transitions invalidate issued access JWTs. After refresh sessions are introduced, the same transitions also revoke sessions.

Role transitions are explicit commands tied to an approved application. They update the existing account, increment `authVersion`, append an audit event, and revoke sessions atomically when sessions exist. Do not copy the account into a new identity. Do not allow client-supplied role changes or self-approval.

The transition must preserve the stable account ID, enrollment and assessment history, progress, and issued certificates. Record the old and new role and the approving application in the audit log. Incrementing `authVersion` invalidates every Phase 4.3 access token and requires fresh authentication before the new role is used. Once session management is implemented, revoke every existing authentication session as well. Resource ownership and historical course assignments remain associated with the same account; active permissions are recalculated under the new account role and current memberships.

## 3. Proposed MongoDB schemas and indexes

All collections are owned by their module's repository. These are conceptual schemas, not Mongoose implementation. Use ObjectId references, timestamps, bounded fields, and explicit state transitions. Never rely on TTL deletion for authorization: repositories must check status and expiry on every use.

### `accounts` — Identity module

- Required: `normalizedEmail`, `email`, `fullName`/display name, `passwordHash`, `role`, `status`, `authVersion`, timestamps.
- `emailVerifiedAt` is null until verified. Suspensions/closures have corresponding status timestamps and audit records.
- `passwordHash` is generated and verified only by the identity service using Argon2id.
- `authVersion` is a non-negative integer defaulting to `0`; do not infer a missing value as valid in authentication middleware.
- Do not embed sessions, token lists, application histories, or unbounded audit arrays in an account document.

Indexes:

- Unique `{ normalizedEmail: 1 }`.
- Optional operational index `{ status: 1, createdAt: 1 }` only if measured query patterns need it.

Email normalization policy must be consistent across lookup, unique checks, verification, and rate limiting. Do not apply provider-specific transformations such as stripping Gmail dots.

### `institutions` — Institution module

- Organization fields: legal/display names, normalized slug, jurisdiction and registration evidence references, approval status, created/approved timestamps.
- Status: `pending_review`, `approved`, `rejected`, or `suspended`.
- No credentials, account role, or session data.

Indexes:

- Unique normalized slug.
- A jurisdiction plus normalized legal registration identifier uniqueness constraint where the jurisdiction provides a reliable identifier.
- `{ status: 1, createdAt: 1 }` for review queues.

Protect registration evidence and identifiers as sensitive data; store files in private object storage and keep only references here.

### `instructor_applications` and `institution_applications` — Onboarding/Moderation module

Each application records its applicant user ID, submitted fields/evidence references, state (`pending`, `approved`, `rejected`, `withdrawn`), submission timestamp, reviewer ID, decision timestamp, reason, and resulting role-change/institution IDs.

Indexes:

- `{ applicantUserId: 1, submittedAt: -1 }` for an applicant's history.
- `{ status: 1, submittedAt: 1 }` for the moderation queue.
- Partial unique index preventing more than one pending application of the same kind per user.
- Institution application also has `{ institutionId: 1 }` where it references the pending organization.

Application records are retained as audit history after decisions. Do not let applicants submit reviewer IDs, status, or final decision fields.

### `institution_memberships` — Institution module

- The implemented model links an account and institution with `accountId` and `institutionId`, and stores `status` (`invited`, `active`, `suspended`, or `revoked`), explicit `permissions`, and timestamps.
- The model has no separate relationship-type field. Institution authorization queries by the exact account ID and requested institution ID, requires the institution to be `approved`, requires the membership to be `active`, and requires the requested permission to be present in that membership. A global account role alone grants no institution-scoped permission.
- Relationship-specific authorization is an unresolved future architectural consideration only if such rules become necessary; do not infer a membership type from the global role.

Indexes:

- Unique `{ institutionId: 1, accountId: 1 }`.
- `{ accountId: 1, status: 1 }`.
- `{ institutionId: 1, status: 1 }`.

### Course relationships — Course and enrollment workflows

The `Course` model and public published-only catalogue are implemented. Course
creation publishes immediately for instructors and institutions; owners can
edit courses directly. Instructor routes are restricted to the authenticated
instructor and their owned courses. Institution routes verify the exact
approved institution membership and requested scoped permission. Platform
Admins can archive published courses and inspect historical review records.

The `Enrollment` model stores `learnerAccountId`, `courseId`, completed
objective indexes, status, and timestamps. A unique learner/course index
prevents duplicate enrollments. `GET /api/v1/enrollments/me` lists only the
authenticated learner's enrollments; `POST /api/v1/enrollments` accepts only
published courses and is idempotent; `PATCH
/api/v1/enrollments/:enrollmentId/progress` is scoped to the current learner
and validates objective indexes against the course. Enrollment never changes
the account's global role. The Platform Admin overview counts persisted
enrollment records.

This is a minimal progress workflow, not a full learning-content engine.
Lessons/materials, assessments, attendance, certificates, and class membership
remain unimplemented. Future progress evidence and certificates must continue
to refer to stable user and course/enrollment IDs; authorization must check
the current account state together with resource ownership and institution
membership where applicable, never infer access from a role alone.

### `one_time_tokens` — Identity module

Used for email verification and password reset:

- `userId`, `purpose`, cryptographically random token hash, `expiresAt`, `consumedAt`, `createdAt`.
- Generate high-entropy tokens; persist only a SHA-256 hash. Never persist or log the delivered token.
- Consume with an atomic conditional update (unused and unexpired). Do not permit a second use.

Indexes:

- Unique `{ tokenHash: 1 }`.
- TTL `{ expiresAt: 1 }` for cleanup; expiration is still enforced by application code.
- `{ userId: 1, purpose: 1, consumedAt: 1 }` for revoking/invalidating outstanding challenges.

### `auth_sessions` and `refresh_tokens` — Identity module

These are the later session-backed architecture, not Phase 4.3 deliverables. Phase 4.3 is access-token-only and does not create session records or a `sid` claim.

`auth_sessions` represents one logged-in device/browser session:

- `_id` is the opaque session ID (`sid`).
- `userId`, client type (`web` or future `android`), state (`active` or `revoked`), creation/last-use times, idle and absolute expiry, revocation time/reason, and minimal device metadata.
- A future MFA integration may record non-secret authentication-assurance metadata such as whether MFA was completed and when. Do not store MFA secrets in the session document.
- Do not store raw IP addresses or user-agent strings without a documented privacy purpose and retention policy.

`refresh_tokens` records each generation in a session family:

- `sessionId`, high-entropy `tokenHash`, generation, state (`active`, `rotated`, `revoked`), issue/expiry/use timestamps, and successor reference.
- A unique hash identifies a presented token, including an already-used token needed for reuse detection.
- Enforce at most one active refresh token per session with an appropriate partial unique index.

Indexes:

- Unique `{ tokenHash: 1 }`.
- Partial unique `{ sessionId: 1 }` where token state is active.
- `{ userId: 1, state: 1, lastUsedAt: -1 }` on sessions for active-session management.
- `{ sessionId: 1, state: 1 }` on refresh-token generations.
- TTL indexes for expired token/session cleanup only; services still enforce idle and absolute expiry.

When this later phase is approved, refresh rotation must atomically consume the prior generation and create the next. Reuse of a rotated token revokes its entire session family, records a security audit event, and requires a fresh login. Use a MongoDB transaction for rotation and role-change workflows; production MongoDB must support transactions (replica set or compatible managed deployment).

**Deployment verification gate:** before implementation, inspect the actual MongoDB service, deployment topology, version, and transaction configuration used by development, CI, and production. Confirm that the required multi-document transactions are supported and test them against that deployment. If the target does not support them, change the deployment or approve a separately reviewed concurrency-safe design; do not claim atomic multi-document behavior or silently ship partial updates.

### `audit_events` — Audit module

Append-only events include actor ID, subject user/institution ID, action, timestamp, request ID, reason/application ID, and minimal before/after role or state values.

Indexes:

- `{ subjectUserId: 1, createdAt: -1 }`.
- `{ actorUserId: 1, createdAt: -1 }`.
- `{ action: 1, createdAt: -1 }`.

Never include passwords, authorization headers, cookies, access/refresh tokens, one-time tokens, or full application evidence in audit events. Restrict audit reads and define retention rules before launch.

## 4. Authentication and authorization architecture

Phase 4.3 request path:

```text
Express router
  -> request validation / shared Redis rate limit
  -> authentication middleware (verify access JWT)
  -> current account, status, role, and authVersion from MongoDB
  -> authorization policy (role + verification + scoped resource rule)
  -> thin controller
  -> application service
  -> module-owned repository
  -> MongoDB
```

Controllers parse already validated input, call one service, and map results into shared response contracts. Services own invariants and transaction boundaries. Repositories own module persistence. A module must not write another module's collection directly; cross-module workflows call application services inside the monolith.

Login is a separate public flow: validate and normalize the email, apply shared rate limits, look up the account through the identity repository, and verify the submitted password using Argon2id. Unknown email and incorrect password produce the same generic invalid-credentials response. Both `pending_verification` and `active` accounts may authenticate and use role-authorized features without email verification. `suspended`, `disabled`, and `closed` accounts may not. Apply a dummy Argon2id verification for unknown accounts and bound concurrent Argon2id work to reduce timing and resource-exhaustion risks.

### Phase 4.3 access JWT

Use `jose`, pin `HS256`, and issue a short-lived access token (600 seconds by default, never more than ten minutes). Include `kid` in the protected header. Required claims:

- `iss`: configured issuer.
- `aud`: configured API audience.
- `sub`: stable account ID.
- `role`: one of the four shared global account roles. This is informational only; authorization must use the current database role.
- `iat`: issue time.
- `exp`: expiration, no more than ten minutes after issuance.
- `av`: account `authVersion` captured at issuance.

Do not include `email`, password, password hash, verification status, permissions, or other unnecessary PII. Do not include `sid` in Phase 4.3. Validate role against the shared role constants and require `av` to be a non-negative safe integer. Validate signature, pinned algorithm, `kid`, issuer, audience, subject, issued-at, expiration, and maximum token lifetime. Reject a missing or malformed `av`; load the account from MongoDB and require exact equality with its current `authVersion`. Missing accounts or `authVersion` values reject the token. Never treat a JWT role or verification claim as authoritative.

The HS256 signing secret must be supplied through `JWT_SIGNING_SECRET` as canonical base64url encoding of at least 32 cryptographically random bytes. Generate it with a cryptographic random-number generator; never hardcode, commit, or log it. Production must supply the value through managed secret storage. Validate secret strength, key ID, issuer, audience, algorithm, and a lifetime no longer than 600 seconds at startup. Key rotation must retain only explicitly approved verification keys for a bounded overlap.

`authVersion` is the temporary account-wide access-token revocation mechanism, not per-device session management. Increment it atomically with the associated account change for password changes/resets, global role changes, the `pending_verification` to `active` transition, transitions into or out of `suspended`, transitions into or out of `disabled`, and applicable transitions involving `closed` status. The increment must be atomic with the account update. A mismatch immediately invalidates all access tokens for that account.

### Role and resource authorization

- Authentication establishes a valid token and current account. Authorization is a separate decision.
- Email verification does not gate authentication or role-authorized features. Keep account status, role, institution membership, resource ownership, and Platform Admin MFA checks.
- Deny authentication for `suspended`, `disabled`, and `closed` accounts.
- Then check the single current global role required for the operation.
- For institution operations, require the correct institution membership, approved institution state, and scoped permission.
- For user-owned records, compare authenticated user ID with the resource owner or an explicit delegated membership.
- For platform moderation, require `platform_admin`; application approval must reject self-review.
- Standardize authorization and authentication errors:
  - `401 UNAUTHORIZED` for missing, invalid, malformed, expired, or stale authentication credentials.
  - `403 FORBIDDEN` for authenticated requests denied by insufficient global role, permissions, membership, ownership, or resource authorization.
  - `429 RATE_LIMITED` for exceeded login limits; this code is planned for Phase 4.3.7 and is not currently defined in the shared error-code contract.
  - `503 SERVICE_UNAVAILABLE` for required authentication infrastructure outages. Redis unavailability produces this error only for operations that require Redis-backed authentication rate limiting.
- Do not depend on frontend route hiding.

No long-lived permission cache is proposed initially. If later performance evidence requires caching, revocation invalidation and maximum stale authorization time need an explicit decision.

### Shared rate limiting and logging prerequisites

Phase 4.3.7 is planned to use managed shared Redis for operations requiring distributed authentication rate limiting across API instances; this phase is not implemented. Never use process-local memory as the authoritative counter for those operations. Initial configurable thresholds are 30 login requests per source IP per five minutes and 10 failed attempts per normalized identity per 15 minutes. Apply progressive cooldown rather than permanent account lockout, and cap global Argon2id concurrency. Store only HMAC-derived identity identifiers, not raw email addresses or passwords. Rate-limit operations must be atomic. Redis requires TLS, authentication, private network connectivity, and availability monitoring. Return HTTP `503 SERVICE_UNAVAILABLE` if Redis is unavailable for an operation that requires it. Ordinary authenticated API requests do not require Redis unless the operation itself uses Redis-backed authentication rate limiting. These thresholds are starting points and must be measured and tuned.

Pino request serialization is restricted to safe metadata, `Authorization`, `Cookie`, and `Set-Cookie` are redacted, login bodies are not logged, and unexpected errors are sanitized. Maintain these protections: no password, password hash, bearer/access token, signing key, MongoDB connection string, or authentication secret may enter logs.

### Platform Admin MFA

Platform Admin login uses a five-minute, purpose-limited challenge after password
verification. New administrators must enroll TOTP and verify a code before the
API issues a full access token. TOTP secrets are AES-256-GCM encrypted in the
existing account record using `PLATFORM_ADMIN_MFA_ENCRYPTION_KEY`; recovery
codes are stored only as keyed hashes and displayed once. The configured
encryption key must be canonical base64url encoding of 32 cryptographically
random bytes and must be retained in an approved secret store with a protected
backup. Losing it requires restoring the backup; replacing it without
re-enrollment makes the stored factors unusable.

Only the stored `platformAdminMfaEnabled` state authorizes an Admin account in
authentication middleware. MFA setup increments `authVersion`, invalidating
previous access tokens. Six-digit TOTP values are replay-protected by their
accepted time-step counter; five failed codes lock the account for 15 minutes.
Ten single-use recovery codes are generated at enrollment and are never
retrievable later. Enrollment and recovery-code use are audited. If all factors
are lost, use the separately documented, approved second-Admin recovery process;
there is no self-service or direct-database reset path.

## 5. Access-token and refresh-session lifecycle

### Phase 4.3 login and access-token issuance

1. Normalize email using the existing shared email-normalization utility before lookup. Phase 4.3.7 will apply IP and HMAC-derived identity limits in shared Redis.
2. Look up the account through the identity repository. Run a bounded Argon2id verification; use a dummy hash for unknown accounts. Enforce global Argon2id concurrency limits.
3. Use one generic invalid-credentials response for unknown email, incorrect password, and accounts in `suspended`, `disabled`, or `closed` states. Do not disclose account status. Pending-verification accounts are not an authentication failure.
4. For valid credentials on `pending_verification` or `active` accounts, issue an HS256 access JWT with the configured issuer and audience, `iss`, `aud`, `sub`, `role`, `av`, `iat`, and `exp` claims, and a protected header containing `alg: "HS256"`, `typ: "JWT"`, and the configured `kid`. The configured lifetime is at most 600 seconds. Create no session or refresh-token record.
5. Return the access token and expiry in the shared success envelope with a safe account summary. Never return `passwordHash`, credentials, or key material.

The login contract is `POST /api/v1/auth/login` with `{ email, password }`, returning HTTP `200` in the shared success envelope with `accessToken`, `tokenType: "Bearer"`, `expiresInSeconds: 600`, and a safe account summary (`id`, `email`, `fullName`, `role`, and `status`). The response must never include `passwordHash` or other credential material. The `GET /api/v1/auth/me` endpoint requires a bearer token, reloads the account and current role/status from MongoDB, and returns the same safe account view. Invalid credentials or blocked account states use the same `401 UNAUTHORIZED`. `RATE_LIMITED`/HTTP `429` is planned for Phase 4.3.7 and is not currently in the shared error-code contract; Redis unavailability returns `503 SERVICE_UNAVAILABLE` only for operations requiring that service.

Phase 4.3 is access-token-only: there is no refresh endpoint, refresh cookie, `sid`, per-device session, or server-side per-token logout. In production, the access token remains in memory. During local Vite development outside demo mode, the web app stores the short-lived token in tab-scoped `sessionStorage` and revalidates it through `/auth/me` after reload, independently of the email-verification bypass. This token is JavaScript-readable, is removed on logout, is not persisted this way in production, and does not extend the token's ten-minute lifetime. An issued token can remain usable until expiry unless an account-wide `authVersion` change invalidates it.

### Later phase: refresh rotation and session-bound tokens

Refresh sessions are deliberately deferred. A later approved phase will add:

1. One server-side session per web/mobile device and high-entropy refresh-token generations stored only as hashes.
2. Transactional refresh rotation, reuse detection, session-family revocation, idle/absolute expiry, and per-device/logout-all controls.
3. Secure HTTP-only web cookies, CSRF protections for cookie-backed operations, and Android Keystore-backed refresh-token storage.
4. Access tokens bound to a real session ID (`sid`), checked against current session state. Do not introduce a fake `sid` during Phase 4.3.

The transition must have an explicit cutover: deploy session support and its storage first, then require a valid session claim for newly accepted tokens. Revoke remaining access-only tokens by incrementing account `authVersion` in a controlled cutover or allow only their bounded ten-minute lifetime to expire before enforcing `sid`; do not accept sessionless tokens indefinitely. Require fresh login as the migration path unless a later ADR approves a safe session bootstrap. The later phase must define its rollout, rollback, and compatibility gates before implementation.

## 6. Web and future Android flows

### Web during Phase 4.3

- In production, keep the access JWT in memory only. During local Vite development outside demo mode, store the access token in tab-scoped `sessionStorage` so a browser reload can revalidate it through `/auth/me`. This local exception is JavaScript-readable and must not be enabled in production.
- Send the access JWT as `Authorization: Bearer ...`; never store it in local storage, URLs, analytics, browser logs, or error reporting.
- Do not add a refresh cookie, cookie-backed authentication, or CSRF flow in this phase because there is no refresh session.
- Logout clears both in-memory state and the local-development `sessionStorage` token; server invalidation occurs at token expiry or through `authVersion` changes.
- Keep exact CORS origin allowlists. Do not enable credentialed CORS without a later approved cookie design.

### Web in the later refresh-session phase

The later session phase will use a host-only `__Host-` refresh cookie with `Secure`, `HttpOnly`, `Path=/`, and a reviewed `SameSite` policy. Cookie-backed operations require exact Origin validation and CSRF protection. Cross-site deployment and `SameSite=None; Secure` are explicit operational decisions, not silent fallbacks.

### Future Android

Android uses the same REST identity and authorization policies. During access-token-only support it can use the same bearer-token contract. When refresh sessions are implemented, use an explicit native transport contract:

- Access token in `Authorization: Bearer`.
- Refresh token returned only to the native client and stored in Android Keystore-backed secure storage.
- Refresh rotation and reuse detection identical to the web session rules.
- Device logout revokes the server session; logout-all revokes all devices.
- Do not use browser cookies or weaken server-side authorization for mobile.

Mobile token-response endpoints are design reservations, not part of the initial web implementation.

## 7. Proposed API endpoint contracts

All routes are under `/api/v1`. Use the shared `ApiSuccessResponse<T>` / `ApiErrorResponse` envelope, request ID metadata, bounded input validation, and machine-readable codes. Never echo secrets in error messages. This table distinguishes Phase 4.3 contracts from later-phase identity contracts; it does not assert that every listed route is implemented.

| Endpoint | Access | Request / response intent |
| --- | --- | --- |
| `POST /auth/register` | Public | `{ email, password, fullName }`; role is not a request field. Return `202` with a generic accepted response. |
| `POST /auth/email-verification/confirm` | Later phase; public, one-time | `{ token }`; consume once and activate the same learner account. Do not auto-login. |
| `POST /auth/email-verification/resend` | Later phase; public | `{ email }`; generic `202` whether or not an eligible account exists. |
| `POST /auth/login` | Public | `{ email, password }`; HTTP `200` with `accessToken`, `tokenType: "Bearer"`, `expiresInSeconds: 600`, and safe `{ id, email, fullName, role, status }`. No refresh cookie. Generic `401` on any authentication failure. |
| `GET /auth/me` | Bearer access token; `pending_verification` and `active` | HTTP `200` with the safe current `{ id, email, fullName, role, status }` account view loaded from MongoDB. This is a basic account endpoint, not a verification-restricted feature. |
| `POST /auth/refresh` | Later session phase | Rotate refresh token using the session-bound design; not implemented in Phase 4.3. |
| `POST /auth/logout` | Later session phase | Revoke current session and clear refresh cookie; not implemented in Phase 4.3. |
| `GET /auth/sessions` | Later session phase | List the caller's active sessions; never return token hashes or tokens. |
| `DELETE /auth/sessions/{sessionId}` | Later session phase | Revoke only a session belonging to the caller. |
| `POST /auth/logout-all` | Later session phase | Revoke all sessions for the caller and clear current cookie. |
| `POST /auth/password/forgot` | Later phase; public | `{ email }`; always generic `202`, regardless of account existence. |
| `POST /auth/password/reset` | Later phase; public, one-time | `{ token, newPassword }`; consume once, update Argon2id hash, increment `authVersion`, revoke sessions when available, and require fresh login. |
| `POST /applications/instructor` | Later phase; verified active account | Application fields/evidence references; no direct role change. |
| `POST /applications/institution` | Later phase; verified active account | Organization details/evidence references; creates an organization application, not an account. |
| `GET /applications/mine` | Later phase; authenticated | Applicant's own application states and safe feedback. |
| `GET /admin/applications` | Later phase; `platform_admin` | Paginated pending application review queue. |
| `POST /admin/applications/{id}/decision` | Later phase; `platform_admin` | `{ decision: "approve" or "reject", reason }`; self-review forbidden. Approval invokes the atomic role-transition workflow. |

Reserve future `POST /auth/mobile/login` and `/auth/mobile/refresh` JSON-token transport for Android. They call the same application services and do not accept client-supplied roles. Refresh/session routes and password recovery are outside Phase 4.3.

Registration and forgot-password responses must not reveal account existence. A registration schema should be strict so a payload such as `{ ..., "role": "platform_admin" }` is rejected; the service independently assigns `learner`. The current shared `ApiErrorCode` defines `UNAUTHORIZED`, `FORBIDDEN`, `EMAIL_VERIFICATION_REQUIRED`, and `SERVICE_UNAVAILABLE` (along with validation and general response errors); it does not define `RATE_LIMITED`. Add `RATE_LIMITED` with the later Phase 4.3.7 implementation and map it to HTTP `429`. Return `503` if Redis is unavailable for an operation that requires the Redis rate-limit service. Invalid credentials and blocked account states use the same generic login failure.

## 8. Email verification and password recovery

### Email verification

- Generate a cryptographically random, single-use token with a proposed 24-hour expiry.
- Persist only its hash and purpose. Enforce expiry and atomic one-time consumption in the service; TTL is cleanup only.
- Send a link through the Notification module. Avoid putting tokens in referrer-bearing URLs; prefer a fragment handled by the web client and immediately POSTed, with `Referrer-Policy: no-referrer` and no analytics on the confirmation page.
- Resend is rate-limited and non-enumerating. Revoke older outstanding verification challenges when issuing a replacement.
- Pending accounts may already have logged in with restricted access. On successful verification, transition to `active` and increment `authVersion` atomically so pre-verification access tokens are invalidated; the user must authenticate again.

### Password recovery

- `forgot` returns the same status and message whether the email exists, is unverified, or is ineligible.
- For an eligible account, create a random single-use reset token with a proposed 30-minute expiry and store only its hash.
- Do not change the password until the token is validated and atomically consumed. Enforce the password policy and Argon2id hashing used at registration.
- Revoke all sessions and outstanding reset tokens after a successful reset; notify the user. Do not automatically create a session.
- Apply per-IP and per-account rate limits; do not log reset links, tokens, password values, or request bodies.

Identity workflows call a dedicated email-delivery service abstraction (for example, an `EmailDelivery` interface); provider-specific SDKs and credentials belong behind its adapter. Email-provider failures need retryable delivery or a safe resend path. A transactional outbox is recommended if persisting the challenge and scheduling delivery must be reliable across process restarts.

## 9. Security threats and mitigations

| Threat | Required mitigation |
| --- | --- |
| Privilege escalation at registration | Strict DTO with no role field; service forces `learner`; test forged role values; no public admin creation. |
| Brute-force/password spraying | Shared managed Redis limits starting at 30 requests per IP per five minutes and 10 failed attempts per HMAC-derived normalized identity per 15 minutes; progressive cooldown, bounded/global-limited Argon2id work, generic errors, and monitoring. Tune thresholds using test and production evidence; do not permanently lock accounts. |
| Credential database leak | Argon2id with reviewed, benchmarked parameters and unique salt; no plaintext or reversible password encryption. |
| Email/account enumeration | Generic login, registration, resend, and forgot-password responses; comparable timing and rate limiting. |
| JWT forgery or algorithm confusion | Pin HS256; validate signature, `kid`, `iss`, `aud`, `sub`, role, `iat`, `exp`, and maximum token lifetime; secure managed secret storage and bounded key rotation. |
| Stale access token after password/role/status change | Load current account and compare required JWT `av` to `authVersion` on every protected request; atomically increment on approved security-relevant changes. This revokes all account tokens, not one device. |
| Unverified account accesses an unauthorized resource | Enforce server-side account status, role, institution membership, resource ownership, and permission checks independently of email verification. |
| Redis outage or split limits across API instances | Shared managed Redis, TLS/auth/private networking, atomic operations, availability monitoring, and fail closed with HTTP `503`; no process-local fallback. |
| Unsafe request/error logging | Restrict Pino serializers to safe metadata; redact `Authorization`, `Cookie`, and `Set-Cookie`; do not log login bodies; sanitize unexpected errors and audit events. |
| Stolen/replayed refresh token (later phase) | Hash-only storage, rotation, reuse detection, session-family revocation, alert/audit, TLS. |
| CSRF via refresh cookie (later phase) | Secure HttpOnly host-only cookie, suitable SameSite, exact Origin validation, CSRF token/header on cookie-backed actions. |
| XSS token theft | Keep Phase 4.3 access JWT in memory only; use CSP/output encoding, avoid unsafe HTML, and never put tokens in URLs or browser storage. |
| CORS credential abuse | Exact configured origin allowlist; never wildcard with credentials. |
| Institution/course IDOR | Enforce account role plus approved institution membership and resource ownership in service policies for every operation. |
| Fake/abused approvals | Platform-admin-only decisions, reviewer != applicant, validate evidence, immutable audit, optional dual control for sensitive grants. |
| Secret leakage in telemetry | Redact `Authorization`, `Cookie`, `Set-Cookie`, passwords, tokens, and request bodies; restrict logs; audit metadata only. |
| Reset/verification token theft | High entropy, short expiry, single-use atomic consume, hashed persistence, HTTPS, no referrer/analytics leakage. |
| Refresh race/replay (later phase) | Mongo transaction and conditional state transition; concurrency tests; one active token per session invariant. |
| Database compromise / token collection growth | Least-privilege DB credentials, encryption in transit/at rest, TTL cleanup, explicit expiry checks, retention policy. |

Platform Admin MFA is enforced at authentication and authorization boundaries. Other future step-up policies and MFA requirements for non-administrator roles remain separate design work.

## 10. Module boundaries and proposed folders

Keep all modules in `apps/api`; these are folders, not independently deployed services:

```text
apps/api/src/
  modules/
    identity/
      routes/
      controllers/
      services/
      repositories/
      models/
      validators/
      policies/
      tokens/
      rate-limiting/
      mfa/                 # future extension point; implementation deferred
    onboarding/
      instructor-applications/
      institution-applications/
      services/
      repositories/
      models/
    institutions/
      services/
      repositories/
      models/
      policies/
    authorization/
      middleware/
      policies/
    audit/
      services/
      repositories/
      models/
    notifications/
      email-delivery/
        service/
        providers/
  middleware/
  routes/
  app.ts
  server.ts
```

- **Identity** owns account credentials/state, email verification, password recovery, access-token issuance/verification, and role-transition commands. Refresh sessions are a later-phase responsibility.
- **Onboarding/moderation** owns application submission, review decisions, and orchestration of approval. It calls identity/institution application services rather than writing their collections.
- **Institutions** owns organization and membership records and scoped permissions.
- **Authorization** owns reusable account/session/role/resource policy checks, not route-specific inline role logic.
- **Authentication rate limiting** uses a shared managed Redis adapter and atomic operations; it is infrastructure for API instances, not authoritative identity state.
- **Audit** owns append-only sensitive-action history.
- **Notifications** exposes a dedicated `EmailDelivery` service abstraction and owns provider adapters and retry behavior; identity workflows depend on the abstraction, never directly on a vendor SDK. It never receives passwords or refresh tokens.

Routes delegate to thin controllers; controllers call application services. Module repositories are the only layer that directly accesses their Mongoose models. Share protocol types and stable validation contracts through `@skillbridge/shared` where useful, but the API must validate all input independently and must not trust a client-side schema.

## 11. Testing strategy and critical edge cases

Phase 4.3 tests use the existing Vitest/Supertest approach, strict TypeScript settings, and isolated MongoDB/Redis test services. Do not require production credentials in tests.

### Unit tests

- Shared email normalization, strict login DTO, registration DTO role rejection, and forced learner assignment.
- Argon2id hash/verify behavior, password policy, dummy verification for unknown identities, bounded work, and generic failures.
- JWT signing/verification: required claims and `kid`, HS256 pinning, issuer/audience, expiry, issued-at, subject, role and `av` validation, maximum lifetime, missing/mismatched `av`, invalid signature, and key rotation.
- Account status policy: pending and active allowed; suspended, disabled, and closed denied without a distinguishable login response.
- `authVersion` increments on password changes/resets, global role changes, `pending_verification` to `active` activation, transitions into or out of `suspended`, transitions into or out of `disabled`, and applicable transitions involving `closed` status; each increment is atomic with the associated account change.
- Authorization matrix for the four current global roles, account status restrictions, and institution-scoped permissions.
- HMAC identity-key derivation, atomic Redis limit behavior, progressive cooldown, global Argon2id concurrency limits, and fail-closed Redis errors.
- Pino request/error serialization proves sensitive headers, bodies, errors, and secrets are not logged.

### Database and infrastructure integration tests

- Duplicate normalized email races resolve through the unique account index.
- Access-token middleware loads the account from MongoDB and rejects missing accounts, missing `authVersion`, or stale `av`.
- Status and role changes invalidate prior access tokens; both active and legacy pending accounts remain subject to normal role and resource authorization.
- `authVersion` migration dry-run is read-only; backfill is idempotent and verifies all existing accounts have a non-negative integer.
- Redis-backed limits are shared between separate API instances and fail closed on unavailable Redis.
- Institution membership and organization state prevent cross-institution access.
- Transaction-dependent future session, refresh-rotation, and role-transition tests are deferred until the session phase and must run against transaction-capable MongoDB.

### HTTP, frontend, and security tests

- Correct credentials issue a ten-minute access token for active and pending accounts; wrong password, unknown email, suspended, disabled, and closed accounts have the same generic externally visible failure.
- Missing, expired, malformed, wrong-signature, wrong-audience, wrong-issuer, wrong-algorithm, unknown-`kid`, excessive-lifetime, and missing/mismatched-`av` tokens are rejected with consistent shared error envelopes.
- `GET /auth/me` returns current MongoDB account role/status and no password hash or other credential field. It is accessible to both pending and active accounts.
- Email verification does not gate features; tests cover role and resource policies for accounts regardless of verification timestamp.
- Role authorization uses the server-loaded account role, never a frontend/JWT-supplied role.
- Login limits return `429`; Redis outage returns `503`; no local fallback bypasses the shared limiter.
- Logs contain no login request body, password, password hash, bearer token, signing key, cookie, or MongoDB connection string.
- Production frontend keeps access tokens in memory only. Local Vite development outside demo mode uses `sessionStorage` for page-reload continuity and verifies restored tokens with `/auth/me`; logout and unauthorized responses clear the stored token.

Refresh rotation, CSRF/cookie behavior, per-device session controls, logout-all, and Android secure storage are later-phase test scope, not Phase 4.3 acceptance criteria.

## 12. Incremental implementation plan

The approved Phase 4.3 implementation is split into nine independently verifiable milestones in the [Phase 4.3 implementation plan](./phase-4.3-login-access-tokens-plan.md): documentation/security foundation; shared contracts and account preparation; repository/login service; JWT configuration/issuance; authentication middleware and `/auth/me`; role and verification policies; shared Redis rate limiting; web integration and local-only session restoration; and security/integration/regression verification.

Do not combine refresh-session implementation with Phase 4.3. Email verification delivery, password recovery, instructor/institution applications, MFA, and Android secure refresh-token storage remain separate later work. Before any migration or production rollout, use the dry-run, backup, idempotent `authVersion` backfill, verification, and rollback gates in the implementation plan. Do not execute that migration as part of this documentation work.

## 13. Documentation alignment and unresolved decisions

The approved four-role model governs this design: no global account role exists beyond `learner`, `instructor`, `institution_admin`, and `platform_admin`. The system architecture, identity design, [ADR 0004](../decisions/0004-staged-access-token-authentication.md), and the [Phase 4.3 implementation plan](./phase-4.3-login-access-tokens-plan.md) describe the same staged access-token architecture. ADR 0002 remains unchanged as the historical decision for the eventual session-backed target; ADR 0004 documents the approved staging and transition.

### Existing decisions that are compatible

- [ADR 0001](../decisions/0001-modular-monolith-and-rest.md) supports these modules inside one REST API; no microservices are proposed.
- [ADR 0002](../decisions/0002-jwt-and-repository-boundaries.md) remains the long-term direction for short-lived JWTs and revocable refresh sessions, backend resolution of mutable authorization, and repository boundaries. Phase 4.3 intentionally stages refresh sessions later and adds account-wide `authVersion` revocation.
- The architecture's email verification, reset, secure web cookies, institution-scoped authorization, and audit requirements are consistent with this design.

### Unresolved operational choices

1. Select the managed Redis provider/tier, availability target, TLS/authentication configuration, private networking, monitoring, and operational owner.
2. Select production signing-key storage and rotation ownership (managed key service/secret store); configure local and CI key injection without committing secrets.
3. Tune the starting IP and HMAC-identity thresholds and progressive cooldown from load/security testing; decide the global Argon2id concurrency limit.
4. No email-verification allowlist is needed; continue enforcing account status, role, membership, and resource authorization.
5. Select migration tooling and the operational approval/backup/restore gates for `authVersion`; the migration is not authorized by this architecture document.
6. Design the later refresh-session cookie topology, CSRF details, session lifetimes, per-device behavior, Android secure storage, and access-only-token cutover before that phase begins.
7. Email provider, verification/reset expiration, password policy, retention rules, and application-review evidence/SLA remain decisions for their respective later phases. Google OIDC remains deferred pending account-linking policy.

The institution-application workflow must define how existing course assignments are handled when an approved role transition changes the account's current permissions. Preserve assignment and ownership history; recalculate active authorization under the new account role and memberships, and require authorized reassignment where needed.

The [shared contracts](../../packages/shared/src/contracts.ts) define `UNAUTHORIZED`, `FORBIDDEN`, `EMAIL_VERIFICATION_REQUIRED`, and `SERVICE_UNAVAILABLE`; `RATE_LIMITED` is not present and remains planned for Phase 4.3.7. The current [web API client](../../apps/web/src/services/apiClient.ts) sends bearer tokens supplied by the auth provider; local Vite development outside demo mode persists a short-lived access token in `sessionStorage` for reload continuity.
