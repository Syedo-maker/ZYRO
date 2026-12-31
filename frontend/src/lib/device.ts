/** "Chrome on Windows", from what a browser says it is. Null when it says nothing we know. */
export function deviceName(userAgent: string | null): string | null {
  if (!userAgent) return null
  const first = (names: [RegExp, string][]) => names.find(([test]) => test.test(userAgent))?.[1]
  // The order matters: Edge and Opera also say Chrome, Chrome also says Safari, Android also says Linux.
  const browser = first([[/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\//, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])
  const system = first([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'Mac'], [/CrOS/, 'Chromebook'], [/Linux/, 'Linux']])
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? null)
}
