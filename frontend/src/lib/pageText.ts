/** What a shop wrote on a page, as blocks: "# " starts a heading, "- " a list, an empty line a new paragraph. */
export type TextBlock = { kind: 'heading' | 'text'; text: string } | { kind: 'list'; items: string[] }

export function textBlocks(body: string): TextBlock[] {
  const blocks: TextBlock[] = []
  let open = false // the last block still takes lines
  for (const line of body.split('\n')) {
    const last = blocks[blocks.length - 1]
    if (!line.trim()) open = false
    else if (/^#+\s+/.test(line)) {
      blocks.push({ kind: 'heading', text: line.replace(/^#+\s+/, '').trim() })
      open = false
    } else if (/^-\s+/.test(line)) {
      const item = line.replace(/^-\s+/, '').trim()
      if (open && last?.kind === 'list') last.items.push(item)
      else blocks.push({ kind: 'list', items: [item] })
      open = true
    } else if (open && last?.kind === 'text') last.text += `\n${line}`
    else {
      blocks.push({ kind: 'text', text: line })
      open = true
    }
  }
  return blocks
}

/** The words, with each web address apart, so it can be a link. A full stop after an address is not part of it. */
export function withLinks(text: string): { text: string; href?: string }[] {
  return text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/g)
    .filter(Boolean)
    .map((part) => (/^https?:\/\//.test(part) ? { text: part, href: part } : { text: part }))
}
