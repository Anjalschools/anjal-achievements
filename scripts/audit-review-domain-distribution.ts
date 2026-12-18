/**
 * READ-ONLY audit: how legacy achievements distribute over the seven review domains, how many are
 * unclassified, and how many rest on low-certainty evidence. Prints counts only (no names, no ids).
 *
 *   npx tsx scripts/audit-review-domain-distribution.ts                 # local database only
 *   npx tsx scripts/audit-review-domain-distribution.ts --allow-remote  # ONLY with explicit approval
 *
 * Never writes: it uses a find() cursor with a projection and nothing else.
 */
import path from "path";
import mongoose from "mongoose";
import dotenv from "dotenv";
import Achievement from "../src/models/Achievement";
import { isLocalMongoUri } from "../src/lib/domain-reviewer-seed";
import {
  resolveReviewDomain,
  resolveReviewDomainCertainty,
  resolveReviewSubcategory,
} from "../src/lib/achievement-review-domains";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!isLocalMongoUri(uri) && !process.argv.includes("--allow-remote")) {
    throw new Error("Refusing to run: database is not local. Pass --allow-remote only after explicit approval.");
  }
  await mongoose.connect(uri, { dbName: "anjal_achievements" });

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
