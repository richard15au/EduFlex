import { NextResponse } from "next/server";
import path from "path";
import crypto from "crypto";
import { getServerSession } from "@/src/actions/auth";
import { uploadObjectToPrimaryStorage } from "@/src/lib/object-storage";

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const ALLOWED_EXTENSION_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: "No file uploaded." }, { status: 400 });
    }

    if (file.size <= 0) {
      return NextResponse.json({ success: false, error: "Uploaded file is empty." }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json({ success: false, error: "File exceeds 50 MB limit." }, { status: 400 });
    }

    const originalName = path.basename(file.name || "submission.pdf");
    const ext = path.extname(originalName).toLowerCase();
    const mimeType = ALLOWED_EXTENSION_MIME_MAP[ext];
    if (!mimeType) {
      return NextResponse.json(
        { success: false, error: `Unsupported file type (${ext || "unknown"}). Allowed: PDF, DOCX, DOC, ZIP, TXT, PNG, JPG.` },
        { status: 400 }
      );
    }

    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storageKey = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;

    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = await uploadObjectToPrimaryStorage({
      key: storageKey,
      body: buffer,
      contentType: mimeType,
      metadata: {
        uploadedBy: session.user.id,
        originalName: safeName,
      },
    });

    return NextResponse.json({
      success: true,
      storageKey: stored.storageKey,
      provider: stored.provider,
      sha256: stored.sha256,
      fileName: originalName,
      fileSizeBytes: file.size,
      fileSizeLabel: formatBytes(file.size),
      mimeType,
    });
  } catch (err) {
    console.error("[POST /api/submissions/upload] Error:", err);
    return NextResponse.json({ success: false, error: "Failed to store uploaded file." }, { status: 500 });
  }
}
