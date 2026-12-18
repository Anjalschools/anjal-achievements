/**
 * Connection rules shared by read-only audit scripts. Pure helpers: no I/O, never print the URI.
 *
 * - Remote databases are reachable ONLY through AUDIT_MONGODB_URI (+ AUDIT_DB_NAME) together with
 *   AUDIT_CONFIRM_READONLY=yes. The application's MONGODB_URI is never used for a remote database.
 * - A local database (MONGODB_URI pointing at localhost) stays usable without extra variables.
 * - The connected user must hold no write/admin privilege (checked by the caller via connectionStatus).
 */
import { isLocalMongoUri } from "@/lib/domain-reviewer-seed";

export const AUDIT_FORBIDDEN_ACTIONS: ReadonlySet<string> = new Set([
  "insert", "update", "remove", "createCollection", "dropCollection", "dropDatabase", "createIndex",
  "dropIndex", "renameCollectionSameDB", "collMod", "convertToCapped", "createUser", "dropUser",
  "grantRole", "revokeRole", "applyOps", "bypassDocumentValidation", "anyAction",
]);

export type AuditConnection = { uri: string; dbName: string; remote: boolean };

type Env = Record<string, string | undefined>;

export function resolveAuditConnection(env: Env, defaultDbName = "anjal_achievements"): AuditConnection {
  const auditUri = env.AUDIT_MONGODB_URI?.trim();
  if (auditUri) {
    const remote = !isLocalMongoUri(auditUri);
    if (remote && env.AUDIT_CONFIRM_READONLY !== "yes") {
      throw new Error("Set AUDIT_CONFIRM_READONLY=yes after confirming the audit user is read-only.");
    }
    const dbName = env.AUDIT_DB_NAME?.trim() || (remote ? "" : defaultDbName);
    if (!dbName) throw new Error("Set AUDIT_DB_NAME for a remote audit database.");
    return { uri: auditUri, dbName, remote };
  }
  const appUri = env.MONGODB_URI?.trim();
  if (!appUri) throw new Error("Set AUDIT_MONGODB_URI (remote, read-only user) or a local MONGODB_URI.");
  if (!isLocalMongoUri(appUri)) {
    throw new Error("Refusing to use the application's MONGODB_URI for a remote database. Use AUDIT_MONGODB_URI with a read-only user.");
  }
  return { uri: appUri, dbName: env.AUDIT_DB_NAME?.trim() || defaultDbName, remote: false };
}

export function findWriteActions(privileges: Array<{ actions: string[] }>): string[] {
  const bad = new Set<string>();
  for (const p of privileges) for (const a of p.actions) if (AUDIT_FORBIDDEN_ACTIONS.has(a)) bad.add(a);
  return [...bad].sort();
}
