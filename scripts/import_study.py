"""Import a DICOM study from any drive/folder into the viewMRI library.

Usage:
  python scripts/import_study.py "H:\\"
  python scripts/import_study.py "D:\\MyScans\\shoulder" --studies-dir "desktop/data/studies"
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pydicom
from PIL import Image
from pydicom.pixel_data_handlers.util import apply_modality_lut, apply_voi_lut

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_STUDIES_DIR = ROOT / "desktop" / "data" / "studies"

SKIP_DIR_NAMES = {
    "dcsview",
    "results",
    "ie",
    "system volume information",
    "$recycle.bin",
    "node_modules",
    ".git",
}


def clean_person_name(value: object) -> str:
    return str(value or "").replace("^", " ").strip()


def safe_slug(text: str, fallback: str = "study") -> str:
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return (text[:48] or fallback)


def is_optical_drive(path: Path) -> bool:
    """True when path is on a CD/DVD drive (Windows)."""
    try:
        root = path.resolve().anchor
        if sys.platform.startswith("win"):
            import ctypes

            # 5 = DRIVE_CDROM
            return ctypes.windll.kernel32.GetDriveTypeW(str(root)) == 5
    except Exception:
        pass
    return False


def clear_readonly(path: Path) -> None:
    try:
        os.chmod(path, stat.S_IWRITE | stat.S_IREAD)
    except OSError:
        pass


def safe_rmtree(path: Path) -> None:
    if not path.exists():
        return

    def _onexc(func, p, _exc_info):  # py3.12+
        clear_readonly(Path(p))
        func(p)

    def _onerror(func, p, _exc_info):  # older python
        clear_readonly(Path(p))
        func(p)

    try:
        shutil.rmtree(path, onexc=_onexc)
    except TypeError:
        shutil.rmtree(path, onerror=_onerror)


def safe_copy_file(src: Path, dest: Path) -> None:
    """Copy file bytes without preserving CD read-only metadata."""
    data = src.read_bytes()
    dest.write_bytes(data)
    clear_readonly(dest)


def is_dicom_file(path: Path) -> bool:
    try:
        if path.stat().st_size < 132:
            return False
        with path.open("rb") as f:
            f.seek(128)
            if f.read(4) == b"DICM":
                return True
            f.seek(0)
            # Some files omit the 128-byte preamble
            return f.read(4) == b"\x00\x00\x00\x00" or path.suffix.lower() in {
                ".dcm",
                ".dicom",
                ".ima",
            }
    except OSError:
        return False


def find_dicom_files(source: Path) -> list[Path]:
    files: list[Path] = []
    for path in source.rglob("*"):
        if not path.is_file():
            continue
        if any(part.lower() in SKIP_DIR_NAMES for part in path.parts):
            continue
        name = path.name.upper()
        if name in {"DICOMDIR", "AUTORUN.INF", "COMMAND.TXT", "README.TXT", "DCSVALID"}:
            continue
        if name.endswith((".EXE", ".DLL", ".PDF", ".HTM", ".HTML", ".XML", ".GIF", ".JPG", ".JPEG", ".CHM", ".ICO", ".TXT", ".INF", ".XSL", ".CONFIG", ".LIC", ".SCC", ".DB")):
            continue
        # Fast path: extensionless hospital-CD files + known dicom extensions
        if path.suffix.lower() in {".dcm", ".dicom", ".ima"} or path.suffix == "":
            if is_dicom_file(path) or path.suffix.lower() in {".dcm", ".dicom", ".ima"}:
                # Confirm readable as DICOM when possible
                try:
                    pydicom.dcmread(str(path), stop_before_pixels=True, force=True)
                    files.append(path)
                except Exception:
                    if is_dicom_file(path):
                        try:
                            pydicom.dcmread(str(path), stop_before_pixels=True, force=True)
                            files.append(path)
                        except Exception:
                            pass
        elif is_dicom_file(path):
            try:
                pydicom.dcmread(str(path), stop_before_pixels=True, force=True)
                files.append(path)
            except Exception:
                pass
    return files


def sort_key(path: Path, ds: pydicom.Dataset) -> tuple:
    instance = int(getattr(ds, "InstanceNumber", 0) or 0)
    try:
        z = float(ds.ImagePositionPatient[2])
    except Exception:
        z = 0.0
    return (instance, z, path.name)


def to_display(ds: pydicom.Dataset) -> np.ndarray:
    arr = ds.pixel_array.astype(np.float64)
    try:
        arr = apply_modality_lut(arr, ds)
    except Exception:
        pass
    try:
        arr = apply_voi_lut(arr, ds)
    except Exception:
        lo, hi = np.percentile(arr, (1, 99))
        if hi <= lo:
            lo, hi = float(arr.min()), float(arr.max())
        arr = np.clip(arr, lo, hi)

    arr = arr.astype(np.float64)
    lo, hi = float(arr.min()), float(arr.max())
    if hi > lo:
        arr = (arr - lo) / (hi - lo) * 255.0
    else:
        arr = np.zeros_like(arr)
    return np.asarray(arr, dtype=np.uint8)


def load_index(studies_dir: Path) -> dict:
    index_path = studies_dir / "index.json"
    if index_path.exists():
        return json.loads(index_path.read_text(encoding="utf-8"))
    return {"studies": []}


def save_index(studies_dir: Path, index: dict) -> None:
    studies_dir.mkdir(parents=True, exist_ok=True)
    (studies_dir / "index.json").write_text(
        json.dumps(index, indent=2), encoding="utf-8"
    )


def make_study_id(ds: pydicom.Dataset, file_count: int) -> str:
    date = str(getattr(ds, "StudyDate", "") or "unknown")
    desc = safe_slug(str(getattr(ds, "StudyDescription", "") or "mri"), "mri")
    acc = safe_slug(str(getattr(ds, "AccessionNumber", "") or ""), "")
    uid = str(getattr(ds, "StudyInstanceUID", "") or "")
    digest = hashlib.sha1(f"{uid}|{file_count}".encode("utf-8")).hexdigest()[:8]
    parts = [date, desc]
    if acc:
        parts.append(acc)
    parts.append(digest)
    return "-".join(parts)


def convert_grouped_series(
    series_uid: str,
    items: list[tuple[Path, pydicom.Dataset]],
    preview_root: Path,
) -> dict:
    items.sort(key=lambda x: sort_key(x[0], x[1]))
    first = items[0][1]
    series_number = int(getattr(first, "SeriesNumber", 0) or 0)
    series_id = f"{series_number:03d}-{safe_slug(str(getattr(first, 'SeriesDescription', '') or series_uid[-8:]), 'series')}"
    # Ensure unique folder if collisions
    out_dir = preview_root / "series" / series_id
    suffix = 2
    while out_dir.exists():
        out_dir = preview_root / "series" / f"{series_id}-{suffix}"
        suffix += 1
    series_id = out_dir.name
    out_dir.mkdir(parents=True, exist_ok=True)

    slice_files: list[str] = []
    for i, (path, ds) in enumerate(items):
        try:
            img = Image.fromarray(to_display(ds))
        except Exception as exc:
            print(f"  skip {path.name}: {exc}", file=sys.stderr)
            continue
        filename = f"{i:04d}.png"
        img.save(out_dir / filename, optimize=True)
        slice_files.append(f"series/{series_id}/{filename}")

    if not slice_files:
        shutil.rmtree(out_dir, ignore_errors=True)
        raise RuntimeError(f"No decodable images in series {series_uid}")

    return {
        "id": series_id,
        "uid": series_uid,
        "description": str(getattr(first, "SeriesDescription", "") or ""),
        "seriesNumber": series_number,
        "modality": str(getattr(first, "Modality", "") or ""),
        "rows": int(getattr(first, "Rows", 0) or 0),
        "cols": int(getattr(first, "Columns", 0) or 0),
        "sliceCount": len(slice_files),
        "thumbnail": slice_files[len(slice_files) // 2],
        "slices": slice_files,
    }


def import_study(
    source: Path,
    *,
    studies_dir: Path | None = None,
    copy_source: bool = True,
) -> dict:
    studies_dir = (studies_dir or DEFAULT_STUDIES_DIR).resolve()
    source = source.resolve()
    if not source.exists():
        raise FileNotFoundError(f"Source not found: {source}")

    print(f"Scanning {source} ...")
    dicom_paths = find_dicom_files(source)
    if not dicom_paths:
        raise RuntimeError(f"No DICOM images found under {source}")

    print(f"Found {len(dicom_paths)} DICOM files")

    grouped: dict[str, list[tuple[Path, pydicom.Dataset]]] = defaultdict(list)
    first_ds: pydicom.Dataset | None = None

    for path in dicom_paths:
        try:
            ds = pydicom.dcmread(str(path), force=True)
            _ = ds.pixel_array  # ensure pixels are readable
        except Exception as exc:
            print(f"  skip {path}: {exc}", file=sys.stderr)
            continue
        series_uid = str(getattr(ds, "SeriesInstanceUID", "") or path.parent.name)
        grouped[series_uid].append((path, ds))
        if first_ds is None:
            first_ds = ds

    if not grouped or first_ds is None:
        raise RuntimeError("Found DICOM files but none could be decoded")

    study_id = make_study_id(first_ds, len(dicom_paths))
    study_dir = studies_dir / study_id
    safe_rmtree(study_dir)
    preview_root = study_dir
    try:
        preview_root.mkdir(parents=True, exist_ok=True)
    except PermissionError as exc:
        raise PermissionError(
            f"Cannot write to library folder ({studies_dir}). {exc}"
        ) from exc

    # Optical discs: don't archive raw DICOM (copy metadata often Access Denied).
    # Viewer only needs PNG previews written to the library folder.
    should_copy = copy_source and not is_optical_drive(source)
    source_dir = study_dir / "source"
    if should_copy:
        print("Copying source files ...")
        source_dir.mkdir(parents=True, exist_ok=True)
        for i, path in enumerate(dicom_paths):
            dest = source_dir / f"{i:05d}_{path.name}"
            try:
                safe_copy_file(path, dest)
            except OSError as exc:
                print(f"  skip copy {path.name}: {exc}", file=sys.stderr)
    elif is_optical_drive(source):
        print("Optical disc detected — reading in place (not copying raw DICOM)")

    print(f"Converting {len(grouped)} series ...")
    series_out: list[dict] = []
    for series_uid, items in grouped.items():
        try:
            series_out.append(convert_grouped_series(series_uid, items, preview_root))
        except Exception as exc:
            print(f"  series {series_uid}: {exc}", file=sys.stderr)

    if not series_out:
        raise RuntimeError("No series could be converted")

    series_out.sort(key=lambda s: (s["seriesNumber"], s["description"]))

    imported_at = datetime.now(timezone.utc).isoformat()
    study = {
        "id": study_id,
        "importedAt": imported_at,
        "sourcePath": str(source),
        "patientName": clean_person_name(getattr(first_ds, "PatientName", "")),
        "patientId": str(getattr(first_ds, "PatientID", "") or ""),
        "studyDate": str(getattr(first_ds, "StudyDate", "") or ""),
        "studyDescription": str(getattr(first_ds, "StudyDescription", "") or ""),
        "accessionNumber": str(getattr(first_ds, "AccessionNumber", "") or ""),
        "institution": str(getattr(first_ds, "InstitutionName", "") or ""),
        "referringPhysician": clean_person_name(
            getattr(first_ds, "ReferringPhysicianName", "")
        ),
        "modality": str(getattr(first_ds, "Modality", "") or "MR"),
        "seriesCount": len(series_out),
        "sliceCount": sum(s["sliceCount"] for s in series_out),
        "series": series_out,
    }

    (study_dir / "study.json").write_text(json.dumps(study, indent=2), encoding="utf-8")

    index = load_index(studies_dir)
    index["studies"] = [s for s in index.get("studies", []) if s.get("id") != study_id]
    index["studies"].insert(
        0,
        {
            "id": study_id,
            "patientName": study["patientName"],
            "studyDate": study["studyDate"],
            "studyDescription": study["studyDescription"],
            "accessionNumber": study["accessionNumber"],
            "institution": study["institution"],
            "modality": study["modality"],
            "seriesCount": study["seriesCount"],
            "sliceCount": study["sliceCount"],
            "importedAt": imported_at,
            "thumbnail": series_out[0]["thumbnail"] if series_out else None,
            "sourcePath": str(source),
        },
    )
    save_index(studies_dir, index)

    print(json.dumps({"ok": True, "id": study_id, "series": len(series_out), "slices": study["sliceCount"]}))
    return study


def main() -> None:
    parser = argparse.ArgumentParser(description="Import a DICOM study into viewMRI")
    parser.add_argument("source", help="Drive or folder path containing DICOM files")
    parser.add_argument(
        "--studies-dir",
        type=Path,
        default=DEFAULT_STUDIES_DIR,
        help="Library folder (default: desktop/data/studies)",
    )
    parser.add_argument(
        "--no-copy",
        action="store_true",
        help="Convert without copying raw DICOM into the study folder",
    )
    args = parser.parse_args()
    try:
        import_study(
            Path(args.source),
            studies_dir=args.studies_dir,
            copy_source=not args.no_copy,
        )
    except PermissionError as exc:
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": (
                        f"Access denied while reading the disc or writing the library. "
                        f"{exc}"
                    ),
                }
            )
        )
        sys.exit(1)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()