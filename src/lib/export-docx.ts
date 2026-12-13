import { Document, HeadingLevel, Packer, Paragraph, ShadingType, TextRun } from "docx";

function parseInlineRuns(text: string): TextRun[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return tokens.map((token) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return new TextRun({ text: token.slice(2, -2), bold: true });
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return new TextRun({
        text: token.slice(1, -1),
        font: "Consolas",
        size: 20,
      });
    }
    return new TextRun({ text: token });
  });
}

function markdownToParagraphs(markdown: string): Paragraph[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const paragraphs: Paragraph[] = [];
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 20, after: 20 },
          shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
          children: [
            new TextRun({
              text: rawLine || " ",
              font: "Consolas",
              size: 19,
              color: "0F172A",
            }),
          ],
        })
      );
      continue;
    }

    if (!trimmed) continue;

    if (trimmed.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 80 },
          children: parseInlineRuns(trimmed.slice(4)),
        })
      );
    } else if (trimmed.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 100 },
          children: parseInlineRuns(trimmed.slice(3)),
        })
      );
    } else if (trimmed.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 260, after: 120 },
          children: parseInlineRuns(trimmed.slice(2)),
        })
      );
    } else if (/^[-*]\s+/.test(trimmed)) {
      paragraphs.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { before: 40, after: 60 },
          children: parseInlineRuns(trimmed.replace(/^[-*]\s+/, "")),
        })
      );
    } else {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 60, after: 100 },
          children: parseInlineRuns(trimmed),
        })
      );
    }
  }

  return paragraphs;
}

export async function downloadMaterialDocx(input: {
  title: string;
  course: string;
  courseName: string;
  week?: number;
  date: string;
  description: string;
}): Promise<string> {
  const safeName =
    input.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "study-material";

  const metaLine = [
    `${input.course} — ${input.courseName}`,
    input.week ? `Week ${input.week}` : null,
    input.date,
  ]
    .filter(Boolean)
    .join("  |  ");

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            spacing: { after: 80 },
            children: [new TextRun({ text: input.title, bold: true, color: "1A3A9E" })],
          }),
          new Paragraph({
            spacing: { after: 240 },
            children: [new TextRun({ text: metaLine, color: "64748B", size: 20 })],
          }),
          ...markdownToParagraphs(input.description),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const fileName = `${safeName}.docx`;
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return fileName;
}
