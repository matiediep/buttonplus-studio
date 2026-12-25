"""Build the release ZIP that Home Assistant Marketplace extracts into the integration folder."""

import argparse
import ast
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[2]
COMPONENT = Path(__file__).resolve().parent / "custom_components" / "buttonplus_studio"
FILENAME = "ButtonPlus-Studio-Home-Assistant.zip"


# Home Assistant Marketplace applies this limit to transfer and expansion separately.
MAX_DOWNLOAD_SIZE = 100 * 1024 * 1024


def _required_firmware() -> set[str]:
    """Read the four runtime build numbers without loading Home Assistant on the build host."""
    source = COMPONENT / "firmware_packages.py"
    builds = {
        node.targets[0].id: node.value.value
        for node in ast.parse(source.read_bytes()).body
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
        and isinstance(node.value, ast.Constant) and type(node.value.value) is int
    }
    names = {"Studio-0.3.%d.bpf" % builds["BUNDLED_BUILD"]}
    for key in ("ORIGINAL_TRANSITION_BUILD", "CURRENT_TRANSITION_BUILD", "UPGRADE_BUILD"):
        names.add(f"upgrade-firmware/Studio-0.3.{builds[key]}.bpf")
    if len(names) != 4:
        raise ValueError("Expected distinct transition and target firmware")
    return names


def _check_package(archive: ZipFile, download_size: int, required: set[str]) -> None:
    """Reject oversized or incomplete releases before replacing the previous ZIP."""
    expanded = sum(entry.file_size for entry in archive.infolist())
    if max(download_size, expanded) > MAX_DOWNLOAD_SIZE:
        raise ValueError(f"Marketplace limit {MAX_DOWNLOAD_SIZE} bytes exceeded: "
                         f"ZIP {download_size}, expanded {expanded}")
    files = [name for name in archive.namelist() if name.lower().endswith(".bpf")]
    if len(files) > 4 or sorted(files) != sorted(required):
        raise ValueError(f"Missing or unexpected firmware (maximum four): {files}")


def _validate_archive(archive: ZipFile) -> None:
    """Check links while reading each entry to EOF for ZIP checksum verification."""
    if "manifest.json" not in archive.namelist():
        raise ValueError("Marketplace ZIP has no manifest.json")
    pattern = (ROOT / "scripts/retired-repository.regex").read_bytes().strip()
    retired = re.compile(pattern, re.IGNORECASE)
    for entry in archive.infolist():
        with archive.open(entry) as source:
            tail = b""
            while chunk := source.read(1024 * 1024):
                data = tail + chunk
                if retired.search(data):
                    raise ValueError(f"Retired Studio repository in {entry.filename}")
                # Keep enough bytes for a fixed-width match across chunk boundaries.
                tail = data[-len(pattern):]


def package_marketplace(output_directory: Path) -> Path:
    """Archive tracked integration files and the staged editor, with the manifest at the root."""
    manifest = json.loads((COMPONENT / "manifest.json").read_text(encoding="utf-8"))
    www = COMPONENT / "www"
    for asset in ("index.html", "native-compiler.js", "rasterizer.wasm"):
        if not (www / asset).is_file():
            raise ValueError(f"Run stage.cjs first: missing www/{asset}")
    if f'?ha={manifest["version"]}"' not in (www / "index.html").read_text(encoding="utf-8"):
        raise ValueError("Run stage.cjs for the current manifest version")

    tracked = subprocess.check_output(
        ["git", "ls-files", "-z", "--", str(COMPONENT.relative_to(ROOT))], cwd=ROOT
    ).decode().split("\0")
    files = {ROOT / name for name in tracked if name}
    files.update(
        item for item in www.rglob("*")
        if item.is_file() and not any(part.startswith(".") for part in item.relative_to(www).parts)
    )

    required = _required_firmware()
    files = {item for item in files if item.suffix.lower() != ".bpf"
             or item.relative_to(COMPONENT).as_posix() in required}

    output_directory.mkdir(parents=True, exist_ok=True)
    output = output_directory / FILENAME
    with TemporaryDirectory(dir=output_directory) as temporary:
        candidate = Path(temporary) / FILENAME
        with ZipFile(candidate, "w", compression=ZIP_DEFLATED) as archive:
            for item in sorted(files):
                relative = item.relative_to(COMPONENT)
                if item.resolve() != item or not item.is_file():
                    raise ValueError(f"Expected a regular integration file: {relative}")
                archive.write(item, relative.as_posix())
        with ZipFile(candidate) as archive:
            _check_package(archive, candidate.stat().st_size, required)
            _validate_archive(archive)
        candidate.replace(output)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_directory", type=Path)
    print(package_marketplace(parser.parse_args().output_directory))
