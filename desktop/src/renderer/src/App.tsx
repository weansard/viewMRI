import { useCallback, useState } from 'react'
import type { Study } from '../../shared/types'
import { StudyLibrary } from './components/StudyLibrary'
import { MriViewer } from './components/MriViewer'

export default function App() {
  const [study, setStudy] = useState<Study | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const openStudy = useCallback(async (id: string) => {
    setLoading(true)
    setError(null)
    try {
      const data = await window.vmri.loadStudy(id)
      if (!data) {
        setError('Study not found')
        setStudy(null)
        return
      }
      setStudy(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load study')
      setStudy(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const backToLibrary = useCallback(() => {
    setStudy(null)
    setError(null)
  }, [])

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-black text-neutral-500">
        Loading study…
      </div>
    )
  }

  if (error && !study) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-black text-neutral-400">
        <p>{error}</p>
        <button
          type="button"
          onClick={backToLibrary}
          className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm hover:border-neutral-500"
        >
          Back to library
        </button>
      </div>
    )
  }

  if (study) {
    return <MriViewer study={study} onBack={backToLibrary} />
  }

  return <StudyLibrary onOpenStudy={openStudy} />
}
