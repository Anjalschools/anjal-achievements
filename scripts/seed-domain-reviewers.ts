/**
 * Create the four domain-reviewer accounts (idempotent).
 *
 *   npx tsx scripts/seed-domain-reviewers.ts            # dry run: shows what would happen
 *   npx tsx scripts/seed-domain-reviewers.ts --apply    # local / test database only
 *
 * - Passwords are random, generated at run time, hashed with bcrypt (10 rounds, same as the app)
 *   and printed ONCE to this terminal for newly created accounts. They are never stored in plain
 *   text, written to a file or sent to any log.
 * - Every new account has mustChangePassword=true.
 * - Re-running never resets an existing password and never creates duplicates.
 * - An existing account is NEVER converted into a reviewer: if username, email or studentId is used by
 *   any account that is not the exact reviewer account (all three match + a reviewer role), the outcome is
 *   `conflict` and nothing changes. `--repair` (explicit) may only fix role/status of such an exact
 *   reviewer account and forces mustChangePassword=true; passwords are never touched.
 * - Refuses to touch a non-local database unless --allow-remote is passed (requires explicit
 *   approval to run against production).
 *
 * Requires MONGODB_URI in .env.local or .env.
 */
import path from "path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import User from "../src/models/User";
import {
  buildReviewerAccountSpecs,
  isLocalMongoUri,
  seedDomainReviewers,
  type ReviewerSeedStore,
} from "../src/lib/domain-reviewer-seed";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

const apply = process.argv.includes("--apply");
const allowRemote = process.argv.includes("--allow-remote");
const repair = process.argv.includes("--repair");

async function main() {
  if (!apply) {
    console.log("DRY RUN — no database connection. Accounts that --apply would ensure:");
    for (const s of buildReviewerAccountSpecs()) console.log(`  ${s.username}  role=${s.role}  mustChangePassword=true`);
    return;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!isLocalMongoUri(uri) && !allowRemote) {
    throw new Error("Refusing to run: database is not local. Pass --allow-remote only after explicit approval.");
  }

  await mongoose.connect(uri, { dbName: "anjal_achievements" });
  const store: ReviewerSeedStore = {
    findConflicting: async (spec) =>
      (await User.find({
        $or: [{ username: spec.username }, { email: spec.email }, { studentId: spec.studentId }],
      })
        .select("username email studentId role status")
        .lean()) as never,
    create: async (doc) => {
      await User.create(doc);
    },
    update: async (id, set) => {
      await User.updateOne({ _id: id as never }, { $set: set });
    },
  };

  const results = await seedDomainReviewers(store, (p) => bcrypt.hash(p, 10), { repair });
  console.log("Result:");
  for (const r of results) console.log(`  ${r.username}  ${r.outcome}${r.detail ? ` (${r.detail})` : ""}`);
  const created = results.filter((r) => r.temporaryPassword);
  if (created.length) {
    console.log("\nTemporary passwords (shown once — hand over securely; change required at first login):");
    for (const r of created) console.log(`  ${r.username}  ${r.temporaryPassword}`);
  }
}

main()
  .catch((e) => {
    console.error("seed-domain-reviewers failed:", e instanceof Error ? e.message : "error");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
