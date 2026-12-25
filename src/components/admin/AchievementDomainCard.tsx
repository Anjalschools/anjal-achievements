import type { DomainRow, DomainStats } from "@/lib/admin-domain-distribution";

type Props = { rows: DomainRow[]; stats: DomainStats; isAr: boolean };

/** Horizontal bars for the nine main domains; domains with no achievements stay visible. */
const AchievementDomainCard = ({ rows, stats, isAr }: Props) => {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:p-6 lg:col-span-2">
      <h3 className="mb-4 text-base font-bold text-text">
        {isAr ? "الإنجازات حسب المجال" : "Achievements by domain"}
      </h3>
      <ul className="space-y-2.5">
        {rows.map((r) => {
          const label = isAr ? r.labelAr : r.labelEn;
          return (
            <li key={r.key} data-domain={r.key} title={`${label}: ${r.count} (${r.percent}%)`}>
              <div className="mb-1 flex justify-between gap-2 text-xs font-medium text-text">
                <span className="truncate">{label}</span>
                <span className="shrink-0 text-text-light">
                  <bdi className="font-semibold text-text">{r.count}</bdi> <bdi>({r.percent}%)</bdi>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-primary/80 transition-all"
                  style={{ width: `${(r.count / max) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-text-light">
        {isAr
          ? `جميع السنوات الدراسية. المصنّفة: ${stats.classified} من ${stats.total}، ودون مجال: ${stats.unclassified}. النسب من المصنّفة.`
          : `All academic years. Classified: ${stats.classified} of ${stats.total}; without a domain: ${stats.unclassified}. Percentages are of the classified.`}
      </p>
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
