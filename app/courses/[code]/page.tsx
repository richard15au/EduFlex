import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";

interface CoursePageProps {
  params: Promise<{ code: string }>;
}

async function getPublicCourse(code: string) {
  try {
    return await prisma.course.findFirst({
      where: { code: { equals: code.trim(), mode: "insensitive" } },
      select: {
        code: true,
        title: true,
        faculty: true,
        term: true,
        academicYear: true,
        description: true,
        status: true,
        instructor: { select: { name: true } },
      },
    });
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { code } = await params;
  const course = await getPublicCourse(code);
  const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://eduflex.richv.win";

  if (!course) {
    return {
      title: `${code.toUpperCase()} — Course Overview`,
    };
  }

  const title = `${course.code}: ${course.title}`;
  const description =
    course.description ||
    `Explore ${course.code} (${course.title}) on EduFlex — a lightweight course management tool for higher education.`;

  return {
    title,
    description,
    alternates: {
      canonical: `${siteUrl}/courses/${course.code.toLowerCase()}`,
    },
    openGraph: {
      title: `${title} | EduFlex LMS`,
      description,
      url: `${siteUrl}/courses/${course.code.toLowerCase()}`,
    },
  };
}

export default async function PublicCoursePage({ params }: CoursePageProps) {
  const { code } = await params;
  const course = await getPublicCourse(code);

  if (!course) {
    notFound();
  }

  const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://eduflex.richv.win";
  const courseSchema = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: `${course.code} — ${course.title}`,
    courseCode: course.code,
    description:
      course.description ||
      `${course.code} (${course.title}) offered through EduFlex LMS.`,
    provider: {
      "@type": "Organization",
      name: "EduFlex",
      sameAs: siteUrl,
    },
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(courseSchema) }}
      />
      <div className="max-w-3xl mx-auto px-6 py-16 space-y-8">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="text-sm font-semibold text-[#1a3a9e] hover:underline"
          >
            ← Back to EduFlex
          </Link>
          <Link
            href="/login"
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-[#1a3a9e] hover:bg-[#102d80] transition-colors"
          >
            Log in to Portal
          </Link>
        </div>

        <article className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#1a3a9e]">
              {course.code}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              {course.faculty}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
              {course.term} {course.academicYear}
            </span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            {course.code}: {course.title}
          </h1>

          <p className="text-base text-slate-600 leading-relaxed">
            {course.description ||
              `${course.title} is delivered on EduFlex, a lightweight web-based course management tool supporting coursework, assessments, quizzes, and role-based portals for students and staff.`}
          </p>

          {course.instructor?.name && (
            <div className="pt-4 border-t border-slate-100 text-sm text-slate-600">
              <span className="font-semibold text-slate-800">Unit Coordinator:</span>{" "}
              {course.instructor.name}
            </div>
          )}

          <div className="pt-4">
            <Link
              href="/login"
              className="inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#1a3a9e] hover:bg-[#102d80] transition-colors"
            >
              Sign in to access course materials &amp; assessments →
            </Link>
          </div>
        </article>
      </div>
    </main>
  );
}
