import type { DocumentSummary } from './documentsServices'

const documentStatusLabels = { queued: 'Queued', processing: 'Processing', completed: 'Completed', failed: 'Failed' }

export default function DocumentStatus({ document }: { document: DocumentSummary }) {
  const color = document.status === 'failed' ? 'bg-destructive/10 text-destructive'
    : document.status === 'completed' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${color}`}>
        {documentStatusLabels[document.status]}
      </span>
      {document.status === 'processing' && (
        <>
          <progress
            className="h-3.5 w-12 appearance-none overflow-hidden rounded-full bg-muted-foreground
              [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary
              [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-primary forced-colors:appearance-auto"
            aria-label="Processing progress"
            max={100}
            value={document.progress}
          />
          <span className="text-xs tabular-nums">{document.progress}%</span>
        </>
      )}
    </div>
  )
}
