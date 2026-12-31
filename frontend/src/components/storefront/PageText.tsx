import { Fragment } from 'react'
import { textBlocks, withLinks } from '../../lib/pageText'

const Words = ({ text }: { text: string }) => (
  <>
    {withLinks(text).map((part, i) =>
      part.href ? <a key={i} href={part.href} rel="noopener nofollow" className="text-text underline underline-offset-4">{part.text}</a> : <Fragment key={i}>{part.text}</Fragment>
    )}
  </>
)

/** A page as its shop wrote it. Always shown as text, never as HTML. */
export function PageText({ body }: { body: string }) {
  return (
    <div className="flex flex-col gap-4 break-words text-base leading-relaxed text-text-secondary">
      {textBlocks(body).map((b, i) =>
        b.kind === 'heading' ? (
          <h2 key={i} className="mt-4 font-serif text-3xl leading-none tracking-tight text-text">{b.text}</h2>
        ) : b.kind === 'list' ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((item, j) => <li key={j}><Words text={item} /></li>)}
          </ul>
        ) : (
          <p key={i} className="whitespace-pre-line"><Words text={b.text} /></p>
        )
      )}
    </div>
  )
}
