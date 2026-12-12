import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import User from "@/models/User";
import { publicStudentPhoto } from "@/lib/public-student-photo";
import { blockIneligibleStudentOnPublicCommunityApi } from "@/lib/alumni/public-community-session-guard";
import { mongoMatchAlumniGraduationYearEquals, normalizeGraduationYearToNumber } from "@/lib/alumni/graduation-year-normalize";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }) {
  try {
    const blocked = await blockIneligibleStudentOnPublicCommunityApi();
    if (blocked) return blocked;
    const { year } = await params;
    const y = normalizeGraduationYearToNumber(year);
    if (y == null) return NextResponse.json({ error: "INVALID_YEAR" }, { status: 400 });
    const yearMatch = mongoMatchAlumniGraduationYearEquals(y);
    if (!yearMatch) return NextResponse.json({ error: "INVALID_YEAR" }, { status: 400 });

    await connectDB();
    const rows = await User.find({
      accountType: "alumni",
      "alumniProfile.privacySettings.publicProfile": { $ne: false },
      ...yearMatch,
    })
      .select("fullName alumniProfile.universityName alumniProfile.currentCompany alumniProfile.major")
      .limit(48)
      .lean();

    return NextResponse.json({
      ok: true,
      year: y,
      items: rows.map((row: any) => ({
        id: row._id.toString(),
        fullName: row.fullName || "",
        universityName: row.alumniProfile?.universityName || "",
        company: row.alumniProfile?.currentCompany || "",
        major: row.alumniProfile?.major || "",
        profilePhoto: publicStudentPhoto(row),
      })),
    });
  } catch (error) {
    console.error("[GET /api/public/alumni-cohorts/[year]]", error);
    return NextResponse.json({ error: "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}
