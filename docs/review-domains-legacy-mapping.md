# Review domains — legacy achievements: mapping and migration plan

Status: **study and plan only. Nothing is migrated.** Legacy rows are classified at read time
(`src/lib/achievement-review-domains.ts`, `resolveReviewDomain`); no achievement, attachment or
review record is written, replaced or deleted.

## How a row gets its domain
1. Stored `reviewDomain` (new submissions; validated server-side) wins.
2. Otherwise the first matching rule of the derivation table below (specific evidence before generic).
3. No match → *unclassified* → visible to admin only (no supervisor sees it).

## Mapping table (existing values → seven domains)

| Existing value (field) | Domain | Certainty |
|---|---|---|
| `inferredField`/`domain`/`olympiadField` = `english`, `english_language`; `achievementType` = `ielts`, `toefl`; name `super_speller` | english | high |
| `sports`; names `swimming`, `karate`, `football`, `volleyball`, `badminton`, `padel` | sportsArts / physical_sports | high |
| `arts`, `art`, `music`, `fine_arts` | sportsArts (no sub-category) | medium — sub-category must be set by a person |
| `informatics`, `robotics`, `technology_innovation`, `cybersecurity`, `technology`, `innovation_inventions`, `science_engineering`, `specifications_quality`, `artificial_intelligence`; names `bebras`, `wro`, `f1_schools`, hackathons; classification `technical` (generic) | technical | high (field) / medium (classification only) |
| `mathematics`, `math`; names `kangaroo`, `kaust_math` | math | high |
| `arabic_language`, `arabic`; name `arabic_reading` | arabic | medium — the free-text inference maps the word "reading/قراءة" to `arabic_language`, so a general (non-Arabic) reading achievement can land here |
| `science`, `physics`, `chemistry`, `biology`, `scientific_research`, `space`, `stem`, `gifted`, `academic_development`; classification `academic`/`research`; type `olympiad` (generic) | science | high (field) / medium (generic) |
| `cultural`, `social_work_excellence`; classification `cultural`, `volunteer`; name `social_volunteer_programs` | cultural | medium |
| everything else (`other`, `general_talent`, `excellence`, `general`, empty, qudrat/mawhiba tests without a field …) | unclassified (admin only) | — |

Known ambiguous legacy cases that need a human look: general reading (arabic vs cultural),
"gifted"/"academic_development" (science vs other), volunteering (cultural), arts/music rows
(sub-category), olympiads with no field (science by default).

## Proposed migration (NOT executed — needs separate approval)
1. **Read-only dry run** on a copy/replica: count rows per derived domain, list *unclassified* and the medium-certainty buckets. Output: CSV of ids + proposed domain (no names).
2. **Review**: admin spot-checks the medium/unclassified buckets; decide per bucket.
3. **Optional backfill** (only if wanted): a script that sets `reviewDomain` / `reviewSubcategory` **only** where unset, for high-certainty rows, in batches, with `--dry-run` default, a rollback list of touched ids, and no change to status, attachments, scores or review history. Same pattern as `scripts/backfill-achievement-categories.ts`.
4. Keep the derivation in place afterwards (it is the fallback and costs nothing).

## Risks
- Derived domains can disagree with what a reviewer would choose; the stored value (new submissions) removes the guess, and admins see everything regardless.
- Unclassified rows are invisible to every supervisor until classified — expect a backlog for admins at launch; check the count first.
- Students pick the domain on new submissions; a wrong pick routes the item to the wrong supervisor (the admin can see it; there is no reassignment UI in this change).

## Supervisors (five roles)
| username | role | domains |
|---|---|---|
| `supervisor.sports` | sportsReviewer | sportsArts (physical sports + arts + music sub-categories) |
| `supervisor.science` | scienceReviewer | science, math |
| `supervisor.culture` | culturalArabicReviewer | cultural, arabic |
| `supervisor.english` | englishReviewer | english |
| `supervisor.technical` | technicalReviewer | technical |

The admin sees every domain and is the only one responsible for *unclassified* rows. Accounts are
created by `scripts/seed-domain-reviewers.ts` with the shared initial password taken only from the
`SUPERVISOR_INITIAL_PASSWORD` environment variable (never stored in code or docs); first login forces a change.
