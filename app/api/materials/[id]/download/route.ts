import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { getObjectFromPrimaryStorage } from "@/src/lib/object-storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const material = await prisma.learningMaterial.findUnique({
      where: { id },
      select: {
        id: true,
        courseId: true,
        title: true,
        fileName: true,
        mimeType: true,
        storageKey: true,
        isPublished: true,
      },
    });

    if (!material || !material.storageKey) {
      return NextResponse.json({ error: "Uploaded file not found for this material." }, { status: 404 });
    }

    if (session.user.role === "student") {
      const enrolled = await prisma.enrollment.findFirst({
        where: {
          studentId: session.user.id,
          courseId: material.courseId,
          status: { in: ["ENROLLED", "COMPLETED"] },
        },
        select: { id: true },
      });
      if (!enrolled || !material.isPublished) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const stored = await getObjectFromPrimaryStorage(material.storageKey);
    if (!stored) {
      return NextResponse.json({ error: "Stored file not found in object storage." }, { status: 404 });
    }
    const downloadName = (material.fileName || material.storageKey).replace(/["\r\n]/g, "");

    return new NextResponse(new Uint8Array(stored.bytes), {
      status: 200,
      headers: {
        "Content-Type": material.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${downloadName}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (error) {
    console.error("[api/materials/[id]/download error]:", error);
    return NextResponse.json({ error: "Unable to download file." }, { status: 500 });
  }
}
