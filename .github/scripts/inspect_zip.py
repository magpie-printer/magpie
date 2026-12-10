#!/usr/bin/env python3
import os
import sys
import io
import zipfile
from validate_zip import download, find_zip_url, resolve_redirect


def main() -> int:
    body = os.environ.get("ISSUE_BODY", "")
    token = os.environ.get("GITHUB_TOKEN", "")

    if not body.strip():
        print("ERROR: ISSUE_BODY is empty", file=sys.stderr)
        return 2
    if not token.strip():
        print("ERROR: GITHUB_TOKEN is empty", file=sys.stderr)
        return 2

    print("Step2: inspecting zip from issue body...")  # cannot be silent
    url = find_zip_url(body)
    print("ZIP URL (user-attachments):", url)

    final_url = resolve_redirect(url, token)

    data = download(final_url)
    print(f"Downloaded zip bytes: {len(data)}")

    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        names = zf.namelist()
        print(f"\nZIP entries ({len(names)}):")
        for n in names:
            print(" -", n)

    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        raise SystemExit(1)
