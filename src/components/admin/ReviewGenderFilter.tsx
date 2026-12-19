import type { ChangeEvent } from "react";

export type ReviewGenderValue = "all" | "male" | "female";

/** Normalises a <select> value so a tampered option can never reach the query. */
export const toReviewGenderValue = (v: string): ReviewGenderValue => (v === "male" || v === "female" ? v : "all");

type Props = {
  value: ReviewGenderValue;
  onChange: (v: ReviewGenderValue) => void;
  isAr: boolean;
};

/** Gender filter of the achievement review list (same look as the other filters; wraps with the filter bar). */
export default function ReviewGenderFilter({ value, onChange, isAr }: Props) {
  return (
    <label className="flex flex-col gap-1 font-semibold text-text">
      {isAr ? "الجنس" : "Gender"}
      <select
        value={value}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(toReviewGenderValue(e.target.value))}
        className="rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal"
        aria-label={isAr ? "تصفية حسب الجنس" : "Filter by gender"}
        data-testid="review-gender-filter"
      >
        <option value="all">{isAr ? "الكل" : "All"}</option>
        <option value="male">{isAr ? "ذكور" : "Male"}</option>
        <option value="female">{isAr ? "إناث" : "Female"}</option>
      </select>
    </label>
  );
}
