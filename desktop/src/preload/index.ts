import { contextBridge, ipcRenderer } from 'electron'
import type { ImportResult, Study, StudySummary } from '../shared/types'

const api = {
  listStudies: (): Promise<StudySummary[]> => ipcRenderer.invoke('studies:list'),
  loadStudy: (id: string): Promise<Study | null> =>
    ipcRenderer.invoke('studies:load', id),
  importStudy: (sourcePath: string): Promise<ImportResult> =>
    ipcRenderer.invoke('studies:import', sourcePath),
  pickFolder: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:pickFolder')
}

contextBridge.exposeInMainWorld('vmri', api)

export type VmriApi = typeof api
