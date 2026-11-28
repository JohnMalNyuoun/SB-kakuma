import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import type {
  CurrentUserAccount,
  CurrentUserResult,
  LoginRequest,
  LoginResponse,
  PlatformAdminMfaLoginChallenge,
  PlatformAdminMfaVerificationResult
} from "@skillbridge/shared";
import { ApiClientError, apiRequest } from "../services/apiClient";
import { AuthContext } from "./AuthContext";
import {
  AuthenticationCancelledError,
  AuthenticationUnavailableError,
  PlatformAdminMfaRequiredError
} from "./authErrors";
import type { AuthenticationStatus } from "./authTypes";
import { isLocalDevelopmentSessionPersistenceEnabled } from "../config/localDevelopmentMode";

interface AuthState {
  status: AuthenticationStatus;
  accessToken: string | null;
  account: CurrentUserAccount | null;
  mfaRecoveryCodes: string[] | null;
}

const LOCAL_ACCESS_TOKEN_KEY = "skillbridge.local.access-token";

function readLocalAccessToken(): string | null {
  if (
    !isLocalDevelopmentSessionPersistenceEnabled() ||
    typeof window === "undefined"
  ) {
    return null;
  }

  return window.sessionStorage.getItem(LOCAL_ACCESS_TOKEN_KEY);
}

function persistLocalAccessToken(accessToken: string): void {
  if (isLocalDevelopmentSessionPersistenceEnabled()) {
    window.sessionStorage.setItem(LOCAL_ACCESS_TOKEN_KEY, accessToken);
  }
}

function clearLocalAccessToken(): void {
  if (
    isLocalDevelopmentSessionPersistenceEnabled() &&
    typeof window !== "undefined"
  ) {
    window.sessionStorage.removeItem(LOCAL_ACCESS_TOKEN_KEY);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialAccessToken] = useState(readLocalAccessToken);
  const [state, setState] = useState<AuthState>(() => ({
    status: initialAccessToken ? "loading" : "unauthenticated",
    accessToken: initialAccessToken,
    account: null,
    mfaRecoveryCodes: null
  }));
  const loginInProgress = useRef(false);
  const sessionGeneration = useRef(0);

  const clearSession = useCallback(() => {
    sessionGeneration.current += 1;
    clearLocalAccessToken();
    setState({
      status: "unauthenticated",
      accessToken: null,
      account: null,
      mfaRecoveryCodes: null
    });
  }, []);

  useEffect(() => {
    if (!initialAccessToken) {
      return;
    }

    let active = true;
    const generation = sessionGeneration.current;

    void apiRequest<CurrentUserResult>("/auth/me", {
      accessToken: initialAccessToken,
      onUnauthorized: () => {
        if (active && generation === sessionGeneration.current) {
          clearSession();
        }
      }
    })
      .then(({ account }) => {
        if (active && generation === sessionGeneration.current) {
          setState({
            status: "authenticated",
            accessToken: initialAccessToken,
            account,
            mfaRecoveryCodes: null
          });
        }
      })
      .catch(() => {
        if (active && generation === sessionGeneration.current) {
          clearSession();
        }
      });

    return () => {
      active = false;
    };
  }, [clearSession, initialAccessToken]);

  const login = useCallback(
    async (credentials: LoginRequest): Promise<CurrentUserAccount> => {
      if (loginInProgress.current) {
        throw new Error("A login request is already in progress.");
      }

      loginInProgress.current = true;
      const currentGeneration = sessionGeneration.current + 1;
      sessionGeneration.current = currentGeneration;
      setState({
        status: "loading",
        accessToken: null,
        account: null,
        mfaRecoveryCodes: null
      });

      try {
        clearLocalAccessToken();
        const loginResponse = await apiRequest<LoginResponse>("/auth/login", {
          method: "POST",
          body: JSON.stringify(credentials)
        });

        if (currentGeneration !== sessionGeneration.current) {
          throw new AuthenticationCancelledError();
        }

        if (
          "mfaRequired" in loginResponse &&
          loginResponse.mfaRequired === true
        ) {
          throw new PlatformAdminMfaRequiredError(loginResponse);
        }

        if (
          !("accessToken" in loginResponse) ||
          typeof loginResponse.accessToken !== "string" ||
          loginResponse.accessToken.length === 0
        ) {
          throw new AuthenticationUnavailableError();
        }

        const accessToken = loginResponse.accessToken;
        setState({
          status: "loading",
          accessToken,
          account: null,
          mfaRecoveryCodes: null
        });

        let currentAccount: CurrentUserAccount;
        try {
          const currentUser = await apiRequest<CurrentUserResult>("/auth/me", {
            accessToken,
            onUnauthorized: clearSession
          });
          currentAccount = currentUser.account;
        } catch (error: unknown) {
          if (error instanceof ApiClientError && error.code === "UNAUTHORIZED") {
            throw new AuthenticationUnavailableError();
          }
          throw error;
        }

        if (currentGeneration !== sessionGeneration.current) {
          throw new AuthenticationCancelledError();
        }

        persistLocalAccessToken(accessToken);
        setState({
          status: "authenticated",
          accessToken,
          account: currentAccount,
          mfaRecoveryCodes: null
        });
        return currentAccount;
      } catch (error: unknown) {
        if (currentGeneration === sessionGeneration.current) {
          clearSession();
        }
        throw error;
      } finally {
        loginInProgress.current = false;
      }
    },
    [clearSession]
  );

  const completePlatformAdminMfa = useCallback(
    async (
      challenge: PlatformAdminMfaLoginChallenge,
      code: string
    ): Promise<{
      account: CurrentUserAccount;
      recoveryCodes?: string[];
    }> => {
      if (loginInProgress.current) {
        throw new Error("A login request is already in progress.");
      }

      loginInProgress.current = true;
      const currentGeneration = sessionGeneration.current + 1;
      sessionGeneration.current = currentGeneration;
      clearLocalAccessToken();
      setState({
        status: "loading",
        accessToken: null,
        account: null,
        mfaRecoveryCodes: null
      });

      try {
        const verification = await apiRequest<PlatformAdminMfaVerificationResult>(
          "/auth/platform-admin/mfa/verify",
          {
            method: "POST",
            body: JSON.stringify({
              challengeToken: challenge.challengeToken,
              code
            })
          }
        );
        if (
          currentGeneration !== sessionGeneration.current ||
          !verification.accessToken
        ) {
          throw new AuthenticationCancelledError();
        }

        setState({
          status: "loading",
          accessToken: verification.accessToken,
          account: null,
          mfaRecoveryCodes: null
        });
        const currentUser = await apiRequest<CurrentUserResult>("/auth/me", {
          accessToken: verification.accessToken,
          onUnauthorized: clearSession
        });
        if (currentGeneration !== sessionGeneration.current) {
          throw new AuthenticationCancelledError();
        }

        if (!verification.recoveryCodes) {
          persistLocalAccessToken(verification.accessToken);
        }
        setState({
          status: "authenticated",
          accessToken: verification.accessToken,
          account: currentUser.account,
          mfaRecoveryCodes: verification.recoveryCodes ?? null
        });
        return {
          account: currentUser.account,
          ...(verification.recoveryCodes
            ? { recoveryCodes: verification.recoveryCodes }
            : {})
        };
      } catch (error: unknown) {
        if (currentGeneration === sessionGeneration.current) {
          clearSession();
        }
        throw error;
      } finally {
        loginInProgress.current = false;
      }
    },
    [clearSession]
  );

  const acknowledgeMfaRecoveryCodes = useCallback(() => {
    if (state.accessToken && state.mfaRecoveryCodes) {
      persistLocalAccessToken(state.accessToken);
    }
    setState((current) => ({ ...current, mfaRecoveryCodes: null }));
  }, [state.accessToken, state.mfaRecoveryCodes]);

  const updateDisplayName = useCallback((fullName: string) => {
    setState((current) =>
      current.account
        ? { ...current, account: { ...current.account, fullName } }
        : current
    );
  }, []);

  const value = useMemo(
    () => ({
      account: state.account,
      accessToken: state.accessToken,
      status: state.status,
      mfaRecoveryCodes: state.mfaRecoveryCodes,
      login,
      completePlatformAdminMfa,
      updateDisplayName,
      acknowledgeMfaRecoveryCodes,
      logout: clearSession
    }),
    [
      acknowledgeMfaRecoveryCodes,
      clearSession,
      completePlatformAdminMfa,
      login,
      updateDisplayName,
      state.accessToken,
      state.account,
      state.mfaRecoveryCodes,
      state.status
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
