import json
import unittest

from helpers import HookTestCase, bash_event, edit_event

VSTEST_RED = """  Determining projects to restore...
[xUnit.net 00:00:00.41]     Shop.Domain.Tests.DiscountTests.Applies_ten_percent [FAIL]
  Failed Shop.Domain.Tests.DiscountTests.Applies_ten_percent [3 ms]
Failed!  - Failed:     1, Passed:    12, Skipped:     0, Total:    13, Duration: 41 ms
"""
VSTEST_GREEN = "Passed!  - Failed:     0, Passed:    13, Skipped:     0, Total:    13\n"
COMPILE_RED = ("/r/src/Shop.Domain.Tests/DiscountTests.cs(12,17): error CS0246: The type or "
               "namespace name 'Discount' could not be found [/r/src/Shop.Domain.Tests/x.csproj]\n"
               "Build FAILED.\n")
COMPILE_PROD = ("/r/src/Shop.Domain/Order.cs(3,1): error CS1002: ; expected "
                "[/r/src/Shop.Domain/Shop.Domain.csproj]\nBuild FAILED.\n")


class TestFirstGuardTest(HookTestCase):
    hook = "test_first_guard.py"

    def prod(self):
        return edit_event(str(self.repo / "src/Shop.Domain/Discount.cs"))

    def record(self, command, stdout, stderr=""):
        return self.run_hook(bash_event(command, "PostToolUse",
                                        {"stdout": stdout, "stderr": stderr, "interrupted": False}))

    def test_production_edit_refused_without_red(self):
        r = self.run_hook(self.prod())
        self.assertTrue(r.denied)
        self.assertIn("failing test", r.reason)

    def test_test_file_edit_allowed(self):
        for p in ("src/Shop.Domain.Tests/DiscountTests.cs", "tests/Unit/Helpers.cs",
                  "src/Shop.IntegrationTests/Api.cs", "src/Shop/DiscountTests.cs"):
            r = self.run_hook(edit_event(str(self.repo / p)))
            self.assertTrue(r.silent, f"{p}: {r.stdout}")

    def test_non_cs_file_ignored(self):
        r = self.run_hook(edit_event(str(self.repo / "src/Shop.Domain/readme.md")))
        self.assertTrue(r.silent)

    def test_red_run_unlocks_production_edits(self):
        rec = self.record("dotnet test src/Shop.Domain.Tests", VSTEST_RED)
        self.assertIn("red", rec.reason.lower())
        state = json.loads((self.cache / "sess-1.json").read_text())
        self.assertTrue(state["red"])
        r = self.run_hook(self.prod())
        self.assertTrue(r.silent, r.stdout)

    def test_red_is_per_session(self):
        self.record("dotnet test", VSTEST_RED)
        r = self.run_hook({**self.prod(), "session_id": "other"})
        self.assertTrue(r.denied)

    def test_green_run_does_not_unlock(self):
        self.record("dotnet test", VSTEST_GREEN)
        self.assertTrue(self.run_hook(self.prod()).denied)

    def test_compile_red_in_test_file_counts(self):
        self.record("dotnet test", COMPILE_RED)
        self.assertTrue(self.run_hook(self.prod()).silent)

    def test_compile_error_in_production_does_not_count(self):
        self.record("dotnet test", COMPILE_PROD)
        self.assertTrue(self.run_hook(self.prod()).denied)

    def test_other_commands_do_not_record(self):
        self.record("dotnet build", VSTEST_RED)
        self.assertFalse((self.cache / "sess-1.json").exists())

    def test_mtp_summary_counts(self):
        self.record("dotnet test --project x", "Test run summary: Failed! - bin/x.dll\n"
                                               "  total: 5\n  failed: 2\n  succeeded: 3\n")
        self.assertTrue(self.run_hook(self.prod()).silent)

    def test_string_tool_response(self):
        self.run_hook(bash_event("dotnet test", "PostToolUse", "Exit code 1\n" + VSTEST_RED))
        self.assertTrue(self.run_hook(self.prod()).silent)

    def test_warn_only_env(self):
        r = self.run_hook(self.prod(), env={"AUTOPM_DOTNET_TEST_FIRST_GUARD": "warn"})
        self.assertFalse(r.denied)
        self.assertTrue(r.warned)

    def test_warn_only_config_file(self):
        self.write(".claude/autopm-dotnet.json", '{"modes": {"test_first_guard": "warn"}}')
        r = self.run_hook(self.prod())
        self.assertFalse(r.denied)
        self.assertTrue(r.warned)


if __name__ == "__main__":
    unittest.main()
