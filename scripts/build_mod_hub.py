#!/usr/bin/env python3
"""
Generate the Magpie Mod Hub data file.

The script inspects every immediate subdirectory under Mods/ and extracts a
small set of metadata such as title, summary, author, readme path, and images.
It produces a JSON payload consumed by the static Mod Hub front-end.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Iterable, List, Optional
from urllib.parse import unquote, urlsplit


DEFAULT_OUTPUT = Path("mod-hub/mods.json")
VALID_README_NAMES = ("README.md", "Readme.md", "Readme.MD", "readme.md", "Readme.txt", "README.txt", "readme.txt")
IMG_EXTENSIONS = (".png", ".jpg", ".jpeg", ".gif", ".webp")
FILE_FORMATS = {".step": "STEP", ".stp": "STEP", ".stl": "STL", ".3mf": "3MF",
                ".fcstd": "FreeCAD", ".dxf": "DXF"}


def find_readme(mod_dir: Path) -> Optional[Path]:
    files = {path.name: path for path in mod_dir.iterdir() if path.is_file()}
    return next((files[name] for name in VALID_README_NAMES if name in files), None)


def extract_title(lines: Iterable[str]) -> Optional[str]:
    heading_pattern = re.compile(r"^#\s+(.*)")
    for raw in lines:
        match = heading_pattern.match(raw.strip())
        if match:
            return match.group(1).strip()
    return None


def _clean_line(line: str) -> str:
    line = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", line)
    return re.sub(r"\*\*|__|`", "", line).strip("*_> ")


def extract_summary(lines: List[str]) -> Optional[str]:
    lines = list(lines)
    for index, raw in enumerate(lines):
        if raw.strip().lower() == "## summary":
            lines = lines[index:]
            break
    summary_lines: List[str] = []
    after_title = False
    for raw in lines:
        stripped = raw.strip()
        if not stripped:
            if summary_lines:
                break
            # reset until actual content
            continue
        if stripped.startswith("#"):
            if summary_lines:
                break
            after_title = True
            continue
        if not after_title:
            continue
        if stripped.startswith("!") or stripped.startswith("|"):
            # Skip image markdown and tables
            if summary_lines:
                break
            continue
        if _clean_line(stripped).lower().startswith(("made by", "author:", "links:", "version:", "bom")):
            if summary_lines:
                break
            continue
        summary_lines.append(_clean_line(stripped))
        if len(" ".join(summary_lines)) >= 240:
            break
    summary = " ".join(summary_lines).strip()
    return summary or None


def extract_author(lines: Iterable[str]) -> Optional[str]:
    author_pattern = re.compile(r"^(?:(original(?: part)?)\s+)?(?:made by\b[:\-]?|author:|remixed by\b[:\-]?)\s*(.+)", re.IGNORECASE)
    credits = []
    for raw in lines:
        line = _clean_line(raw)
        match = author_pattern.match(line)
        if match:
            name = match.group(2).strip()
            if name.startswith("https://github.com/"):
                name = name.rstrip("/").rsplit("/", 1)[-1]
            if match.group(1) and credits:
                credits.append(f"original design by {name}")
            elif name:
                credits.append(name)
    return ", ".join(dict.fromkeys(credits)) or None


def repo_image(candidate: str, mod_dir: Path, repo_root: Path) -> Optional[Path]:
    url = urlsplit(candidate)
    if url.netloc in {"raw.githubusercontent.com", "media.githubusercontent.com", "github.com"}:
        path = unquote(url.path)
        if "/Mods/" in path:
            image = (repo_root / ("Mods/" + path.split("/Mods/", 1)[1])).resolve()
            if image.is_relative_to(mod_dir) and image.is_file():
                return image
    if not url.scheme and not url.netloc:
        image = (mod_dir / unquote(url.path)).resolve()
        if image.is_relative_to(repo_root) and image.is_file():
            return image
    return None


def extract_images(readme_text: str, mod_dir: Path, repo_root: Path) -> List[str]:
    rel_paths: List[Path | str] = []
    md_image_pattern = re.compile(r"!\[[^\]]*\]\(([^)]+)\)")
    html_image_pattern = re.compile(r"<img[^>]+src=[\"']([^\"']+)[\"'][^>]*>", re.IGNORECASE)
    for pattern in (md_image_pattern, html_image_pattern):
        for match in pattern.finditer(readme_text):
            candidate = match.group(1).strip()
            local = repo_image(candidate, mod_dir, repo_root)
            if local:
                rel_paths.append(local)
            elif urlsplit(candidate).scheme in {"http", "https"}:
                rel_paths.append(candidate)
    if not rel_paths:
        # Fallback to first image file in the directory
        for path in sorted(mod_dir.rglob("*")):
            if path.is_file() and path.suffix.lower() in IMG_EXTENSIONS:
                rel_paths.append(path)
                break
    return list(dict.fromkeys(rel_paths_to_strings(rel_paths, repo_root)))


def rel_paths_to_strings(paths: List[Path | str], repo_root: Path) -> List[str]:
    result: List[str] = []
    for path in paths:
        if isinstance(path, str):
            result.append(path)
        else:
            try:
                rel = path.relative_to(repo_root)
            except ValueError:
                rel = path
            result.append(rel.as_posix())
    return result


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower())
    return slug.strip("-")


def git_date(repo_root: Path, path: str) -> Optional[str]:
    result = subprocess.run(["git", "log", "-1", "--format=%cs", "--", path], cwd=repo_root,
                            text=True, capture_output=True, check=False)
    return result.stdout.strip() or None


def collect_mods(repo_root: Path) -> List[dict]:
    mods_dir = repo_root / "Mods"
    if not mods_dir.exists():
        raise SystemExit(f"Mods directory not found at {mods_dir}")
    mods: List[dict] = []
    notes_path = repo_root / "mod-hub/build-notes.json"
    notes = json.loads(notes_path.read_text(encoding="utf-8")) if notes_path.is_file() else {}
    for entry in sorted(mods_dir.iterdir(), key=lambda path: path.name.casefold()):
        if not entry.is_dir():
            continue
        readme_path = find_readme(entry)
        if not readme_path:
            continue
        text = readme_path.read_text(encoding="utf-8", errors="ignore")
        lines = text.splitlines()
        title = extract_title(lines) or entry.name
        summary = extract_summary(lines)
        author = extract_author(lines)
        images = extract_images(text, entry, repo_root)
        mod_id = slugify(entry.name)
        path = entry.relative_to(repo_root).as_posix()
        files = [
            {"path": file.relative_to(repo_root).as_posix(), "format": FILE_FORMATS[file.suffix.lower()]}
            for file in sorted(entry.rglob("*"), key=lambda path: path.as_posix().casefold())
            if file.is_file() and file.suffix.lower() in FILE_FORMATS
        ]
        formats = {file["format"] for file in files}
        details = dict(notes.get(mod_id, {}))
        if details.get("fit_source"):
            details["fit_source"] = path + "/" + details["fit_source"]
        mods.append(
            {
                "id": mod_id,
                "name": title,
                "author": author,
                "summary": summary,
                "path": path,
                "readme": readme_path.relative_to(repo_root).as_posix(),
                "images": images,
                "last_modified": git_date(repo_root, path),
                "formats": list(dict.fromkeys(label for label in FILE_FORMATS.values() if label in formats)),
                "files": files,
                "details": details,
            }
        )
    return mods


def generate_thumbnails(root: Path, output: Path, mods: List[dict]) -> None:
    from PIL import Image, ImageOps, UnidentifiedImageError

    directory = output.parent / "thumbnails"
    directory.mkdir(parents=True, exist_ok=True)
    for mod in mods:
        if not mod["images"] or not mod["id"]:
            continue
        hero = mod["images"][0]
        if urlsplit(hero).scheme:
            continue
        try:
            with Image.open(root / hero) as original:
                image = ImageOps.exif_transpose(original)
                image.thumbnail((320, 240))
                filename = mod["id"] + ".webp"
                image.save(directory / filename, "WEBP", quality=80)
        except (FileNotFoundError, UnidentifiedImageError, Image.DecompressionBombError, OSError) as error:
            print(f"Using original preview for {mod['id']}: {error}")
            continue
        mod["thumbnail"] = "thumbnails/" + filename


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build the Magpie Mod Hub data file.")
    parser.add_argument(
        "--root",
        type=Path,
        default=Path.cwd(),
        help="Path to the repository root (default: current working directory).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Location for the generated JSON file (default: {DEFAULT_OUTPUT}).",
    )
    parser.add_argument("--thumbnails", action="store_true", help="Build WebP thumbnails from local images (requires Pillow).")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    root = args.root.resolve()
    mods = collect_mods(root)
    output_path = (args.output if args.output.is_absolute() else root / args.output).resolve()
    if args.thumbnails:
        generate_thumbnails(root, output_path, mods)
    dates = [mod["last_modified"] for mod in mods if mod["last_modified"]]
    payload = {"catalog_updated": max(dates, default=None), "mods": mods}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {len(mods)} mods to {output_path}")


if __name__ == "__main__":
    main()
