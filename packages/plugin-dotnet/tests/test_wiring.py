import json
import re
import unittest

from helpers import HOOKS, KIT

EXPECTED = {
    ("PreToolUse", "scope_guard.py"), ("PreToolUse", "test_first_guard.py"),
    ("PreToolUse", "nuget_context7_guard.py"), ("PreToolUse", "command_guard.py"),
    ("PostToolUse", "check_edit.py"), ("PostToolUse", "test_first_guard.py"),
    ("SessionStart", "session_probe.py"), ("Stop", "end_report.py"),
}


def wired(cfg):
    out = set()
    for event, groups in cfg["hooks"].items():
        for g in groups:
            for h in g["hooks"]:
                self_script = re.search(r"/hooks/([a-z_0-9]+\.py)", h["command"]).group(1)
                out.add((event, self_script))
    return out


class WiringTest(unittest.TestCase):
    def test_every_json_file_parses(self):
        files = [p for p in KIT.rglob("*.json") if ".git" not in p.parts]
        self.assertGreaterEqual(len(files), 5)
        for p in files:
            with self.subTest(p=str(p.relative_to(KIT))):
                json.loads(p.read_text(encoding="utf-8"))

    def test_plugin_hooks_json(self):
        cfg = json.loads((HOOKS / "hooks.json").read_text())
        self.assertEqual(wired(cfg), EXPECTED)
        for g in cfg["hooks"]["PreToolUse"] + cfg["hooks"]["PostToolUse"]:
            for h in g["hooks"]:
                self.assertIn("${CLAUDE_PLUGIN_ROOT}", h["command"])

    def test_settings_snippet(self):
        cfg = json.loads((KIT / "settings.snippet.json").read_text())
        self.assertEqual(wired(cfg), EXPECTED)

    def test_scripts_exist(self):
        for _, script in EXPECTED:
            self.assertTrue((HOOKS / script).is_file(), script)

    def test_manifest_and_marketplace_agree(self):
        plugin = json.loads((KIT / ".claude-plugin/plugin.json").read_text())
        market = json.loads((KIT.parent.parent / ".claude-plugin/marketplace.json").read_text())
        entry = [p for p in market["plugins"] if p["source"] == "./packages/plugin-dotnet"]
        self.assertEqual([e["name"] for e in entry], [plugin["name"]])
        self.assertEqual(plugin["version"], (KIT / "VERSION").read_text().strip())


if __name__ == "__main__":
    unittest.main()
