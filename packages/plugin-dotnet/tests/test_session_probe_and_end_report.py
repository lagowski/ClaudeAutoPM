import json
import re
import unittest

from helpers import HookTestCase

REPORT = """Work finished.

DONE: Discount rule for orders over 100 (Discount.cs, DiscountTests.cs).
TESTS: DiscountTests.Applies_ten_percent red -> green; 13 passed.
LEFT: nothing.
CAN CLOSE: yes — all scope files done.
"""


class SessionProbeTest(HookTestCase):
    hook = "session_probe.py"

    def test_prints_version_and_hash_and_logs(self):
        r = self.run_hook({"hook_event_name": "SessionStart", "source": "startup"})
        line = r.stdout.strip()
        self.assertRegex(line, r"^kit 0\.1\.0 hooks [0-9a-f]{64}$")
        log = (self.repo / ".claude" / "kit-sessions.log").read_text()
        self.assertIn(line, log)
        self.assertIn("sess-1", log)

    def test_hash_is_deterministic(self):
        a = self.run_hook({"hook_event_name": "SessionStart"}).stdout
        b = self.run_hook({"hook_event_name": "SessionStart"}).stdout
        self.assertEqual(a, b)
        lines = (self.repo / ".claude" / "kit-sessions.log").read_text().splitlines()
        self.assertEqual(len(lines), 2)


class EndReportTest(HookTestCase):
    hook = "end_report.py"

    def stop(self, text, **extra):
        return self.run_hook({"hook_event_name": "Stop", "stop_hook_active": False,
                              "last_assistant_message": text, **extra})

    def test_no_scope_file_no_check(self):
        self.assertTrue(self.stop("bye").silent)

    def test_complete_report_allows_stop(self):
        self.write(".claude/scope.md", "## Scope\n```\nsrc/A.cs\n```\n")
        self.assertTrue(self.stop(REPORT).silent)

    def test_markdown_headings_and_bold_accepted(self):
        self.write(".claude/scope.md", "## Scope\n```\nsrc/A.cs\n```\n")
        text = "## DONE\nx\n## TESTS\ny\n**LEFT:** none\n**CAN CLOSE**: no — needs review\n"
        self.assertTrue(self.stop(text).silent)

    def test_missing_sections_block(self):
        self.write(".claude/scope.md", "## Scope\n```\nsrc/A.cs\n```\n")
        r = self.stop("DONE: x\nTESTS: y\n")
        self.assertTrue(r.blocked)
        self.assertIn("LEFT, CAN CLOSE", r.reason)

    def test_words_inside_sentences_do_not_count(self):
        self.write(".claude/scope.md", "## Scope\n```\nsrc/A.cs\n```\n")
        r = self.stop("I am DONE and the TESTS pass, nothing LEFT, CAN CLOSE now.")
        self.assertTrue(r.blocked)

    def test_falls_back_to_transcript(self):
        self.write(".claude/scope.md", "## Scope\n```\nsrc/A.cs\n```\n")
        t = self.base / "t.jsonl"
        t.write_text(json.dumps({"type": "assistant", "message": {
            "role": "assistant", "content": [{"type": "text", "text": REPORT}]}}) + "\n")
        r = self.run_hook({"hook_event_name": "Stop", "transcript_path": str(t)})
        self.assertTrue(r.silent, r.stdout)

    def test_warn_mode(self):
        self.write(".claude/scope.md", "## Scope\n```\nsrc/A.cs\n```\n")
        r = self.run_hook({"hook_event_name": "Stop", "last_assistant_message": "bye"},
                          env={"AUTOPM_DOTNET_END_REPORT": "warn"})
        self.assertFalse(r.blocked)
        self.assertTrue(r.warned)


if __name__ == "__main__":
    unittest.main()
