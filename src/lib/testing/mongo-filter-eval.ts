/** Tiny evaluator for the Mongo filter subset used by the review filters (test helper only). */
type Doc = Record<string, unknown>;

const matchValue = (cond: unknown, v: unknown): boolean => {
  if (cond === null) return v === null || v === undefined;
  if (cond instanceof RegExp) return typeof v === "string" && cond.test(v);
  if (cond && typeof cond === "object" && !Array.isArray(cond)) {
    const c = cond as Record<string, unknown>;
    if ("$nin" in c) {
      return !(c.$nin as unknown[]).some((x) => String(x) === String(v));
    }
    if ("$in" in c) {
      return (c.$in as unknown[]).some((x) =>
        x instanceof RegExp ? typeof v === "string" && x.test(v) : String(x) === String(v)
      );
    }
    if ("$gte" in c || "$lte" in c) {
      const t = v instanceof Date ? v.getTime() : NaN;
      if ("$gte" in c && !(t >= (c.$gte as Date).getTime())) return false;
      if ("$lte" in c && !(t <= (c.$lte as Date).getTime())) return false;
      return true;
    }
    if ("$ne" in c) return String(v) !== String(c.$ne);
  }
  return String(cond) === String(v);
};

/** Reads `a.b` style paths (a literal key with a dot wins, as a flat test fixture may use one). */
const valueAt = (doc: Doc, key: string): unknown => {
  if (key in doc || !key.includes(".")) return doc[key];
  return key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Doc)[k] : undefined), doc);
};

export const matches = (filter: Doc, doc: Doc): boolean => {
  for (const [k, cond] of Object.entries(filter)) {
    if (k === "$and") {
      if (!(cond as Doc[]).every((f) => matches(f, doc))) return false;
    } else if (k === "$or") {
      if (!(cond as Doc[]).some((f) => matches(f, doc))) return false;
    } else if (k === "$nor") {
      if ((cond as Doc[]).some((f) => matches(f, doc))) return false;
    } else if (!matchValue(cond, valueAt(doc, k))) return false;
  }
  return true;
};
