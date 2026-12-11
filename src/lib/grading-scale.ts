// KOI Bachelor of Information Technology subject outline, section 2.8.
export const gradingScale = [
  { code: "HD", name: "High Distinction", minimum: 85, range: "85–100%", description: "Outstanding performance; comprehensive understanding of subject matter." },
  { code: "DI", name: "Distinction", minimum: 75, range: "75–<85%", description: "Excellent performance; substantial understanding and analytical ability." },
  { code: "CR", name: "Credit", minimum: 65, range: "65–<75%", description: "Very good performance; clear understanding of core concepts." },
  { code: "P", name: "Pass", minimum: 50, range: "50–<65%", description: "Satisfactory performance; meets minimum learning outcomes." },
  { code: "F", name: "Fail", minimum: 0, range: "0–<50%", description: "Unsatisfactory performance; fails to demonstrate minimum learning outcomes." },
] as const;

export function assessmentBand(score: number, maximum: number) {
  if (!Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0 || score < 0 || score > maximum) return null;
  const percentage = (score / maximum) * 100;
  // Decimal marks can land a floating-point step below an exact boundary.
  const tolerance = Number.EPSILON * percentage;
  return gradingScale.find(band => percentage + tolerance >= band.minimum)?.code ?? null;
}
