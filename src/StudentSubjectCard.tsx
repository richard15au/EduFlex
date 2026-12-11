"use client";

import type { ReactNode } from "react";

interface StudentSubjectCardProps {
  code: string;
  title: string;
  term?: string;
  detail: string;
  icon: ReactNode;
  accentColor?: string;
  onSelect: () => void;
}

export default function StudentSubjectCard({
  code,
  title,
  term,
  detail,
  icon,
  accentColor = "#2563eb",
  onSelect,
}: StudentSubjectCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex min-h-28 w-full items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-800 dark:bg-[#131b2e] dark:hover:border-blue-700 sm:p-5"
    >
      <span
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
        style={{ color: accentColor }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold tracking-wide text-gray-500 dark:text-gray-400">{code}{term ? ` · ${term}` : ""}</span>
        <span className="mt-1 block break-words font-semibold text-gray-900 dark:text-white">{title}</span>
        <span className="mt-1 block text-sm text-gray-600 dark:text-gray-400">{detail}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-xl text-gray-400 transition group-hover:translate-x-1 group-hover:text-blue-600">→</span>
    </button>
  );
}
