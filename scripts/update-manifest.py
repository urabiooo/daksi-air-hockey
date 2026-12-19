#!/usr/bin/env python3
"""Refresh the release manifest after building or editing a LEURA release."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = ROOT / "FILE_MANIFEST.json"
PACKAGE_PATH = ROOT / "package.json"
NEW_TRACKED_FILES = (
    "public/js/personal.js",
    "public/style-personal.css",
    "public/assets/studio/duel-041.webp",
    "public/assets/studio/vault42.webp",
    "public/js/vault.js",
    "public/style-vault.css",
    "tests/design.test.js",
    "tests/browser-personal.cjs",
    "public/js/regalia.js",
    "public/js/atelier.js",
    "public/style-atelier.css",
    "server/dress.js",
    "tests/atelier.test.js",
    "tests/browser-atelier.cjs",
    "server/ui-assets.js",
    "tests/ui-assets.test.js",
    "public/js/tour.js",
    "public/style-tour-039.css",
    "tests/browser-tour-039.cjs",
    "CHECK_039_RU.md",
    "public/js/play_hub.js",
    "public/js/shot_challenge.js",
    "public/js/shot_room.js",
    "public/style-play-038.css",
    "tests/browser-play-038.cjs",
    "tests/challenges.test.js",
    "CHECK_038_RU.md",
    "CHECK_028_RU.md",
    "scripts/update-manifest.py",
    "tests/arena-rebuild-028.test.js",
    "tests/browser-motion-027.cjs",
    ".github/workflows/arena-rebuild.yml",
    ".github/workflows/case-reel.yml",
    "tests/case-reel.test.js",
    "tests/browser-case-reel.cjs",
    "public/style-cosmetics-029.css",
    "public/style-approved-029.css",
    "public/style-signature-029.css",
    "public/style-artwork-029.css",
    "public/assets/studio/concept-rink-029.webp",
    "public/assets/studio/concept-plinth-029.webp",
    "tests/browser-concept-art.cjs",
    "tests/browser-match-equipment.cjs",
    "tests/browser-artwork-carousel.cjs",
    "tests/browser-signature-ui.cjs",
    "tests/browser-approved-visual.cjs",
    "tests/browser-cosmetics-029.cjs",
    "tests/browser-finish-ui.cjs",
    ".github/workflows/cosmetics-029.yml",
    "public/style-market-038.css",
    "public/style-navigation-038.css",
    "public/js/account_loadouts.js",
    "tests/market.test.js",
    "tests/browser-shell-038.cjs",
    "tests/browser-market-038.cjs",
    ".github/workflows/player-market.yml",
)


def record(path: Path, relative: str) -> dict[str, object]:
    data = path.read_bytes()
    return {"path": relative, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    package = json.loads(PACKAGE_PATH.read_text(encoding="utf-8"))
    entries = {item["path"]: item for item in manifest.get("files", [])}

    for relative in list(entries) + list(NEW_TRACKED_FILES):
        path = ROOT / relative
        if path.is_file():
            entries[relative] = record(path, relative)

    manifest["version"] = package["version"]
    manifest["files"] = [entries[key] for key in sorted(entries)]
    MANIFEST_PATH.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Updated {MANIFEST_PATH.name}: {manifest['version']} · {len(entries)} files")


if __name__ == "__main__":
    main()
