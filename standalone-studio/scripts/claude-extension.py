"""Bundle only the public stdio client and tool definitions for Claude Desktop."""
import json
from pathlib import Path
import sys
import zipfile


def build(destination):
    """Build the same credential-free extension for macOS and Windows."""
    root = Path(__file__).resolve().parents[1]
    package = json.loads((root / "package.json").read_text())
    manifest = {
        "manifest_version": "0.3",
        "name": "buttonplus-studio",
        "display_name": package["productName"],
        "version": package["version"],
        "description": "Read, design and configure Button+ panels with the running Studio Desktop app. Allow access once. Studio asks before placement, device actions and each camera image.",
        "author": {"name": package["author"]},
        "server": {"type": "node", "entry_point": "mcp-client.cjs",
                   "mcp_config": {"command": "node", "args": ["${__dirname}/mcp-client.cjs"]}},
        "compatibility": {"platforms": ["darwin", "win32"]},
    }
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr("manifest.json", json.dumps(manifest))
        for filename in ("mcp-client.cjs", "mcp-tools.cjs"):
            bundle.write(root / "src" / filename, filename)


if __name__ == "__main__":
    build(sys.argv[1])
