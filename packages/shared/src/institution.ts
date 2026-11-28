import type {
  InstitutionScopedPermission,
  InstitutionStatus
} from "./identity.js";

export interface InstitutionWorkspaceRecord {
  id: string;
  displayName: string;
  status: InstitutionStatus;
  permissions: InstitutionScopedPermission[];
  institutionType?: string;
  registrationIdentifier?: string;
  location?: string;
  website?: string;
  description?: string;
  contactPhone?: string;
}