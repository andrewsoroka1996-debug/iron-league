import "server-only";
import { compareAdminPassword } from "./admin-password-policy";

/** Only server handlers read the configured administrative password. No logging. */
export function adminPasswordMatches(candidate: unknown, maxLength = 4096): boolean {
  return compareAdminPassword(candidate, process.env.ADMIN_PASSWORD, maxLength);
}
