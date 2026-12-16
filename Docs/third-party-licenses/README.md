# Upstream notices

These files supply the notices missing from an npm or USB worker package, or
the notices for fonts referenced by Studio. Preserve the original text.

| File | Upstream source |
| --- | --- |
| Resvg-MPL-2.0.txt | [resvg-js v2.6.2 LICENSE](https://github.com/yisibl/resvg-js/blob/v2.6.2/LICENSE) |
| data-uri-to-buffer-MIT.txt | MIT notice in the README of the installed data-uri-to-buffer 4.0.1 package. |
| tr46-MIT.txt | [First upstream MIT license file](https://github.com/jsdom/tr46/blob/3a6f29721e7063b9ffd421e461a54beae6170001/LICENSE.md). The npm package for 0.0.3 declares MIT but contains no license file. |
| pySerial-BSD.txt | [pySerial v3.5 LICENSE.txt](https://github.com/pyserial/pyserial/blob/v3.5/LICENSE.txt) |
| DM-Sans-OFL.txt | [DM Sans OFL](https://github.com/google/fonts/blob/main/ofl/dmsans/OFL.txt) |
| Manrope-OFL.txt | [Manrope OFL](https://github.com/google/fonts/blob/main/ofl/manrope/OFL.txt) |
| Roboto-Condensed-OFL.txt | [Roboto Condensed OFL](https://github.com/google/fonts/blob/main/ofl/robotocondensed/OFL.txt) |

## Release inventories

- `esp-idf-5.5.6/` preserves notices from the project's ESP-IDF v5.5.6
  SDK. The Studio 0.3.356 build uses 5.5.7 with identical SDK notice files and Espressif Xtensa GCC 14.4.0. Its GCC runtime notices match those for 14.2.0. The panel application and
  bootloader linker maps and the bundled USB bootstrap's SDK version were
  used to identify the components. The directory also includes the upstream
  [TLSF notice](https://github.com/mattconte/tlsf/blob/master/tlsf.h).
  Review the linker maps and refresh the inventory when the SDK, toolchain,
  linked components or USB bootstrap changes.
- `macos-usb/` records the SHA-256 of the shipped PyInstaller worker.
  The archive's module and binary tables, build metadata and matching
  installed package notices identify its components. Pillow's license file
  includes its native libraries' notices. Python's embedded
  [OpenSSL](https://github.com/openssl/openssl/tree/openssl-3.5.10) and
  [Expat](https://github.com/libexpat/libexpat/tree/R_2_11_0) have separate
  notices. Review the archive and refresh the inventory when the worker changes.
