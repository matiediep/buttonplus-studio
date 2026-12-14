# Third-party software and assets

The **Info → Libraries and licenses** page in both Studio editions contains
the production npm inventory and available license texts and copyright
notices. It also includes selected notices for fonts, panel firmware libraries,
and Desktop USB tooling. Regenerate the pages with
`node scripts/sync-studio-licenses.cjs` after dependency or asset changes.
The generated inventory is one part of the redistribution review. Keep the
original license files in release packages.

| Area | Existing notices / source |
| --- | --- |
| Homey app | `homey-app/LICENSE` contains GNU GPL version 3. Preserve attribution for derived upstream code. |
| Desktop runtime | Preserve the packaged `LICENSE.electron.txt` and `LICENSES.chromium.html` for runtime components. |
| Home Assistant placement runtime | The integration installs `nodejs-wheel-binaries` from PyPI. The wheel supplies the Node.js runtime and its license notices. |
| USB tooling | Preserve notices for esptool, its flasher stubs, the Python runtimes and dependencies, and the macOS PyInstaller bootloader. The macOS inventory is tied to the shipped worker's SHA-256 and includes Pillow's bundled native library notices. See [worker sources and build instructions](standalone-studio/native-tools/README.md). |
| SVG renderer | Preserve NanoSVG notice under `native-v2/main/third_party/`; Desktop also uses `@resvg/resvg-wasm`. |
| Filesystem | Preserve littlefs notice under `native-v2/main/third_party/littlefs/`. |
| Fonts | Preserve the bundled fonts' notices and the upstream OFL files under `Docs/third-party-licenses/`. |
| Firmware SDK | The panel application, bootloader and bundled USB bootstrap use ESP-IDF 5.5.6. The [SDK notices](Docs/third-party-licenses/esp-idf-5.5.6/inventory.json) include Espressif's copyright inventory, linked third-party library licenses and the Xtensa GCC runtime exception. |
| Homey | Homey is from Athom B.V. The app calls the platform's [Apps SDK](https://apps.developer.homey.app/) and [Web API](https://api.developer.homey.app/). The platform runtime and Homey CLI's proprietary `homey-api` package are separate from the Studio distribution. Studio accesses the optional Buienalarm integration through Homey's app API. |
| Manufacturer firmware | Not original Studio source. Do not upload downloaded manufacturer archives or device backups as project releases. Audit bundled USB bootstrap files separately. |

For each distribution, check its actual artifacts against the inventories,
preserve the original notices and provide the applicable corresponding source
and build materials, including for GPL and LGPL components of the USB worker.
