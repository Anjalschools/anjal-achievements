/**
 * Gender filter of the achievement review list.
 *
 * Authoritative source: the student's account (`User.gender`, required enum male | female). Achievements without a
 * linked account (external / alumni students) carry the same value in `studentSnapshot.gender`. The gender is NEVER
 * inferred from names. The filter is a plain query part that is AND-ed with the reviewer's scope and every other
 * filter, so it can only narrow a result set, never widen what an account may see.
 */

export const GENDER_FILTER_VALUES = ["all", "male", "female"] as const;
export type GenderFilterValue = (typeof GENDER_FILTER_VALUES)[number];
export type Gender = "male" | "female";

export type GenderFilterParse = { ok: true; gender: Gender | null } | { ok: false; error: string };

/** Empty / "all" → no filter; "male" | "female" → that gender; anything else is refused (400), never ignored. */
export const parseGenderFilter = (raw: string | null | undefined): GenderFilterParse => {
  const v = String(raw ?? "").trim();
  if (v === "" || v === "all") return { ok: true, gender: null };
  if (v === "male" || v === "female") return { ok: true, gender: v };
  return { ok: false, error: "Invalid gender" };
};

/** Query on the User collection that yields the linked students of that gender (ids only are read). */
export const buildGenderStudentQuery = (gender: Gender): Record<string, unknown> => ({ role: "student", gender });

/**
 * Achievement filter part. `userIds` = ids of the linked students of that gender. Rows of external / alumni students
 * are matched by their snapshot. Rows with no reliable gender match neither value (they only appear under "All").
 */
export const buildGenderFilterPart = (gender: Gender, userIds: readonly unknown[]): Record<string, unknown> => ({
  $or: [
    ...(userIds.length ? [{ userId: { $in: [...userIds] } }] : []),
    { studentSourceType: { $in: ["external_student", "alumni_student"] }, "studentSnapshot.gender": gender },
  ],
});
