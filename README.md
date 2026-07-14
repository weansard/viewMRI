# viewMRI

Local desktop app for viewing MRI / DICOM studies from patient discs, USB drives, or folders.

**Not a medical device.** viewMRI is for personal viewing and education only. It is not intended for diagnosis, clinical decision-making, or any regulated medical use.

## Features

- Import hospital DICOM discs (PacsCube / DICOMDIR), loose `.dcm` folders, and extensionless DICOM files
- Series browser + slice scrolling, zoom, keyboard controls
- Privacy mode to mask patient-identifying labels in the UI
- Data stays on your machine (`desktop/data/` in dev; Electron user data when packaged)

## Stack

- Electron + React + TypeScript + Vite
- Python (`pydicom`) for DICOM decode → PNG previews

## Setup

```bash
pip install pydicom pylibjpeg pylibjpeg-libjpeg numpy pillow

cd desktop
pnpm install
pnpm dev
```

## Add a scan

In the app: **Add scan…** → pick a disc or folder.

Or CLI:

```bash
python scripts/import_study.py "H:\\"
```

## Controls

- Mouse wheel or ↑↓ / ←→ — change slice
- − / = — zoom
- 0 — reset zoom
- P — toggle privacy mode
- Esc — back to library

## Privacy / PHI

Imported studies can contain protected health information. The library folder is gitignored (`desktop/data/`). **Never commit scan data** to a public repository.

## License

[MIT](./LICENSE)
