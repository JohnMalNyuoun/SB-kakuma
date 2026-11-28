import type {
  InstitutionApplicationRequest,
  InstructorApplicationRequest
} from "@skillbridge/shared";

const REGISTRATION_APPLICATION_DRAFT_KEY =
  "skillbridge.registration-application-draft";

export type RegistrationApplicationDraft =
  | {
      kind: "instructor";
      input: InstructorApplicationRequest;
    }
  | {
      kind: "institution";
      input: InstitutionApplicationRequest;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isRegistrationApplicationDraft(
  value: unknown
): value is RegistrationApplicationDraft {
  if (!isRecord(value) || (value.kind !== "instructor" && value.kind !== "institution")) {
    return false;
  }
  if (!isRecord(value.input)) {
    return false;
  }
  if (value.kind === "instructor") {
    return (
      isText(value.input.professionalSummary) &&
      Array.isArray(value.input.expertise) &&
      value.input.expertise.every(isText) &&
      isText(value.input.qualifications) &&
      (value.input.teachingExperience === undefined ||
        isText(value.input.teachingExperience))
    );
  }
  return (
    isText(value.input.legalName) &&
    isText(value.input.website) &&
    isText(value.input.location) &&
    isText(value.input.registrationIdentifier) &&
    (value.input.institutionType === undefined ||
      isText(value.input.institutionType)) &&
    (value.input.description === undefined ||
      isText(value.input.description)) &&
    (value.input.contactPhone === undefined ||
      isText(value.input.contactPhone))
  );
}

export function saveRegistrationApplicationDraft(
  draft: RegistrationApplicationDraft
): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    window.sessionStorage.setItem(
      REGISTRATION_APPLICATION_DRAFT_KEY,
      JSON.stringify(draft)
    );
    return true;
  } catch {
    return false;
  }
}

export function readRegistrationApplicationDraft():
  | RegistrationApplicationDraft
  | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const rawDraft = window.sessionStorage.getItem(
      REGISTRATION_APPLICATION_DRAFT_KEY
    );
    if (!rawDraft) {
      return null;
    }
    const parsed: unknown = JSON.parse(rawDraft);
    if (!isRegistrationApplicationDraft(parsed)) {
      window.sessionStorage.removeItem(REGISTRATION_APPLICATION_DRAFT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearRegistrationApplicationDraft(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    window.sessionStorage.removeItem(REGISTRATION_APPLICATION_DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}

