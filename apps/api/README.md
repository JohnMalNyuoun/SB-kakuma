# SkillBridge API

The API is an Express modular monolith. `src/app.ts` creates the application
without opening a network port; `src/server.ts` loads environment variables,
starts MongoDB connection attempts, listens for HTTP requests, and handles
graceful shutdown.

## Local configuration

Copy `.env.example` to `.env` and set `MONGODB_URI` to a local or managed
MongoDB database. The example uses a local MongoDB server and contains no
credentials.

`CORS_ORIGIN` is a comma-separated allowlist of complete browser origins, for
example `http://localhost:5173,https://learn.example.org`.

## Commands

From the repository root:

```powershell
npm run build --workspace=web
npm run dev --workspace=api
npm run typecheck --workspace=api
npm run lint --workspace=api
npm run test --workspace=api
npm run build --workspace=api
```

The API build compiles `@skillbridge/shared` and the web workspace first. When
the frontend bundle is present, the API serves it at `/` and supports
client-side routes such as `/login` and `/dashboard`.

For Render, set the service root directory to `apps/api`. Install from the
monorepo root so all workspace dependencies are available, then build and start
from the API directory:

- Build: `npm --prefix ../.. ci --include=dev && npm run build`
- Start: `npm start`

This deploys one service containing both the API and the built frontend.
Set `NODE_ENV=production` in the Render environment. Production also requires
`AUTHENTICATION_ENABLED=true`. `PLATFORM_ADMIN_MFA_ENCRYPTION_KEY` is only
needed for Platform Admin MFA; if it is omitted, Platform Admin login and MFA
verification remain unavailable while other authenticated roles can sign in.

The API listens on `PORT` (default `3000`). MongoDB connection failures are
logged and retried. Liveness remains available while the service starts, but
readiness returns `503` until MongoDB is connected and the declared account,
institution, and membership indexes have been created successfully.

API endpoints remain under `/api/v1`. The web development server can still be
used separately for hot reloading.

## Health checks

- `GET /api/v1/health/live`: confirms that the API process can respond.
- `GET /api/v1/health/ready`: confirms that the API and MongoDB are ready.
- `GET /api/v1/health`: same readiness check for a general health probe.

Health responses use the shared response contracts and include an `X-Request-Id`
header.

## Learning and workspace APIs

Authentication and role selection remain server-authoritative. Public
learner registration creates learner accounts only. A separate
`POST /api/v1/auth/register/instructor` endpoint creates an individual
instructor account with the server-assigned `instructor` role; individual
instructors can sign in and publish their own courses without administrator
approval. Institution applicants continue to use the application and review
workflow.

- `GET /api/v1/courses` and `GET /api/v1/courses/:courseId` expose published
  courses only.
- `GET /api/v1/courses/mine`, `POST /api/v1/courses/mine`,
  `PATCH /api/v1/courses/mine/:courseId`, and
  `POST /api/v1/courses/mine/:courseId/publish` and
  `POST /api/v1/courses/mine/:courseId/archive` support individual instructor
  course authoring and direct publication.
- `GET /api/v1/instructor/overview`, `/students`, and `/attendance` return
  persisted instructor-owned course, learner, and attendance data.
- `/api/v1/physical-classes/teaching/me` and
  `POST /api/v1/physical-classes` support instructor scheduling and one-time
  attendance-code creation for published physical or hybrid courses.
- `/api/v1/courses/mine/:courseId/announcements` supports persisted course
  announcements and announcement history.
- `/api/v1/courses/institutions/:institutionId/courses` supports institution
  course drafts and review submissions only when the caller has the required
  membership permission; this workflow remains separate from individual
  instructor publishing.
- `GET /api/v1/institutions/me` returns the signed-in user's active approved
  institution memberships and their scoped permissions.
- `GET /api/v1/enrollments/me`, `POST /api/v1/enrollments`, and
  `POST /api/v1/enrollments/:enrollmentId/lessons/:lessonId/complete` support
  learner enrollment and persisted lesson progress.
- `GET` and `PATCH /api/v1/profile/me`, plus
  `POST /api/v1/profile/password`, support safe instructor profile editing and
  password changes.

Physical-class check-in, attendance history, certificates, and notifications
are persisted learner workflows. Video lessons currently use direct HTTPS URLs;
media hosting, instructor profile-picture upload, and camera-based QR scanning
are not configured.
