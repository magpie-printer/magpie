#!/usr/bin/env python3
import os
import sys
import io
import shutil
import zipfile
from pathlib import Path
from validate_zip import download, find_zip_url, resolve_redirect, validate_zip


def safe_extract(zf: zipfile.ZipFile, dest: Path) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    for info in zf.infolist():
        if info.is_dir():
            continue
        name = info.filename
        # Paths already validated; still resolve and guard
        out_path = (dest / name).resolve()
        if not out_path.is_relative_to(dest.resolve()):
            raise RuntimeError(f"Unsafe resolved path: {name}")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with zf.open(info) as src, open(out_path, "wb") as out:
            shutil.copyfileobj(src, out)

def print_tree(root: Path) -> None:
    for p in sorted(root.rglob("*")):
        rel = p.relative_to(root)
        if p.is_dir():
            print(f"[dir ] {rel}/")
        else:
            print(f"[file] {rel} ({p.stat().st_size} bytes)")

def main() -> int:
    zip_source = os.environ.get("ZIP_URL") or os.environ.get("ISSUE_BODY", "")
    token = os.environ.get("GITHUB_TOKEN", "")
    if not zip_source.strip():
        print("ERROR: Set ZIP_URL or provide ISSUE_BODY", file=sys.stderr)
        return 2
    if not token.strip():
        print("ERROR: GITHUB_TOKEN is empty", file=sys.stderr)
        return 2

    print("Step4: extract to temp (no Mods/, no git)...")
    url = find_zip_url(zip_source)
    print("ZIP URL:", url)

    final_url = resolve_redirect(url, token)
    data = download(final_url)

    tmp_root = Path(".tmp/mod_import")
    tmp_root.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        validate_zip(zf)
        # Extract exactly as-is to temp
        if tmp_root.exists():
            shutil.rmtree(tmp_root)
            tmp_root.mkdir(parents=True, exist_ok=True)
        safe_extract(zf, tmp_root)

    print(f"\nExtracted to: {tmp_root.resolve()}")
    print_tree(tmp_root)
    return 0

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        raise SystemExit(1)
