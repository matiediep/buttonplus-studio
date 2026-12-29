# Button+ Studio panel firmware

Custom ESP-IDF firmware for the Button+ ESP32-S3 panel. The default Studio build in
`build.sh` is **0.3.400**. Signed transition build 0.3.280 upgrades panels still using the 2 MiB slots on versions such as 0.3.253. The owning Studio controller confirms the trial boot, runs the existing authenticated layout migration and then installs 0.3.400. See the [firmware release checks](../Docs/git-workflow.md#flashmigratie-bij-de-komende-tien-firmware-upgrades). The historical `README.txt` records earlier
hardware and memory experiments; its old version heading is not the current
release version.

## Studio clock verification in 0.3.400

A cached SDK configuration overrides project defaults. Studio configuration
now fails if the resolved CPU and octal PSRAM clocks differ from 240 and
80 MHz. Preserve any custom settings before moving sdkconfig.studio-local
and build-studio aside and regenerating them. Run
`bash tests/check-studio-clocks.sh` with CMake on PATH. The V2 screen bus
already uses the highest tested 40 MHz setting. V1 timing stays at 10 MHz.
Verify the running values with Studio hardware diagnostics after installation.

## H.264 lab build from 0.3.399

The standard build retains JPEG. To reproduce the isolated H.264 experiment,
use a clean build directory and export BUTTONPLUS_OPENH264 pointing to a
clean [Cisco OpenH264 v2.7.0](https://github.com/cisco/openh264/tree/v2.7.0)
checkout. From 0.3.400 the optional Studio profile loads sdkconfig.h264
for a 20480-byte supervisor stack. Run `bash tests/check-camera-h264.sh` here on macOS and use the normal
signed Studio build. The optional CMake adapter compiles the software decoder
only, using single-threaded ESP-IDF and PSRAM adaptations informed by the
[ESP32 port](https://github.com/jonasborn/openh264-esp32). Retain the
[OpenH264 notice](main/third_party/openh264-LICENSE.txt) with any test binary.

The paired test sender uses the camera slot and the same 21-byte artwork header
as JPEG. One bulk payload contains ASCII H264 and one Annex B access unit up to
65536 bytes. Supply progressive Main or Baseline up to 640 × 360, one slice,
SPS/PPS/IDR first and dependent slices in order. Never skip references. Start
a new chain with an IDR after a failure. Only one slot can own reference
pictures. Slot expiry, clear and design replacement release them. The diagnostic
receipt adds applyMs for queueing, decoding and conversion before LCD paint.
No extra listener, persistent pictures, camera credentials or Studio settings.
Homey, Desktop and Home Assistant continue sending JPEG. This is an opt-in
firmware experiment only. Do not mix JPEG and H.264 on a slot or enable for
production. The synchronous decoder stalls the supervisor, and there is too
little PSRAM headroom for concurrent uploads or layout changes.

On one ESP32-S3 (160 MHz, 40 MHz PSRAM) a Mac relayed compressed Homey WebRTC
units. A 30-frame sequence needed 8.50 s summed round trips. Selecting the
latest IDR on the active page gave 12 successful uploads in 14.08 s. Only
about 0.30 MB of PSRAM remained during sequential decoding. This measures
panel acceptance and raster generation, not optical LCD refresh.

The same panel running 0.3.400 reported 240 MHz CPU, 80 MHz PSRAM and
40 MHz display SPI. Thirty consecutive units took 6.26 s in summed round
trips. On a visible page, latest IDR only delivered 13 units in 14.24 s
(two HTTP 409 rejections). Restarting on each new IDR and decoding
consecutive slices in the time left delivered 15 IDRs and five dependent
pictures in 15.29 s. Five normal snapshot uploads also occurred across
the live trial. These timings include controller contention and different
camera content. The sequential test left about 0.30 MB free in PSRAM.

## Camera JPEG in 0.3.398

The authenticated artwork upload accepts a complete baseline JPEG for a camera
destination. The S3 ROM decoder scales into a bounded PSRAM raster. No listener
or camera credentials are added. See [camera limits and verification](../Docs/Media-artwork.md#camera-snapshots-development).

## Ordered status rules in 0.3.397

Studio stores operators in the existing matches list as `op` (eq, ne, lt, le, gt, ge, between), with `value` and an exclusive `to` for intervals. The numeric flag enables decimal comparisons. An optional fallback sets the colour only for unmatched valid values. The controller validates the design and sends a compact record over the existing authenticated placement route. No additional live requests or permissions are required. The panel checks offsets, lengths, finite bounds and order before activation. It reads the immutable table in place and caches the latest decimal conversion. Reconnect uses the existing raw value replay. Run `node native-v2/tests/check-studio-design.cjs --status-ranges` for decoder and output checks. Physical colour and brightness require visual confirmation.

## Front status lights in 0.3.396

Studio places one optional record per page over the existing authenticated design channel. Raw shared bindings are reused across buttons and restored with the design. The validated record stays in the design blob. Its 24-byte index gives direct access to at most 16 keys of 48 bytes per button. The lighting loop reads the visible sheet, compares exact values and redraws only when the resulting colour changes or the normal lighting state changes. Missing values clear the front LED. Press, Wi-Fi and startup indications keep priority. There are no new tasks, SQL calls, permissions or network requests. Run `bash native-v2/tests/check-button-toggle.sh` and the Studio status-lights tests. Physical checks remain pending.

## Pairing discovery in 0.3.395

While the five-character code is active, the pairing supervisor answers a short [UDP discovery query](../Docs/Firmware-Developer-Reference.html#pair-discovery) on the active LAN. It polls one datagram per interval without adding a task. The socket closes on exit and follows adapter changes. HTTP pairing remains available if the socket cannot open. On the host run `bash native-v2/tests/check-pair-discovery.sh`. Physical Wi-Fi and Ethernet checks are pending.

## Main screen redraw in 0.3.394

The main screen redraws when a requested color emoji arrives from Studio.

## Color emoji in 0.3.393

The shared font renderer matches the longest fully qualified sequence and requests
missing tiles from the paired Studio. See the [wire format](../Docs/Firmware-Developer-Reference.html#emoji-tiles)
and [memory and recovery notes](../Docs/UTF8-issue-2.md). Run
`bash native-v2/tests/check-emoji.sh` from the repository root. Serial tests on hardware verified a second pixel transfer when a tile arrives,
a single transfer on cache hits and replacement at 64 allocated tiles. The owner was
Homey. Desktop and Home Assistant also sent live values. Visual fidelity has not
been checked by eye.

## Availability retries in 0.3.391

The HTTP worker sends a single boot heartbeat on connection and schedules its
successor from the controller response. Acknowledgement requires HTTP 200,
a valid next challenge and no retry request. A failed exchange is retried
after 1, 2, 4 and then 8 seconds, returning to 15 seconds on success.
A due heartbeat precedes queued status events, without interrupting an active
request or consuming a queue slot for each retry. A reconnect resets the
deadline and challenge, retaining the boot identifier. Ethernet address
announcements keep their own 15-second cadence.

Run `node native-v2/tests/check-panel-heartbeat.cjs` from the repository root
for simulated timing, queue saturation and reconnect checks. Physical network
timing still requires a panel test.

## Connection diagnostics in 0.3.390

After a pairing reboot, a missing callback or button session triggers one TCP check after 18 seconds when online. The diagnostics overlay displays the snapshot until both channels work. An owner may also request a fresh direct report via the [authenticated command](../Docs/Firmware-Developer-Reference.html#panel-http). Each configured port has a 450 ms connect budget. No setup code or key is stored in the reboot marker. No extra flash record or periodic polling is needed. Verify on hardware before release.

## Display text in 0.3.389

The same bounded UTF-8 decoder validates main and button views, display values,
rules and notifications. It accepts four-byte scalars without expanding field
limits. The European fonts substitute one question mark per missing glyph.
Studio adapts legacy text at encoding time and isolates rejected live fields.
See [issue 2 measurements](../Docs/UTF8-issue-2.md) for the test scope and emoji options.

## Notification pop-ups in 0.3.388

The existing authenticated notification route accepts [operation 6](../Docs/Firmware-Developer-Reference.html#notification-bar) for timed or persistent pop-ups. The 139-byte request limit and the 12 slots per controller are unchanged. The panel reads both earlier NVS row lengths and appends the mode only when saving a pop-up. Each change commits one key. Expiry and rotation use the panel clock without controller polling or flash writes. A successful dismissal removes the displayed row before restoring the next eligible view. An unsuccessful write leaves it available for retry. The full-screen renderer skips underlying objects and artwork and uses the existing fitted text renderer. Host tests cover storage, priority, expiry, button targeting, sleep and font layout. Physical verification is pending.

## Vertical text alignment in 0.3.387

Studio sets `verticalAlign` on text and readings. The panel places the fitted block within the remaining text rectangle after reserving icon space. See the [wire format](../Docs/Firmware-Developer-Reference.html#vertical-alignment). Centre placement preserves existing records. No extra mask, storage migration or live value traffic is needed. The existing authenticated design upload and activation checks apply. Host rendering tests cover both font families. Physical display checks are pending.

## Mute incident banners in 0.3.387

In Notification settings, select **Red banner on this panel – no incidents** to hide all incident banners, including urgent ones. The incident list, Recent, dismissals and independent notifications remain available. Record 23 carries the panel choice on each incident page. Host tests cover this mode. Physical verification is pending.

## PIN attention alert in 0.3.386

The existing authenticated PIN request or placed route carries a single optional flag.
The PIN session owns timeout and cancellation. The lighting renderer uses the connected
RGB pairs from startup, sending only changed steps every 180 ms without modifying saved
lighting or transmitting animation frames over the network. A failed LED write retries
on the next tick. Host tests exercise the sequence and recovery. Hardware verification is pending.

## Independent standby and home return in 0.3.385

Physical input updates both clocks. Sleep policy changes and remote wake or
stay-awake commands update only the standby clock. Page navigation and the
existing input guards still control the local home deadline. This applies to
templates and free pages with the existing HOME_RETURN record, without a new
Studio command or a design change. Run `tests/check-button-toggle.sh` to test
both timers with simulated time. Confirm on hardware by sending stay-awake
every 20 seconds on a detail page with a 30-second return interval.

## 64 pages in 0.3.384

The [page contract](../Docs/Firmware-Developer-Reference.html#pages64) keeps old designs readable. The installation that stores the design checks support before placement. The firmware validates every record and destination before activation. A failed transfer leaves the previous design intact. Controller authentication and ownership are unchanged. No SQL or data migration is involved.

Placed main views borrow immutable bytes from the active design. Activation clears borrowed references before freeing the previous design. Only mutable legacy layouts own their buffers. This avoids up to 64 × 8192 bytes of local screen copies, plus the shared layer. Button state and visibility use 64-bit masks. Configuration validation expands one page at a time. Temporary brightness storage uses the active count and is released on completion. Allocation failure rejects a save or leaves design defaults on restore.

Run `node native-v2/tests/check-studio-design.cjs --pages64` and `--page-parts` from the repository root. These exercise the host build of firmware with both Studio compilers. Physical peak memory, latency and wear under repeated full placements still require a device test.

## Favourite cache in 0.3.383

Re-deploy from a compatible controller to request 80 × 80 RGB565 favourite images on demand. The [PSRAM cache](../Docs/Media-artwork.md#favourite-images-on-demand) keeps up to 16 images and evicts unused entries after 15 minutes. Existing designs with embedded images remain readable.

## Ring timing in 0.3.382

Charts 13 and 14 use cubic smoothstep for both the fill and goal. The entry clock starts after the first successful frame transfer. The first step counts at most 50 ms of subsequent button display work. Further frames use elapsed time normally. No extra frames, storage, bindings or controller changes are needed for existing designs.

## Goal ring in 0.3.381

Chart 14 adds a two-byte goal ID to the existing ring. The controller reuses the same live scale and subscription path. The panel interpolates colour once per frame and overlays the tick locally. The visible view shares up to 2 KiB of PSRAM for fill and goal motion. Missing goals disable the tick and default to full scale. No image cache, stored motion or new commands are needed. Reopening the page restores the current goal immediately. Older controllers can still send chart 13.

## Native ring meter in 0.3.380

Chart 13 draws a clockwise track and progress arc with antialiased round caps directly into the main framebuffer. The compositor uses the normal display diff, bounds motion to the visible view and stops ticking after the transition. A missing reading clears progress. In 0.3.380 the optional motion table uses 1 KiB of PSRAM and allocation failure shows the final state immediately. The [wire format](../Docs/Firmware-Developer-Reference.html#vehicle-page) retains the existing numeric binding. Reapply the design after upgrading both controller and panel.

## Mirrored media selectors in 0.3.379

Studio precomputes a shared label size for the entire device list before splitting it into sheets.
Static right selectors are mirrored in the compiled design. Live media selectors use the left layout
on the wire. The panel reflects the object boxes and swaps the alignment when assigning a right key
after group changes. The artwork, text order, LED and data bindings stay unchanged.

## Template button typography in 0.3.378

The incident renderer gives the two label rows 46 pixels and raises their Inter Tight size from 24 to 28. Single action labels use up to 35 instead of 29. Studio places other template button labels through the existing object format. Reapply the design for those labels. No changes to actions, saved designs or protocol. Font tests cover the row baselines. Physical readability is unverified.

## Nightly Wi-Fi survey in 0.3.377

The station supervisor owns the [nightly decision and diagnostics](../Docs/Firmware-Developer-Reference.html). A synchronized panel clock, record 29 enabled or absent, an established wireless connection and an idle station are required. No catch-up is attempted after 05:00. A single NVS date in the existing Wi-Fi namespace prevents repeat scans after resets. Failure to reserve the date skips the scan. Manual setup and normal outage recovery remain independent. The targeted BSSID is held in RAM only. After 20 seconds without an IP the station tries the original BSSID for 20 seconds, then returns to unrestricted recovery.

The asynchronous scan is filtered by SSID. Results are consumed individually and at most eight alternative radios are retained in RAM. Owner-only diagnostics use the existing authenticated job on demand without automatic polling, password fields or additional storage. A restart clears the report. Physical roaming, timing under load and signal quality remain to be verified.

## Display fonts in 0.3.376

Inter SemiBold is the main display default. Inter Tight SemiBold is the button default.
Both are available on editable text. Update firmware and place the design again.
Code 3 selects Inter Tight. Earlier firmware receives Inter from Studio.
Both small-font atlases reside directly in flash, eliminating the old PSRAM copies.
Generate the Tight subset with `tools/prepare-inter-tight.py` from the Google Fonts
Inter Tight variable TTF and `assets/inter_text_semibold.ttf`, then run
`tools/generate-font-hints.c` and `tools/generate-panel-font-metrics.c`.
The OFL notice is in `assets/Inter-Tight-OFL.txt`.

## Covering detail layouts in 0.3.375

Wide list kind 18 adds one byte per covering for custom button positions. Open and Close holds follow the assigned key and Tilt switches locally, including on the extra pair. Automatic layouts still use kind 12. Host tests exercise compiled layouts and gestures. Physical operation is unverified.

## Covering presets in 0.3.374

Studio adds nine built-in vectors for curtains, slatted covers, roller shades and awnings at IDs 222–223 and 248–254. They use no custom slots. Reapply the design to update the faces. The firmware still reports the physical key. Studio resolves it using the last applied layout. Physical operation has not been verified.

## Incident icons in 0.3.373

Studio owns the optional appearance overrides. The existing authenticated design transfer carries them in [record 23 v4](../Docs/Firmware-Developer-Reference.html). A page with overrides adds 14 bytes and uses the existing icon assets. The renderer reads the validated roles directly from the layout without allocating another table or changing event traffic. Existing layouts retain their defaults. Invalid references fail candidate validation before activation. Host tests cover display and button rendering. Physical panel verification is pending.

## Button label position in 0.3.372

Studio can place labels above or below the content on each page. The [wire flags](../Docs/Firmware-Developer-Reference.html#button-label-position) keep existing layouts compatible. Reapply the design after updating. Physical verification is pending.

## Room actions in 0.3.371

Room selection resolves button media-map value 2 from the selected membership bit. Static link icons retain the legacy substitution. Run `tests/check-button-toggle.sh` to verify changing rooms with custom faces. Physical panel verification is pending.

## Media controls in 0.3.370

The optional ten-byte page map configures four gestures, five detail positions and the opening view. The panel uses existing live values and shows the view before requesting an update. Holds repeat only for volume. See the [wire format](../Docs/Firmware-Developer-Reference.html) and run `bash tests/check-button-toggle.sh`. Physical testing remains pending.

## Covering detail controls in 0.3.366

Holding Open or Close sends existing position steps after one second and every 500 ms until release. A tap still opens or closes fully. This needs readable, adjustable position and does not change motor speed. In a wide covering list with at least six selectors, action bit 7 enables the extra quarter and three-quarter position keys. Studio uses free detail slots on smaller layouts. Stop, tilt and return keep their assigned slots. Apply the design again after updating Studio and the panel. See the [device-list reference](../Docs/Firmware-Developer-Reference.html) and run `bash tests/check-button-toggle.sh` for the controller-generated fixtures. The host checks do not verify a physical motor.

## Lighting overview actions in 0.3.369

Four optional bytes per page select single, double, triple and hold actions.
Each tile reuses its shortcut byte as a capability mask. The controller checks
the applied page and each member before dispatch. Unsupported members are
skipped. No extra controller reads are required for directed steps. Releasing
a hold stops repeats locally. Older layouts retain their original encoding.
Verified with the host panel tests, pending physical panel verification.

## Fixed covering directions in 0.3.368

Place the design again with an updated controller. Two previously reserved bits distinguish fixed holds from legacy full-travel actions. They reuse the existing per-key state and authenticated position or Stop events without additional requests, storage or payload bytes. Only the combined action reverses. A released position key can finish its last step. A motor Stop needs a live connection. The host test exercises compiled designs for both directions and both motor types. Physical verification is pending.

## Covering overview holds in 0.3.367

The editor keeps the stored move choice. It encodes selector 6 for tiles with writable positions on all members, or 5 for motors with Stop. The existing normalized level selects the farther endpoint once per hold (close at 50%). A new down edge within one second of release reverses the last direction for that key and entry. The panel repeats existing authenticated detail steps, with no additional binding, polling, storage or queued replay. The editor limits its preview to one outstanding step per hold. Releasing stops repeats, but a motor may finish its last step. Motor-only devices still need a working connection for Stop. Host tests use compiled layouts. Hardware testing is pending.

## Covering overview gestures in 0.3.365

Studio applies one set of gestures to all covering devices and groups on a page. Only actions supported by every member are available. Studio stores four allowlisted action names in the optional device or group field `coverPress`. Defaults use the legacy encoding. The [wire format](../Docs/Firmware-Developer-Reference.html) adds one byte per customized entry and no new endpoint or database operation. The panel retains hold state per physical key in RAM. The owning controller resolves authenticated events against the applied design and orders stop after start, including group writes. Stop requires a configured move and a stop command on every member. There is no replay after disconnection. Run `cc -std=c11 -Wall -Wextra -Werror -Imain tests/cover-gestures.c main/panel_model.c -o /tmp/cover-gestures && /tmp/cover-gestures` for parser and timing checks. Operation on physical hardware is unverified.

The design storage optimization tested in 0.3.362 speeds up LittleFS design commits. During one save the partition adapter can reuse eight 4 KiB blocks in PSRAM, invalidating a block before every write or erase. If allocation fails, reads go directly to flash. Checking the length on the open file avoids a separate directory lookup. The active index alone cannot prove that a file is still intact, so the store still compares every byte, verifies staged files before atomic rename and cleans up interrupted and obsolete files before and after the commit. The format and Studio protocol are unchanged. Run `bash tests/check-design-store.sh` for repair, read counts, memory fallback and simulated power failures.

Firmware 0.3.363 includes the binary live artwork and MQTT image transfer introduced in 0.3.359. See the [media transfer reference](../Docs/Media-artwork.md).

Firmware 0.3.357 through 0.3.376 used an hourly station RSSI check at −75 dBm or weaker. The existing supervisor reads the active design only when due. Disabling the check adds eight bytes to the design, with no separate flash writes, polling from Studio or credential changes. The station retries normally if reselection fails. Physical roaming remains to be verified.

Firmware 0.3.356 updates the Studio build to ESP-IDF 5.5.7. It keeps the panel protocol, controls and minimum feature versions unchanged. The signed image fits a 3 MiB slot. Physical boot, network recovery and migration checks are pending.

Firmware 0.3.355 supports [dynamic MQTT images](../Docs/Media-artwork.md) on main and button displays. Studio decodes PNG or JPEG and transmits RGB565 with alpha over the paired connection. Host tests cover both displays. Panel 1 confirmed the transfers to the main display and two button destinations. Visual verification of the physical pixels is pending.

Firmware 0.3.352 raises the Studio socket limit from 10 to 16. The secure command and pairing servers need to run together during controller handover while discovery, Hue and other clients remain connected. The migration image keeps its existing limit.

Firmware 0.3.350 adds per-field wrapping, shrinking and ellipsis on both displays.
The [wire format](../Docs/Firmware-Developer-Reference.html#text-fit) is optional.
Host tests cover the renderer. Physical display verification is pending.

Firmware 0.3.348 supports local Open-Meteo and Buienradar GPS updates after a
local placement with Desktop 0.3.411 or newer. The existing screen renderer and
clock remain unchanged. The panel needs internet access and a working NTP clock.
The provider task reads one location at a time with a 16 KiB response limit,
a 10 KiB stack and a 16-entry queue. It stops on design replacement. Both
provider records and their task handles are now allocated only if present.
The standard Homey and Home Assistant designs allocate neither local service.
Open-Meteo updates every 15 minutes. Buienradar updates every minute, with
five-minute chart bins. Failed requests retry after a minute. Readings expire
after two hours for Open-Meteo or ten minutes for Buienradar.

Use the ESP-IDF environment and run
`node --test standalone-studio/tests/weather-panel.test.cjs` from the repository
root with `IDF_PATH` set. The test compiles the production decoder against IDF
cJSON. Verify deployment by reading the value IDs from the confirmed archive
and observing the rain timeline advance while the controller is offline.

Firmware 0.3.347 supports direct Hue lighting, rooms, smart plugs and room scenes
after placement with Desktop 0.3.410 or later. Only record 26 starts a worker.
The task owns the decrypted tables, a bounded HTTPS response and two queues.
The display task alone writes shared values. A replacement detaches the old
worker, which exits after its current request or wait and clears the credentials.
No Hue task, network client, timer or queue exists in an ordinary controller
design. The index reuses the space of unused page-zero records. Compare
the linked DRAM and IRAM sections and verify the actual design on the panel
when checking memory. See the developer reference for pairing and recovery.

From firmware 0.3.291, the incident renderer follows the lighting typography. Standard card
captions use the 17-pixel Roboto SemiBold of lighting cards. Compact captions,
headings, page counters, and readings use Roboto Condensed SemiBold. The
battery detail uses a larger percentage next to its label.

Firmware 0.3.263 allows Homey to relay incident changes by ID. The panel keeps
the active list and processes dismissals in RAM. Incident pages show a
synchronization status until the initial data arrives.

Firmware 0.3.264 aligns incident category tile titles in Roboto Condensed
and puts every category count in orange in the upper-right corner. Incident
buttons show their icon in the upper left and a larger full-width label below.
All incident lists share a tile layout with the device or source icon in the
upper left. Details use the same tile color across categories, show the room
when supplied, and place the red battery percentage at the lower right.

Firmware 0.3.265 keeps the last incident list and the selected incident usable
while Homey refreshes the list. A panel with no usable list shows synchronization
until the initial snapshot is complete.

Firmware 0.3.266 renders the panel’s temperature and ambient light from the
local sensors for displays using the LOCAL_SENSORS design record. Place the
design again to use these bindings or change its temperature correction.
The existing sensor messages still report changes to the controller.

Firmware 0.3.305 adds a configurable cooldown after failed PIN entries. The
prompt remains on-screen with red input slots and a countdown. Key input
resumes on the same prompt after the cooldown. The defaults are five failed
entries and one minute.

## Application profile

- **Use and runtime.** The ESP32-S3 panel runs continuously with physical buttons, display modules and local sensors. Direct input feedback and bounded RAM, CPU and flash use take priority.
- **C, ESP-IDF and build tools.** Follow the existing ESP-IDF and CMake configuration and the documented firmware build for each target. Keep timing-sensitive code and allocations bounded. Use the existing tool entry points and verify changes against the selected build profile and relevant panel hardware when hardware behaviour is affected.
- **Interaction and data.** Follow the [physical button feedback rules](../README.md#handle-button-feedback-on-the-panel-first). Keep [panel-owned values local](../README.md#keep-panel-owned-values-local-and-use-homey-events) and preserve the confirmed design until a compatible replacement is ready to activate.
- **Verification.** Check the relevant [supported Studio and firmware combinations](../Docs/MAINTAINING.md#studio-and-panel-firmware-compatibility). Choose representative hardware and module combinations for display, input and resource measurements. Record the target and distinguish simulator results from physical validation. Follow the [shared design guidance](../Docs/README.md#ontwerpdocumenten-en-applicatieprofielen) within the platform limits.

## Firmware features and component ownership

The table maps the current entry points. The owner is the component that should
make the decision when behaviour changes. The supervisor in [`main.c`](main/main.c)
owns startup, task scheduling and the order in which the components run.

| Feature | Entry point | Owner and dependencies |
| --- | --- | --- |
| Connect a controller | Physical CONFIG, first setup or an authorised pairing request enters [`mqtt_pair_tick`](main/mqtt_pair.c). Paired commands enter [`panel_http`](main/panel_http.c). | Pairing owns the pairing window and uses [SPAKE2](main/pairing_spake.c). The HTTP connection owns authentication, access grants, queues and replies. The supervisor in [`mqtt_probe.c`](main/mqtt_probe.c) drains that command queue in order. |
| Set up Wi-Fi | CONFIG, the setup portal, [USB setup](main/usb_setup.c) or the owner's authenticated and encrypted HTTP command. | [`wifi_setup`](main/wifi_setup.c) owns credentials, connection trials and recovery. It uses ESP-IDF Wi-Fi and NVS. The [Wi-Fi portal](main/wifi_portal.c) owns the WPA2 setup AP and its AP-only HTTP routes, using [portal DNS](main/portal_dns.c) for captive discovery. |
| Place or read back a design | HTTP bulk upload calls `panel_design_stage_bulk`. The [HTTP placement adapter](main/panel_http_design.c) dispatches authenticated commit, status and archive commands. | [`panel_design`](main/panel_design.c) owns the staged upload, placement and active design. The private [design format module](main/panel_design_format.c) expands deltas and validates and indexes records. [`design_store`](main/design_store.c) persists it in LittleFS. The HTTP placement adapter encodes the replies and holds the archive snapshot. A successful commit asks the supervisor to announce the page and button state. |
| Operate the panel | Hardware button edges go to `panel_core_edge` through the supervisor. Remote runtime commands enter [`panel_control`](main/panel_control.c) or the owner dispatcher. | [`panel_core`](main/panel_core.c) is the public entry point and coordinates [button interpretation](main/panel_buttons.c), [navigation](main/panel_navigation.c), [lighting](main/panel_lighting.c) and [device pages](main/panel_device_page.c). It uses [button views](main/button_views.c), [sleep](main/panel_sleep.c) and [PIN routes](main/panel_pin.c). [`panel_actions`](main/panel_actions.c) sends controller events. |
| Display pages and status | The supervisor requests page draws, incremental refreshes and setup or diagnostics overlays. | [`main_views`](main/main_views.c) and [`button_views`](main/button_views.c) own the active screen state, live values and refresh. The private [main](main/main_view_format.c) and [button](main/button_view_format.c) format modules read and validate the existing binary layouts. The [main renderer](main/main_display_render.c) and [button renderer](main/button_display_render.c) compose their layouts with the existing shared assets and font routines. [Display regions](main/display_regions.c) select updated windows. The [hardware driver](main/hardware.c) maps windows to the panel and sends them via SPI. |
| Apply live values | HTTP commands and batches, explicit MQTT subscriptions and local sensor sampling. | [`shared_values`](main/shared_values.c) owns value IDs and local sensor bindings. [`mqtt_sources`](main/mqtt_sources.c) owns external broker connections. Views and the renderer decide which changes require a redraw. |
| Show and dismiss incidents | Authenticated commands enter the [HTTP incident adapter](main/panel_http_incidents.c). Navigation calls `panel_incidents_click`. | [`panel_incidents`](main/panel_incidents.c) owns incident validation, the list, selection, synchronization, urgent incident rotation and local dismissals. [Incident rendering](main/panel_incidents_render.c) reads the current state and composes tiles, button faces, details and the urgent banner. The adapter sends confirmations and legacy dismissal events over the existing authenticated connection. |
| Update firmware | The paired owner or a delegated updater uses the firmware bulk and command routes. The private [delegated firmware adapter](main/panel_http_firmware.c) checks the grant scope and queues delegated commands. | [`firmware_update`](main/firmware_update.c) owns verification, the inactive slot and trial confirmation. It uses mbedTLS and ESP-IDF OTA. [`layout_migration`](main/layout_migration.c) owns the separately built flash-layout migration. |
| Diagnose or reset | CONFIG opens local diagnostics and reset confirmation. A paired owner can request panel information through the [HTTP diagnosis adapter](main/panel_http_probe.c), including during an OTA trial. | [`memory_status`](main/memory_status.c) reports resource use. The [overlay module](main/panel_overlays.c) builds the diagnostics, setup and confirmation text. The [overlay renderer](main/overlay_display_render.c) composes those rows for the main display. The supervisor handles physical confirmation. [`factory_reset`](main/factory_reset.c) coordinates clearing Studio data with the owning stores. |

The supported local controller connection is secured HTTP. Files named
`mqtt_pair` and `mqtt_probe` also implement that connection. Explicit MQTT
sources and actions remain supported. Public topics, paths, binary formats and
version gates are documented in the [developer reference](../Docs/Firmware-Developer-Reference.html).

Placement commands use the paired owner's secured HTTP command channel and
run in the existing FIFO on the supervisor. The adapter sends the commit
acknowledgement before page and button announcements. The controller confirms
installation by reading the active token and byte count. The adapter shares
the existing placement functions with bulk upload and suppresses these
commands during an unconfirmed firmware trial.

Incident updates keep their owner-only command check and run in the same FIFO.
The incident feature validates and applies each payload. The adapter sends the
original five- or nine-byte confirmation only after acceptance. Relay dismissals
stay local. A legacy dismissal returns to the list only when the existing
HTTP event queue accepts it.

The format module borrows the design bytes and builds an index for validation
and readback. A full upload keeps its original buffer. A delta allocates an
expanded buffer after checking its references and size. Placement saves the
validated blob before activation, retains the active revision on failure and
releases temporary buffers when the operation completes.

Panel operation retains the original supervisor sequence. It samples sensors,
updates input restrictions and predictions, renders sleeping output or
expires each button gesture followed by its pulse, then renders awake
lighting. Page changes release held input in its old context before changing
the view. Lighting and page settings use the existing persistence routes.

The main renderer uses the existing PSRAM frame and title buffers and the
existing font worker. Region comparison retains the same per-display cache.
Its synchronous writer uses the existing bus lock, DMA buffer and SPI command
order. A page transition still sends the full main frame before the button
displays. Incremental clock and data redraws use the same changed-window path.
The button renderer retains its PSRAM scratch frame, old scene and text
bounds, and font job pipeline. It presents both sides in the existing slot
order, including Wi-Fi setup and individual value updates.

The private format modules borrow the existing layout bytes and use the same
geometry, text, asset and schema checks for placement validation and rendering.
The view modules keep the existing buffers, page selection, toggle state and
live value resolution. Shared-layer masks still select visible records on page
change, and direct button text updates still use the existing partial draw.

The supervisor selects the active overlay, routes its physical inputs and owns
redraw timing and retry. The overlay module fills the existing zeroed PSRAM
row buffer. The overlay renderer uses the same transient PSRAM frame and font
worker with its synchronous fallback. The driver presents the frame through
the existing region cache and SPI path. Pairing and Wi-Fi setup continue to
supply their on-panel codes through the same local paths.

The Wi-Fi supervisor decides when the portal opens and closes. The portal
validates local HTTP requests and passes accepted credentials through the
existing submission queue. Station retry, credential storage, remote
confirmation and restoration of the saved network stay in the supervisor.

Delegated firmware commands run at the same point in the supervisor loop. The
HTTP connection owns challenges and signed replies. The firmware adapter owns
the scoped grant and its one-shot handoff across restart. The OTA service keeps
signature validation, slot selection, readiness, confirmation and rollback.

The HTTP diagnosis adapter keeps the same request ID and size checks, samples
the existing panel data and queues the same reply on the owner connection.
The supervisor dispatches this read during an OTA trial in the existing
command order.

## Security profile

The panel protects Wi-Fi credentials, controller keys and delegated rights, the
active design and its optional source archive, and the firmware update path.
The [project security guide](../ontwerprichtlijnen/README-beveiliging.md) uses NISTIR
8259A as the device reference. The following controls describe the existing
implementation.

- **Pairing and device identity.** A temporary five-character code gates a
  SPAKE2 exchange, followed by authenticated encryption of the controller
  configuration. Pairing is available during setup or through the existing
  local or owner-authorised flow. The listener is restricted to the Wi-Fi
  station interface. The active controller record is persisted in Studio NVS.
  [Pairing](main/mqtt_pair.c) · [HTTP connection](main/panel_http.c)
- **Controller rights.** Authenticated HTTP commands use a challenge, signed
  messages and AES-GCM. The paired owner provisions grants. A live-value
  writer is scoped to an active design token and allowed value IDs. A control
  grant allows a bounded set of runtime commands. A firmware grant is
  time-limited and scoped to the specified update. Keep each check at the
  action boundary, including the bulk and post-restart confirmation paths.
  [HTTP connection](main/panel_http.c) · [Runtime control](main/panel_control.c)
- **Wi-Fi and physical access.** Credentials enter through the temporary
  setup access point, the startup USB setup window or an authenticated owner
  request. Remote Wi-Fi changes require confirmation on the new connection.
  The Wi-Fi component owns the trial, credential storage and recovery.
  Studio NVS holds credentials and controller data. The local Studio build
  profile leaves hardware secure boot, flash encryption and NVS encryption
  disabled. Treat application-level OTA signing and physical USB access as
  separate trust boundaries. The portal accepts only sockets addressed to the
  setup AP from its own subnet and requires the existing form header on credential
  submissions. [Wi-Fi portal](main/wifi_portal.c) · [Wi-Fi setup](main/wifi_setup.c) · [USB setup](main/usb_setup.c)
- **Firmware updates.** The application verifies the BPF manifest with the
  embedded public key, checks the image digest, version and slot size, and
  writes to the inactive slot. The trial is confirmed only after the
  required startup checks and controller confirmation. The OTA build enables
  bootloader rollback. Keep the signing private key outside source control.
  [Update implementation](main/firmware_update.c) · [OTA build configuration](sdkconfig.ota)

When a refactor touches these boundaries, check valid pairing and wrong or
expired codes, invalid or replayed commands, each grant allowed and denied
outside its scope, Wi-Fi confirmation and recovery, rejection of an invalid
firmware package, and trial confirmation or rollback as applicable. Record
host and physical results separately. The source review for this baseline
does not establish security certification or live coverage of these paths.

## Refactor baseline

Use the same panel, installed firmware, module arrangement, design and
controller for before-and-after measurements. Record boot time to the first
usable page, the supervisor's minimum remaining stack at that point, and
internal RAM and PSRAM after startup. Use the paired `probe/info/get` command
for the running image size and heap figures. The build binary size is a
separate measurement. Use about 100 ms as the engineering target for direct
local button feedback, in line with the [UI design guide](../ontwerprichtlijnen/README-ui-ontwerp.md#responstijden-en-laden).
The button poller waits 20 ms between scans and accepts an edge after two
matching samples. The supervisor waits 20 ms between iterations. These
intervals account for roughly 20–60 ms before handling an edge when both
tasks are otherwise idle. I²C, scheduling and drawing add time, so this is
an estimate from the code. Where a button distinguishes single and double
clicks, account for the configured 350 ms gesture window.

### 2026-12-07 measurement

Panel 1 ran firmware 0.3.266 from slot `app2`, with a V2 main display and
three V2 button bars on the deployed design. Studio Desktop read the device
through its existing Homey connection. The USB console reported one startup
sample. RAM figures are point-in-time readings.

| Measure | Result | Source |
| --- | --- | --- |
| First usable page P01 | 8,412 ms from the application startup timer | USB console |
| Supervisor stack reserve at first usable page | 2,804 bytes | USB console high-water mark |
| Free internal RAM at 13 s | 211,863 bytes | USB console |
| Free PSRAM at 13 s | 6,506,268 bytes | USB console |
| Free internal RAM and PSRAM at 185 s | 207 KiB and 6,350 KiB | Studio Desktop panel diagnostics |
| Running firmware image | About 2,028 KiB used | Studio Desktop reported 1,044 KiB free out of 3,072 KiB in the active slot |
| Local Studio build image | 2,076,736 bytes | ESP-IDF 5.5.6, firmware source at `2bc87cc2`, Studio build profile |
| Direct local button feedback | About 100 ms as a target | UI design guide and firmware timing review. No physical timing sample. |

## Studio-only flash layout

The one-time migration moves existing Studio panels to two 3 MiB firmware
slots and a 6 MiB LittleFS design store. The procedure, flash addresses,
USB fallback and original vendor restore are documented in
[Studio flash migration](STUDIO-FLASH-MIGRATION.md).

## V1 main display on the V2 upgrade board

Firmware 0.3.236 uses module type 3 to select the V1 main display profile on
the V2 base. The display has two side buttons and a white backlight. It occupies
zero pixels in the addressable RGB chain. Button bars continue to occupy four
pixels each. The module signature selects RGB byte order for V1 bars and GRB
for V2 bars. The V1 main display profile now selects RGB order on its ST7789
with display inversion disabled. Both bar generations use the ST7735 serial
RGB565 format. The shared display SPI
bus runs at 10 MHz if a V1 main display or V1 bar is detected. The board keeps
its V2 pin assignments. This configuration still needs physical validation on
the upgrade board with the original V1 modules.

## Live audio groups in the overview

With firmware 0.3.329 and a design placed from the updated Studio, the panel
packs grouped players into whole blocks. A block fits on a single sheet. A
larger group uses as many full sheets as it needs and its remaining players
stay together. Tiles in a group share the same background color. The five
colors from 0.3.337 are burnt orange, green, plum, ochre and raspberry.

[Panel media overview](main/panel_media_overview.c) loads the placed card
references and recomputes the visible order after relevant live group updates.
It keeps the device indices from the placed list for button events. The card
views reuse the existing playback and LED bindings. The page holds its index
and clamps it if the number of sheets falls. The controller's regular
live-value refresh restores group membership after reconnecting.

The Studio compiler uses the movable card format only on supported firmware.
The panel validates the translated card bounds before activating the design.
The active audio page allocates its card index and grid in PSRAM when
available. The renderer reads the placed object sections directly. Test
placement, a group change, the displayed card colors and the selected player
with `node native-v2/tests/check-studio-design.cjs --media-overview`.

### One tile per active audio group

Firmware 0.3.330 stores the group detail and favorites view separately from the
individual player detail. The overview keeps the first placed member as each
group's representative and lists groups ahead of solo players. The More key
opens the placed members in the same grid used by the audio overview. From
0.3.338 More uses the same unlabeled arrow as the home menu. The group detail
keeps both track keys when More has its own button. From 0.3.337 More is at the lower left on panels with at least
three bars. Room linking is available on the member screen, with a separate
sheet on single-bar panels. In the room-link chooser, firmware 0.3.339 shows
a chain to link the selected room and a crossed-out chain to unlink it. The icon
reflects the last confirmed state and the chooser stays open when the group
dissolves. A member
opens the existing individual detail. The group level readout averages the
reported levels of the placed members. From 0.3.341, a volume press updates the
group readout locally and the readout returns to the reported levels after two
seconds. Group volume and playback commands target the provider's current group
after validation by the owning controller. Homey reuses the coordinator volume
from the current BluOS group status when available, with a direct volume read
for players that omit it.

The panel reuses the placed favorite entries and keeps the first one for each
normalized label. It sends the original player's index and favorite index so the
controller can resolve the provider entry even when two speakers use the same
display name. The placed members supply the group favorite list. A provider can
reject playback of an entry unavailable to the group coordinator. Updated Homey
and Home Assistant Studio automatically recompile an older confirmed audio
design after the firmware starts successfully. They keep the saved draft and
verify the active design token before transferring the update. Test the group tile,
volume routing, favorite identity and member controls with
`node native-v2/tests/check-studio-design.cjs --media-group-detail`.

From firmware 0.3.349, the placed audio list supplies the configured volume
step for immediate feedback on individual and group details. Both use the
step from the same player entry that identifies the controller action. The
optional byte is stored once per adjustable entry and adds no live traffic.
Older designs show reported volume until a compatible Studio edition places
the audio design again. The existing volume commands and reports continue
through the owning controller.

## Quick actions on device overviews

Firmware 0.3.235 adds direct light switching and overview gestures when a
compatible Studio version places the design. With a detail view enabled, one
click opens it and a double click runs the primary action on the overview.
Hold a light or audio key to decrease brightness or volume. Start the next hold
within one second of release to reverse the direction. Covering shortcuts use
the current open or closed state to choose a direction.

## Notification bar

From 0.3.346, placing a new room layout on two or more button modules puts Scenes on the first right key. More and Previous appear on the last left key only when needed. Switching button sheets preserves the main display and local adjustments. One module still uses the power hold.

On 0.3.345 a lighting detail with saved room scenes delays the power toggle until release. Hold power to browse scenes with the display buttons and press Activate to select one. Back cancels. The controller checks the scene again before recall.

From 0.3.344 a successful installation-code pairing starts a clean notification session. The pairing task calls the notification component after saving the authenticated panel link and before acknowledging it. One durable marker protects cleanup of the 24 external slots and 19 possible color blocks in the notifications namespace. Missing keys are harmless. Cleanup invalidates the displayed rotation and local messages and blocks writes until the pairing restart. An interrupted cleanup resumes on boot before any saved messages can be rendered. The separate incident dismissal store is unaffected. No changes to the controller protocol, design archives or ordinary restart path are required. The host test covers cleanup, storage errors, reboot and new notifications. Physical pairing is still unverified.

[`panel_notifications`](main/panel_notifications.c) owns notification storage,
color blocks, ordering and the three-second main-screen rotation. The incident
component projects eligible occurrences into its own local namespace. Homey
and Home Assistant use their existing authenticated HTTP paths and wait for an
applied or rejected result. Each controller namespace stores at most twelve
rows. Mutations store only the changed row or color block in NVS. A new frame
draws the bar through the existing main-display compositor and diff path. The
rotation sends no network traffic and performs no storage writes. From
0.3.339, the supervisor uses the existing home state from navigation to show
the bar only on the configured start page in its base view. Going home shows
active notifications again. This applies to every source.
See the [protocol reference](../Docs/Firmware-Developer-Reference.html#notification-bar).

## Incident pages and urgent banner

Firmware 0.3.299 permanently dismisses an incident only after local
confirmation. From firmware 0.3.302, the button shows a bell and the label **Nooit meer**.
From 0.3.364, **Nooit meer** also targets the frozen set of distinct stable sources
in Recent or All across sheets. The paired owner can preview and confirm sources
on demand through the existing authenticated incident route. The panel resolves
names locally. A bounded selection in PSRAM and one NVS commit avoid per-item
writes and partial changes. A full list rejects the entire selection. After an
interrupted reply read back the permanent list before trying again.
The incident component owns the per-panel list of up to 32 stable
keys and the room, name and category last shown when each dismissal was saved.
It commits one versioned NVS record in the existing Studio-only main display
partition. It loads the list on first use and reprojects active snapshots only
when the list or incident data changes. Snapshot and delta traffic retains the
original occurrence IDs. An authenticated owner can read the list on demand
and lift one suppression. An interrupted or full write leaves the previous
list in use. The existing factory reset erases the same partition.


Firmware 0.3.247 adds the Storingsmeldingen page. It uses the panel’s existing
page-navigation buttons to open categories, browse reports and dismiss a report.
The home page shows urgent reports in a read-only banner, rotating every three seconds from firmware 0.3.248
when several reports are active. A compatible Studio controller provides the
reports and stores dismissals. Firmware 0.3.249 uses the standard navigation
icons and pins both counters to their respective right edge. From 0.3.250 a
compatible Studio controller can supply device icons and category-specific status
colors. Older controllers continue to send the original format. Firmware 0.3.252
wraps incident names over two lines and uses compact red device icons. Studio
uses dark gray as the default tile background. Firmware 0.3.254 stacks the
button label above its icon and uses the full width to fit one or two lines.
Firmware 0.3.255 centers a larger icon at the top of each incident category tile,
shows its count to the right, and fits the category name underneath. Firmware
0.3.256 keeps the label on one line when a small font reduction is sufficient.
From 0.3.257 the button labels use a common top row and the icons below are
42 pixels wide, closer to the standard overview button artwork. From 0.3.258,
unavailable-device details show a large centered icon, a two-line device title
and any available area or time below. Firmware 0.3.259 uses the same ordering
for unavailable-device tiles and displays the unavailable status once as the list heading.
From 0.3.260 low-battery details share the centered icon and two-line name, with the orange percentage below.

Firmware 0.3.283 uses centered category icons and labels, right-aligned counts,
and left-aligned two-line device names with ellipsis. Incident details place the
device name, room and status in order on one card. The next control appears
only when the active list spans multiple sheets. The controller supplies the
localized category and battery text using the existing incident fields.

Firmware 0.3.285 restores the incident presentation from 0.3.283.

Firmware 0.3.286 uses fixed incident label sizes and baselines on each tile
density and on the button displays. Long names wrap or end in an ellipsis.
Category counts follow the sketch proportions, and category and action buttons
center the icon above the text.

Firmware 0.3.287 enlarges the Dismiss icon and label and the battery level
caption. Device names in an incident detail use two fixed lines and end in
an ellipsis when truncated. Controllers also mark names shortened to the
existing UTF-8 field limit without changing the incident record format.

Firmware 0.3.288 uses the red unavailable accent on the category icon, the
associated device icons and button displays, and the heading and status in the
incident detail.

## Ethernet and PoE

Firmware 0.3.293 supports the [Button+ W5500 module](https://button.plus/product/13).
The [V2 base schematic](https://button.plus/support/docs/123) identifies GPIO 11
(MOSI), 12 (MISO), 13 (clock), 14 (chip select) and 45 (interrupt). The firmware
leaves the strapping pin and the shared reset untouched. PHY link can be
reported independently of IPv4. PoE power and a cable in an inactive port
have no independent signals on this connector.

[The Ethernet component](main/panel_ethernet.c) owns probing, link state, DHCP,
negotiation and mode trials. Auto always negotiates speed and duplex with the switch.
After 30 seconds without physical link, the supervisor restarts the Ethernet
driver in the selected mode and repeats at 30-second intervals while offline.
A link without an IP address does not trigger a restart. Mode trials keep
their own timeout. Host tests cover recovery. Hardware verification is pending.
A missing module leaves no driver, polling task or packet buffers allocated.
An attached module uses the SDK's Ethernet driver on the spare SPI bus.
The panel keeps one pending trial in RAM and commits one byte in the existing
network NVS only after the owner confirms via Ethernet. The previous mode
survives a timeout or interrupted trial. Existing network credentials stay
available for fallback, and the same factory reset clears both settings.

The existing encrypted owner command path and callbacks carry the extra
settings and diagnostics. Homey, Home Assistant and Desktop display the
Ethernet card after a live hardware report confirms the module. The paired
controller remains the authority for configuration. See the [developer
reference](../Docs/Firmware-Developer-Reference.html#ethernet) for the contract.

## Build

The build script never flashes hardware. It expects ESP-IDF 5.5.7 in the cache
layout configured by `BUTTONPLUS_IDF_CACHE` (see `build.sh`). Adapt that path to
your machine; do not commit a machine-local SDK configuration.

```sh
./build.sh
```

For an OTA build, provide the public verification key and an explicitly selected
release version:

```sh
BUTTONPLUS_OTA_PUBLIC_KEY=/absolute/path/to/public-key.pem ./build.sh ota 0.3.155
```

Building an OTA image does not sign or publish a BPF package. Inspect
`tools/prepare-ota.py` for the packaging command and required inputs. Keep signing
private keys outside the repository. Do not generate a replacement trust key for
existing installations as part of repository setup.

## Display SPI test build

Build the temporary Panel 1 image with `BUTTONPLUS_DISPLAY_SPI_TEST=ON`
using the Studio profile. With only V2 display modules, at the configured home
page the main display's left and right physical buttons select the previous
and next setting, respectively. The available rates are 16, 20, 26.67 and 40 MHz.
The test image starts at 20 MHz by default. Set
`BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ` to an available rate in Hz when building
to match the test panel's selected clock across an OTA restart. This build
option applies only to V2 display modules. Local authentication takes precedence.
Re-read Panel Hardware in Studio to see the effective bus clock reported by
the driver. Navigate to another page to exercise transfers at the selected
rate. The normal build leaves this test mode disabled.

For the 0.3.312 Panel 1 test image, the module GPIO expanders use 400 kHz I²C.
Since 0.3.324, module discovery and older or unidentified modules use 100 kHz.
A recognized V2-only setup switches to 400 kHz after checking communication
with each module, with a fallback to 100 kHz. Sensor I²C is configured
separately. The USB console reports the selected module rate and logs
`Button I2C reads` and `errors` over five-second periods. These totals
measure polling health. Check a physical page-navigation button and both
main-display SPI test buttons separately to verify their actions.

During a page transition on a panel with one main screen and button bars,
the test build composes the main frame on CPU0 and prepares button regions
on CPU1. A separate SPI task presents ready frames in queue order, so a ready
button region can be sent while the main screen is still being composed.
Two reusable buffers bound the prepared button data to 50 KiB of PSRAM.
The supervisor waits for both producers' results before changing the active
page data. Button presses recorded while labels are being replaced are
discarded so they cannot activate an action from the new page. If a worker
cannot start, the firmware uses the serial route.

The USB console logs `fifo first_button_us`, `main_us` and `last_button_us`
from transition start to the respective completed presentations. A presentation
can complete with zero SPI pixel bytes when the image is unchanged.
`first_changed_button_us` identifies the first button presentation with pixel
traffic, and `main_bytes` records the main display's pixel traffic. Compare
runs at the same SPI clock, with the same design and transitions.

Between `profile_start` and the transition result, each display's `diff` line
reports phase durations in microseconds. `compare_us` covers the comparison
and marking changed tiles. `fill_us` includes reading, rotating and packing
pixels into internal DMA memory. `spi_us` covers the pixel transfer calls
including driver overhead. `window_us` covers addressing and chip select
inside the window writer. `cache_us` covers advancing or invalidating the
stored baseline. These durations exclude rendering and queue time. Button
selection outside the window writer is separate from `window_us`.

The 0.3.313 Panel 1 test image holds the V2 main display selected for the
address commands and RGB565 data of each window. The `main_cs_writes`
counter records the expander writes for main chip select, with two writes
per successful V2 window. `main_build_us` measures wall-clock time from
transition start until the composed main frame is offered to the SPI queue.
`main_queue_us` measures from that handoff to the SPI task taking the frame.

The 0.3.314 test image introduced reusing an ordinary main scene when its ordered
resolved objects, background and clock appearance match the last successful
presentation of the same installed design. It does this before allocating
or building an RGB565 frame. Any intervening main display write invalidates
the comparison. The 0.3.315 test image includes the incident banner and sync
icon in the comparison. Dedicated incident and PIN views, authorization
feedback, artwork, scrolling text and custom image assets use the normal draw
path. A transition that builds a frame logs the reason under `scene miss`. A reused main scene logs
`main_reused=1` and the check duration as `main_check_us`; the button displays
still prepare and present through the same queue.

The 0.3.316 test image compares already composed RGB565 regions in tile-row
spans and updates the display cache with row copies after a successful SPI
write. It keeps existing tile sizes, window selection and the validity bitmap.
Failed windows become unknown for retry. Text masks still use the existing
pixel callback. The profile includes comparison and cache-copy durations
separately for the main and button screens.

The 0.3.317 test image prepares fixed parts of placed main-screen pages in
PSRAM while the supervisor is idle. It warms at most eight 150 KiB RGB565
layers, one object per idle iteration after scanning a page's layout. A layer
requires at least two eligible objects. Literal labels, fixed icons and fixed
design images can move to the background when they do not overlap an earlier
deferred object. Live values, charts, alternate and contextual views, artwork,
and overlays follow their existing composition paths. The current design
token and base view identify the layer. Allocation or preparation failure
keeps ordinary composition available. The next design drops the old layers.
The serial profile reports `static ready` before first use and `static hit`
when a page transition copies a prepared layer into its working frame.

The 0.3.318 test image can combine rectangles in an already composed RGB565
region. It first finds the same dirty tile windows, then looks ahead at up to
48 windows on that display. It combines neighbours when sending the extra
pixels is estimated to cost less than the saved address setup. At 40 MHz the
strict upper limits are 400 extra pixels per saved main window and 140 per
saved button window. The estimate includes packing and cache copies and uses
the reported SPI clock, so the limits decrease at lower frequencies. The
existing failed-window recovery invalidates the entire rectangle attempted.
The profile records original windows and bytes (`base_windows`, `base_bytes`)
and time spent choosing merges (`merge_us`).

Firmware 0.3.324 uses the tested composition and transfer pipeline by default,
with a 240 MHz CPU, 80 MHz octal PSRAM and size optimization. Compatible V2
displays start at 40 MHz SPI. A V1 display or bar keeps the existing 10 MHz
display timing. Normal builds retain the design's physical button actions.
The CONFIG diagnostic overlay and the authenticated Studio hardware report
show the four active clock values alongside the existing hardware readings.
CPU and display SPI are read from their drivers. PSRAM and module I²C report
the configured speeds after successful initialization.

## Free layouts on button displays

Firmware 0.3.234 reads the full nonzero one-byte object count for all free
button views, including off/on faces and backgrounds. The existing per-page
wire budgets of 4096 bytes for legacy layouts and 8192 bytes for extended
layouts still apply.

## Installation and recovery

Use Studio's supported signed firmware installation procedures. Preserve the
original vendor application and device-specific recovery data. See
[original firmware policy](ORIGINAL-FIRMWARE-POLICY.txt) and
[USB and Homey OTA notes](USB-HOMEY-OTA.md). No hardware flashing is needed to
prepare or publish the repository.

## Startup LED sequence

Firmware 0.3.217 restores the three-second rainbow chase from 0.3.48 during
the Button+ splash logo. It visits only detected modules, retains the delayed
rear glow, and fades to the current LED colours. Pressing a button or CONFIG
cancels the animation. An unconfigured panel returns to dark LEDs.

## Desktop-to-Homey transfer

Firmware 0.3.218 allows a paired controller to open the existing five-character
pairing window and receive its temporary code over encrypted local HTTP. Studio
Desktop uses this to transfer a standalone panel to Homey after the user
connects to Homey.

## Template buttons on device overviews

Firmware 0.3.219 follows a page link from the bar paging key on a single-sheet
device overview. Studio supplies the key face in the overview layout. When
there is more than one sheet, the key advances the overview.

The startup task uses a 12 KiB stack so loading and validating an existing
panel design fits during both regular and trial startup.

## Documentation and tests

The maintained [English developer reference](../Docs/Firmware-Developer-Reference.html)
is the source for protocol, design formats, feature limits and version gates.
User guides are generated from the shared documentation sources described in
[Docs/README.md](../Docs/README.md).

Host checks are in `tests/`; use the relevant `check-*.sh` script for the area you
change. Hardware tests are separate and must be reported as such. Preserve the
licences in `main/third_party/` and font notices in `assets/`.

## Controller HTTP callback recovery

The panel HTTP worker uses a 3-second client timeout for paired controller
callbacks in Homey, Desktop and Home Assistant. The client can retry once when
ESP-IDF reports a TCP connection timeout before any HTTP request has been sent.
A response timeout advances the existing queue because the receiver may have
processed the message. Retries reuse the client and queued message. The USB
console records connection retries and responses taking at least 1.5 seconds,
without logging addresses, authentication data or payloads.

## Web server memory (0.3.143)

The Wi-Fi setup and Studio pairing HTTP servers use PSRAM for their task stacks
and credential queues when PSRAM is available. HTTP, MQTT and WebSocket
transport heap allocations prefer PSRAM. The large design, asset and OTA
payload buffers already use PSRAM. The OTA flash writer uses a small internal
RAM buffer while writing the staged image.

## TLS record buffers (0.3.145)

The fixed TLS receive and send record buffers use PSRAM on panels with PSRAM.
Cryptographic keys and the other mbedTLS allocations use internal RAM. The
build applies the allocation change to a local copy of the ESP-IDF source.

## Fixed-colour custom SVGs (0.3.125)

Custom records marked `data-studio-color="1"` preserve RGB colours and alpha, including local linear/radial gradients, using the existing bounded 384 KiB texture cache. Existing unmarked custom vectors keep their alpha-only, palette-tinted behavior. The canonical record/header and icon slots are unchanged; accepted tags now include gradient definitions and stops. Text is converted to Roboto SemiBold paths by both clients before import. Animation and external resources remain unsupported. Colour/white-detail, gradient, highlight and cache behavior are covered by native host tests; physical appearance has not been inspected.

## Panel temperature (0.3.127)

The Button+ V2 STS35 is read on the shared I²C sensor bus. The firmware validates the sample CRC and sends the <code>core/temperature/state</code> WSS value in °C. It also reports <code>temperatureC</code> in the diagnostics reply.


## Blinking clock separator (0.3.128)

Studio sends main-screen values configured with the Time unit as type 6.
For hours and minutes separated by a colon or a dot, the separator alternates
between visible and hidden every two seconds. Colon-separated seconds and an
AM/PM suffix are supported. The font keeps its original layout in both phases.
The display diff sends only changed pixels. Older firmware receives ordinary
bound text from Studio.

## Standby clock separator (0.3.129)

The standby clock automatically blinks its colon at the same two-second cadence.
A blink updates only the clock box. The clock position still changes by minute.

## Independent SNTP clock (0.3.129)

A deployed time-server setting starts SNTP when Wi-Fi has an IP address. The panel
uses the stored UTC-offset transitions for local time and the supported date
values, including during standby. Without a time server or before the first
synchronization, the host-provided values remain available as a fallback.

## Live rain chart (0.3.130)

Main-screen object type 7 draws 24 quantised base-36 bars from an ordinary shared live value. Hyphens mark missing readings; malformed or absent series display missing-data crosses. Rendering uses the existing frame and value-triggered refresh, without periodic design/image writes. Homey 0.1.217 and Desktop 0.3.48 compile and preview the chart template and enforce the minimum firmware version. Host decoder/live update and sanitised raster tests pass; physical rendering is not yet confirmed.

## Main-screen page transfers (0.3.131)

Firmware 0.3.131 introduced sending the complete main-screen frame as one SPI
window before updating the button displays during a Studio page transition.
In panel test firmware 0.3.309, the firmware still composes the complete frame
in PSRAM, then compares it against its last successful display writes on page
and view transitions as well as on same-view updates. It sends windows formed
from changed or unknown 16 × 8 pixel tiles. The first draw can send the entire
screen. A failed transfer invalidates the affected window for retry; no
additional frame buffer or display protocol change is required.

## CONFIG diagnostics screen (0.3.132)

A short CONFIG press opens the panel diagnostics for up to 60 seconds. A panel
button press or another short CONFIG press closes it sooner. The CPU row now
shows `CPU0:12%   CPU1:34%` and the onboard STS35 temperature in °C. `Temp:-`
indicates that a valid sample is unavailable.

From 0.3.133, the last row shows the ambient light level in lux when available.
From 0.3.161, the last row also shows the temperature, after the lux value.
A missing reading appears as a dash.

### Direct Hue verification

Run `IDF_PATH=/path/to/esp-idf sh native-v2/tests/hue/run.sh` from the repository
root with the framework used by the firmware build. This host test exercises
the real room, scene, color and command logic with a simulated Bridge.
The 0.3.346 and 0.3.347 Studio ELF files both measured 25,900 bytes of DRAM
data, 56,560 bytes of BSS and 107,011 bytes of IRAM text. The new index
replaces two 8-byte records with one 8-byte record and one 4-byte pointer
on ESP32-S3. This comparison does not measure live controller heap use.

Panel 1 read back a changed dim value while Desktop subscriptions were disabled
and the value was restored. Physical button operation with the computer powered
off still requires a separate check.

The 0.3.348 ELF retained the same DRAM and IRAM sizes. On Panel 1, revision 21
contained 45 panel-local weather bindings, 139 Hue bindings, four clock fields
and a temperature sensor. All 45 weather fields were read back, including the
intentional blank for the next shower during dry weather. The chart advanced
from 03:00–05:00 to 03:05–05:05 with Desktop closed. The Mac stayed on for
these read-only checks. They do not establish physical button behavior with
the computer powered off.
