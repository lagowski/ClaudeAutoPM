import unittest

from helpers import KIT, HookTestCase, edit_event

SCOPE = """# Issue 42: add discount rule

Some text.

## Scope

```
src/Shop.Domain/Discount.cs
src/Shop.Domain.Tests/
src/Shop.Application/**/*.cs
```

## Notes
src/Elsewhere.cs is mentioned here but is not in scope.
"""


class ScopeGuardTest(HookTestCase):
    hook = "scope_guard.py"

    def test_no_scope_file_allows_with_warning(self):
        r = self.run_hook(edit_event(str(self.repo / "src/Any.cs")))
        self.assertFalse(r.denied)
        self.assertTrue(r.warned)
        self.assertIn("no scope file", r.reason)

    def test_listed_file_allowed(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / "src/Shop.Domain/Discount.cs")))
        self.assertTrue(r.silent, r.stdout)

    def test_relative_path_resolved_from_repo_root(self):
        self.write(".claude/scope.md", SCOPE)
        (self.repo / "src").mkdir(exist_ok=True)
        ev = edit_event("src/Shop.Domain/Discount.cs")
        ev["cwd"] = str(self.repo)
        r = self.run_hook(ev)
        self.assertTrue(r.silent, r.stdout)

    def test_directory_entry_allows_files_below(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / "src/Shop.Domain.Tests/DiscountTests.cs")))
        self.assertTrue(r.silent, r.stdout)

    def test_glob_entry(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / "src/Shop.Application/Orders/Place.cs")))
        self.assertTrue(r.silent, r.stdout)

    def test_unlisted_file_denied(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / "src/Elsewhere.cs")))
        self.assertTrue(r.denied)
        self.assertIn("src/Elsewhere.cs", r.reason)

    def test_env_scope_file(self):
        self.write("briefs/issue-42.md", SCOPE)
        env = {"AUTOPM_DOTNET_SCOPE_FILE": "briefs/issue-42.md"}
        ok = self.run_hook(edit_event(str(self.repo / "src/Shop.Domain/Discount.cs")), env=env)
        bad = self.run_hook(edit_event(str(self.repo / "src/Other.cs")), env=env)
        self.assertTrue(ok.silent, ok.stdout)
        self.assertTrue(bad.denied)

    def test_scope_heading_without_fence_denies(self):
        self.write(".claude/scope.md", "## Scope\n\nsrc/A.cs\n")
        r = self.run_hook(edit_event(str(self.repo / "src/A.cs")))
        self.assertTrue(r.denied)
        self.assertIn("fenced", r.reason)

    def test_temp_dir_allowed(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.hook_tmp / "scratch.cs")))
        self.assertTrue(r.silent, r.stdout)

    def test_outside_repo_denied(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.base / "elsewhere" / "x.cs")))
        self.assertTrue(r.denied)

    def test_kit_files_never_editable_even_without_scope(self):
        r = self.run_hook(edit_event(str(KIT / "hooks" / "scope_guard.py")))
        self.assertTrue(r.denied)
        self.assertIn("kit", r.reason)

    def test_kit_files_never_editable_even_in_off_mode(self):
        r = self.run_hook(edit_event(str(KIT / "VERSION")), env={"AUTOPM_DOTNET_SCOPE_GUARD": "off"})
        self.assertTrue(r.denied)

    def test_copy_installed_kit_config_protected(self):
        r = self.run_hook(edit_event(str(self.repo / ".claude/autopm-dotnet.json")))
        self.assertTrue(r.denied)

    def test_scope_file_itself_protected(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / ".claude/scope.md")))
        self.assertTrue(r.denied)

    def test_warn_mode(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / "src/Elsewhere.cs")),
                          env={"AUTOPM_DOTNET_SCOPE_GUARD": "warn"})
        self.assertFalse(r.denied)
        self.assertTrue(r.warned)

    def test_multiedit(self):
        self.write(".claude/scope.md", SCOPE)
        r = self.run_hook(edit_event(str(self.repo / "src/Elsewhere.cs"), tool="MultiEdit", edits=[]))
        self.assertTrue(r.denied)


if __name__ == "__main__":
    unittest.main()
