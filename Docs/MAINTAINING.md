# Maintaining Button+ Studio

[Project overview](../README.md) · [Documentation index](README.md)

## Local Mac verification after each Desktop change

When Mathijs requests a change that affects Button+ Studio Desktop, build and install the updated Mac app locally as part of the task. This also applies between releases.

1. Quit the current Desktop app even if an editor or dialog is open. Discard unsaved edits in the open editor as part of the restart. This is the default and needs no separate confirmation. Wait for any active USB, firmware or panel operation to finish before quitting.
2. For a [local test build](../standalone-studio/README.md#local-desktop-test-builds), verify the ad-hoc signature. For a release, follow the [release signing checks](git-workflow.md#desktop-ondertekenen-voor-publicatie). Install the verified app at `/Applications/Button+ Studio Desktop.app`. Keep the existing user profile, saved designs, settings and controller connections.
3. Launch the installed copy from Applications in Mathijs’s existing Studio environment. Verify that the updated build opened and the existing connections are available. Leave the app open in the foreground so Mathijs can check the change immediately.

## Release procedure

Follow the [Git workflow](git-workflow.md) for branches, test builds, release commits and GitHub publication.

<a id="studio-and-panel-firmware-compatibility"></a>

### Button+ Studio and panel firmware compatibility

Button+ Studio for Homey, Button+ Studio Desktop, the Home Assistant integration and panel firmware can reach users at different times. Each edition targets the firmware running on the panel at placement time. Keep basic operation working on the recommended firmware and, by default, at least the previous stable firmware release that uses the current five-character pairing and secure local HTTP connection. Track the oldest firmware supported for basic operation in the release notes. Raise that minimum only for a documented technical reason and include the upgrade path.

- **Set a minimum per feature.** Reuse the shared design compiler and its firmware checks in all three editions. Use a compatible encoding or simpler behavior when it still meets the purpose of the feature. When firmware is too old for a requested feature, show the required version and stop before replacing the active design. Keep the saved draft available so the user can adjust it or retry after updating.
- **Preserve existing behavior when firmware ships first.** Keep published commands, replies and design records working for the published Button+ Studio editions. Add new functionality through compatible extensions or a versioned format. If the new firmware cannot safely preserve an existing workflow, wait for the compatible controller release to become available on its distribution channel before offering the firmware update to its users.
- **Check both upgrade orders.** For each affected edition, check the candidate Button+ Studio build with the target firmware and with the oldest supported firmware. Check the candidate firmware with the latest Button+ Studio version users can actually install from each affected channel, including the live Homey Store build while its successor is pending approval. Verify that an existing design survives an update and that the applicable basic workflows still work, including connection, design placement, button actions and live values. Check the changed feature on supported firmware and verify its fallback or placement error below the feature minimum. Record exact versions and whether the checks used a simulator or physical hardware.

Apply the compatibility check to the controller that places the design. When Desktop is connected to Homey, Homey compiles and sends the design. Each physical panel has one direct controller, and panels managed by different controllers can run different supported firmware versions.

### Editor compatibility contract

The installation that stores the design includes optional `designSupport` metadata in authenticated `GET /studio`, `GET /studio/editor` and panel workspace snapshots, including unchanged revision replies. The existing permission and panel scope still apply. Example for the Homey app:

```json
{"schema":1,"platform":"homey","installed":"0.1.741","features":["artwork","mqttArtwork","textFit"]}
```

- The platform is `homey`, `home-assistant` or `desktop`. The app version is separate from the Homey OS and panel firmware. Schema 1 lists at most 128 case-sensitive feature identifiers of up to 64 characters. An unknown schema, wrong controller, offline snapshot or invalid declaration leaves support unknown. Feature metadata never grants access or modifies the design revision.
- Keep the two copies of `settings/design-support.js` aligned. Add a feature identifier, editor label, object detection, firmware requirement and tests together. Advertise the identifier on each supporting controller, including native Home Assistant. The list of features available before this contract must stay specific to those releases. Browser exports carry optional `requiredFeatures` outside the design. Keep normal controller validation and revision checks even when metadata is present.
- The common case uses the existing snapshot. For a linked Homey without a declaration, Desktop reuses its connection-scoped version cache without blocking startup. Homey app 0.1.740 supports the three initial features. Version 0.1.734 lacks both discovery mechanisms. On the old main-screen type error, match the first rejected object in library order, including shared elements. Do not turn connection, permission or revision failures into update advice.
- Saves cover the library. Placement checks enabled pages on the target panel after resolving templates and visibility. The compiler remains responsible for checking hardware before transfer. Offer only built-in update destinations. Preserve pending drafts and retry through the existing save route after the user updates the controller. No extra storage migration, panel protocol or firmware release is required.

The controller must understand `sheetLight` for the More key’s idle colour and pulse fields, including explicitly disabled settings. These reuse the existing button encoding. The `pinAttention` option requires firmware 0.3.386 for active alerts. Earlier controllers that already supported these options are recognised only by their exact verified version and complete five-feature declaration. The editor uses the existing snapshot and scans the draft only when required. Rechecking a saved design after an update needs no new connection or migration.

### Permanent release and download links

Link new public distribution pages to the [Button+ Studio releases repository](https://github.com/matiediep/buttonplus-studio/releases). While it contains only prereleases, link to the release list or a specific tag. Once a stable release is published there, use the public repository’s `releases/latest` URL for the current stable release and `releases/latest/download/` for stable assets. Older packages remain available through their original release pages.

Use the exact filenames below. Keep capitalisation and extensions identical. Record component versions in the release notes and package metadata. For Homey Test and Live, link the corresponding Homey listing from the public GitHub release. [Publication workflow](GITHUB-PUBLICATION.md) · [GitHub documentation on release links](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases)

| Download | Fixed filename |
| --- | --- |
| Homey CLI installation package | `ButtonPlus-Studio-Homey.zip` |
| Home Assistant integration | `ButtonPlus-Studio-Home-Assistant.zip` |
| Button+ Studio Desktop for Mac Apple Silicon (DMG) | `ButtonPlus-Studio-Desktop-Mac-arm64.dmg` |
| Button+ Studio Desktop for Mac Apple Silicon (ZIP) | `ButtonPlus-Studio-Desktop-Mac-arm64.zip` |
| Button+ Studio Desktop for Windows x64 (installer) | `ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe` |
| Button+ Studio Desktop for Windows x64 (portable) | `ButtonPlus-Studio-Desktop-Portable-Windows-x64.exe` |
| Signed panel firmware | `ButtonPlus-Studio-Firmware.bpf` |
| SHA-256 checksums | `SHA256SUMS.txt` |

## Development approach

Follow the [project instructions](../AGENTS.md#verplicht-vóór-ontwerp-implementatie-en-review) and the [design documentation and application profiles](README.md#ontwerpdocumenten-en-applicatieprofielen) for changes and reviews.

### Answer with a concise summary

Give Mathijs the answer or outcome first, usually in one short paragraph. State what happened, why it matters, and any uncertainty that changes the conclusion. Include technical details, logs, or steps when they are needed to understand the answer or when Mathijs asks for them.

### Investigate reported problems before changing anything

When Mathijs reports an error, asks whether something is a bug, or asks what went wrong, treat that as a request for diagnosis. Inspect the relevant code, logs, and current state without making changes. Explain what you found, flag any uncertainty, and propose a fix or describe the available options so Mathijs can choose the approach.

Wait for an explicit request to implement the fix or approval of the proposed approach before editing code or configuration, restarting services, reinstalling software, or deploying firmware. This also applies to local test builds and test panels. If you discover a separate problem while working on an approved change, report it and propose a next step before expanding the scope.

### Get explicit approval before rolling back an installation

Only roll back an installed Studio edition or panel firmware, or restore earlier configuration, designs or data, after Mathijs explicitly approves that specific action. This applies after a crash or regression and during an approved deployment. Before asking for approval, identify the affected installation, the current and proposed versions or restore point, and the changes or data the rollback would undo.

### Keep interface text concise

Follow the [UI design guidance on layout and component text](../ontwerprichtlijnen/README-ui-ontwerp.md#layout-en-componenten).

### Load optional features on demand

Apply the [performance and memory guidelines](../ontwerprichtlijnen/README-codeontwerp.md#prestaties-geheugen-en-caching) to optional code, editor libraries and live integrations. After editing a Studio translation catalogue, run `node scripts/sync-studio-server-locales.cjs` to refresh the language packs used by the Node processes.

On Homey and Desktop, load server-side translations by language. Initialize Homey's Desktop bridge at its first request. Store completed placement responses in temporary files while they remain available to the editor. Release them when their jobs leave the existing history or Studio shuts down.

Run Node.js panel compilation in a temporary worker in Homey and Desktop. The worker owns SVG rendering and terminates after it returns the compiled design. Home Assistant already compiles saved designs in a temporary process. When Homey's cover-art worker fails, continue placement without the optional artwork.

Validate the editable design when it is saved. Missing live sources do not block placement. Keep the saved bindings and activate the design once the target panel confirms a compatible package.

Store design content once per revision. Draft and per-panel placement records reference the stored version, with placement state and timestamps kept as metadata. An ordinary Homey placement leaves the stored draft untouched. Reset and handover may intentionally change the draft.

### Handle button feedback on the panel first

For a direct action, use the physical button-down event. Update the display and send the command to the configured controller as soon as the button is pressed. This applies to controls such as Play/Pause, volume, dimming, hue, saturation, white tone and target temperature. Each short press sends exactly one command, including when several presses occur in quick succession. For a repeating adjustment, the press sends the first step, holding sends the repeat steps and release stops repetition.

When a button assigns distinct actions to multiple gestures, preserve the window needed to identify the gesture. When only a controller can determine the outcome, show that the input was registered while awaiting its result.

Use the reported device state to confirm or correct the local display. Keep the newest pending value visible through intermediate reports and show the last reported state if confirmation times out. Test that a direct command is sent and the display changes while the button is still held. Check that release sends zero additional commands. Test with controller feedback deliberately delayed and verify reconciliation on Homey, Button+ Studio Desktop and Home Assistant where the action is supported.

### Keep panel-owned values local and use Homey events

Firmware updates every value used by the panel that the panel can measure or calculate itself. This applies to the display and to any other use on the panel, including local temperature, ambient light and the local clock. The panel may report these values to Homey for capabilities and Flows. Homey must never send a panel-owned value back to the same panel for local use. An active NTP design uses the panel clock from startup for time, date and standby. The controller supplies an hourly standby correction only in controller-clock mode.

On Homey startup, Studio gathers the initial values for the active design once and pushes them to the panel. When the panel requests its initial state, for example after it reboots, or when the connection recovers and state may be missing, Studio sends the required initial values again. After synchronization, Homey pushes only changes from events. A complete event supplies the new value directly. Studio requests only the missing information when an event is incomplete. Homey must never schedule a general refresh of panel values. One queue per Studio installation sends its panels’ initial values for the visible pages first, then the remaining values in at most ten groups per panel with a 250 ms pause between groups. Live changes take priority over waiting initial groups.

Read hardware inventory and diagnostics directly from the selected panel for each request. Homey returns the result to the requester without buffering or caching it. The caller, such as the Desktop hardware dialog or any Flow action that offers a diagnostics request, controls when to ask again. Homey runs no hardware polling timer. See the [Homey data exchange details](../homey-app/README.md#gegevensuitwisseling-tussen-homey-en-het-paneel).

<a id="maintain-and-build-all-three-studio-editions"></a>

### Maintain and build all three Button+ Studio editions

Button+ Studio Desktop, Button+ Studio for Homey and Button+ Studio for Home Assistant must offer the same features wherever their platforms support them. When adding, changing or fixing a shared feature in one edition, update and verify it in all three as part of the same change. Keep the user-visible workflow, behavior and results consistent across editions. This applies to panel discovery and pairing, editors, templates, libraries, design models, compilers, panel protocols and documentation.

Reuse as much of the existing implementation as possible so shared features follow the same rules in all three editions. Adapt the parts that depend on each platform's native APIs, services or interface. Limit functional differences to features that depend on capabilities specific to a platform, such as a direct USB connection from Desktop. Document the reason for each functional difference and report any verification still outstanding.

| Edition | Platform-specific responsibilities |
| --- | --- |
| **Button+ Studio Desktop** | Direct USB firmware installation, flash backups and USB recovery. Electron, local file dialogs and standalone panel management. |
| **Button+ Studio for Homey** | Homey devices, capabilities, Flows, permissions, storage and Homey's own panel pairing and management. |
| **Home Assistant** | Home Assistant entities, actions, events, authentication, storage and the native integration's panel pairing and management. The editor opens in the Home Assistant sidebar. |

Automatic discovery of new Button+ panels is an example of a shared feature that must work the same way in all three editions. Use the same discovery and validation rules and show the same eligible panels under equivalent network conditions. All three editions check the Button+ Studio pairing endpoint on the local network and show valid panels ready to pair, regardless of MAC prefix. Manual pairing by IP address is also available in all three editions.

Studio configuration backup and restore, downloadable Studio diagnostics, MQTT display sources and button actions, and network updates from a signed firmware file are shared workflows. Home Assistant uses its configured MQTT integration for the broker connection. Each edition keeps its own backup format and controller credentials. Desktop can restore a library-only backup into a fresh installation. The management cards and network firmware form share the same layout. Broker configuration and USB controls follow the platform. See the [native Home Assistant guide](../home-assistant-studio/native/README.md#back-up-herstel-en-studio-logboek) for these workflows.

The pre-commit hook checks the Git index for references to the retired private Studio repository across all editions and documentation. The Home Assistant packager applies the [same fixed-width pattern](../scripts/retired-repository.regex) to every ZIP entry during checksum verification, including generated editor assets. If validation fails, the previous ZIP stays in place. Correct the source link, rerun staging and package again.

Build the Home Assistant integration alongside Homey and Desktop for Button+ Studio releases, from the same source snapshot. Run `node home-assistant-studio/native/stage.cjs` from the project root to refresh the bundled editor and browser compiler. Run `python3 home-assistant-studio/native/package_marketplace.py <output-directory>` to package the integration files and generated `www` assets with `manifest.json` at the archive root for Home Assistant Marketplace. Check the editor and the changed workflows in Home Assistant before distributing its ZIP. The [native integration guide](../home-assistant-studio/native/README.md#onderhoud-en-builds) documents its build and verification.

### Copy reusable templates and custom icons between Studio editions

Start with fresh configuration backups from the source and destination editions. Use the template IDs from `pageTemplates` in the source backup to select the lighting, media, heating, covering or device templates to copy.

```sh
node scripts/copy-studio-library.cjs source.json destination.json result.json template-id
```

Import the resulting backup in the destination edition. The command keeps the destination panel designs and settings and adds the selected templates and the source's custom SVG icon library. Template shortcuts and status icons keep the IDs derived from their SVG content. Use `--icons-only` in place of template IDs to copy just the icons. When you add a copied template to a panel page, choose the devices from the destination controller.

### Test desktop release packages before publication

Test each final Button+ Studio Desktop download included in the release, including a package carried forward from an earlier release.

- **macOS DMG:** open the DMG, install Button+ Studio Desktop through the normal route, and launch the installed app.
- **Windows installer EXE:** run setup through completion and launch the installed app.
- **Windows portable EXE:** launch it directly and test it separately from the installed app.

For each file, check that the main window opens and shows the release version. Use Mathijs's Parallels Windows VM only for this check of final Windows release files. Keep the check to running the installer and launching the installed app and the portable EXE. Keep the VM off during feature development, bug fixing, intermediate builds and routine testing. Leave all macOS host settings untouched, including the default browser, default apps, and file and link associations. If an available Windows test path cannot leave host settings untouched, stop and record the check as open. An already available compatibility layer such as Wine may be used for this release check if it leaves host settings untouched.

Record the filename, version, test environment and result before publication. A failed, incomplete or skipped check blocks publication of that package unless Mathijs explicitly approves proceeding for that file.

### Check dependencies before publication or a full build

Run this check before publishing and whenever asked to build everything. Check the versions the build and its packages actually use against the official registries and upstream releases. A version already installed on the build machine is only the starting point for the check.

- Check direct and transitive npm dependencies in Button+ Studio for Homey, Button+ Studio Desktop and the firmware tools. Run `npm outdated --all` in each npm project and review the lockfiles for transitive updates. Compare with the latest stable upstream release and review manifest ranges that hold a dependency on an older version.
- Check non-npm dependencies too, including Node.js, Electron, ESP-IDF and its toolchain, the Home Assistant and Python requirements, and the bundled USB tools and libraries. Verify the actual versions used by the build and included in each package.
- Update outdated dependencies to the latest stable versions supported by the target platforms. Update manifests, lockfiles, toolchain pins and bundled files together. If the latest stable version is incompatible with a supported target, use the latest compatible version and record the dependency, the version used and the reason.
- Install npm dependencies with `npm ci` from the updated lockfiles and build with the recorded SDK and toolchain versions. Run the relevant tests, check the packaged versions, and update the third-party notices and licence inventory as required. Report any compatibility exceptions or checks you could not complete.

#### Build versions for the December 2026 beta

Use Node.js 26.15.1 (see `.node-version`) and Homey CLI 4.10.0 in the build environment. Verify both commands on PATH before building. Run the Home Assistant tests on Core 2026.12.4 with the integration requirements. Keep PyCryptodome 3.24.1 because Core includes packages requiring the 3.x ABI, including SwitchBot and Roborock. The ESP-IDF 6.1.1 trial fails at the JSON dependency. Port the JSON and MQTT components and verify the TLS allocator before adopting that SDK.

Desktop and Homey load node-fetch 3 via StudioFetch. Preserve the deadlines, abort signals and retry categories in both copies. Both lockfiles resolve mqtt-packet 10.0.0 for the client and cache configuration so disabling the number cache affects the active MQTT encoder. Verify this override with Node 22.19 or newer and exercise a real broker before publishing.

### Review translations with every change

Button+ Studio Desktop follows the operating system's preferred language for the full app, including the editor, Quick Start, USB setup and native menus. It supports Dutch (`nl`), English (`en`), German (`de`) and Spanish (`es`) and defaults to English when none of those languages is available. The shared editor uses the host language in Homey and Home Assistant.

Maintain Dutch (`nl`), English (`en`), German (`de`) and Spanish (`es`) in the shared Quick Start guide and its setup dialogs for Homey, Button+ Studio Desktop and Home Assistant. The guide uses the controller or app language when available, otherwise the computer or browser preferences. Use English when none of the detected languages is supported. Preserve regional variants such as `de-AT` and `es-MX` by resolving them to their supported base language.

For every change, review whether interface copy, dialogs, documentation or accessibility labels need translation updates. Update the four required language versions wherever the affected content supports them. Preserve existing translations, user-entered names and interpolation tokens such as `⟦0⟧`. The built-in user manual also remains available in French. The firmware developer reference is written in English.

Before releasing, check the affected screens and messages in each supported language and edition. Use the existing translation catalogues in both Button+ Studio editors for shared interface copy. Keep the language of panel content and settings separate from the language of Button+ Studio and the Quick Start guide.

### Controller and connection status in Desktop

The UI requirement for Button+ Studio Desktop is to show the registered controller for each panel and its reachability, and to show Desktop's own connections to Homey and Home Assistant separately. Identify the controller as this Desktop installation, a named Homey or Home Assistant instance, or unknown when ownership cannot be verified. Distinguish a configured connection that is offline from an active connection or one that has never been set up. A panel uses one direct controller at a time. Opening the editor through a controller and replacing the panel's direct pairing are separate actions.

Desktop can open the Homey editor through the Homey connection. **Link Home Assistant** exchanges a read-only inventory of placed designs so each installation can recognise panels owned by the other controller. An active panel design is protected independently of the firmware version. Refresh the inventory after changing a setup.

## Third-party licence maintenance

Whenever you add, remove or update a dependency, bundled tool, font or other third-party asset, update the **Info** page in both apps in the same change. Install the dependencies from both lockfiles, review the required notices and source availability, and run `node scripts/sync-studio-licenses.cjs`. Commit both generated pages and any new license inputs. Before packaging, run `node scripts/sync-studio-licenses.cjs --check` and verify that the release includes the notices and required source access.

When changing the panel SDK or USB workers, review the [release-specific inventories](third-party-licenses/README.md#release-inventories). Homey integration and its permissions are documented in the [Homey app README](../homey-app/README.md#homey-platform-and-permissions).
