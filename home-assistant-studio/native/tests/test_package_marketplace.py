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
