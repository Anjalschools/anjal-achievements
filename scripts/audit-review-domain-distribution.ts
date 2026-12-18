/**
 * READ-ONLY audit: how legacy achievements distribute over the seven review domains, how many are
 * unclassified, and how many rest on low-certainty evidence. Prints counts only (no names, no ids).
 *
 *   npx tsx scripts/audit-review-domain-distribution.ts                 # local MONGODB_URI only
 *   AUDIT_MONGODB_URI=... AUDIT_DB_NAME=... AUDIT_CONFIRM_READONLY=yes \
 *     npx tsx scripts/audit-review-domain-distribution.ts               # remote, read-only user only
 *
 * The application's MONGODB_URI is never used for a remote database. For a remote database the connected
 * user must hold no write/admin privilege (connectionStatus is checked) or the script aborts. Mongoose
 * index/collection auto-creation is disabled so nothing is attempted besides find().
 *
 * Never writes: it uses a find() cursor with a projection and nothing else.
 */
import path from "path";
import mongoose from "mongoose";
import dotenv from "dotenv";
import Achievement from "../src/models/Achievement";
import { findWriteActions, resolveAuditConnection } from "../src/lib/audit-readonly-connection";
import {
  resolveReviewDomain,
  resolveReviewDomainCertainty,
  resolveReviewSubcategory,
} from "../src/lib/achievement-review-domains";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

async function main() {
  const conn = resolveAuditConnection(process.env);
  await mongoose.connect(conn.uri, {
    dbName: conn.dbName,
    autoIndex: false,
    autoCreate: false,
    readPreference: "secondaryPreferred",
    appName: "review-domain-audit-readonly",
  });
  if (conn.remote) {
    const st = (await mongoose.connection.db!.admin().command({ connectionStatus: 1, showPrivileges: true })) as {
      authInfo?: { authenticatedUserPrivileges?: Array<{ actions: string[] }> };
    };
    const privs = st.authInfo?.authenticatedUserPrivileges ?? [];
    if (privs.length === 0) throw new Error("Could not read user privileges. Refusing to continue.");
    const bad = findWriteActions(privs);
    if (bad.length > 0) throw new Error(`ABORT: this MongoDB user has write/admin actions (${bad.join(", ")}). Use a read-only user.`);
  }

  const byDomain: Record<string, number> = {};
  const bySub: Record<string, number> = {};
  const byCertainty: Record<string, number> = {};
  const lowByDomain: Record<string, number> = {};
  let total = 0;

  const cursor = Achievement.find({})
    .select("reviewDomain reviewSubcategory inferredField domain olympiadField achievementClassification achievementType achievementName")
    .lean()
    .cursor();
  for await (const doc of cursor) {
    total++;
    const d = resolveReviewDomain(doc) ?? "unclassified";
    const c = resolveReviewDomainCertainty(doc);
    byDomain[d] = (byDomain[d] ?? 0) + 1;
    byCertainty[c] = (byCertainty[c] ?? 0) + 1;
    if (c === "low") lowByDomain[d] = (lowByDomain[d] ?? 0) + 1;
    const s = resolveReviewSubcategory(doc);
    if (s) bySub[s] = (bySub[s] ?? 0) + 1;
  }
  console.log(JSON.stringify({ total, byDomain, bySub, byCertainty, lowCertaintyByDomain: lowByDomain }, null, 2));
}

main()
  .catch((e) => {
    console.error("audit failed:", e instanceof Error ? e.message : "error");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
