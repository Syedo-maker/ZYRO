/** One spelling of each tag: "VIP" and "vip" are the same label, and the first one typed wins. */
export function uniqueTags(tags: string[]): string[] {
  const seen = new Map<string, string>();
  for (const t of tags) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  return [...seen.values()];
}
