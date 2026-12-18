import mongoose, { Schema, Document, Model } from "mongoose";

export type ReviewDecisionKind = "approve" | "reject" | "request_revision";

export interface IAchievementReviewDecision extends Document {
  achievementId: mongoose.Types.ObjectId;
  decision: ReviewDecisionKind;
  reviewerId: mongoose.Types.ObjectId;
  reviewerName?: string;
  reviewerRole: string;
  /** Main domains the reviewer account is responsible for (domain reviewers only). */
  reviewerDomains?: string[];
  /** Main domain the achievement resolved to at decision time (absent = unclassified). */
  achievementDomain?: string;
  achievementSubcategory?: string;
  note?: string;
  previousStatus?: string;
  newStatus?: string;
  /**
   * Absent = the decision row written before the status change was saved (normal case).
   * "not_applied" = compensating row appended when the status change then failed to save;
   * `voidsDecisionId` points at the row it cancels.
   */
  outcome?: "not_applied";
  voidsDecisionId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

/**
 * Append-only audit trail of review decisions. Documents are never updated or deleted;
 * a re-review adds a new row.
 */
const AchievementReviewDecisionSchema = new Schema(
  {
    achievementId: { type: Schema.Types.ObjectId, ref: "Achievement", required: true, index: true },
    decision: { type: String, enum: ["approve", "reject", "request_revision"], required: true },
    reviewerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    reviewerName: { type: String, trim: true, maxlength: 300 },
    reviewerRole: { type: String, required: true, trim: true, index: true },
    reviewerDomains: { type: [String], default: undefined },
    achievementDomain: { type: String, trim: true, index: true },
    achievementSubcategory: { type: String, trim: true },
    note: { type: String, trim: true, maxlength: 4000 },
    previousStatus: { type: String, trim: true },
    newStatus: { type: String, trim: true },
    outcome: { type: String, enum: ["not_applied"] },
    voidsDecisionId: { type: Schema.Types.ObjectId, ref: "AchievementReviewDecision" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

AchievementReviewDecisionSchema.index({ achievementId: 1, createdAt: -1 });
AchievementReviewDecisionSchema.index({ createdAt: -1 });

const IMMUTABLE_MESSAGE = "AchievementReviewDecision is append-only";
const block = () => {
  throw new Error(IMMUTABLE_MESSAGE);
};
for (const op of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndReplace",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const) {
  (AchievementReviewDecisionSchema as Schema).pre(op as "updateOne", block);
}
AchievementReviewDecisionSchema.pre("save", function preSave() {
  if (!this.isNew) throw new Error(IMMUTABLE_MESSAGE);
});

const AchievementReviewDecision: Model<IAchievementReviewDecision> =
  (mongoose.models.AchievementReviewDecision as Model<IAchievementReviewDecision>) ||
  mongoose.model<IAchievementReviewDecision>("AchievementReviewDecision", AchievementReviewDecisionSchema);

export default AchievementReviewDecision;
