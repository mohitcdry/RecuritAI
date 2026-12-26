import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useLoad, type Detail } from './api'
import { Actions, Button, button, Dialog, Problem } from './ui'

type Page = { kind: 'pdf' | 'word'; blocks: { kind: 'title' | 'heading' | 'item' | 'text' | 'table'; text?: string; rows?: string[][] }[] }

/** Reads resumes one after the other without downloading them. `more` adds a link to the open person. */
export default function ResumeWindow(props: { ids: number[]; start: number; onClose: () => void; more?: (id: number) => ReactNode }) {
  const { ids, onClose, more } = props
  const [id, setId] = useState(props.start)
  const { data: person, error } = useLoad<Detail>(`/applications/${id}`)
  const page = useLoad<Page>(`/applications/${id}/resume/page`)
  const place = ids.indexOf(id)
  const step = (by: number) => ids[place + by] !== undefined && setId(ids[place + by])

  return (
    <Dialog title="Resume" wide onClose={onClose}>
      <header
        className="border-b border-line bg-white px-6 py-4"
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') step(-1)
          if (event.key === 'ArrowRight') step(1)
        }}
      >
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg">{person?.candidate.name ?? 'Loading'}</h2>
            <p className="text-soft">
              {person && [
                person.score === null ? 'No score yet' : `${person.score} out of 100`,
                person.candidate.email,
                person.candidate.phone,
              ].filter(Boolean).join(', ')}
            </p>
          </div>
          <Button variant="icon" aria-label="Close" onClick={onClose}><X size={20} aria-hidden /></Button>
        </div>
        <Actions>
          {ids.length > 1 && (
            <>
              <Button disabled={place < 1} onClick={() => step(-1)}><ChevronLeft size={18} aria-hidden /> Previous</Button>
              <Button disabled={place === ids.length - 1} onClick={() => step(1)}>Next <ChevronRight size={18} aria-hidden /></Button>
              <span className="text-soft">{place + 1} of {ids.length}</span>
            </>
          )}
          <span className="flex-1" />
          <a className={button()} href={`/api/applications/${id}/resume`}><Download size={18} aria-hidden /> Download</a>
          {more?.(id)}
        </Actions>
      </header>
      {page.data?.kind === 'pdf' ? (
        <iframe key={id} title="Resume" className="min-h-0 flex-1" src={`/api/applications/${id}/resume?show=true`} />
      ) : (
        <div key={id} className="min-h-0 flex-1 overflow-y-auto p-6 max-sm:p-3" tabIndex={0} role="region" aria-label="Resume text">
          <Problem>{page.error ?? error}</Problem>
          {page.data && (
            <>
              <article className="rounded-lg border border-line bg-white px-10 py-8 text-base wrap-anywhere max-sm:px-5">
                {page.data.blocks.map((block, index) => <Block key={index} {...block} />)}
                {!page.data.blocks.length && <p>This file has no text. It may be a picture. Download it to see it.</p>}
              </article>
              <p className="mt-3 text-note text-soft">This shows the text of the Word file. Download it to see pictures and the exact layout.</p>
            </>
          )}
        </div>
      )}
    </Dialog>
  )
}

function Block({ kind, text, rows }: Page['blocks'][number]) {
  if (kind === 'title') return <h3 className="mb-2 text-2xl font-semibold">{text}</h3>
  if (kind === 'heading') return <h4 className="mt-5 mb-1 text-lg font-semibold">{text}</h4>
  if (kind === 'item') return <p className="ml-5 list-item list-disc">{text}</p>
  if (kind === 'text') return <p className="mb-2 whitespace-pre-line">{text}</p>
  return (
    <table className="my-3">
      <tbody>
        {rows!.map((row, i) => <tr key={i}>{row.map((cell, n) => <td key={n} className="whitespace-pre-line">{cell}</td>)}</tr>)}
      </tbody>
    </table>
  )
}
