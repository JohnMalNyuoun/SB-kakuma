import { isDemoMode } from "./demoMode";

export function isLocalDevelopmentSessionPersistenceEnabled(): boolean {
  return import.meta.env.DEV && !isDemoMode;
}

export function isLocalDevelopmentEmailVerificationBypassEnabled(): boolean {
  return (
    isLocalDevelopmentSessionPersistenceEnabled() &&
    import.meta.env.VITE_LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS === "true"
  );
}

export const isLocalDevelopmentEmailVerificationBypass =
  isLocalDevelopmentEmailVerificationBypassEnabled();
