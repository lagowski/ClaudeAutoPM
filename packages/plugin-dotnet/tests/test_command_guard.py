import subprocess
import unittest

from helpers import KIT, HookTestCase, bash_event


class CommandGuardTest(HookTestCase):
    hook = "command_guard.py"

    def assertDenied(self, cmd, **kw):
        r = self.run_hook(bash_event(cmd), **kw)
        self.assertTrue(r.denied, f"expected deny for {cmd!r}: {r.stdout}")
        return r

    def assertAllowed(self, cmd, **kw):
        r = self.run_hook(bash_event(cmd), **kw)
        self.assertFalse(r.denied, f"expected allow for {cmd!r}: {r.stdout}")
        return r

    # --- push to main/master
    def test_push_to_main_denied(self):
        self.assertDenied("git push origin main")
        self.assertDenied("git push origin HEAD:master")
        self.assertDenied("git push -u origin refs/heads/main")
        self.assertDenied("cd x && git push origin main")

    def test_bare_push_on_main_branch_denied(self):
        subprocess.run(["git", "-C", str(self.repo), "checkout", "-q", "-b", "main"], check=True)
        self.assertDenied("git push")

    def test_push_head_on_main_branch_denied(self):
        subprocess.run(["git", "-C", str(self.repo), "checkout", "-q", "-b", "main"], check=True)
        self.assertDenied("git push origin HEAD")
        self.assertDenied("git push -u origin HEAD")
        self.assertDenied("git push origin @")

    def test_push_feature_branch_allowed(self):
        self.assertAllowed("git push -u origin feature/x")
        self.assertAllowed("git push")  # repo is on feature/x
        self.assertAllowed("git push origin HEAD")
        self.assertAllowed("git push origin @")

    def test_branch_named_like_main_prefix_allowed(self):
        self.assertAllowed("git push origin maintenance")

    # --- --no-verify and force
    def test_no_verify_denied(self):
        self.assertDenied('git commit --no-verify -m "x"')
        self.assertDenied('git commit -n -m "x"')
        self.assertDenied("git push --no-verify origin feature/x")

    def test_force_push_denied(self):
        self.assertDenied("git push --force origin feature/x")
        self.assertDenied("git push -f origin feature/x")
        self.assertDenied("git push --force-with-lease origin feature/x")
        self.assertDenied("git push origin +feature/x")

    # --- deleting tests
    def test_rm_test_file_denied(self):
        self.assertDenied("git rm src/Shop.Tests/DiscountTests.cs")
        self.assertDenied("rm -rf src/Shop.Domain.Tests/")
        self.assertDenied("rm tests/OrderTests.cs")

    def test_rm_test_file_with_reason_allowed(self):
        self.assertAllowed('git rm src/Shop.Tests/OldTests.cs && git commit -m '
                           '"test-removal: covered by DiscountRuleTests since #41"')

    def test_rm_production_file_allowed(self):
        self.assertAllowed("git rm src/Shop.Domain/Old.cs")
        self.assertAllowed("rm -rf bin obj")

    def test_commit_of_staged_test_deletion_needs_reason(self):
        self.write("src/Shop.Tests/ATests.cs", "class A {}")
        subprocess.run(["git", "-C", str(self.repo), "add", "-A"], check=True)
        subprocess.run(["git", "-C", str(self.repo), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-q", "-m", "init"], check=True)
        (self.repo / "src/Shop.Tests/ATests.cs").unlink()
        subprocess.run(["git", "-C", str(self.repo), "add", "-A"], check=True)
        self.assertDenied('git commit -m "chore: cleanup"')
        self.assertAllowed('git commit -m "test-removal: duplicate of BTests"')

    # --- kit dir
    def test_write_to_kit_dir_denied(self):
        self.assertDenied(f"echo x > {KIT}/hooks/scope_guard.py")
        self.assertDenied(f"sed -i '' 's/a/b/' {KIT}/VERSION")
        self.assertDenied(f"rm -rf {KIT}/hooks")
        self.assertDenied('echo "{}" > .claude/autopm-dotnet.json')

    def test_read_kit_dir_allowed(self):
        self.assertAllowed(f"cat {KIT}/VERSION")
        self.assertAllowed(f"python3 {KIT}/hooks/session_probe.py < /dev/null")

    def test_kit_rule_ignores_off_mode(self):
        self.assertDenied(f"rm -rf {KIT}/hooks", env={"AUTOPM_DOTNET_COMMAND_GUARD": "off"})

    def test_warn_mode(self):
        r = self.run_hook(bash_event("git push --force origin feature/x"),
                          env={"AUTOPM_DOTNET_COMMAND_GUARD": "warn"})
        self.assertFalse(r.denied)
        self.assertTrue(r.warned)

    def test_plain_command_silent(self):
        r = self.run_hook(bash_event("dotnet test"))
        self.assertTrue(r.silent, r.stdout)


if __name__ == "__main__":
    unittest.main()
