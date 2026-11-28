import { createContext } from "react";
import type {
  CurrentUserAccount,
  LoginRequest,
  PlatformAdminMfaLoginChallenge
} from "@skillbridge/shared";
import type { AuthenticationStatus } from "./authTypes";

export interface AuthContextValue {
  account: CurrentUserAccount | null;
  accessToken: string | null;
  status: AuthenticationStatus;
  mfaRecoveryCodes: string[] | null;
  login: (credentials: LoginRequest) => Promise<CurrentUserAccount>;
  completePlatformAdminMfa: (
    challenge: PlatformAdminMfaLoginChallenge,
    code: string
  ) => Promise<{
    account: CurrentUserAccount;
    recoveryCodes?: string[];
  }>;
  updateDisplayName: (fullName: string) => void;
  acknowledgeMfaRecoveryCodes: () => void;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined
);
