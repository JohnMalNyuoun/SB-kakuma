import { describe, expect, it } from "vitest";
import {
  parseProvisioningArguments,
  ProvisioningArgumentError
} from "../src/config/platform-admin-provisioning.js";

describe("Platform Admin provisioning arguments", () => {
  const validArguments = [
    "--email",
    "admin@example.org",
    "--reason",
    "Initial platform administrator approved for launch",
    "--approval-reference",
    "SEC-1234",
    "--confirm"
  ];

  it("requires explicit confirmation, a meaningful reason, and an approval reference", () => {
    expect(parseProvisioningArguments(validArguments)).toEqual({
      email: "admin@example.org",
      reason: "Initial platform administrator approved for launch",
      approvalReference: "SEC-1234"
    });

    expect(() =>
      parseProvisioningArguments(
        validArguments.filter((argument) => argument !== "--confirm")
      )
    ).toThrow(ProvisioningArgumentError);
    expect(() =>
      parseProvisioningArguments([
        "--email",
        "admin@example.org",
        "--reason",
        "approved",
        "--approval-reference",
        "SEC-1234",
        "--confirm"
      ])
    ).toThrow(ProvisioningArgumentError);
  });

  it("rejects duplicate or unknown arguments", () => {
    expect(() =>
      parseProvisioningArguments([
        ...validArguments,
        "--email",
        "other@example.org"
      ])
    ).toThrow(ProvisioningArgumentError);
    expect(() =>
      parseProvisioningArguments([...validArguments, "--role", "platform_admin"])
    ).toThrow(ProvisioningArgumentError);
  });
});
