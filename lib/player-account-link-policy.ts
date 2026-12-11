/**
 * Pure business rules. Linking to a player always requires a separate
 * administrator decision; Discord display names never prove ownership.
 */
export type LinkRequestDecision =
  | "disabled"
  | "unauthenticated"
  | "discord_required"
  | "invalid_profile"
  | "already_linked"
  | "pending_exists"
  | "allowed";

/** Archive-only identities are not eligible for account ownership. */
export function isLinkablePlayerId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 &&
    value !== "jackson-ua89";
}

export function decideLinkRequest(input: {
  enabled: boolean;
  verifiedUserId: string | null;
  hasVerifiedDiscordIdentity: boolean;
  requestedPlayerId: string;
  knownPlayerIds: ReadonlySet<string>;
  existingApprovedLink: boolean;
  hasPendingRequest: boolean;
}): LinkRequestDecision {
  if (!input.enabled) return "disabled";
  if (!input.verifiedUserId) return "unauthenticated";
  if (!input.hasVerifiedDiscordIdentity) return "discord_required";
  if (!isLinkablePlayerId(input.requestedPlayerId) || !input.knownPlayerIds.has(input.requestedPlayerId)) return "invalid_profile";
  if (input.existingApprovedLink) return "already_linked";
  if (input.hasPendingRequest) return "pending_exists";
  return "allowed";
}

export function parseAdminLinkAction(input: unknown):
  | { action: "list" }
  | { action: "approve" | "reject"; requestId: string; reason: string | null; expectedDiscordId: string | null; expectedPlayerId: string | null }
  | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  if (record.action === "list") return { action: "list" };
  if (record.action !== "approve" && record.action !== "reject") return null;
  if (typeof record.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(record.requestId)) {
    return null;
  }
  const reason = typeof record.reason === "string" ? record.reason.trim() : "";
  if (reason.length > 500) return null;
  if (record.action === "reject" && reason.length < 5) return null;
  const expectedDiscordId = record.action === "approve" && typeof record.expectedDiscordId === "string" ? record.expectedDiscordId : null;
  const expectedPlayerId = record.action === "approve" && typeof record.expectedPlayerId === "string" ? record.expectedPlayerId : null;
  if (record.action === "approve" && (!expectedDiscordId || !/^\d{17,20}$/.test(expectedDiscordId) ||
      !expectedPlayerId || expectedPlayerId.length > 128)) return null;
  return {
    action: record.action,
    requestId: record.requestId,
    reason: reason || null,
    expectedDiscordId,
    expectedPlayerId,
  };
}
