export const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";

export function getVerificationPath(
  verificationUrl: string | undefined
): string | null {
  if (!verificationUrl) {
    return null;
  }

  try {
    const parsedUrl = new URL(verificationUrl, window.location.origin);
    if (
      parsedUrl.origin !== window.location.origin ||
      parsedUrl.pathname !== "/verify-email" ||
      !parsedUrl.searchParams.has("token")
    ) {
      return null;
    }

    return `${parsedUrl.pathname}${parsedUrl.search}`;
  } catch {
    return null;
  }
}
