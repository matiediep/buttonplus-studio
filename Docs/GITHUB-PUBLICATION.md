# GitHub publication

Use [matiediep/buttonplus-studio](https://github.com/matiediep/buttonplus-studio) as the default GitHub repository for Button+ Studio source, branches and releases. Push the project’s main branch to the public repository’s main branch. Publish approved distribution assets, checksums and release notes through [GitHub Releases](https://github.com/matiediep/buttonplus-studio/releases). Home Assistant Marketplace packages continue to use [their distribution repository](https://github.com/matiediep/buttonplus-studio-home-assistant).

## Desktop and Homey release channels

- **Desktop**. Publish the Mac and Windows assets and update manifests together. Mark a beta as a GitHub prerelease. Studio Desktop offers it on the **Beta** channel. Complete the [Desktop signing and update checks](git-workflow.md#desktop-ondertekenen-voor-publicatie). Use the fixed filenames in the [Desktop updater instructions](../standalone-studio/README.md#app-updates).
- **Homey**. Validate the build, upload it with `homey app publish` and set it to **Test** in Homey Developer Tools. For a stable release, submit the tested build for Athom certification and publish it to **Live** after approval. Homey distributes the update on the corresponding channel. Include the Homey listing and release notes on the public GitHub release. Any CLI ZIP is a separate manual installation option. [Homey publishing guide](https://apps.developer.homey.app/app-store/publishing) · [Homey update behavior](https://apps.developer.homey.app/app-store/updates)

Follow the [project’s release and dependency checks](git-workflow.md#check-dependencies-before-publication-or-a-full-build). Check the intended repository and review assets for secrets and distribution rights before uploading. Keep build artifacts in GitHub Releases. [GitHub release asset guidance](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

## Direct Desktop downloads

For every Desktop release, including each beta, put **Download Desktop** and the version directly below the release heading, before the changelog. Link the **Mac (Apple Silicon) · DMG** and **Windows x64 · Setup** installers in bold. Put **Mac ZIP** and **Windows portable** on the next line when available.

Use the uploaded assets’ `browser_download_url` values for that exact tag. After publishing, check the [release list](https://github.com/matiediep/buttonplus-studio/releases) with **Assets** collapsed. Verify that each link downloads the matching file for that version.

## Direct Home Assistant downloads

For every [Home Assistant release](https://github.com/matiediep/buttonplus-studio-home-assistant/releases), put a bold download link above the changelog. Include the version, beta or stable channel and ZIP format in the label. Use the exact release asset URL for `ButtonPlus-Studio-Home-Assistant.zip`.

During the open beta, also put the current beta ZIP link above the stable download on the release GitHub marks **Latest**. Refresh that link with each beta and remove it when the beta ends. Keep the stable download clearly labelled. Verify both entry points with **Assets** collapsed and check the ZIP checksum and integration manifest version.

## Historical releases

On 30 November 2026, a complete prerelease was published in the private repository [matiediep/buttonplus-alternative-firmware-homey-standalone](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone).

The [complete Studio prerelease](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/releases/tag/studio-2026-11-30-desktop-0.3.246) contains Homey Studio 0.1.519, Studio Desktop 0.3.246 for Mac arm64 and Windows x64, the native Home Assistant integration 0.1.158, and signed panel firmware 0.3.213. All ten downloads were checked against their GitHub SHA-256 digests. The release includes its full source archive, checksums and build notes. The release tag identifies the matching source commit. Earlier releases and tags remain available.

## Historical initial download preparation

These are existing build artifacts. No software rebuild, version increment,
installation or hardware operation is part of this repository preparation.

| Target | Version | Size | Asset filename |
| --- | --- | --- | --- |
| macOS Apple Silicon installer | 0.3.26 | 155.7 MiB | `Button+ Studio Desktop-0.3.26-arm64.dmg` |
| macOS Apple Silicon app ZIP | 0.3.26 | 157.4 MiB | `Button+ Studio Desktop-0.3.26-Mac-arm64.zip` |
| Windows x64 installer | 0.3.25 | 154.0 MiB | `Button+ Studio Desktop Setup 0.3.25.exe` |
| Windows x64 portable | 0.3.25 | 140.1 MiB | `Button+ Studio Desktop 0.3.25 Portable.exe` |
| Signed Studio firmware | 0.3.124 | 1.8 MiB | `Studio-0.3.124.bpf` |

The Homey source metadata is 0.1.195. Do not describe a source ZIP as a signed
Homey installer or a Homey App Store release. Homey deployment uses the Homey CLI
and the component's release instructions. Confirm the live Homey version before
any subsequent code build or installation.

Use separate release tags such as `desktop-v0.3.26`, `desktop-v0.3.25`,
`firmware-v0.3.124`, and `homey-v0.1.195`. Do not relabel the existing Windows25
executables as Desktop26. Mac26 was a Mac-specific packaging change.

`release-assets.json` records local paths, byte sizes and SHA-256 hashes;
`SHA256SUMS.txt` is ready to attach alongside the downloads. Upload only after
checking the destination and licence inventory. Never overwrite a release tag
or existing asset without inspecting it first.

## Excluded local data

The root `.gitignore` tracks the three Studio editions, panel firmware, shared
documentation and synchronization scripts. It excludes local release inventories,
released walkthrough PDFs, superseded OTA copies, build output, validation
captures, recovery snapshots, local state, credentials and installed dependencies.
Keep the signed OTA packages selected by the controllers and the USB bootstrap
files needed to build Studio. Do not use `git add -f` to bypass these exclusions.

Before the initial commit, review `git ls-files --others --exclude-standard` and
the staged diff. Check for credentials and device-specific backups. Test fixture
passwords and strings used to parse private keys are not themselves real secrets;
review matches rather than deleting library code based only on keywords.

## Clean checkout build inputs

Run `npm ci` inside `homey-app/` and `standalone-studio/`. For shared docs run
`node scripts/sync-documentation.cjs` from the root. See each component README for
its own build and test requirements.

When distributing `homey-app/` on its own, include its hidden `.npmrc`,
`package-lock.json` and `vendor/parseuri-compat/`. Exclude `node_modules/`
and `.homeybuild/`. Check the extracted copy with `npm ci` followed by
`npm ls --parseable --all --only=prod`, the dependency check used by Homey CLI.

Desktop's beforePack hook selects the newest signed BPF from `native-v2/output/`.
That output directory is intentionally not committed. Before building Desktop
from a fresh checkout, download the matching signed Studio firmware release,
verify its SHA-256, and place it in `native-v2/output/`. The matching currently
bundled BPF also exists in `standalone-studio/vendor/firmware/`; it may be copied
there for a build of this snapshot. Never download or generate a replacement
private signing key. Firmware signing material remains outside the repository.

Bundled USB bootstrap files are required by the existing installer. Preserve
those inputs and audit their provenance/licences before wider distribution.
Manufacturer firmware downloads and complete device backups are not release
assets for this project.

## Checks used for the initial private publication

Preserve existing licence and attribution files. Review
[third-party notices](../THIRD_PARTY_NOTICES.md), including GPL-governed source,
USB tooling, runtimes, font files and embedded libraries. An initial inventory is
not a declaration that all redistribution obligations have been checked.

Once the repository URL and authenticated access are available: inspect existing
remote contents, verify private visibility, create a source commit, push without
force, create the appropriate releases, upload matching assets and checksums,
and verify remote filenames, sizes, access and source commit references. Record
the resulting links here only after those operations succeed.

## Historical private repository destination

The owner supplied `matiediep/buttonplus-alternative-firmware-homey-standalone`.
The authenticated GitHub page confirmed Private visibility and an initial commit
containing a GPL-3.0 LICENSE. Preserve that initial commit and licence when
importing the prepared source. The initial archive uses tag
`studio-initial-2026-11-23`; later component releases can use the separate tags
above. The archive date identifies the prepared builds, even if upload completes
after midnight.

GitHub normalizes spaces in uploaded asset filenames to dots. For downloaded
assets use `SHA256SUMS-GitHub.txt`; `SHA256SUMS.txt` records local original names.

## Private firmware test channel

In each controller, open **Configuration → Firmware → GitHub** and configure a
credential with **Contents: Read** for the fixed `matiediep/buttonplus-firmware-test`
repository. **Remove GitHub access** clears the stored token. The [private test repository](https://github.com/matiediep/buttonplus-firmware-test/releases/latest)
is the dedicated firmware channel. It started with signed firmware 0.3.158.
Configure an owner token restricted to this repository. A GitHub organization
can give future testers the **Read** role on the firmware repository.

Publish a regular release marked **Latest** with exactly one signed
`Studio-0.3.N.bpf` asset. Leave the version in the filename equal to the build
in the package; GitHub supplies the asset SHA-256 digest. Regular releases with
different artifacts can share that repository if its **Latest** release still
contains the firmware asset. Never include signing material in a release.

Studio checks the channel automatically and displays the installed and offered
versions. Use **Check for new firmware** to refresh immediately. Automatic
installation is an explicit per-panel choice and becomes eligible after an
increase of the Studio version. A first launch records the installed version;
restarting the same version does not queue another installation. Offline panels
can receive the queued release when available. USB recovery stays available in
Studio Desktop.
