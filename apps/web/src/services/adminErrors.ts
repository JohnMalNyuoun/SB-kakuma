import { ApiClientError } from "./apiClient";

export function getAdminErrorMessage(error: unknown): string {
  return error instanceof ApiClientError
    ? error.message
    : "The request could not be completed. Please try again.";
}
