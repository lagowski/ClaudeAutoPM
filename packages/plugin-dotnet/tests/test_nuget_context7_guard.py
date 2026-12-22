import json
import time
import unittest

from helpers import HookTestCase, edit_event

CSPROJ = """<Project Sdk="Microsoft.NET.Sdk">
  <ItemGroup>
    <PackageReference Include="xunit" Version="2.9.0" />
  </ItemGroup>
</Project>
"""


def c7_transcript(path, library="Polly"):
    lines = [
        {"type": "user", "message": {"role": "user", "content": "add retries"}},
        {"type": "assistant", "message": {"role": "assistant", "content": [
            {"type": "tool_use", "id": "tu1", "name": "mcp__context7__resolve-library-id",
             "input": {"libraryName": library, "query": "retry policy"}}]}},
        {"type": "user", "message": {"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": "tu1",
             "content": [{"type": "text", "text": "/app-vnext/polly"}]}]}},
    ]
    path.write_text("\n".join(json.dumps(l) for l in lines) + "\n")


class NugetContext7GuardTest(HookTestCase):
    hook = "nuget_context7_guard.py"

    def setUp(self):
        super().setUp()
        self.proj = self.write("src/Shop.Api/Shop.Api.csproj", CSPROJ)
        self.transcript = self.base / "t.jsonl"
        self.transcript.write_text("")

    def add(self, pkg, tool="Edit", path=None):
        new = f'<PackageReference Include="{pkg}" Version="8.0.0" />'
        p = str(path or self.proj)
        if tool == "Edit":
            ev = edit_event(p, old_string="  </ItemGroup>", new_string=f"    {new}\n  </ItemGroup>")
        elif tool == "Write":
            ev = edit_event(p, tool="Write", content=CSPROJ.replace("</ItemGroup>", new + "</ItemGroup>"))
        else:
            ev = edit_event(p, tool="MultiEdit", edits=[{"old_string": "x", "new_string": new}])
        ev["transcript_path"] = str(self.transcript)
        return self.run_hook(ev)

    def test_new_package_without_context7_denied(self):
        r = self.add("Polly")
        self.assertTrue(r.denied)
        self.assertIn("polly", r.reason)

    def test_new_package_with_context7_in_transcript_allowed_and_remembered(self):
        c7_transcript(self.transcript)
        self.assertTrue(self.add("Polly").silent)
        tsv = (self.cache / "context7-seen.tsv").read_text()
        self.assertTrue(tsv.startswith("polly\t"))
        self.transcript.write_text("")          # a later session: cache is enough
        self.assertTrue(self.add("Polly").silent)

    def test_mention_only_in_tool_result_counts(self):
        c7_transcript(self.transcript, library="resilience")
        lines = self.transcript.read_text().replace("/app-vnext/polly", "Polly docs")
        self.transcript.write_text(lines)
        self.assertTrue(self.add("Polly").silent)

    def test_other_package_still_denied(self):
        c7_transcript(self.transcript)
        self.assertTrue(self.add("Serilog").denied)

    def test_prefix_does_not_count(self):
        c7_transcript(self.transcript, library="Polly")
        self.assertTrue(self.add("Polly.Extensions").denied)

    def test_expired_cache_entry_ignored(self):
        self.cache.mkdir(parents=True, exist_ok=True)
        old = int(time.time()) - 8 * 24 * 3600
        (self.cache / "context7-seen.tsv").write_text(f"polly\t{old}\tsess-0\n")
        self.assertTrue(self.add("Polly").denied)

    def test_fresh_cache_entry_allows(self):
        self.cache.mkdir(parents=True, exist_ok=True)
        (self.cache / "context7-seen.tsv").write_text(f"polly\t{int(time.time())}\tsess-0\n")
        self.assertTrue(self.add("Polly").silent)

    def test_existing_package_version_bump_allowed(self):
        ev = edit_event(str(self.proj), old_string='Include="xunit" Version="2.9.0"',
                        new_string='Include="xunit" Version="2.9.3"')
        self.assertTrue(self.run_hook(ev).silent)

    def test_write_and_multiedit(self):
        self.assertTrue(self.add("Polly", tool="Write").denied)
        self.assertTrue(self.add("Polly", tool="MultiEdit").denied)

    def test_directory_packages_props(self):
        props = self.write("Directory.Packages.props", "<Project><ItemGroup></ItemGroup></Project>")
        ev = edit_event(str(props), old_string="<ItemGroup>",
                        new_string='<ItemGroup><PackageVersion Include="Polly" Version="8.5.0" />')
        ev["transcript_path"] = str(self.transcript)
        self.assertTrue(self.run_hook(ev).denied)

    def test_other_files_ignored(self):
        ev = edit_event(str(self.repo / "src/A.cs"), old_string="x",
                        new_string='<PackageReference Include="Polly" />')
        self.assertTrue(self.run_hook(ev).silent)

    def test_warn_mode(self):
        self.env["AUTOPM_DOTNET_NUGET_CONTEXT7_GUARD"] = "warn"
        r = self.add("Polly")
        self.assertFalse(r.denied)
        self.assertTrue(r.warned)


if __name__ == "__main__":
    unittest.main()
