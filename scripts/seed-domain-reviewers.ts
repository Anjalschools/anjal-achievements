/**
 * Create the eight specialised supervisor accounts (idempotent):
 *   supervisor.sports, supervisor.science, supervisor.math, supervisor.culture, supervisor.english,
 *   supervisor.technical, supervisor.talent, supervisor.studentGuidance
 *
 *   npx tsx scripts/seed-domain-reviewers.ts            # dry run: no database connection, no password needed
 *   SUPERVISOR_INITIAL_PASSWORD='…' npx tsx scripts/seed-domain-reviewers.ts --apply   # local / test DB only
 *
 * - The shared initial password is read ONLY from the SUPERVISOR_INITIAL_PASSWORD environment variable
 *   (min 12 chars with lowercase, uppercase, digit and symbol). If it is missing or weak the script stops
 *   before touching anything — there is no fallback and no generated password.
 * - It is hashed with bcryptjs (10 rounds, same as the app). It is never printed, logged or stored in
 *   plain text, and this script never prints any hash either.
 * - Every newly created account has mustChangePassword=true (first login must change the password).
 * - An existing account is NEVER given a new password, and NEVER converted into a supervisor: if
 *   username, email or studentId is used by anything other than the exact supervisor account (all three
 *   match + a supervisor role) the outcome is `conflict` and nothing changes. `--repair` (explicit) may
 *   only fix role/status of such an exact account and forces mustChangePassword=true.
 * - Refuses to touch a non-local database unless --allow-remote is passed (needs explicit approval).
 *
 * Requires MONGODB_URI in .env.local or .env when --apply is used.
 */
import path from "path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import User from "../src/models/User";
import {
  INITIAL_PASSWORD_ENV,
  buildReviewerAccountSpecs,
  isLocalMongoUri,
  seedDomainReviewers,
  validateInitialPassword,
  type ReviewerSeedStore,
} from "../src/lib/domain-reviewer-seed";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

const apply = process.argv.includes("--apply");
const allowRemote = process.argv.includes("--allow-remote");
const repair = process.argv.includes("--repair");

async function main() {
  const check = validateInitialPassword(process.env[INITIAL_PASSWORD_ENV]);

  if (!apply) {
    console.log("DRY RUN — no database connection. Accounts that --apply would ensure:");
    for (const s of buildReviewerAccountSpecs()) console.log(`  ${s.username}  role=${s.role}  mustChangePassword=true`);
    console.log(`${INITIAL_PASSWORD_ENV}: ${check.ok ? "set and valid" : check.reason}`);
    return;
  }

  // Validate before anything else (the value itself is never echoed).
  if (!check.ok) throw new Error(`${INITIAL_PASSWORD_ENV} ${check.reason}; nothing was provisioned`);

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

  const results = await seedDomainReviewers(store, (p) => bcrypt.hash(p, 10), {
    repair,
    initialPassword: process.env[INITIAL_PASSWORD_ENV],
  });
  console.log("Result:");
  for (const r of results) console.log(`  ${r.username}  ${r.outcome}${r.detail ? ` (${r.detail})` : ""}`);
  if (results.some((r) => r.outcome === "created")) {
    console.log("\nNew accounts use the initial password from the environment; first login forces a password change.");
  }
}

main()
  .catch((e) => {
    // Only our own messages (never include the password) — no stack, no connection string.
    console.error("seed-domain-reviewers failed:", e instanceof Error ? e.message : "error");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
