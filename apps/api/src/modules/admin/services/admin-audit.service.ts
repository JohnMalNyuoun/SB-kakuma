import type { ClientSession, Types } from "mongoose";
import { AdminAuditEventModel } from "../models/admin-audit-event.model.js";

export interface AdminAuditEventInput {
  actorAccountId?: Types.ObjectId;
  actorLabel?: string;
  action: string;
  targetType:
    | "account"
    | "application"
    | "course"
    | "institution"
    | "membership"
    | "platform_settings";
  targetId: string;
  occurredAt: Date;
  reason?: string;
}

export async function appendAdminAuditEvent(
  input: AdminAuditEventInput,
  session: ClientSession
): Promise<void> {
  const [event] = await AdminAuditEventModel.create([input], { session });
  if (!event) {
    throw new Error("Administrative audit event persistence returned no document.");
  }
}
