/** An error whose message is safe and useful to show to the person who triggered it. */
export class DomainError extends Error {
  constructor(
    message: string,
    readonly code: string = "invalid",
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "Your role does not allow this action. Ask the restaurant owner for access.") {
    super(message, "forbidden");
  }
}

export class FeatureLockedError extends DomainError {
  constructor(feature: string) {
    super(`This needs a plan that includes ${feature}. Check Subscription & billing.`, "feature_locked");
  }
}

/** Postgres unique_violation / exclusion_violation helpers. */
export function pgCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}
export function pgConstraint(err: unknown): string | undefined {
  const e = err as { constraint?: string; cause?: { constraint?: string } };
  return e?.constraint ?? e?.cause?.constraint;
}
