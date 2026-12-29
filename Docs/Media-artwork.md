# Volatile media artwork on main and button displays

Approved for local testing on 14 December 2026. Firmware 0.3.351 introduces record 28 and core/media/frame. See the firmware developer reference for byte layout.

## Shared limits and visibility

Firmware 0.3.402 removes the separate four-source and 32-destination limits.
For older firmware Studio requests an upgrade only when the design exceeds
either legacy limit. Each distinct source, preference and pause policy consumes
one normal byte-sized binding. Identical sources can be reused across pages
and screens. Normal field, layout, transport and PSRAM limits still apply.
Camera acquisition follows the confirmed visible page and stops on sleep.
An in-flight upload may finish. MQTT images are pushed independently of page
visibility so that a non-retained publication is not lost. Memory use depends
on active transfers, unexpired rasters and persistent MQTT images.

## Ownership and lifetime

The saved object describes a player or current multimedia selection, destination rectangle, fit or fill, corner radius, source preference and pause, stop and fallback behaviour. Store no live image, URL, digest or playback history in a design, library, export, backup, log or diagnostics. The panel can draw a fallback music note without a bitmap. Keep normal button actions and layout bounds intact.

Only the active controller follows players referenced by the confirmed design. Resolve Sonos groups at the coordinator and use BluOS status or the authorised Home Assistant media entity. Accept a station logo when no track cover exists. A single unclassified image cannot reliably be labelled as a cover or logo. Never perform an external title search.

Process one conversion at a time per controller and check the player again before sending a replacement. Reject arbitrary user URLs, redirects to untrusted origins, unsupported content, oversized inputs and excessive decoded pixel counts before rasterising. Restrict local access to the verified player. Use no disk-backed rasteriser, HTTP response cache, retained message, persistent live-value queue or image history. Release input, intermediate and output references on success, error, cancellation and shutdown. Retain only current identifiers needed for deduplication and recovery.

## Panel behaviour

Use the paired encrypted HTTP connection. Authorise each transfer against the active design revision, writer and bound source. Reject out-of-range dimensions, byte counts, offsets and stale generations before touching the display. Gate placement on firmware support. Never route live artwork through persistent image staging or design uploads.

Send one aspect-preserving RGB565 raster per source sized for its destinations. Fit centres content over the existing background. Fill crops centrally. Size for the most demanding scale across both modes, subject to a tested pixel budget. A 120 × 120 raster uses 28,800 bytes. Replacement may temporarily require both old and incoming buffers. Bound aggregate memory and time for incomplete transfers. Avoid per-object copies. Confirm replacement only after complete validation and activation. Discard superseded work and prevent late replies from reviving a cleared image.

Clear on missing artwork, stop, source removal, design replacement or lease expiry. Pause may retain the current image while the controller confirms it is still needed. Renew by metadata only. After restart or reconnection request current state again. Keep artwork out of flash. No database or cache migration is required.

## Verification before acceptance

Test fit, fill, differing aspect ratios, both display types and shared sources. Exercise malformed, unauthorised, duplicate, interrupted and reordered transfers. Check older firmware rejection. Run 1,000 changes including skips and failures. Compare file inventories, retained buffers, heap and largest free block before and after cleanup. Verify no downloads without a binding. Check actual controller shutdown and panel restart. Confirm Panel 1 identity and preserve its existing layout and pairing before physical testing. Record actual memory limits and version requirements after measurement.

## Dynamic MQTT images (firmware 0.3.355)

In Library, choose Add → MQTT image or Media image on a main screen or a free button layout. Set the position and size in pixels, or drag and resize the placeholder. Square links the numeric width and height. The library stores an artwork object. Placement resolves the actual page, slot and side after template selection. The same binding can serve multiple destinations. Existing page-bound records remain readable for previously saved designs. No firmware change is required. The confirmed controller subscribes to an exact broker topic across pages so an hourly forecast can arrive while a different page is shown. Use the existing broker credentials and controller permissions. The design holds only MQTT configuration and geometry. No new port, URL fetch, retained publication, disk cache or database migration. A publisher can use a retained message for replay after a reboot. Without one the controller waits for a new publication.

Treat all payloads as untrusted. Accept a binary PNG or JPEG, canonical Base64 or an image data URI. Bound input to 512 KiB decoded and 2048 pixels per side, reject invalid formats before conversion, coalesce bursts and keep bytes out of scalar caches and logs. Share one slot per source across displays. The authenticated frame receiver checks the active design, binding, generation, offsets and dimensions. Flag 4 selects RGB565 plus straight alpha (up to 230400 bytes, twice that during replacement per slot, four slots shared with players). No allocation for unused slots. Incomplete frames expire after ten seconds without progress. Show only complete replacements, keeping the previous frame on failure until reset, explicit clear or design change. No periodic refresh required. Verify with a local broker, shared compiler fixtures, malformed inputs and host renderer tests including interrupted replacement and alpha blending.

### Panel 1 test, 14 December 2026

Desktop 0.3.425 configured a separate page via Homey 0.1.738. Firmware 0.3.355 confirmed all six PNG and JPEG encodings on each of three topics through the existing authenticated panel connection. The transport counters include only pixel bytes and chunks with a matching receipt. Tests covered a 160 × 120 input scaled to 320 × 240 and two 80 × 40 inputs scaled to 160 × 80. The last full-size PNG updates took about 21 seconds for the main display and 3.5 seconds per button, measured through receipt polling. Three malformed publications did not increase the counters. One earlier JPEG publication had no confirmed chunks and succeeded on republication. A page-selection request also timed out despite the panel switching pages. Receipt checks cannot establish LCD appearance. The local broker retains only the three final synthetic examples for this test.

### Library placement verification

On Panel 1, the two pre-existing test pages were saved through Studio with their five destinations in library objects. Source, bounds, scaling mode and playback settings were checked before and after the save. Desktop 0.3.427 and Homey 0.1.739 placed the twelve-page design on firmware 0.3.355. The editor uses placeholders. Actual image delivery was checked by publishing binary PNG and Base64 JPEG on the three demonstration topics and measuring authenticated transfer counters after earlier transfers had settled. The shared editor and compiler are staged for Home Assistant. Its automated test checks that the library form produces the same binding as the earlier page form.

### Binary live images (firmware 0.3.359)

For nonempty images the paired controller streams a complete 21-byte frame header (zero offset) and one raster via the existing encrypted upload. Home Assistant checks delegated write permission before sending. The live challenge advertises support for delegated images. Versions 0.3.351–358 still take individual player chunks and 0.3.355–358 support MQTT chunks. Clear and lease renewal keep the original small command. Do not retry with a different transport on failure.

The owner and delegated writer use separate grants. The supervisor rechecks the grant generation, token, field, slot, generation, dimensions and exact RGB565 or RGB565+alpha length after authentication. A full-size alpha frame uses at most 230,400 pixel bytes plus header, tag and bounded decryption workspace. Only the old displayed allocation and the incoming PSRAM allocation coexist for a binary replacement. The display takes ownership of that same buffer after validation. Incomplete uploads leave the previous image intact. One retry uses a fresh challenge and the original generation. An identical retransmission renews the lease. A conflicting retry is rejected. No flash write, database, new storage or persistent queue is involved.

Sonos discovery on Homey releases each matching waiter when that room responds. The shared SSDP scan continues for up to 2.2 seconds to collect other rooms. A topology query verifies the player identity and finds the group coordinator. Automatically discovered peers remain in memory and are revalidated on subsequent lookups. Desktop's Bonjour and Home Assistant's entity resolver remain platform-specific.

## Favourite images on demand

The controller owning the confirmed media page (Homey or native Home Assistant, including placements initiated through Desktop) maps numeric references to player and favourite IDs. Studio checks the paired info probe for `favoriteCache: 1`. Legacy panels retain embedded thumbnails. Replacing the design switches to the descriptor documented in the [firmware reference](Firmware-Developer-Reference.html). Names and playback actions remain usable while the controller is offline.

On a miss the supervisor waits 120 ms to skip rapid scrolling, then requests one reference. Only the paired owner may supply it. Controllers resolve current catalogue metadata, process a single image per panel at a time and retain only the last pending request. Never accept a URL in a panel request. A failed transfer leaves the label visible. Retries back off to 32 seconds. No background prefetch, disk raster cache or flash writes are required for these images.

The 16 PSRAM buffers hold 204,800 pixel bytes plus upload headers and allocator overhead. The supervisor adopts the authenticated buffer without a second pixel copy. One extra transfer may be in flight. Evict by last use, expire after 15 minutes off screen including sleep and reset on placement or restart. A host test covers expiry, re-fetch, eviction and stale responses. Physical display timing and peak PSRAM use still require panel verification.

## Camera snapshots (development)

The open editor also requests snapshots through authenticated POST `/studio/live/artwork` with `preference: camera`, a registered source and an optional previous digest. The controller returns a key and only includes a base64 JPEG (up to 230400 decoded bytes) when it changes. The editor shares one request per source across placements, waits at least 500 ms between starts and pauses when hidden. Unavailable sources revert to CAM and retry after 3 seconds. Photos stay in editor memory and never enter the design. This preview is independent of panel visibility and requires no firmware change.

The existing Studio device catalogue exposes only names and source identifiers. Choose
a camera registered with the owning controller. Homey resolves the device and camera
image through its own local API, with the existing owner session. An imported source
cannot supply a URL or credentials. Reject redirects, missing bindings, unsupported
images and oversized responses. Never log or persist the bytes. No new listener,
broker, external camera authentication or database is required.

Only confirmed, visible destinations start work. Cancel on page change, sleep,
replacement or shutdown. Limit concurrent transfers, skip duplicate pictures and
back off on failure. Clear a stale picture when its lease expires. A later successful
snapshot recovers without a design upload. Measure accepted frames, CPU, PSRAM and
button responsiveness separately. Test invalid sources, old firmware, malformed
frames, cancellation and repeated replacement. Test the Homey path first, then
the native Home Assistant provider. Desktop uses the linked controller.

Panel 1 accepted a 640 × 360 baseline JPEG from the Homey camera API in a test
of Homey 0.1.815 and firmware 0.3.398. The controller counted 20 accepted uploads
in 29.8 seconds and one final upload at the page change. The counter then remained
at 21. This measures accepted JPEG frames, not LCD refresh or sustained CPU load.
The JPEG route uses the ESP32-S3 ROM decoder. It has not been benchmarked against
Espressif's separate esp_new_jpeg library. Homey passes through JPEG only within
the limits in the developer reference. Both controllers now target one request every 500 ms while visible, including
the time spent fetching and delivering the previous picture. They share requests
across visible destinations and never queue missed intervals. Duplicate suppression,
slow transfers and camera refresh rates can reduce the actual frame rate.

The native Home Assistant controller reads its own camera entities through
async_get_image, requesting 320 × 240. A worker normalizes larger images, PNG and
WebP to baseline JPEG. The applied binding index excludes camera rows from scalar
updates. Recheck the visible page and current placement under the panel lock
before sending. Discard missing or hidden entities and skip sleeping panels.
Only the controller owning the camera and panel is supported. Delegation across
controllers and live video streams are outside this first version.
