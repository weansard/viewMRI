import { useCallback, useEffect, useState } from 'react'
import type { StudySummary } from '../../../shared/types'
import { assetUrl, formatStudyDate } from '../../../shared/types'
import { Logo } from './Logo'
import { maskPhi, usePrivacyMode } from '../lib/privacy'

type Props = {
  onOpenStudy: (id: string) => void
}

export function StudyLibrary({ onOpenStudy }: Props) {
  const [studies, setStudies] = useState<StudySummary[]>([])
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const { privacy, togglePrivacy } = usePrivacyMode()

  const refresh = useCallback(async () => {
    const list = await window.vmri.listStudies()
    setStudies(list)
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        await refresh()
      } finally {
        setLoading(false)
      }
    })()
  }, [refresh])

  async function importFromBrowse() {
    const folder = await window.vmri.pickFolder()
    if (!folder) return

    setImporting(true)
    setError(null)
    setStatus(`Adding from ${folder}…`)

    try {
      const data = await window.vmri.importStudy(folder)
      if (!data.ok || !data.id) {
        setError(data.error || 'Could not add scan')
        setStatus(null)
        return
      }
      setStatus(
        `Added ${data.series ?? '?'} series / ${data.slices ?? '?'} slices`
      )
      await refresh()
      onOpenStudy(data.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add scan')
      setStatus(null)
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="flex h-full flex-col bg-black text-neutral-100">
      <div className="mx-auto flex w-full max-w-5xl min-h-0 flex-1 flex-col px-6 py-6">
        {/* Logo */}
        <header className="shrink-0">
          <Logo size="lg" />
          <p className="mt-1.5 text-sm text-neutral-500">
            Your local MRI library
          </p>
        </header>

        {/* Actions */}
        <section className="mt-8 shrink-0">
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-neutral-600">
            Actions
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void importFromBrowse()}
              disabled={importing}
              className="rounded-md bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {importing ? 'Adding…' : 'Add scan…'}
            </button>
            <button
              type="button"
              onClick={togglePrivacy}
              className={`rounded-md border px-3 py-2 text-sm transition ${
                privacy
                  ? 'border-white bg-white text-black'
                  : 'border-neutral-700 text-neutral-300 hover:border-neutral-500 hover:text-white'
              }`}
            >
              {privacy ? 'Privacy on' : 'Privacy'}
            </button>
            <span className="text-sm text-neutral-600">
              Choose a disc, drive, or DICOM folder
            </span>
          </div>
          {(status || error) && (
            <p
              className={`mt-3 text-sm ${error ? 'text-red-400' : 'text-neutral-500'}`}
            >
              {error || status}
            </p>
          )}
        </section>

        {/* Library */}
        <section className="mt-10 flex min-h-0 flex-1 flex-col">
          <h2 className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-neutral-600">
            Library ({studies.length})
          </h2>

          <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <p className="text-sm text-neutral-500">Loading…</p>
            ) : studies.length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-800 px-6 py-14 text-center text-sm text-neutral-500">
                No scans yet.{' '}
                <button
                  type="button"
                  onClick={() => void importFromBrowse()}
                  disabled={importing}
                  className="text-neutral-300 underline underline-offset-2 hover:text-white disabled:opacity-40"
                >
                  Add a disc or folder
                </button>
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {studies.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onOpenStudy(s.id)}
                      className="flex w-full gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-3 text-left transition hover:border-neutral-600 hover:bg-neutral-900"
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-neutral-900">
                        {s.thumbnail ? (
                          <img
                            src={assetUrl(s.id, s.thumbnail)}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 py-0.5">
                        <p className="truncate text-sm font-medium text-white">
                          {s.studyDescription || 'Untitled study'}
                        </p>
                        <p className="mt-0.5 truncate text-sm text-neutral-400">
                          {maskPhi(s.patientName, privacy) || 'Unknown patient'}
                        </p>
                        <p className="mt-1 text-xs text-neutral-600">
                          {formatStudyDate(s.studyDate)} · {s.seriesCount}{' '}
                          series · {s.sliceCount} slices
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
