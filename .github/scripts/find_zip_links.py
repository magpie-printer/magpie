#!/usr/bin/env python3
import os
import json
import sys
from pathlib import Path

from validate_zip import ZIP_RE, find_zip_url


def find_submission_zip(issue: dict, comments: list[dict]) -> str:
    body = issue.get("body") or ""
    if ZIP_RE.search(body):
        return find_zip_url(body)
    author_id = issue["user"]["id"]
    urls = dict.fromkeys(
        url
        for comment in comments
        if (comment.get("user") or {}).get("id") == author_id
        for url in ZIP_RE.findall(comment.get("body") or "")
    )
    if len(urls) != 1:
        raise RuntimeError("Attach one ZIP to the issue body or in a comment from the issue author.")
    return next(iter(urls))

def main() -> int:
    if len(sys.argv) == 3:
        issue = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
        pages = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        try:
            print(find_submission_zip(issue, [comment for page in pages for comment in page]))
        except RuntimeError as error:
            print(error, file=sys.stderr)
            return 1
        return 0

    body = os.environ.get("ISSUE_BODY", "")
    if not body.strip():
        print("ERROR: ISSUE_BODY env var is empty. Provide the issue body text.", file=sys.stderr)
        return 2

    matches = ZIP_RE.findall(body)

    print(f"Found {len(matches)} zip link(s).")
    for i, url in enumerate(matches, start=1):
        print(f"{i}. {url}")

    if len(matches) == 0:
        print("\nERROR: No .zip links found. Attach one .zip to the issue body.", file=sys.stderr)
        return 3

    if len(matches) > 1:
        print("\nERROR: More than one .zip link found. Please attach only one.", file=sys.stderr)
        return 4

    return 0

if __name__ == "__main__":
    raise SystemExit(main())
