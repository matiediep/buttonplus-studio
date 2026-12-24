# Third-party software and assets

Button+ Studio for Homey and Studio Desktop generate **Info → Libraries and
licenses** from their respective production npm packages, license texts and
copyright notices. The pages also cover fonts, firmware libraries and Desktop
USB tooling. The native Home Assistant build copies the Desktop editor assets,
including its notices page, and stages its own browser compiler and rasterizer.
Review the actual Marketplace package and its Python requirements for that
edition.

Regenerate the Homey and Desktop pages with
`node scripts/sync-studio-licenses.cjs` after dependency or asset changes.
Keep the original license files in release packages.

| Area | Existing notices / source |
| --- | --- |
| Studio project code | The [project license](LICENSE) is `GPL-3.0-only`. Preserve attribution for derived upstream code and the terms of third-party components. |
| Desktop runtime | Preserve the packaged `LICENSE.electron.txt` and `LICENSES.chromium.html` for runtime components. |
| Home Assistant integration | The [manifest](home-assistant-studio/native/custom_components/buttonplus_studio/manifest.json) declares `pycryptodome` and `nodejs-wheel-binaries`. Review the installed versions and their notices, the staged browser bundles and WebAssembly, and the bundled firmware against the Marketplace artifact. The Node.js wheel supplies the Node.js runtime and its notices. |
| USB tooling | Preserve notices for esptool, its flasher stubs, the Python runtimes and dependencies, and the macOS PyInstaller bootloader. The macOS inventory is tied to the shipped worker's SHA-256 and includes Pillow's bundled native library notices. See [worker sources and build instructions](standalone-studio/native-tools/README.md). |
| SVG renderer | Preserve NanoSVG notice under `native-v2/main/third_party/`; Desktop also uses `@resvg/resvg-wasm`. |
| Filesystem | Preserve littlefs notice under `native-v2/main/third_party/littlefs/`. |
| Fonts | Preserve the bundled fonts' notices and the upstream OFL files under `Docs/third-party-licenses/`. |
| Firmware SDK | The panel application, bootloader and bundled USB bootstrap use ESP-IDF 5.5.6 and 5.5.7. The [SDK notices](Docs/third-party-licenses/esp-idf-5.5.6/inventory.json) include Espressif's copyright inventory, linked third-party library licenses and the Xtensa GCC runtime exception. |
| Homey | The app uses the Athom [Apps SDK](https://apps.developer.homey.app/). It also imports [`homey-api`](https://www.npmjs.com/package/homey-api/v/3.21.3) as a [production dependency](homey-app/package.json) for device events. Its notice permits use with Homey products and identifies the package source as proprietary to Athom B.V. Check the actual Homey package for that dependency and establish redistribution and license compatibility with Athom. The Homey platform and CLI are separate products. |
| Brand assets and previews | The public README uses third-party logos and the gallery preview includes a radio-station logo. Record the source, attribution and permission or terms for each included asset. |
| Manufacturer firmware | Not original Studio source. Do not upload downloaded manufacturer archives or device backups as project releases. Audit bundled USB bootstrap files separately. |

For each distribution, check its actual artifacts against the inventories,
preserve the original notices and provide the applicable corresponding source
and build materials, including for GPL and LGPL components of the USB worker.

## Source references for published packages

Record the exact source revision and build instructions alongside each binary release. Check the linked source from a public session and confirm that it matches the package. Verify the notices and corresponding source for bundled components, including the USB worker and firmware.

The public Desktop 0.3.391 beta includes a project source archive from revision `cf4c004eff29917d209723c5b1f6cc298bdb3fc5`. Use the named archive for this build. [Desktop 0.3.391 source archive](https://github.com/matiediep/buttonplus-studio/releases/download/desktop-v0.3.391/ButtonPlus-Studio-0.3.391-source.tar.gz)

## Offline emoji tiles and firmware sequence index

Studio v1 tiles are 32-pixel rasterizations of [Noto Color Emoji](https://github.com/google/fonts/tree/main/ofl/notocoloremoji)
using HarfBuzz and Skia, quantized to 16 palette entries with Pillow. The index uses
the fully qualified sequences in [Unicode Emoji 18.0](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt).
The [copyright and license notices](homey-app/lib/native/emoji-LICENSE.txt) ship with each library.
