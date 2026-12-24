#!/bin/bash

# ClaudeAutoPM Update Script
# Updates existing installation to latest framework version

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration from environment variables
FORCE_UPDATE=${AUTOPM_FORCE:-0}
CREATE_BACKUP=${AUTOPM_BACKUP:-1}
PRESERVE_CONFIG=${AUTOPM_PRESERVE_CONFIG:-1}

# Paths
CLAUDE_DIR=".claude"
BACKUP_DIR=".claude-backup-$(date +%Y%m%d-%H%M%S)"
AUTOPM_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRAMEWORK_SOURCE="$AUTOPM_ROOT/autopm/.claude"

echo -e "${BLUE}🔄 ClaudeAutoPM Framework Update${NC}"
echo -e "${BLUE}=================================${NC}"

# Check if this is a ClaudeAutoPM project
if [ ! -d "$CLAUDE_DIR" ]; then
    echo -e "${RED}❌ Error: No .claude directory found${NC}"
    echo -e "${YELLOW}💡 This doesn't appear to be a ClaudeAutoPM project${NC}"
    echo -e "${YELLOW}   Run 'autopm install' to install the framework${NC}"
    exit 1
fi

# Check if config.json exists to verify it's our installation
if [ ! -f "$CLAUDE_DIR/config.json" ]; then
    echo -e "${RED}❌ Error: No config.json found in .claude directory${NC}"
    echo -e "${YELLOW}💡 This might not be a ClaudeAutoPM installation${NC}"
    if [ "$FORCE_UPDATE" = "0" ]; then
        echo -e "${YELLOW}   Use --force to proceed anyway${NC}"
        exit 1
    fi
fi

# JSON is read and written with node, which autopm itself runs on
if ! command -v node >/dev/null 2>&1; then
    echo -e "${RED}❌ Error: node not found in PATH; nothing was changed${NC}"
    exit 1
fi

# Print the top-level "version" of a JSON file (empty if it has none); fail if it is not a JSON object
json_version() {
    node -e '
      try {
        const data = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
        if (data === null || typeof data !== "object" || Array.isArray(data)) throw new Error("not a JSON object");
        console.log(data.version ?? "");
      } catch (error) {
        console.error(`   ${error.message}`);
        process.exit(1);
      }
    ' "$1"
}

# Get current version if available
CURRENT_VERSION=""
if [ -f "$CLAUDE_DIR/config.json" ]; then
    if ! CURRENT_VERSION=$(json_version "$CLAUDE_DIR/config.json"); then
        echo -e "${RED}❌ Error: Cannot read $CLAUDE_DIR/config.json; nothing was changed${NC}"
        echo -e "${YELLOW}💡 Repair the file, then run the update again${NC}"
        exit 1
    fi
fi

# Get new version from package.json
if ! NEW_VERSION=$(json_version "$AUTOPM_ROOT/package.json"); then
    echo -e "${RED}❌ Error: Cannot read $AUTOPM_ROOT/package.json; nothing was changed${NC}"
    exit 1
fi

echo -e "${BLUE}📋 Update Information:${NC}"
echo -e "   Current version: ${CURRENT_VERSION:-unknown}"
echo -e "   New version: ${NEW_VERSION:-unknown}"
echo -e "   Project: $(pwd)"
echo ""

# Check if versions are the same
if [ "$CURRENT_VERSION" = "$NEW_VERSION" ] && [ "$FORCE_UPDATE" = "0" ]; then
    echo -e "${GREEN}✅ Already up to date (v$CURRENT_VERSION)${NC}"
    echo -e "${YELLOW}💡 Use --force to reinstall anyway${NC}"
    exit 0
fi

# Steps that failed without stopping the run: with any of them the update is not complete
FAILED_STEPS=()

# Every temp file lives in one folder, removed on any exit
WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/autopm-update.XXXXXX")
trap 'rm -rf "$WORK_DIR"' EXIT

# Create backup if requested
if [ "$CREATE_BACKUP" = "1" ]; then
    echo -e "${YELLOW}📦 Creating backup...${NC}"
    if cp -r "$CLAUDE_DIR" "$BACKUP_DIR"; then
        echo -e "${GREEN}✅ Backup created: $BACKUP_DIR${NC}"
    else
        echo -e "${RED}❌ Failed to create backup${NC}"
        exit 1
    fi
fi

# Preserve important files
PRESERVED_FILES=()
if [ "$PRESERVE_CONFIG" = "1" ]; then
    echo -e "${YELLOW}💾 Preserving configuration files...${NC}"

    # List of files to preserve
    FILES_TO_PRESERVE=(
        "config.json"
        "settings.local.json"
        "teams.json"
        ".env.local"
    )

    # Create temp directory for preserved files
    TEMP_PRESERVE_DIR="$WORK_DIR/preserve"
    mkdir "$TEMP_PRESERVE_DIR"

    for file in "${FILES_TO_PRESERVE[@]}"; do
        if [ -f "$CLAUDE_DIR/$file" ]; then
            cp "$CLAUDE_DIR/$file" "$TEMP_PRESERVE_DIR/"
            PRESERVED_FILES+=("$file")
            echo -e "   📄 Preserved: $file"
        fi
    done
fi

# Preserve epics and PRDs directories
echo -e "${YELLOW}📁 Preserving project data...${NC}"
PROJECT_DIRS=(
    "epics"
    "prds"
)

TEMP_PROJECT_DIR="$WORK_DIR/project"
mkdir "$TEMP_PROJECT_DIR"
for dir in "${PROJECT_DIRS[@]}"; do
    if [ -d "$CLAUDE_DIR/$dir" ]; then
        cp -r "$CLAUDE_DIR/$dir" "$TEMP_PROJECT_DIR/"
        echo -e "   📂 Preserved: $dir/"
    fi
done

# Update framework files without overwriting local edits (#790).
# .claude/.autopm-manifest records the sha256 of every framework file as shipped at the last
# install/update ("<sha256>  <path relative to .claude>", sha256sum format). A file whose current
# hash differs from its recorded hash was edited locally: it is kept, and the shipped version is
# written next to it as <file>.autopm-new. A recorded file the user deleted is not reinstalled.
# Files the framework never shipped (your own, plugin-installed) are left alone. An existing file
# without a record is yours too, also when the framework now ships that name (#1171); only an install
# older than the manifest cannot tell, and there the shipped file wins.
echo -e "${YELLOW}📥 Updating framework files...${NC}"

if [ ! -d "$FRAMEWORK_SOURCE" ]; then
    echo -e "${RED}❌ Error: Framework source not found at $FRAMEWORK_SOURCE${NC}"
    exit 1
fi

# Framework directories and root files managed by update
FRAMEWORK_DIRS=(
    "agents"
    "commands"
    "rules"
    "scripts"
    "checklists"
    "hooks"
    "lib"
    "mcp"
    "providers"
    "strategies"
    "templates"
)
FRAMEWORK_FILES=(
    "base.md"
)

file_hash() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | cut -c1-64
    else
        shasum -a 256 "$1" | cut -c1-64
    fi
}

MANIFEST="$CLAUDE_DIR/.autopm-manifest"
OLD_MANIFEST="$WORK_DIR/old-manifest"
NEW_MANIFEST="$WORK_DIR/new-manifest"
SOURCE_LIST="$WORK_DIR/source-list"
touch "$OLD_MANIFEST" "$NEW_MANIFEST" "$SOURCE_LIST"
HAS_MANIFEST=0
if [ -f "$MANIFEST" ]; then
    cp "$MANIFEST" "$OLD_MANIFEST"
    HAS_MANIFEST=1
fi

recorded_hash() {
    awk -v p="$1" 'substr($0, 67) == p { print substr($0, 1, 64); exit }' "$OLD_MANIFEST"
}

in_update_scope() {
    local top="${1%%/*}" item
    for item in "${FRAMEWORK_DIRS[@]}"; do
        [ "$1" != "$top" ] && [ "$top" = "$item" ] && return 0
    done
    for item in "${FRAMEWORK_FILES[@]}"; do
        [ "$1" = "$item" ] && return 0
    done
    return 1
}

for dir in "${FRAMEWORK_DIRS[@]}"; do
    [ -d "$FRAMEWORK_SOURCE/$dir" ] && (cd "$FRAMEWORK_SOURCE" && find "$dir" -type f) >> "$SOURCE_LIST"
done
for file in "${FRAMEWORK_FILES[@]}"; do
    [ -f "$FRAMEWORK_SOURCE/$file" ] && echo "$file" >> "$SOURCE_LIST"
done

# Files a marketplace plugin now provides are no longer copied; remove the flat copies an older
# install left behind, keeping edited ones with the shipped version beside them (#911).
if [ -f "$AUTOPM_ROOT/install/install.js" ]; then
    SHIPPED_LIST="$WORK_DIR/shipped-list"
    PROJECT_DIR="$PWD" INSTALL_JS="$AUTOPM_ROOT/install/install.js" SHIPPED_LIST="$SHIPPED_LIST" node -e '
      const fs = require("fs");
      const Installer = require(process.env.INSTALL_JS);
      fs.writeFileSync(process.env.SHIPPED_LIST, [...Installer.pluginShippedPaths()].join("\n") + "\n");
      const { removed, kept } = Installer.removePluginCopies(process.env.PROJECT_DIR);
      if (removed.length) console.log(`   🗑️  Removed ${removed.length} flat copies now provided by plugins`);
      if (kept.length) {
        console.log(`✋ Kept ${kept.length} locally edited file(s) a plugin now provides; the shipped version is next to each as .autopm-new:`);
        for (const rel of kept) console.log(`   ✋ ${rel}`);
      }
    ' || {
        echo -e "${YELLOW}   ⚠️  Could not remove plugin copies${NC}"
        FAILED_STEPS+=("remove the flat copies that plugins now provide from $CLAUDE_DIR")
    }
    if [ -s "$SHIPPED_LIST" ]; then
        grep -vxFf "$SHIPPED_LIST" "$SOURCE_LIST" > "$SOURCE_LIST.tmp" || true
        mv "$SOURCE_LIST.tmp" "$SOURCE_LIST"
    fi
fi

KEPT_EDITS=()
UPDATED_COUNT=0
while IFS= read -r rel; do
    src="$FRAMEWORK_SOURCE/$rel"
    dst="$CLAUDE_DIR/$rel"
    new_hash=$(file_hash "$src")
    rec_hash=$(recorded_hash "$rel")
    echo "$new_hash  $rel" >> "$NEW_MANIFEST"

    if [ -e "$dst" ]; then
        cur_hash=$(file_hash "$dst")
        if [ "$cur_hash" = "$new_hash" ]; then
            rm -f "$dst.autopm-new"
        elif [ "$HAS_MANIFEST" = "1" ] && [ "$cur_hash" != "$rec_hash" ]; then
            cp "$src" "$dst.autopm-new"
            KEPT_EDITS+=("$rel")
        else
            cp "$src" "$dst"
            rm -f "$dst.autopm-new"
            UPDATED_COUNT=$((UPDATED_COUNT + 1))
        fi
    elif [ -z "$rec_hash" ]; then
        mkdir -p "$(dirname "$dst")"
        cp "$src" "$dst"
        UPDATED_COUNT=$((UPDATED_COUNT + 1))
    fi
done < "$SOURCE_LIST"
echo -e "   ✅ Installed or updated: $UPDATED_COUNT files"

# Recorded files the framework no longer ships: remove if unedited, keep (as yours) if edited.
# Recorded files outside update's scope stay recorded.
while IFS= read -r line; do
    rel="${line:66}"
    [ -z "$rel" ] && continue
    if ! in_update_scope "$rel"; then
        echo "$line" >> "$NEW_MANIFEST"
        continue
    fi
    grep -qxF -- "$rel" "$SOURCE_LIST" && continue
    if [ -f "$CLAUDE_DIR/$rel" ] && [ "$(file_hash "$CLAUDE_DIR/$rel")" = "${line:0:64}" ]; then
        rm -f "$CLAUDE_DIR/$rel"
        echo -e "   🗑️  Removed retired file: $rel"
    fi
done < "$OLD_MANIFEST"

cp "$NEW_MANIFEST" "$MANIFEST"

if [ ${#KEPT_EDITS[@]} -gt 0 ]; then
    echo -e "${YELLOW}✋ Kept ${#KEPT_EDITS[@]} file(s) you edited or added; the shipped version is next to each as .autopm-new:${NC}"
    for rel in "${KEPT_EDITS[@]}"; do
        echo -e "   ✋ $rel"
    done
    echo -e "${YELLOW}   To take the shipped version: mv .claude/<file>.autopm-new .claude/<file>${NC}"
fi

# Restore preserved files
if [ "$PRESERVE_CONFIG" = "1" ] && [ ${#PRESERVED_FILES[@]} -gt 0 ]; then
    echo -e "${YELLOW}♻️  Restoring preserved files...${NC}"
    for file in "${PRESERVED_FILES[@]}"; do
        if [ -f "$TEMP_PRESERVE_DIR/$file" ]; then
            cp "$TEMP_PRESERVE_DIR/$file" "$CLAUDE_DIR/"
            echo -e "   ♻️  Restored: $file"
        fi
    done
fi

# Restore project directories
echo -e "${YELLOW}♻️  Restoring project data...${NC}"
for dir in "${PROJECT_DIRS[@]}"; do
    if [ -d "$TEMP_PROJECT_DIR/$dir" ]; then
        cp -r "$TEMP_PROJECT_DIR/$dir" "$CLAUDE_DIR/"
        echo -e "   ♻️  Restored: $dir/"
    fi
done

# Register the enforcement hooks in .claude/settings.json, keeping the user's own entries (#859)
if [ -f "$AUTOPM_ROOT/install/install.js" ]; then
    echo -e "${YELLOW}🪝 Registering Claude Code hooks...${NC}"
    PROJECT_DIR="$PWD" INSTALL_JS="$AUTOPM_ROOT/install/install.js" node -e '
      const fs = require("fs"), path = require("path");
      const dir = process.env.PROJECT_DIR;
      let config = {};
      try { config = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "config.json"), "utf8")); } catch {}
      try {
        require(process.env.INSTALL_JS).registerClaudeHooks(dir, config);
      } catch (error) {
        console.error(`   ${error.message}`);
        process.exit(1);
      }
    ' || {
        echo -e "${YELLOW}   ⚠️  Could not register hooks in .claude/settings.json${NC}"
        FAILED_STEPS+=("register the hooks in .claude/settings.json")
    }

    # Enable the scenario plugins from marketplace claudeautopm (#911)
    echo -e "${YELLOW}🔌 Enabling plugins...${NC}"
    PROJECT_DIR="$PWD" INSTALL_JS="$AUTOPM_ROOT/install/install.js" node -e '
      const fs = require("fs"), path = require("path");
      const dir = process.env.PROJECT_DIR;
      let config = {};
      try { config = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "config.json"), "utf8")); } catch {}
      const plugins = Array.isArray(config.plugins) && config.plugins.length ? config.plugins : ["plugin-core", "plugin-pm"];
      try {
        const enabled = require(process.env.INSTALL_JS).registerPlugins(dir, plugins);
        console.log(`   ✅ Enabled ${enabled.map(n => n + "@claudeautopm").join(", ")} in .claude/settings.json`);
      } catch (error) {
        console.error(`   ${error.message}`);
        process.exit(1);
      }
    ' || {
        echo -e "${YELLOW}   ⚠️  Could not enable plugins in .claude/settings.json${NC}"
        FAILED_STEPS+=("enable the plugins in .claude/settings.json")
    }
fi

# Update scripts permissions
if [ -d "$CLAUDE_DIR/scripts" ]; then
    echo -e "${YELLOW}🔧 Setting script permissions...${NC}"
    find "$CLAUDE_DIR/scripts" -name "*.sh" -exec chmod +x {} \; 2>/dev/null || true
    find "$CLAUDE_DIR/hooks" -name "*.sh" -exec chmod +x {} \; 2>/dev/null || true
fi

# The version goes in last and only when every step worked: with the old version in config.json the
# next run does the missing steps instead of saying "Already up to date" (#1171).
if [ ${#FAILED_STEPS[@]} -eq 0 ]; then
    node -e '
      const fs = require("fs");
      const [file, version] = process.argv.slice(1);
      try {
        const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
        config.version = version;
        config.updated = new Date().toISOString().replace(/\.\d+Z$/, "Z");
        fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
      } catch (error) {
        console.error(`   ${error.message}`);
        process.exit(1);
      }
    ' "$CLAUDE_DIR/config.json" "$NEW_VERSION" || FAILED_STEPS+=("write the new version to $CLAUDE_DIR/config.json")
fi

if [ ${#FAILED_STEPS[@]} -gt 0 ]; then
    RERUN="autopm update"
    [ "$FORCE_UPDATE" = "0" ] || RERUN="autopm update --force"
    echo ""
    echo -e "${RED}❌ Update incomplete. These steps failed:${NC}"
    for step in "${FAILED_STEPS[@]}"; do
        echo -e "   ❌ $step"
    done
    [ "$CREATE_BACKUP" != "1" ] || echo -e "   Backup: $BACKUP_DIR"
    echo -e "${YELLOW}💡 Fix the cause shown above, then run '$RERUN' again${NC}"
    exit 1
fi

# Success message
echo ""
echo -e "${GREEN}✅ Update completed successfully!${NC}"
echo ""
echo -e "${BLUE}📊 Summary:${NC}"
echo -e "   Updated from: ${CURRENT_VERSION:-unknown} → $NEW_VERSION"
[ "$CREATE_BACKUP" != "1" ] || echo -e "   Backup: $BACKUP_DIR"
echo -e "   Preserved: ${#PRESERVED_FILES[@]} config files, ${#PROJECT_DIRS[@]} project directories"
echo ""

# Show what's new (if we can detect major changes)
if [ "$CURRENT_VERSION" != "$NEW_VERSION" ]; then
    echo -e "${BLUE}🆕 What's New in v$NEW_VERSION:${NC}"
    echo -e "   • Enhanced epic-decompose for multi-epic support"
    echo -e "   • Improved epic-sync with multi-epic workflows"
    echo -e "   • Updated release automation"
    echo -e "   • Better documentation and examples"
    echo ""
fi

echo -e "${BLUE}🚀 Next Steps:${NC}"
echo -e "   • Verify configuration: autopm config show"
echo -e "   • Test PM commands: /pm:validate"
echo -e "   • Check documentation: autopm --help"
echo ""

if [ "$CREATE_BACKUP" = "1" ]; then
    echo -e "${YELLOW}💡 Backup Note:${NC}"
    echo -e "   Your backup is saved at: $BACKUP_DIR"
    echo -e "   Remove it when you're satisfied with the update"
    echo ""
fi