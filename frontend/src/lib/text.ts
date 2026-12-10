/** Ends a sentence with a full stop, unless it already ends with one (a shop called "Chai & Clay Co."). */
export function endSentence(text: string): string {
  const t = text.trimEnd()
  return /[.!?]$/.test(t) ? t : `${t}.`
}
