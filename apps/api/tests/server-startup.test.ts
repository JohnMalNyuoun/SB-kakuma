import type { Server } from "node:http";
import { describe, expect, it, vi } from "vitest";
import {
  AuthenticationMigrationVerificationError,
  getApiListenHost,
  registerListenerErrorCleanup,
  startListeningAfterAuthenticationVerification
} from "../src/server.js";
import { createAuthenticationReadinessMiddleware } from "../src/middleware/authenticationReadiness.js";

function fakeServer(): Server {
  return {} as Server;
}

describe("authentication startup gate", () => {
  it("binds local verification-bypass mode to loopback only", () => {
    expect(getApiListenHost(true)).toBe("127.0.0.1");
    expect(getApiListenHost(false)).toBeUndefined();
  });

  it("does not listen before authentication verification succeeds", async () => {
    const listen = vi.fn(() => fakeServer());
    let resolveVerification:
      | ((value: { ready: boolean }) => void)
      | undefined;
    const verification = new Promise<{ ready: boolean }>((resolve) => {
      resolveVerification = resolve;
    });

    const startup = startListeningAfterAuthenticationVerification({
      authenticationEnabled: true,
      verifyAuthentication: () => verification,
      listen
    });

    expect(listen).not.toHaveBeenCalled();
    resolveVerification?.({ ready: true });
    await startup;
    expect(listen).toHaveBeenCalledOnce();
  });

  it("rejects startup when verification fails", async () => {
    const listen = vi.fn(() => fakeServer());

    await expect(
      startListeningAfterAuthenticationVerification({
        authenticationEnabled: true,
        verifyAuthentication: async () => ({ ready: false }),
        listen
      })
    ).rejects.toBeInstanceOf(
      AuthenticationMigrationVerificationError
    );
    expect(listen).not.toHaveBeenCalled();
  });

  it("preserves immediate listening when authentication is disabled", async () => {
    const listen = vi.fn(() => fakeServer());

    await startListeningAfterAuthenticationVerification({
      authenticationEnabled: false,
      verifyAuthentication: async () => ({ ready: false }),
      listen
    });

    expect(listen).toHaveBeenCalledOnce();
  });

  it("registers listener error cleanup", () => {
    const server = fakeServer();
    server.once = vi.fn() as typeof server.once;
    const onError = vi.fn();

    registerListenerErrorCleanup(server, onError);

    expect(server.once).toHaveBeenCalledWith("error", onError);
  });

  it("fails closed when authentication readiness dependency is missing", () => {
    const middleware = createAuthenticationReadinessMiddleware(
      true,
      undefined
    );
    const next = vi.fn();

    middleware(
      {} as never,
      {} as never,
      next
    );

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 503,
      code: "SERVICE_UNAVAILABLE"
    });
  });
});
