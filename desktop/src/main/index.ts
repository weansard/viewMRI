import { app, BrowserWindow, dialog, ipcMain, protocol, net } from 'electron'
import { spawn } from 'child_process'
import { access, readFile } from 'fs/promises'
import path from 'path'
import { pathToFileURL } from 'url'
import type { Study, StudySummary, StudiesIndex } from '../shared/types'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'vmri',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

/** Repo root (viewMRI/), from desktop/out/main */
function repoRoot(): string {
  return path.resolve(__dirname, '../../..')
}

/** desktop/ package root */
function desktopRoot(): string {
  return path.resolve(__dirname, '../..')
}

function getStudiesDir(): string {
  // Packaged app → Electron userData; dev → desktop/data/studies
  if (app.isPackaged) {
    return path.join(app.getPath('userData'), 'studies')
  }
  return path.join(desktopRoot(), 'data', 'studies')
}

function getImportScript(): string {
  return path.join(repoRoot(), 'scripts', 'import_study.py')
}

function indexPath(): string {
  return path.join(getStudiesDir(), 'index.json')
}

function studyJsonPath(id: string): string {
  return path.join(getStudiesDir(), id, 'study.json')
}

async function listStudies(): Promise<StudySummary[]> {
  try {
    await access(indexPath())
  } catch {
    return []
  }
  const raw = await readFile(indexPath(), 'utf-8')
  const index = JSON.parse(raw) as StudiesIndex
  return index.studies ?? []
}

async function loadStudy(id: string): Promise<Study | null> {
  try {
    const raw = await readFile(studyJsonPath(id), 'utf-8')
    return JSON.parse(raw) as Study
  } catch {
    return null
  }
}

function runImport(sourcePath: string): Promise<{
  ok: boolean
  id?: string
  series?: number
  slices?: number
  error?: string
  stderr?: string
}> {
  const script = getImportScript()
  return new Promise((resolve) => {
    const child = spawn(
      'python',
      [script, sourcePath, '--studies-dir', getStudiesDir(), '--no-copy'],
      {
        cwd: repoRoot(),
        windowsHide: true
      }
    )
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', (err) => {
      resolve({ ok: false, error: err.message, stderr })
    })
    child.on('close', () => {
      const lines = stdout
        .trim()
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      const jsonLine = [...lines].reverse().find((l) => l.startsWith('{'))
      if (!jsonLine) {
        resolve({
          ok: false,
          error: stderr.trim() || 'Import produced no result',
          stderr
        })
        return
      }
      try {
        const parsed = JSON.parse(jsonLine) as {
          ok: boolean
          id?: string
          series?: number
          slices?: number
          error?: string
        }
        resolve({ ...parsed, stderr: stderr || undefined })
      } catch {
        resolve({
          ok: false,
          error: 'Failed to parse import result',
          stderr: stdout + '\n' + stderr
        })
      }
    })
  })
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#000000',
    title: 'viewMRI',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  protocol.handle('vmri', async (request) => {
    try {
      const url = new URL(request.url)
      const parts = url.pathname
        .replace(/^\/+/, '')
        .split('/')
        .map(decodeURIComponent)
      if (parts[0] !== 'study' || parts.length < 3) {
        return new Response('Not found', { status: 404 })
      }
      const studyId = parts[1]
      const rel = parts.slice(2)
      if (rel.some((p) => p === '..')) {
        return new Response('Invalid path', { status: 400 })
      }
      const root = path.join(getStudiesDir(), studyId)
      const filePath = path.resolve(root, ...rel)
      if (!filePath.startsWith(path.resolve(root))) {
        return new Response('Invalid path', { status: 400 })
      }
      return net.fetch(pathToFileURL(filePath).toString())
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  ipcMain.handle('studies:list', async () => listStudies())
  ipcMain.handle('studies:load', async (_e, id: string) => loadStudy(id))
  ipcMain.handle('studies:import', async (_e, sourcePath: string) =>
    runImport(sourcePath)
  )
  ipcMain.handle('dialog:pickFolder', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select DICOM disc or folder',
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
