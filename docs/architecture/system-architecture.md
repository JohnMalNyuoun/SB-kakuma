# SkillBridge 2.0 System Architecture

## 1. Scope and architectural goals

SkillBridge 2.0 is a new global Learning Management System for:

- free online learning;
- physical classroom learning;
- hybrid learning;
- independent instructors;
- approved institutions with multiple instructors;
- platform administrators and their review workflows.

The initial application is one deployable backend service with modular boundaries, paired with independent web and API deployments. It is not a set of microservices. This is the simplest production architecture that supports the required domains while preserving a path to service extraction only when measured evidence requires it.

The Android application planned for the future must consume the same versioned REST API and authorization rules as the web client.

## 2. Proposed repository structure

```text
SkillBridge-2.0/
  apps/
    web/
    api/
  packages/
    shared/
  docs/
    architecture/
    database/
    api/
    decisions/
  .github/
    workflows/
```

The proposed structure represents future implementation boundaries. It does not authorize implementation now.

- `apps/web`: React and Vite application, browser routing, API integration, and presentation logic.
- `apps/api`: Node.js and Express application, REST API, authentication, authorization, business modules, jobs, and integrations.
- `packages/shared`: validation schemas, constants, enums, and protocol-neutral types shared only where there is a real compatibility need.
- `docs/architecture`: architecture decisions and runtime design.
- `docs/database`: future MongoDB design and migration guidance.
- `docs/api`: future OpenAPI and API conventions.
- `docs/decisions`: architecture decision records.
- `.github/workflows`: separate web, API, security, and test pipelines.

## 3. High-level architecture

```text
React/Vite Web  ─────┐
                     ├── HTTPS/REST ──> Express API ──┬── MongoDB
Future Android App ──┘                              ├── Object storage
                                                    ├── Email provider
                                                    └── Background job processor
```

The Express API is organized as modules. HTTP concerns should remain thin: route matching, request parsing, validation, authentication, and response mapping. Each module owns a service/application layer and repository or persistence adapter for its domain. Services execute business rules and transaction boundaries.

## 4. Frontend responsibilities

The web application should own:

- routing and protected route behavior;
- role- and permission-aware navigation;
- forms and client-side validation for faster feedback;
- API state and pagination;
- course learner, instructor, institution, and administrator experiences;
- accessible classroom schedules and attendance views;
- optimistic or loading behavior without hiding server authorization;
- localization and locale-aware dates and times.

The frontend must treat backend authorization as authoritative. UI hiding is not authorization. A React application should not expose administrative capabilities or institution secrets merely because the UI has a route for them.

## 5. Backend responsibilities

The backend should own:

- authentication and session security;
- authorization and institution membership checks;
- course authoring and direct publication;
- publishing validation and course lifecycle rules;
- enrollment and class membership;
- lesson progress and completion;
- assessment creation and attempts;
- certificate eligibility and issuance;
- classroom schedules and attendance;
- audit events;
- media upload coordination and job orchestration;
- API contracts, validation, rate limits, logging, and error handling.

All authorization decisions should occur in reusable backend policy/service functions, not route-handler conditionals scattered across the application.

## 6. Business modules

The following modules are logical boundaries inside the monolithic API:

| Module | Main responsibility |
| --- | --- |
| Identity | users, credentials, exactly one global account role, account state, and authentication sessions |
| Membership | institution joining, invitations, membership state, and institution-scoped permissions |
| Institution | approved institution profiles and institutional settings |
| Course | course metadata, ownership, instructor assignments, application, publication, curriculum |
| Enrollment | course participation and course/class membership, separate from global account roles |
| Progress | lesson completion and learner course progress |
| Assessment | quizzes, assignments, submissions, attempts, and grading |
| Certificate | eligibility evidence and immutable certificate issuance |
| Classroom | locations, schedules, sessions, and attendance |
| Moderation | applications, publishing reviews, rejection, and audit history |
| Media | upload authorization, processing jobs, and resource references |
| Notification | transactional email and in-app notification dispatch |
| Administration | platform-level operations and moderation |

Modules communicate through explicit application services or domain events within the same process. Direct database writes across module boundaries should be avoided. If a cross-domain invariant is required, place the orchestration in a service or future application event handler. Module boundaries should remain extraction-ready without requiring a microservices deployment now.

## 7. Authentication

Phase 4.3 introduces email/password login and access-token-only authentication:

- Argon2id verifies passwords; login failures do not reveal whether an account exists or its restricted status.
- Access JWTs use `jose` and pinned HS256 with a lifetime of no more than 600 seconds. The protected header contains `alg: "HS256"`, `typ: "JWT"`, and the configured `kid`; required claims are `iss`, `aud`, `sub`, `role`, `av`, `iat`, and `exp`. The issuer and audience are configured. The `role` claim is informational, not authoritative; do not include email, password, verification state, or a placeholder `sid`.
- Authentication loads the current account from MongoDB and uses its role and status as authoritative. The token's `av` must exactly match the current account `authVersion`; stale tokens are rejected. Increment `authVersion` atomically with password changes/resets, global role changes, activation from `pending_verification` to `active`, transitions into or out of `suspended`, transitions into or out of `disabled`, and applicable transitions involving `closed` status. These increments revoke all access tokens for that account.
- Authentication middleware verifies tokens and current account state; authorization enforces account status, global roles, and institution-scoped permissions. Email verification does not gate platform access.
- Both `pending_verification` and `active` accounts may use their role-authorized features without email verification. `suspended`, `disabled`, and `closed` accounts cannot log in.
- Platform Admin login continues to require TOTP MFA; removing email-verification gates does not weaken this check.
- `suspended`, `disabled`, and `closed` accounts cannot log in. The five statuses and their distinct meanings are specified in [Identity and Authentication](./identity-and-authentication.md).
- Phase 4.3.7 will use shared managed Redis so all API instances enforce the same login limits; that phase is not implemented. Redis fail-closed behavior applies only to operations requiring Redis-backed authentication rate limiting; it does not make every authenticated API request Redis-dependent.
- Pino request serialization and error logging are configured safely for bearer-token authentication.

Platform Admin login requires TOTP after password verification. First login creates a five-minute enrollment challenge; only successful authenticator verification enables the persisted MFA flag and issues a full access token. TOTP secrets are AES-256-GCM encrypted with the configured `PLATFORM_ADMIN_MFA_ENCRYPTION_KEY`; recovery-code hashes are keyed and only plaintext recovery codes are shown once. MFA challenges are purpose-limited JWTs rejected by the normal access-token verifier. Every protected request also checks the persisted MFA-enabled flag. Enrollment and recovery-code use are audited; replayed time steps are rejected and five failures trigger a 15-minute lockout.

Refresh-token rotation, HTTP-only web cookies, CSRF protections for cookie-backed operations, per-device sessions, and Android secure token storage are deliberately staged for a later phase. That phase will migrate from access-only tokens to session-bound tokens; this staging does not change the final goal of revocable sessions. Platform administrator creation remains controlled, and email delivery remains behind a dedicated service abstraction.

For detailed contracts, status policies, key handling, migration guidance, and the staged implementation plan, see [Identity and Authentication](./identity-and-authentication.md), [ADR 0004](../decisions/0004-staged-access-token-authentication.md), and the [Phase 4.3 implementation plan](./phase-4.3-login-access-tokens-plan.md).

## 8. Platform administration

The Platform Admin application uses the existing React/Express/Mongoose
modular-monolith architecture. The frontend provides protected `/admin`
destinations for overview, applications, courses, users, institutions,
activity, and settings. Navigation is role-aware, but the backend remains the
authorization authority.

The API mounts the protected `/api/v1/admin` surface:

| Endpoint | Capability |
| --- | --- |
| `GET /dashboard` | Persisted account, application, institution, course, and enrollment counts; recent records, pending queues, activity, and readiness alerts |
| `GET /applications`, `GET /applications/:id` | Searchable/paginated applications and reviewer decision history |
| `POST /applications/:id/decision` | Approve or reject an application; rejection requires an explanation |
| `GET /courses`, `GET /courses/:id` | Searchable/paginated course records and review history |
| `POST /courses/:id/review` | Publish, reject, or archive courses under the existing lifecycle rules |
| `GET /users`, `GET /users/:id`, `PATCH /users/:id/status` | Safe account profiles and audited suspension/reactivation |
| `GET /institutions`, `GET /institutions/:id` | Institution profiles, memberships, and scoped permissions |
| `PATCH /institutions/:id/status` | Audited institution suspension/reactivation |
| `PATCH /institutions/:id/members/:membershipId/permissions` | Audited institution-scoped permission changes |
| `GET /activity` | Searchable, paginated administrative and provisioning events |
| `GET /settings`, `PATCH /settings` | Persisted course categories and learning levels |

The API reloads each authenticated account and requires its persisted
`platform_admin` role, active account status, and applicable email-verification
policy. Browser-supplied role data is not trusted. Sensitive writes use
transactions and append actor-attributed audit events in the same transaction.
Application and course review histories remain domain-specific records.
MongoDB readiness checks query server capabilities at runtime without
displaying connection credentials. Administrative writes and first-account
provisioning fail closed unless a replica set or mongos deployment has been
verified; transaction support must not be inferred from local configuration.
The local email-verification bypass additionally validates that the existing
`SkillBridge2` target uses a loopback MongoDB host and rejects remote, SRV, and
multi-host connection targets.

The enrollment total is counted from persisted enrollment records. Course
authoring and submission are available through the scoped instructor and
institution endpoints described below. Secure supporting-document storage is
not implemented. User management does not expose password hashes, tokens, or verification
secrets. A different active Platform Admin can suspend/reactivate an
administrator with an audited, authVersion-incrementing operation; the last
active administrator is protected by a serialized transaction guard.

## 8.1 Unified account experience and learning workflows

The shared login retrieves the authoritative account from `GET /api/v1/auth/me`
and routes by the persisted role: learner to `/dashboard`, instructor to
`/instructor`, institution administrator to `/institution`, and Platform
Admin to `/admin`. `POST /api/v1/auth/register` creates learners;
`POST /api/v1/auth/register/instructor` creates individual instructors with a
server-assigned role and no application-review step. Institution access still
uses the institution application and approval workflow.

Learners can browse published courses, enroll, complete curriculum lessons,
track persisted progress, attend physical classes, receive eligible course
certificates, view notifications, and manage their profile and settings.
Individual instructors author and manage their own courses and learners:

| Endpoint | Capability |
| --- | --- |
| `GET /api/v1/enrollments/me` | List the signed-in learner's persisted enrollments and progress |
| `POST /api/v1/enrollments` | Idempotently enroll the signed-in learner in a published course |
| `POST /api/v1/enrollments/:enrollmentId/lessons/:lessonId/complete` | Persist a completed lesson and derive progress from the course curriculum |
| `POST /api/v1/auth/register/instructor` | Create an individual instructor account with the server-assigned instructor role |
| `GET /api/v1/instructor/overview`, `/students`, `/attendance` | Return persisted instructor-owned course and learner metrics |
| `GET /api/v1/courses/mine`, `POST /api/v1/courses/mine` | List independent instructor-owned courses and create a published course |
| `PATCH /api/v1/courses/mine/:courseId` | Edit an owned course and curriculum |
| `POST /api/v1/courses/mine/:courseId/publish`, `/archive` | Publish or unpublish an independently owned course without platform review |
| `POST /api/v1/physical-classes` | Schedule a class for an owned published physical/hybrid course and create a one-time attendance code |
| `GET /api/v1/courses/mine/:courseId/announcements` | List owned course announcements |
| `GET /api/v1/institutions/me` | List the caller's active memberships in approved institutions and scoped permissions |
| `/api/v1/courses/institutions/:institutionId/courses` | List, create, edit, and directly publish institution-associated courses under membership permissions |
| `POST /api/v1/courses/institutions/:institutionId/courses/:courseId/publish` | Publish an existing institution course without review |

New instructor and institution courses are published immediately when created;
no course-review submission is required. Existing institution membership
permissions still authorize who can create or edit courses. Platform Admins can
archive published courses and inspect historical review records. Public
catalogue reads return published courses only. Lesson completion is persisted
per enrollment and is calculated against the actual curriculum. Physical-class
attendance uses server-validated one-time codes; camera-based QR scanning,
media hosting, and profile-picture upload are not configured.

For the first-account operator procedure, approval requirements, local-only
email-verification exception, and recovery limitations, see the
[first Platform Admin operations runbook](../first-platform-admin-runbook.md).

## 9. Authorization and membership

Every human account has exactly one global account role:

- `learner`
- `instructor`
- `institution_admin`
- `platform_admin`

An institution is an organization, not an account. The implemented membership record links an account to an institution and stores its status and explicit institution-scoped permissions; it has no separate relationship-type field. Institution authorization checks the exact account and institution IDs, requires an approved institution and an active membership, and requires the requested permission to be present in that membership. A global role alone does not grant institution-scoped permission. If relationship-specific authorization becomes necessary, its representation remains a future architectural consideration.

Course ownership, instructor assignments, and enrollment are also separate from global account roles:

- **Resource ownership** identifies the instructor account that owns a course (`ownerAccountId`). An optional `institutionId` associates the course with an institution but does not transfer ownership. Ownership is not itself a grant of every operational permission.
- **Course assignments** identify a user, course, assigning authority, and bounded responsibilities such as teaching or editing. An institution course may additionally require an active membership and an institution-scoped permission.
- **Course participation** is represented by enrollment and related progress, assessment, and certificate records linked to stable user and course identifiers. Enrollment does not add or change a global role. An active account may participate in a course as a learner where course policy permits, regardless of its one global role.

Role changes after account creation occur only through approved, authorized workflows. Individual instructor registration is the explicit exception: its dedicated endpoint assigns only the `instructor` role and does not permit caller-selected roles. Subsequent role changes update the existing account rather than creating a replacement, preserve relevant learning history and issued certificates, record the old and new role in the audit history, increment `authVersion` to invalidate Phase 4.3 access tokens, and require fresh authentication. Once refresh sessions are implemented, role changes also revoke existing sessions. Platform administrator creation uses controlled provisioning and is never available through public registration.

A platform administrator's institution impersonation, if supported, must be explicit, audited, time-bounded, and separately authorized.

See [ADR 0003: Single Global Role and Institution-Scoped Permissions](../decisions/0003-single-global-role-and-institution-scoped-permissions.md) for the recorded decision and [Identity and Authentication](./identity-and-authentication.md) for detailed flows and contracts.

Authorization checks should answer:

1. is the user authenticated and in a valid account state;
2. does the user hold the one current global account role required for the action;
3. if the action is institution-scoped, is the institution approved, is the membership active for that exact account and institution, and does it grant the permission;
4. if the action is course-scoped, does the user own the resource or have an active course assignment and required permission;
5. if the action exposes learner or assessment data, is the enrollment or other participation relationship allowed.

Use these HTTP/error-code semantics consistently:

- `401 UNAUTHORIZED` for missing or invalid authentication.
- `403 FORBIDDEN` for insufficient role, permission, membership, ownership, or resource authorization.
- `429 RATE_LIMITED` is the planned mapping for exceeded login limits in Phase 4.3.7; the code is not yet defined in the shared contract.
- `503 SERVICE_UNAVAILABLE` for required authentication infrastructure outages. Redis fail-closed handling applies only to operations that require Redis-backed authentication rate limiting.

Recommended permission examples:

- `course.create`
- `course.edit`
- `institution.manage_members`
- `institution.manage_settings`
- `assessment.grade`
- `attendance.record`
- `certificate.issue`

Course ownership, course assignments, and editorial permissions should be modeled separately from global roles and institution membership. An approved institution and an independent instructor should never receive the same implicit authority.

## 9. Course ownership and publishing

An independent instructor may own courses directly under their stable user identity. Ownership is a resource relationship, not a second role or a substitute for authorization.

The Milestone 2.2 course model requires `ownerAccountId` and permits an optional `institutionId`. An institution association does not give its instructors ownership of other courses. Institution administrators may manage members and grant institution-scoped permissions; any course operation must additionally verify the exact course/institution relationship and required permission. Institution-owned courses and course assignments remain future extensions.

Initial course metadata includes title, description, learning objectives, category, level, language, learning mode, and an optional managed thumbnail reference. The initial learning modes are `online`, `physical`, and `hybrid`; the initial statuses are `draft`, `submitted`, `under_review`, `published`, `rejected`, and `archived`. Category and level remain bounded strings pending approved taxonomies.

The current API implements persisted course authoring and instructor ownership.
New independent and institution-associated courses are published immediately.
Owners can publish older unpublished courses directly; institution membership
permissions still scope institution course access. Platform Admins can archive
published courses and inspect historical review records.

New course lifecycle:

```text
create -> published -> archived
```

Public catalog visibility requires `status = published`. Existing draft,
submitted, under-review, and rejected records can be published by their owners
without entering a review queue.

## 10. Core data relationships

The database should use identifiers and explicit entities rather than deeply embedding mutable business collections.

Conceptual relationships:

- User has exactly one global account role and may own independent courses.
- Institution has many memberships and approved courses; membership permissions are institution-scoped and do not become account roles.
- For the Milestone 2.2 foundation, Course belongs to one instructor account through `ownerAccountId`; optional `institutionId` records its institution association without changing ownership.
- Course assignment links a user to a course with explicit responsibilities and authorization scope; it is not an account role.
- Course has many sections and lessons.
- Lesson may reference zero or more learning resources.
- A course can have publication snapshots for auditable historical versions.
- Enrollment links one user to one course offering and has status and start/completion data; it records course participation rather than assigning a global role.
- A course offering, where used, links a course to a delivery mode, schedule, and capacity.
- Progress records a user's participation and completion at the lesson and course level.
- Assessment belongs to a course or offering.
- Attempt/submission belongs to an enrollment and assessment.
- Certificate links to an enrollment, stable user identity, and immutable eligibility evidence; role changes do not rewrite or remove issued certificates.
- Classroom schedule belongs to an offering and has many sessions.
- Attendance links a learner, session, and recording actor.
- Role-transition audit events link the same user identity to the prior and new role and the approving action.

Do not duplicate authoritative course, enrollment, and progress state between MongoDB collections. One enrollment record may aggregate progress for efficient reads, but lesson completion evidence must remain append-safe or independently verifiable. Assessment grades must be attached to attempt/submission records rather than overwritten in course progress.

Publication should use immutable or versioned course snapshots so that changing a published course does not rewrite historical enrollments or certificates.

## 11. Course, enrollment, assessment, and certificate flow

1. The owner creates a course with its sections and lessons; the course is published immediately.
2. The owner can edit the published course or archive it when it is no longer available.
3. An eligible active account enrolls in a published course or approved offering, subject to course policy. Enrollment is course participation, not a global role change.
4. Enrollment creates a unique user/offering relationship and initial progress state.
6. Lesson completion records derive progress; progress service evaluates course completion.
7. Assessments create attempts or submissions; grading derives assessment results.
8. Certificate rules evaluate completion and/or passing assessment evidence.
9. Issuance creates a unique immutable certificate record and verification identifier.
10. Regrading, course edits, or account role changes do not silently rewrite or remove already issued certificates.

Certificate policy must support at least:

- completion-based eligibility;
- assessment-based eligibility;
- combined completion and assessment eligibility;
- institution-defined certificate branding;
- unique verification and revocation state.

## 12. Online, physical, and hybrid learning

Delivery mode should be an attribute of a course offering, not a permanent assumption of the course:

- **Online:** no physical sessions; lessons and assessments can be completed asynchronously.
- **Physical:** classroom offering with location, capacity, sessions, and attendance.
- **Hybrid:** online curriculum plus scheduled physical or live sessions, using the same enrollment and progress model.

A classroom or offering can contain schedules, timezone data, capacity, seats, and session state. Store timezone separately from local wall-clock time. Sessions should use absolute UTC timestamps with a display timezone. Attendance is role-, session-, and offering-scoped.

Hybrid rules should not force attendance unless the certificate/eligibility policy says it is required. Each offering should declare whether and how attendance affects eligibility.

## 13. API design

The API should use:

- REST resources and conventional HTTP semantics;
- versioned routes such as `/api/v1`;
- shared response and pagination formats;
- machine-readable error codes;
- cursor or keyset pagination for large collections;
- idempotency keys for enrollment and certificate issuance operations;
- OpenAPI documentation;
- field allowlists and shared validation schemas;
- UTF-8 JSON and locale-neutral internal values.

List endpoints must return a bounded page size and avoid unbounded in-memory exports. Android and web clients should use the same endpoints and content types. Device-specific responses are not permitted.

## 14. Database strategy

MongoDB is appropriate for the initial modular monolith because it can evolve independently per domain and supports flexible catalog content. Mongoose should be used through module-owned repositories rather than models shared across route handlers.

Important controls:

- define indexes from query plans, not just collection fields;
- constrain write payloads and array growth;
- avoid unbounded arrays of submissions, progress records, or audit entries;
- use transactions only for tightly coupled invariants;
- verify that the actual MongoDB deployment supports transactions before relying on them for multi-document identity, session, and approval invariants;
- store audit events append-only;
- use soft deletion or archival states for public and reviewed content;
- separate operational data from large media objects;
- use object storage for videos and downloads with short-lived signed URLs;
- plan TTL use only for genuinely disposable data;
- maintain soft schema compatibility between deployed API and database versions.

MongoDB migration tooling should be selected later. There is no need for application source code or database models during this architecture phase.

## 15. Security

Required controls include:

- CSRF protection for the later web cookie/refresh-session phase; Phase 4.3 uses bearer tokens and does not introduce cookie authentication;
- strict CORS allowlists;
- helmet-style HTTP headers;
- input validation and output encoding;
- parameterized queries and Mongoose schema constraints;
- file-type, size, malware, and quota controls for uploads;
- short-lived media URLs;
- encryption for secrets and transport;
- secret management through environment or secret-store configuration;
- Pino request serialization restricted to safe metadata, with `Authorization`, `Cookie`, and `Set-Cookie` redacted and no login request bodies logged;
- sanitized unexpected-error logging that cannot emit credentials, tokens, signing keys, or connection strings;
- shared Redis-backed authentication rate limiting with HMAC-derived identity keys, atomic operations, and a fail-closed outage policy;
- audit logs for approval, membership, grading, certificate, and attendance changes;
- no secrets, credentials, or private keys in source control;
- role and permission regression tests;
- dependency vulnerability and image scanning;
- structured security logs without passwords or sensitive document content;
- progressive login throttling without permanent account lockout;
- tenant/institution data isolation checks at every scoped service boundary.
- controlled provisioning for platform administrator accounts; public registration cannot grant this role.

Uploads and media processing should not execute application code or expose storage credentials to clients.

## 16. Scalability and reliability

Start with one horizontally scalable API process. Add a separate background worker only when asynchronous workload is clear.

Required authentication infrastructure:

- managed Redis-compatible storage for shared rate limiting across API instances; it is not an authoritative account or authorization store;
- TLS, authentication/ACLs, private network connectivity, availability monitoring, and an explicit fail-closed policy for Redis outages.

Potential future components:

- Redis-compatible cache for bounded, non-authoritative application data beyond rate limiting;
- managed queue or durable job processor;
- object storage and CDN;
- read/write monitoring and query-performance tracking;
- distributed tracing;
- metrics for API latency, queue delay, enrollment, publishing, and certificate issuance;
- health checks for liveness and dependency readiness.

Do not cache authorization decisions so broadly that revoked or expired membership remains effective. Cache catalog data with explicit invalidation or publication-version keys.

Reliability requirements should include idempotent jobs, retry policies with dead-letter handling, and reconciliation jobs for video processing and certificate issuance.

## 17. Testing strategy

Testing spans all deployables:

- shared package: schema and constant unit tests;
- backend: unit tests for policies and services;
- backend: integration tests for MongoDB and HTTP behavior;
- backend: authorization matrix tests for the four global account roles, institution memberships, and scoped permissions;
- backend: tests that course participation and assignment do not add global roles and that role transitions preserve history and increment `authVersion` (with session revocation tested in the later session phase);
- backend: tests for pending-verification policy, account status gates, JWT claims/validation, and Redis rate-limit failure behavior;
- web: component and route tests;
- web: end-to-end workflows for learner, instructor, institution, and administrator roles;
- API: contract and OpenAPI validation tests;
- integration: database, object storage, email, and job interfaces with controlled test substitutes;
- security: authentication, CSRF, CORS, validation, upload, and access-control tests;
- performance: targeted catalog, search, enrollment, and progress load tests.

Tests should verify server-enforced authorization, institution isolation, publication state, attendance, certificate eligibility, and Android-compatible API behavior.

## 18. Deployment

Deploy frontend and backend independently:

- web build artifact served by a static host or CDN;
- API built and deployed separately;
- database and object storage managed services;
- managed Redis-compatible service for shared authentication rate limits, protected by TLS/authentication and private networking;
- managed production signing-key storage; provider and key-custody choices remain operational decisions;
- environment-specific configuration;
- migrations run as controlled, backward-compatible application deployments;
- rolling or blue/green API deployment;
- immutable web builds;
- health and readiness checks;
- backups and restore testing;
- observability before public launch.

CI should run targeted tests on pull requests and broader tests before deployment. Artifact provenance and release manifests should identify exact source and dependencies.

## 19. Android readiness

The Android application will benefit from:

- stable, versioned REST endpoints;
- JSON-only protocol without web-session assumptions;
- refresh-token revocation;
- server-controlled pagination and sorting;
- UTC timestamps and explicit timezone fields;
- downloadable or streaming media URLs;
- offline-friendly progress synchronization later, without trusting client-computed progress;
- API contract tests and documented error handling;
- push-notification integration only after notification identifiers are stable.

Online course progress, enrollment, certificates, and assessments must be authoritative server-side operations. A future mobile client must not receive special API behavior that bypasses web authorization.
