"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { DomainRow, DomainStats } from "@/lib/admin-domain-distribution";

type Props = { rows: DomainRow[]; stats: DomainStats; isAr: boolean };

const num = (n: number): string => n.toLocaleString("en-US");
const share = (part: number, whole: number): number => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
/** The review list, filtered by one domain (or "unclassified"). Opening it changes nothing. */
const listHref = (domain: string): string => `/admin/achievements/review?domain=${encodeURIComponent(domain)}`;

const Kpi = ({ label, value, href, tone }: { label: string; value: string; href?: string; tone: string }) => {
  const body = (
    <>
      <span className="block text-xs font-medium text-text-light">{label}</span>
      <bdi className={`mt-1 block text-2xl font-extrabold tabular-nums md:text-3xl ${tone}`}>{value}</bdi>
    </>
  );
  const base = "block rounded-xl border border-gray-100 bg-background-soft px-4 py-3";
  return href ? (
    <Link href={href} className={`${base} transition hover:border-primary/30 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary`}>
      {body}
    </Link>
  ) : (
    <div className={base}>{body}</div>
  );
};

/** Horizontal bars for the nine main domains; domains with no achievements stay visible. */
const AchievementDomainCard = ({ rows, stats, isAr }: Props) => {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const top = Math.max(0, ...rows.map((r) => r.count));
  const classifiedShare = share(stats.classified, stats.total);
  const unknownTotal = stats.unknownStored.reduce((sum, u) => sum + u.count, 0);

  // bars grow from zero once, after the first paint
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:p-6 lg:col-span-2">
      <h3 className="text-lg font-extrabold text-text md:text-xl">
        {isAr ? "الإنجازات حسب المجال" : "Achievements by domain"}
      </h3>
      <p className="mt-1 text-xs text-text-light">
        {isAr
          ? "جميع السنوات الدراسية. اضغط على المجال لعرض إنجازاته."
          : "All academic years. Select a domain to open its achievements."}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={isAr ? "إجمالي الإنجازات" : "Total achievements"} value={num(stats.total)} tone="text-primary" />
        <Kpi label={isAr ? "المصنّفة" : "Classified"} value={num(stats.classified)} tone="text-primary" />
        <Kpi
          label={isAr ? "دون مجال" : "Without a domain"}
          value={num(stats.unclassified)}
          href={listHref("unclassified")}
          tone="text-secondary-dark"
        />
        <Kpi label={isAr ? "نسبة التصنيف" : "Classified share"} value={`${classifiedShare}%`} tone="text-primary" />
      </div>

      <ul className="mt-5 space-y-1">
        {rows.map((r) => {
          const label = isAr ? r.labelAr : r.labelEn;
          const isTop = top > 0 && r.count === top;
          return (
            <li key={r.key} data-domain={r.key}>
              <Link
                href={listHref(r.key)}
                aria-label={`${label}: ${r.count} (${r.percent}%)`}
                className="group relative block rounded-lg px-2 py-2 transition-colors hover:bg-background-soft focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <span className={`truncate text-sm ${isTop ? "font-extrabold text-primary" : "font-semibold text-text"}`}>
                    {label}
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2">
                    <bdi className="text-base font-bold tabular-nums text-text">{num(r.count)}</bdi>
                    <bdi className="w-12 text-end text-xs tabular-nums text-text-light">{r.percent}%</bdi>
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${
                      isTop
                        ? "bg-gradient-to-l from-primary via-primary to-secondary"
                        : "bg-gradient-to-l from-primary to-primary-light"
                    }`}
                    style={{ width: shown ? `${(r.count / max) * 100}%` : "0%" }}
                  />
                </div>
                {/* stays on this row's own text line, so neighbouring numbers are never covered */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-text px-3 py-1 text-xs font-medium text-white shadow-md md:group-hover:block md:group-focus-visible:block"
                >
                  {label} · <bdi>{num(r.count)}</bdi> · <bdi>{r.percent}%</bdi>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-gray-100 pt-3 text-xs text-text-light">
        <span>
          {isAr ? "المصنّفة: " : "Classified: "}
          <bdi className="font-bold text-text">{num(stats.classified)}</bdi>
        </span>
        <span>
          {isAr ? "دون مجال: " : "Without a domain: "}
          <bdi className="font-bold text-text">{num(stats.unclassified)}</bdi>
        </span>
        {unknownTotal > 0 ? (
          <span>
            {isAr ? "قيم غير معروفة: " : "Unknown values: "}
            <bdi className="font-bold text-text">{num(unknownTotal)}</bdi>
          </span>
        ) : null}
        <span>
          {isAr ? "الإجمالي: " : "Total: "}
          <bdi className="font-bold text-text">{num(stats.total)}</bdi>
        </span>
        <span>{isAr ? "نسب المجالات محسوبة من المصنّفة." : "Domain percentages are of the classified."}</span>
      </div>
      {stats.unknownStored.length > 0 ? (
        <p className="mt-1 text-xs text-amber-700">
          {isAr ? "قيم مجال غير معروفة (غير محتسبة): " : "Unknown stored domain values (not counted): "}
          <bdi>{stats.unknownStored.map((u) => `${u.key} (${u.count})`).join(", ")}</bdi>
        </p>
      ) : null}
    </section>
  );
};

export default AchievementDomainCard;
