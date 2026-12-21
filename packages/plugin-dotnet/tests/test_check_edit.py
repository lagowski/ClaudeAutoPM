import json
import os
import stat
import sys
import unittest

from helpers import HookTestCase

FAKE = """#!{py}
import json, os, sys, time
log = os.environ["FAKE_LOG"]
with open(log, "a") as fh:
    fh.write(json.dumps({{"argv": sys.argv[1:], "cwd": os.getcwd()}}) + "\\n")
sub = sys.argv[1]
if os.environ.get("FAKE_SLEEP"):
    time.sleep(float(os.environ["FAKE_SLEEP"]))
if sub == "build" and os.environ.get("FAKE_BUILD_FAIL"):
    for i in range(30):
        print(f"src/A.cs({{i}},1): error CS1002: ; expected")
    sys.exit(1)
if sub == "format" and os.environ.get("FAKE_FORMAT_FAIL"):
    print("src/A.cs(3,1): error WHITESPACE: Fix whitespace formatting.")
    sys.exit(2)
sys.exit(0)
"""


def post(path):
    return {"hook_event_name": "PostToolUse", "tool_name": "Edit",
            "tool_input": {"file_path": path, "old_string": "a", "new_string": "b"},
            "tool_response": {"filePath": path}}


class CheckEditTest(HookTestCase):
    hook = "check_edit.py"

    def setUp(self):
        super().setUp()
        fake = self.base / "fake-dotnet"
        fake.write_text(FAKE.format(py=sys.executable))
        fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
        self.log = self.base / "dotnet.log"
        self.env.update({"AUTOPM_DOTNET_DOTNET": str(fake), "FAKE_LOG": str(self.log)})
        self.write("src/Shop.Domain/Shop.Domain.csproj", "<Project Sdk=\"Microsoft.NET.Sdk\" />")
        self.cs = self.write("src/Shop.Domain/Orders/Order.cs", "class Order {}")

    def calls(self):
        if not self.log.exists():
            return []
        return [json.loads(l) for l in self.log.read_text().splitlines()]

    def test_success_runs_build_and_format(self):
        r = self.run_hook(post(str(self.cs)))
        self.assertTrue(r.silent, r.stdout)
        calls = self.calls()
        self.assertEqual(calls[0]["argv"][0], "build")
        self.assertIn("-clp:ErrorsOnly", calls[0]["argv"])
        self.assertTrue(calls[0]["argv"][1].endswith("Shop.Domain.csproj"))
        self.assertEqual(calls[1]["argv"][0], "format")
        self.assertIn("--verify-no-changes", calls[1]["argv"])
        self.assertEqual(calls[1]["argv"][-1], os.path.join("Orders", "Order.cs"))

    def test_build_failure_blocks_with_first_20_lines(self):
        r = self.run_hook(post(str(self.cs)), env={"FAKE_BUILD_FAIL": "1"})
        self.assertTrue(r.blocked)
        self.assertIn("error CS1002", r.reason)
        self.assertIn("(10 more lines)", r.reason)
        self.assertEqual(len(self.calls()), 1)

    def test_format_failure_blocks(self):
        r = self.run_hook(post(str(self.cs)), env={"FAKE_FORMAT_FAIL": "1"})
        self.assertTrue(r.blocked)
        self.assertIn("WHITESPACE", r.reason)

    def test_csproj_edit_builds_without_format(self):
        r = self.run_hook(post(str(self.repo / "src/Shop.Domain/Shop.Domain.csproj")))
        self.assertTrue(r.silent, r.stdout)
        self.assertEqual([x["argv"][0] for x in self.calls()], ["build"])

    def test_no_dotnet_skips_with_note(self):
        env = {"AUTOPM_DOTNET_DOTNET": "", "PATH": "/nonexistent"}
        r = self.run_hook(post(str(self.cs)), env=env)
        self.assertFalse(r.blocked)
        self.assertIn("dotnet SDK not found", r.reason)

    def test_no_project_skips_with_note(self):
        loose = self.write("scripts/Tool.cs", "class T {}")
        r = self.run_hook(post(str(loose)))
        self.assertFalse(r.blocked)
        self.assertIn("no .csproj", r.reason)

    def test_timeout_skips_with_note(self):
        r = self.run_hook(post(str(self.cs)), env={"FAKE_SLEEP": "3", "AUTOPM_DOTNET_CHECK_TIMEOUT": "1"})
        self.assertFalse(r.blocked)
        self.assertIn("timed out", r.reason)

    def test_other_files_ignored(self):
        r = self.run_hook(post(str(self.repo / "README.md")))
        self.assertTrue(r.silent)
        self.assertEqual(self.calls(), [])

    def test_warn_mode(self):
        r = self.run_hook(post(str(self.cs)), env={"FAKE_BUILD_FAIL": "1", "AUTOPM_DOTNET_CHECK_EDIT": "warn"})
        self.assertFalse(r.blocked)
        self.assertTrue(r.warned)


if __name__ == "__main__":
    unittest.main()
