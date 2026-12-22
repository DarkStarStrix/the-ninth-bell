/** The five combat signs, drawn on a 40-unit square. These are gameplay cues
 * even on systems without a Japanese font. Use the same forms in the lesson. */
const strokes: Record<string, string> = {
  突: 'M19 3l2 3 M5 12V8h30v4 M15 12l-7 6 M24 12l8 5 M5 24h30 M20 18c0 11-5 15-15 19 M21 24q5 10 14 13 M28 20l2 1',
  払: 'M3 13h13 M10 4v31l-5-2 M3 26l14-6 M26 5Q22 22 15 35l19-4 M29 23l7 13',
  重: 'M31 3L9 6 M4 10h32 M9 15h22v11H9z M9 20h22 M20 6v30 M7 31h26 M3 36h34',
  掴: 'M3 13h10 M9 4v32l-4-2 M3 26l10-5 M16 36V6h20v30 M16 34h20 M21 12h10 M26 12v16 M21 20h10 M21 28h11 M31 24l1 1',
  術: 'M10 4L4 11 M11 14L3 24 M8 19v17 M13 14h12 M19 4v32 M15 20l-3 10 M23 20l2 8 M23 6l2 3 M29 7h7 M28 16h10 M33 16v20l-4-2',
};

export function warningMark(sign: string, name: string) {
  const path = strokes[sign];
  if (!path) return name;
  return `<svg viewBox="0 0 40 40" width="1em" height="1em" role="img" aria-label="${name}"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="square"/></svg>`;
}
