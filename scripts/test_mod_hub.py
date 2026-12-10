import io
import sys
import unittest
import zipfile
from pathlib import Path

from build_mod_hub import FILE_FORMATS, collect_mods, extract_author, extract_summary, find_readme


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / ".github/scripts"))
from find_zip_links import find_submission_zip
from validate_zip import STEP_EXTENSIONS, validate_zip


class CatalogTests(unittest.TestCase):
    def test_issue_metadata_is_not_the_summary(self):
        lines = ["# Example", "**Author:** Example Author", "**Version:** _No response_",
                 "## Summary", "A bracket for [the rear frame](https://example.com/)."]
        self.assertEqual(extract_author(lines), "Example Author")
        self.assertEqual(extract_summary(lines), "A bracket for the rear frame.")

    def test_each_mod_has_instructions_step_files_and_valid_metadata(self):
        mods = collect_mods(ROOT)
        by_id = {mod["id"]: mod for mod in mods}
        self.assertEqual(len(mods), len(by_id), "Duplicate mod IDs")
        self.assertEqual(len(mods), sum(path.is_dir() for path in (ROOT / "Mods").iterdir()))
        for mod in mods:
            with self.subTest(mod=mod["id"]):
                directory = ROOT / mod["path"]
                self.assertEqual(ROOT / mod["readme"], find_readme(directory))
                self.assertNotRegex(" ".join(filter(None, (mod["author"], mod["summary"]))),
                                    r"\*\*|\]\(|_No response")
                self.assertTrue(any(path.is_file() and path.suffix.lower() in STEP_EXTENSIONS and path.stat().st_size
                                    for path in directory.rglob("*")))
                self.assertTrue(all((ROOT / file["path"]).is_file() for file in mod["files"]))
                details = mod["details"]
                self.assertTrue(set(details.get("tasks", ())) <= {"ender", "belt", "z"})
                if "z" in details.get("tasks", ()):
                    self.assertTrue(all(details.get(key) for key in ("fit", "hardware", "caution")))
                self.assertTrue(set(details.get("companions", ())) <= by_id.keys())
                if details.get("fit_source"):
                    self.assertTrue((ROOT / details["fit_source"]).is_file())
        self.assertEqual(by_id["attachable-spool-holder"]["author"], "Spitedriven")
        self.assertIn("flymolo92", by_id["2040-bed-connector"]["author"])


class SubmissionTests(unittest.TestCase):
    def validate(self, files):
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as output:
            for file in files:
                output.writestr(file, b"sample CAD data")
        with zipfile.ZipFile(archive) as input_zip:
            validate_zip(input_zip)

    def test_step_freecad_and_dxf_are_accepted(self):
        self.assertEqual(STEP_EXTENSIONS, {extension for extension, label in FILE_FORMATS.items() if label == "STEP"})
        for extension in STEP_EXTENSIONS:
            with self.subTest(extension=extension):
                self.validate(["parts/Part" + extension.upper(), "Editable.FCStd", "Panel.dxf"])

    def test_mesh_only_submission_is_rejected(self):
        with self.assertRaisesRegex(RuntimeError, "non-empty STEP"):
            self.validate(["part.stl"])

    def test_body_takes_precedence_and_author_can_attach_in_a_comment(self):
        first = "https://github.com/user-attachments/files/1/body.zip"
        later = "https://github.com/user-attachments/files/2/comment.zip"
        comment = {"user": {"id": 3}, "body": later}
        other = {"user": {"id": 4}, "body": first}
        issue = {"user": {"id": 3}, "body": first}
        self.assertEqual(find_submission_zip(issue, [comment]), first)
        issue["body"] = "Description with no attachment"
        self.assertEqual(find_submission_zip(issue, [other, comment]), later)
        with self.assertRaisesRegex(RuntimeError, "issue author"):
            find_submission_zip(issue, [other])


if __name__ == "__main__":
    unittest.main()
