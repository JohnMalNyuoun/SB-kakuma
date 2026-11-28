import type { DemoSeedPasswords } from "../modules/identity/services/demo-seed.service.js";

export class DemoSeedConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoSeedConfigurationError";
  }
}

export function readDemoSeedPasswords(
  environment: NodeJS.ProcessEnv = process.env
): DemoSeedPasswords {
  const passwords: DemoSeedPasswords = {
    learner: environment.DEMO_SEED_LEARNER_PASSWORD ?? "",
    instructor: environment.DEMO_SEED_INSTRUCTOR_PASSWORD ?? "",
    institutionAdmin: environment.DEMO_SEED_INSTITUTION_ADMIN_PASSWORD ?? "",
    platformAdmin: environment.DEMO_SEED_PLATFORM_ADMIN_PASSWORD ?? ""
  };
  const values = Object.values(passwords);

  if (values.some((password) => password.length < 12 || password.length > 128)) {
    throw new DemoSeedConfigurationError(
      "Each demo seed password must contain 12-128 characters."
    );
  }
  if (new Set(values).size !== values.length) {
    throw new DemoSeedConfigurationError(
      "Each demo seed account must use a distinct password."
    );
  }

  return passwords;
}

export function parseDemoSeedArguments(
  argumentsList: string[]
): void {
  if (argumentsList.length !== 1 || argumentsList[0] !== "--confirm") {
    throw new DemoSeedConfigurationError(
      "The demo seed command requires the explicit --confirm option."
    );
  }
}
