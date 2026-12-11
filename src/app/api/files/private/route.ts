import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { Readable } from "stream";
import { getCurrentDbUser } from "@/lib/auth";
import { getR2Client, isR2Configured } from "@/lib/r2";
import { canAccessPrivateFile, getPrivateBucketName, parsePrivateFileKey } from "@/lib/storage/private-files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SAFE_INLINE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key")?.trim() || "";
  if (!parsePrivateFileKey(key)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const user = await getCurrentDbUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const viewer = { id: String((user as { _id?: unknown })._id ?? ""), role: (user as { role?: string }).role };
  // Same response for "no access" and "missing" so keys cannot be probed.
  if (!canAccessPrivateFile(viewer, key)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const bucket = getPrivateBucketName();
  if (!bucket || !isR2Configured()) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  try {
    const res = await getR2Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!res.Body || typeof (res.Body as Readable).pipe !== "function") {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    const ct = (res.ContentType || "application/octet-stream").toLowerCase();
    const inline = SAFE_INLINE.has(ct);
    const headers: Record<string, string> = {
      "Content-Type": inline ? ct : "application/octet-stream",
      "Content-Disposition": inline ? "inline" : "attachment",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    };
    if (res.ContentLength) headers["Content-Length"] = String(res.ContentLength);
    return new NextResponse(Readable.toWeb(res.Body as Readable) as ReadableStream<Uint8Array>, { status: 200, headers });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "NoSuchKey") return NextResponse.json({ error: "not_found" }, { status: 404 });
    console.error("[files/private]", name || "error");
    return NextResponse.json({ error: "DOWNLOAD_FAILED" }, { status: 500 });
  }
}
