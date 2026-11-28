export class AuthenticationUnavailableError extends Error {
  constructor() {
    super("Authenticated access is currently unavailable. Please try again later.");
    this.name = "AuthenticationUnavailableError";
  }
}

import type { PlatformAdminMfaLoginChallenge } from "@skillbridge/shared";

export class AuthenticationCancelledError extends Error {
  constructor() {
    super("Sign-in was cancelled.");
    this.name = "AuthenticationCancelledError";
  }
}

export class PlatformAdminMfaRequiredError extends Error {
  readonly challenge: PlatformAdminMfaLoginChallenge;

  constructor(challenge: PlatformAdminMfaLoginChallenge) {
    super("Platform Admin verification is required.");
    this.name = "PlatformAdminMfaRequiredError";
    this.challenge = challenge;
  }
}

