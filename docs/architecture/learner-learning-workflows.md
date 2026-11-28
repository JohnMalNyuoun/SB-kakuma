# Learner learning workflows

This note describes the persisted learner learning workflows currently exposed
by the API and web application.

## Curriculum and progress

Courses may contain ordered sections and lessons. Lessons are text lessons or
direct HTTPS video URLs and may include HTTPS resource links. Curriculum is
authored in the instructor and institution course workspaces, and new courses
are published as soon as they are created. Historical review snapshots remain
available for older courses.

`GET /api/v1/enrollments/me` returns curriculum only for courses enrolled by the
authenticated learner. `POST
/api/v1/enrollments/:enrollmentId/lessons/:lessonId/complete` verifies the
learner-owned enrollment and published course, then records lesson IDs using a
set update. Completed lesson counts, percentage, and course status are derived
from the course curriculum and those persisted IDs; they are not client-set
values. Legacy learning-objective progress remains available for compatibility
but does not contribute to lesson completion or certificate eligibility.

## Physical classes and attendance

Instructors can schedule future sessions for their own published in-person or
hybrid courses. A generated check-in code is returned once and only its SHA-256
hash is stored. Learners can enter the code in their workspace during the
server-enforced check-in window; the API verifies the scheduled session and
learner enrollment, derives present/late status, and enforces one record per
learner and class. Unchecked sessions are shown as absent after their end time.
The prototype accepts manual code entry; camera-based QR scanning is not
implemented.

## Certificates

A certificate is eligible only when a published course has a non-empty
curriculum and the learner has completed every lesson in it. Issuance is
idempotent per learner and course. Each persisted certificate has a UUID
verification identifier and can be checked at
`GET /api/v1/certificates/verify/:verificationId`. The learner certificate list
is private at `GET /api/v1/certificates/me`.

## Notifications and account settings

The learner notification feed is persisted and supports unread counts,
single-item read state, and mark-all-read. Enrollments, class schedules,
certificates, and instructor or institution course announcements add feed
items. It is a request-based feed, not a real-time delivery system.

Learners can change their display name and change their password after
verifying the current password. A successful password change increments the
account authentication version, invalidating prior access tokens. Profile
picture uploads and media storage are not configured.

## Media limitations

Video lessons currently use direct HTTPS URLs and the browser's native video
element. The source must be a browser-compatible media URL; provider-specific
streaming, transcoding, and media hosting integrations are not configured.
Resource downloads are external HTTPS links.

