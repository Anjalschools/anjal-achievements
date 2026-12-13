import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import {
  buildAchievementImageR2Key,
  buildR2PublicObjectUrl,
  getR2BucketName,
  getR2Client,
  isR2Configured,
} from "@/lib/r2";
import { sniffImageType } from "@/lib/uploads/image-sniff";
import { getCurrentDbUser } from "@/lib/auth";
import { jsonInternalServerError } from "@/lib/api-safe-response";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

type UploadOkBody = {
  ok: true;
  url: string;
  publicId: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
  originalFilename: string;
  provider: "r2";
};

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentDbUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized - Please login" }, { status: 401 });
    }

    const limited = await checkRateLimit(request, "/api/uploads/image");
    if (limited) return limited;

    if (!isR2Configured()) {
      return NextResponse.json(
        { error: "Image upload is not configured on the server" },
        { status: 503 }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing file field" }, { status: 400 });
    }

    const mime = (file.type || "").trim().toLowerCase();
    if (!mime.startsWith("image/") || !ALLOWED_IMAGE_MIMES.has(mime)) {
      return NextResponse.json(
        { error: "Unsupported image type. Use JPEG, PNG, WebP, or GIF." },
        { status: 400 }
      );
    }

    const size = file.size;
    if (size <= 0) {
      return NextResponse.json({ error: "Empty file" }, { status: 400 });
    }
    if (size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be 5MB or smaller" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const sniffed = sniffImageType(buffer);
    if (!sniffed) {
      return NextResponse.json(
        { error: "File content is not a valid JPEG, PNG, WebP, or GIF image" },
        { status: 400 }
      );
    }

    const key = buildAchievementImageR2Key(sniffed.ext, String((user as { _id?: unknown })._id ?? ""));
    await getR2Client().send(
      new PutObjectCommand({
        Bucket: getR2BucketName(),
        Key: key,
        Body: buffer,
        ContentType: sniffed.mime,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );

    const body: UploadOkBody = {
      ok: true,
      url: buildR2PublicObjectUrl(key),
      publicId: key,
      width: 0,
      height: 0,
      bytes: size,
      format: sniffed.ext.slice(1),
      originalFilename: file.name || "image",
      provider: "r2",
    };

    return NextResponse.json(body);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("[R2]")) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("uploads/image:", error);
    return jsonInternalServerError(error);
  }
}
