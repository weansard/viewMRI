export type StudySeries = {
  id: string
  description: string
  seriesNumber: number
  modality: string
  rows: number
  cols: number
  sliceCount: number
  thumbnail: string
  slices: string[]
  uid?: string
}

export type Study = {
  id: string
  importedAt?: string
  sourcePath?: string
  patientName: string
  patientId: string
  studyDate: string
  studyDescription: string
  accessionNumber: string
  institution: string
  referringPhysician: string
  modality?: string
  seriesCount?: number
  sliceCount?: number
  series: StudySeries[]
}

export type StudySummary = {
  id: string
  patientName: string
  studyDate: string
  studyDescription: string
  accessionNumber: string
  institution: string
  modality: string
  seriesCount: number
  sliceCount: number
  importedAt: string
  thumbnail: string | null
  sourcePath: string
}

export type StudiesIndex = {
  studies: StudySummary[]
}

export type ImportResult = {
  ok: boolean
  id?: string
  series?: number
  slices?: number
  error?: string
  stderr?: string
}

export function formatStudyDate(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd || 'Unknown date'
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`
}

export function assetUrl(studyId: string, relativePath: string): string {
  const path = ['study', studyId, ...relativePath.split('/')]
    .map(encodeURIComponent)
    .join('/')
  // Host required so pathname parses correctly under a custom scheme
  return `vmri://localhost/${path}`
}
