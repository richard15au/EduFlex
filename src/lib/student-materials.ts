import type { Prisma } from "@prisma/client";

type Assignment = { id: string; slug: string | null; title: string; description: string | null };
type Material = {
  id: string; title: string; description: string | null; format: string; weekLabel: string | null;
  externalUrl: string | null; fileName: string | null; fileSizeLabel: string | null; storageKey?: string | null; tags: string[];
};

export interface CourseResource {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  week: string | null;
  assessments: string[];
  href: string | null;
  downloadHref?: string | null;
  file: string | null;
}

export interface MaterialCourse {
  code: string;
  title: string;
  resources: CourseResource[];
}

function weekIn(value: string) {
  const match = /\bweeks?\s*(\d+)(?:\s*(?:to|[-–—])\s*(\d+))?\b/i.exec(value);
  if (!match) return null;
  return match[2] ? `Weeks ${Number(match[1])}–${Number(match[2])}` : `Week ${Number(match[1])}`;
}

function assessmentNumbers(text: string) {
  return Array.from(text.matchAll(/\b(assessment|assignment|milestone)\s*#?\s*(\d+)\b/gi),
    match => `${match[1].toLowerCase()} ${Number(match[2])}`);
}

const formatNames: Record<string, string> = {
  PDF: "PDF", POWERPOINT: "Slides", VIDEO: "Video", DOCUMENT: "Document",
  ARCHIVE: "Archive", CODE_REPO: "Code repository", EXTERNAL_LINK: "Web resource",
};

export function courseResources(course: {
  modulesJson: Prisma.JsonValue; assignments: Assignment[]; materials: Material[];
}): CourseResource[] {
  const rows: CourseResource[] = [];
  if (Array.isArray(course.modulesJson)) {
    for (const [index, module] of course.modulesJson.entries()) {
      if (!module || typeof module !== "object" || Array.isArray(module) ||
          typeof module.weekNumber !== "number" || typeof module.title !== "string" ||
          typeof module.summary !== "string" || !module.summary.trim()) continue;
      rows.push({
        id: `outline-${index}`, title: module.title, description: module.summary, kind: "Week overview",
        week: `Week ${module.weekNumber}`, assessments: [], href: null, file: null,
      });
    }
  }
  for (const material of course.materials) {
    const references = [material.title, material.fileName ?? "", ...material.tags].map(text => text.trim().toLowerCase());
    const numbers = new Set(references.flatMap(assessmentNumbers));
    const assessments = course.assignments.filter(assignment =>
      references.some(ref => ref === assignment.id.toLowerCase() || ref === assignment.slug?.toLowerCase() ||
        ref === assignment.title.toLowerCase()) || assessmentNumbers(assignment.title).some(number => numbers.has(number)));
    const explicitWeek = material.weekLabel?.trim();
    const week = explicitWeek && !/^general(?: resources)?$/i.test(explicitWeek)
      ? weekIn(explicitWeek) ?? explicitWeek
      : references.map(weekIn).find(Boolean) ?? null;
    rows.push({
      id: `material-${material.id}`, title: material.title, description: material.description,
      kind: formatNames[material.format] ?? material.format,
      week, assessments: [...new Set(assessments.map(assignment => assignment.title))],
      href: material.externalUrl && /^https?:\/\//i.test(material.externalUrl) ? material.externalUrl : null,
      downloadHref: material.storageKey ? `/api/materials/${encodeURIComponent(material.id)}/download` : null,
      file: [material.fileName, material.fileSizeLabel].filter(Boolean).join(" · ") || null,
    });
  }
  // The course may contain both a seeded assignment and its portal alias.
  const bySlug = new Map(course.assignments.filter(item => item.slug).map(item => [item.slug, item]));
  for (const assignment of course.assignments) {
    if (!assignment.description?.trim()) continue;
    const alias = /^(.*)-ass(\d+)$/i.exec(assignment.id);
    const original = alias && bySlug.get(`${alias[1]}-a${alias[2]}`);
    if (original && original.id !== assignment.id && original.title === assignment.title && original.description?.trim()) continue;
    rows.push({
      id: `brief-${assignment.id}`, title: assignment.title, description: assignment.description,
      kind: "Assessment overview", week: weekIn(assignment.title),
      assessments: [assignment.title], href: null, file: null,
    });
  }
  return rows;
}

export function materialGroups(resources: CourseResource[], by: "week" | "assessment", search: string, courseName: string) {
  const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const groups = new Map<string, CourseResource[]>();
  for (const resource of resources) {
    const labels = by === "week" ? [resource.week ?? (resource.assessments.length ? "Assessment resources" : "General resources")]
      : resource.assessments.length ? resource.assessments : ["Course resources"];
    const searchable = [courseName, resource.title, resource.description, resource.kind, resource.week, resource.file,
      ...resource.assessments, ...labels].join(" ").toLowerCase();
    if (!words.every(word => searchable.includes(word))) continue;
    for (const label of labels) {
      const group = groups.get(label) ?? [];
      group.push(resource);
      groups.set(label, group);
    }
  }
  const rank = (label: string) => {
    if (label === "General resources" || label === "Course resources") return Infinity;
    if (label === "Assessment resources") return Number.MAX_SAFE_INTEGER;
    return by === "week" ? Number(/^Weeks? (\d+)/.exec(label)?.[1] ?? Number.MAX_SAFE_INTEGER - 1) : 0;
  };
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "en", { numeric: true }));
}
