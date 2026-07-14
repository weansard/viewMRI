import { useCallback, useEffect, useRef, useState } from 'react'
import type { Study, StudySeries } from '../../../shared/types'
import { assetUrl, formatStudyDate } from '../../../shared/types'
import { Logo } from './Logo'
import { maskPhi, usePrivacyMode } from '../lib/privacy'

type Props = {
  study: Study
  onBack: () => void
}

export function MriViewer({ study, onBack }: Props) {
  const [seriesId, setSeriesId] = useState(study.series[0]?.id ?? '')
  const [sliceIndex, setSliceIndex] = useState(0)
  const [zoom, setZoom] = useState(1)
  const viewportRef = useRef<HTMLDivElement>(null)
  const { privacy, togglePrivacy } = usePrivacyMode()

  const series =
    study.series.find((s) => s.id === seriesId) ?? study.series[0] ?? null

  const patientName = maskPhi(study.patientName, privacy) || 'Unknown'
  const accession = maskPhi(study.accessionNumber, privacy)
  const institution = maskPhi(study.institution, privacy)

  const selectSeries = useCallback((next: StudySeries) => {
    setSeriesId(next.id)
    setSliceIndex(Math.floor(next.sliceCount / 2))
    setZoom(1)
  }, [])

  useEffect(() => {
    if (series) setSliceIndex(Math.floor(series.sliceCount / 2))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const clampSlice = useCallback(
    (value: number) => {
      if (!series) return 0
      return Math.max(0, Math.min(series.sliceCount - 1, value))
    },
    [series]
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!series) return
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault()
        setSliceIndex((i) => clampSlice(i - 1))
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault()
        setSliceIndex((i) => clampSlice(i + 1))
      } else if (e.key === '=' || e.key === '+') {
        setZoom((z) => Math.min(4, +(z + 0.1).toFixed(2)))
      } else if (e.key === '-') {
        setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))
      } else if (e.key === '0') {
        setZoom(1)
      } else if (e.key === 'Escape') {
        onBack()
      } else if (e.key === 'p' || e.key === 'P') {
        togglePrivacy()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [series, clampSlice, onBack, togglePrivacy])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const delta = e.deltaY > 0 ? 1 : -1
      setSliceIndex((i) => clampSlice(i + delta))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [clampSlice])

  if (!series) {
    return (
      <div className="flex h-full items-center justify-center bg-black text-neutral-400">
        No series found in study.
      </div>
    )
  }

  const slicePath = assetUrl(study.id, series.slices[sliceIndex])

  return (
    <div className="flex h-full flex-col bg-black text-neutral-100">
      {/* App header */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
        <Logo size="sm" />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePrivacy}
            title={privacy ? 'Show personal info (P)' : 'Hide personal info (P)'}
            className={`rounded-md border px-2.5 py-1 text-xs transition ${
              privacy
                ? 'border-white bg-white text-black'
                : 'border-neutral-700 text-neutral-400 hover:border-neutral-500 hover:text-white'
            }`}
          >
            {privacy ? 'Privacy on' : 'Privacy'}
          </button>
          <button
            type="button"
            onClick={togglePrivacy}
            title="Toggle privacy"
            className="hidden text-right text-xs sm:block"
          >
            <p className="text-neutral-300 transition hover:text-white">
              {patientName}
            </p>
            {accession ? (
              <p className="font-mono text-[11px] text-neutral-600">{accession}</p>
            ) : null}
          </button>
        </div>
      </header>

      {/* Study subheader */}
      <div className="flex shrink-0 items-center gap-3 border-b border-neutral-800 px-4 py-2">
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 rounded-md border border-neutral-800 px-2.5 py-1 text-xs text-neutral-400 transition hover:border-neutral-600 hover:text-white"
        >
          ← Library
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-neutral-100">
            {study.studyDescription || 'Untitled study'}
          </p>
          <p className="truncate text-xs text-neutral-500">
            {formatStudyDate(study.studyDate)}
            {institution ? ` · ${institution}` : ''}
          </p>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-52 shrink-0 flex-col border-r border-neutral-800">
          <div className="px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-neutral-600">
            Series ({study.series.length})
          </div>
          <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-3">
            {study.series.map((s) => {
              const active = s.id === series.id
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => selectSeries(s)}
                    className={`flex w-full gap-2.5 rounded-md border p-1.5 text-left transition ${
                      active
                        ? 'border-white bg-neutral-900'
                        : 'border-transparent hover:border-neutral-700 hover:bg-neutral-950'
                    }`}
                  >
                    <img
                      src={assetUrl(study.id, s.thumbnail)}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded object-cover bg-black"
                    />
                    <span className="min-w-0 py-0.5">
                      <span className="block truncate text-xs text-neutral-100">
                        {s.description || `Series ${s.seriesNumber}`}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-neutral-600">
                        {s.sliceCount} slices
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-neutral-800 px-4 py-2.5 text-xs text-neutral-400">
            <span className="font-medium text-neutral-200">
              {series.description}
            </span>
            <span className="font-mono tabular-nums text-neutral-500">
              Slice {sliceIndex + 1} / {series.sliceCount}
            </span>
            <div className="ml-auto flex items-center gap-3">
              <label className="flex items-center gap-2">
                <span className="text-neutral-500">Zoom</span>
                <input
                  type="range"
                  min={50}
                  max={400}
                  value={Math.round(zoom * 100)}
                  onChange={(e) => setZoom(Number(e.target.value) / 100)}
                  className="w-24"
                />
              </label>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-400 transition hover:border-neutral-500 hover:text-white"
              >
                Reset
              </button>
            </div>
          </div>

          <div
            ref={viewportRef}
            className="relative min-h-0 flex-1 overflow-hidden bg-black"
          >
            <img
              key={slicePath}
              src={slicePath}
              alt={`${series.description} slice ${sliceIndex + 1}`}
              draggable={false}
              className="absolute inset-0 m-auto max-h-full max-w-full select-none object-contain"
              style={{
                transform: `scale(${zoom})`,
                imageRendering: 'auto'
              }}
            />
          </div>

          <div className="flex shrink-0 items-center border-t border-neutral-800 px-4 py-2.5">
            <input
              type="range"
              min={0}
              max={series.sliceCount - 1}
              value={sliceIndex}
              onChange={(e) => setSliceIndex(Number(e.target.value))}
              className="w-full"
            />
          </div>
        </main>
      </div>
    </div>
  )
}
