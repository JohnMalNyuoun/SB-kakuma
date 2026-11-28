export class ProvisioningArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProvisioningArgumentError";
  }
}

export interface ProvisioningArguments {
  email: string;
  reason: string;
  approvalReference: string;
}

export function parseProvisioningArguments(
  argumentsList: string[]
): ProvisioningArguments {
  const parsed: Partial<ProvisioningArguments> = {};
  const options = new Map<string, keyof ProvisioningArguments>([
    ["--email", "email"],
    ["--reason", "reason"],
    ["--approval-reference", "approvalReference"]
  ] as const);
  let confirmed = false;

  for (let index = 0; index < argumentsList.length;) {
    const option = argumentsList[index];
    if (option === "--confirm" && !confirmed) {
      confirmed = true;
      index += 1;
      continue;
    }

    const value = argumentsList[index + 1];
    const key = options.get(option ?? "");
    if (
      !key ||
      typeof value !== "string" ||
      value.startsWith("--") ||
      parsed[key] !== undefined
    ) {
      throw new ProvisioningArgumentError(
        "Expected --email, --reason, --approval-reference, and --confirm."
      );
    }

    parsed[key] = value;
    index += 2;
  }

  if (
    !confirmed ||
    !parsed.email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed.email) ||
    !parsed.reason ||
    parsed.reason.trim().length < 20 ||
    parsed.reason.trim().length > 1000 ||
    !parsed.approvalReference ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{2,99}$/.test(
      parsed.approvalReference
    )
  ) {
    throw new ProvisioningArgumentError(
      "Expected --confirm, a valid email, a 20-1000 character reason, and a valid approval reference."
    );
  }

  return {
    email: parsed.email,
    reason: parsed.reason.trim(),
    approvalReference: parsed.approvalReference
  };
}
