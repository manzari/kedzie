export function checkShrink(
  counts: Record<string, number>,
  previous: Record<string, number> | undefined,
  allowShrink: boolean | undefined,
): void {
  if (allowShrink) return;
  const problems: string[] = [];
  for (const [id, n] of Object.entries(counts)) {
    if (n === 0) problems.push(`${id}: 0 entries`);
    const prev = previous?.[id];
    if (prev && n < prev * 0.9) problems.push(`${id}: ${prev} -> ${n} entries (shrank more than 10%)`);
  }
  if (problems.length) throw new Error(`Shrink guard tripped (use allowShrink / --allow-shrink to override): ${problems.join('; ')}`);
}
