import type { AdminManageableRole } from "@/lib/admin-users-constants";

/** Maps stored roles to Arabic/English admin UI labels (aligned with platform roles). */
export const adminRoleLabel = (role: string, isAr: boolean): string => {
  const m: Record<string, [string, string]> = {
    student: ["طالب", "Student"],
    admin: ["مدير نظام", "Admin"],
    supervisor: ["مشرف", "Supervisor"],
    teacher: ["رائد نشاط", "Activity leader"],
    schoolAdmin: ["مدير مدرسة", "School admin"],
    judge: ["محكم", "Judge"],
    alumniAdmin: ["مسؤول منصة الخريجين", "Alumni platform admin"],
    partnershipSupervisor: ["مشرف التدريب والشراكات", "Partnership supervisor"],
    trainingInstitution: ["مسؤول مؤسسة التدريب", "Training institution admin"],
    sportsReviewer: ["مشرف الإنجازات الرياضية", "Sports achievements reviewer"],
    culturalArabicReviewer: ["مشرف الإنجازات الثقافية واللغة العربية", "Cultural & Arabic reviewer"],
    englishReviewer: ["مشرف اللغة الإنجليزية", "English language reviewer"],
    scienceReviewer: ["مشرف العلوم", "Science reviewer"],
    technicalReviewer: ["مشرف المجال التقني", "Technical reviewer"],
    mathReviewer: ["مشرف الرياضيات", "Mathematics reviewer"],
    talentReviewer: ["مشرف الموهبة", "Talent reviewer"],
    studentGuidanceReviewer: ["مشرف الإرشاد الطلابي", "Student guidance reviewer"],
  };
  const p = m[role];
  return p ? (isAr ? p[0] : p[1]) : role;
};

export const adminRoleBadgeClass = (role: string): string => {
  const c: Record<string, string> = {
    student: "bg-sky-100 text-sky-900 ring-sky-200",
    admin: "bg-rose-100 text-rose-900 ring-rose-200",
    supervisor: "bg-indigo-100 text-indigo-900 ring-indigo-200",
    teacher: "bg-amber-100 text-amber-950 ring-amber-200",
    schoolAdmin: "bg-emerald-100 text-emerald-900 ring-emerald-200",
    judge: "bg-violet-100 text-violet-900 ring-violet-200",
    alumniAdmin: "bg-teal-100 text-teal-900 ring-teal-200",
    partnershipSupervisor: "bg-cyan-100 text-cyan-900 ring-cyan-200",
    trainingInstitution: "bg-orange-100 text-orange-900 ring-orange-200",
    sportsReviewer: "bg-lime-100 text-lime-900 ring-lime-200",
    culturalArabicReviewer: "bg-fuchsia-100 text-fuchsia-900 ring-fuchsia-200",
    englishReviewer: "bg-blue-100 text-blue-900 ring-blue-200",
    scienceReviewer: "bg-yellow-100 text-yellow-900 ring-yellow-200",
    technicalReviewer: "bg-slate-100 text-slate-900 ring-slate-200",
    mathReviewer: "bg-red-100 text-red-900 ring-red-200",
    talentReviewer: "bg-purple-100 text-purple-900 ring-purple-200",
    studentGuidanceReviewer: "bg-green-100 text-green-900 ring-green-200",
  };
  return c[role] || "bg-gray-100 text-gray-800 ring-gray-200";
};

export const adminStatusLabel = (status: string, isAr: boolean): string => {
  if (status === "active") return isAr ? "نشط" : "Active";
  if (status === "inactive") return isAr ? "غير نشط" : "Inactive";
  if (status === "suspended") return isAr ? "موقوف" : "Suspended";
  return status;
};

export const adminStatusBadgeClass = (status: string): string => {
  if (status === "active") return "bg-emerald-100 text-emerald-900 ring-emerald-200";
  if (status === "inactive") return "bg-slate-100 text-slate-800 ring-slate-200";
  if (status === "suspended") return "bg-red-100 text-red-900 ring-red-200";
  return "bg-gray-100 text-gray-800 ring-gray-200";
};

export const ROLE_OPTIONS_FOR_FORM: { value: AdminManageableRole; ar: string; en: string }[] = [
  { value: "student", ar: "طالب", en: "Student" },
  { value: "admin", ar: "مدير نظام", en: "Admin" },
  { value: "supervisor", ar: "مشرف", en: "Supervisor" },
  { value: "teacher", ar: "رائد نشاط", en: "Activity leader" },
  { value: "schoolAdmin", ar: "مدير مدرسة", en: "School admin" },
  { value: "judge", ar: "محكم", en: "Judge" },
  { value: "alumniAdmin", ar: "مسؤول منصة الخريجين", en: "Alumni platform admin" },
  { value: "partnershipSupervisor", ar: "مشرف التدريب والشراكات", en: "Partnership supervisor" },
  { value: "trainingInstitution", ar: "مسؤول مؤسسة التدريب", en: "Training institution admin" },
  { value: "sportsReviewer", ar: "مشرف الإنجازات الرياضية", en: "Sports achievements reviewer" },
  { value: "culturalArabicReviewer", ar: "مشرف الإنجازات الثقافية واللغة العربية", en: "Cultural & Arabic reviewer" },
  { value: "englishReviewer", ar: "مشرف اللغة الإنجليزية", en: "English language reviewer" },
  { value: "scienceReviewer", ar: "مشرف العلوم", en: "Science reviewer" },
  { value: "technicalReviewer", ar: "مشرف المجال التقني", en: "Technical reviewer" },
  { value: "mathReviewer", ar: "مشرف الرياضيات", en: "Mathematics reviewer" },
  { value: "talentReviewer", ar: "مشرف الموهبة", en: "Talent reviewer" },
  { value: "studentGuidanceReviewer", ar: "مشرف الإرشاد الطلابي", en: "Student guidance reviewer" },
];
