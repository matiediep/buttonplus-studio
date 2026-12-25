"""Regression checks for repository links in Home Assistant installation packages."""

from io import BytesIO
from unittest import TestCase
from zipfile import ZipFile

from package_marketplace import _validate_archive


class MarketplaceLinksTest(TestCase):
    """Cover both the integration metadata and the generated sidebar."""

    def test_repository_links(self):
        """Accept both public repositories and reject historical links even across reads."""
        old = b"buttonplus-" + b"alternative-firmware-homey-standalone"
        with ZipFile(BytesIO(), "w") as archive:
            archive.writestr("manifest.json", b'{"documentation":"https://github.com/matiediep/buttonplus-studio"}')
            archive.writestr("www/quick-start.js", b"https://github.com/matiediep/buttonplus-studio-home-assistant")
            _validate_archive(archive)
            archive.writestr("www/old.js", b" " * (1024 * 1024 - 15) + old.upper() + b"/releases")
            with self.assertRaisesRegex(ValueError, "www/old.js"):
                _validate_archive(archive)

    def test_retired_manifest(self):
        """Reject an obsolete documentation URL in the root manifest."""
        with ZipFile(BytesIO(), "w") as archive:
            archive.writestr("manifest.json", b'https://github.com/matiediep/buttonplus-'
                             b'alternative-firmware-homey-standalone')
            with self.assertRaisesRegex(ValueError, "manifest.json"):
                _validate_archive(archive)


class MarketplaceLimitsTest(TestCase):
    """Check both Marketplace size limits and the exact installed firmware list."""

    def test_release_limits(self):
        """Accept the boundary and reject an excess in either direction independently."""
        from unittest.mock import patch
        from package_marketplace import _check_package, _required_firmware

        required = _required_firmware()
        with ZipFile(BytesIO(), "w") as archive, patch("package_marketplace.MAX_DOWNLOAD_SIZE", 4):
            for name in required:
                archive.writestr(name, b"x")
            _check_package(archive, 4, required)
            with self.assertRaisesRegex(ValueError, "Marketplace limit"):
                _check_package(archive, 5, required)
            archive.writestr("extra", b"x")
            with self.assertRaisesRegex(ValueError, "Marketplace limit"):
                _check_package(archive, 4, required)

    def test_firmware_inventory(self):
        """Reject missing, substituted and additional packages, including nested files."""
        from package_marketplace import _check_package, _required_firmware

        required = _required_firmware()
        for files in (sorted(required)[1:], sorted(required)[1:] + ["old.bpf"],
                      [*required, "nested/extra.BPF"]):
            with ZipFile(BytesIO(), "w") as archive:
                for name in files:
                    archive.writestr(name, b"x")
                with self.assertRaisesRegex(ValueError, "maximum four"):
                    _check_package(archive, 1, required)
