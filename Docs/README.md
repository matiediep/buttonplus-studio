# Maintaining the documentation

**[Quickstart — Download and install Button+ Studio](INSTALLATIE.md)** · [Updates and recovery](INSTALLATIE-DETAILS.md#updates) · [User guides](Guides.md)

For **every software change**, check the firmware documentation against the implementation. This includes Desktop and Homey changes that affect how Studio uses or describes firmware. Update the documentation in the same change before reporting completion.

Check controls, on-screen text, installation, Wi-Fi, pairing, features, MQTT and HTTP interfaces, binary formats, error codes, limits, examples and minimum firmware versions. Distinguish behavior verified on hardware from anything still untested.

<a id="desktop-bouwen-en-ondertekenen"></a>

## Building and signing Desktop

Use ad hoc signing only for [local Mac test builds](../standalone-studio/README.md#local-desktop-test-builds). Leave the Windows app, Setup EXE and portable EXE unsigned. Reserve Developer ID, Apple notarization and Authenticode for [releases, including published betas](git-workflow.md#desktop-ondertekenen-voor-publicatie).

<a id="ontwerpdocumenten-en-applicatieprofielen"></a>

## Design documents and application profiles

See [Phase 1 Studio terminology](Studio-terminologie.md) for agreed editor and panel terminology.

- [Code design](../ontwerprichtlijnen/README-codeontwerp.md) covers architecture, change paths, libraries, performance and release checks.
- [Database design](../ontwerprichtlijnen/README-databaseontwerp.md) covers storage, transactions, queries and migrations.
- [UI design](../ontwerprichtlijnen/README-ui-ontwerp.md) covers user journeys, components, accessibility, loading times and safe data display.
- [Documentation](../ontwerprichtlijnen/README-documenteren.md) covers code comments, READMEs, design decisions and ongoing maintenance.
- [Security](../ontwerprichtlijnen/README-beveiliging.md) covers application security profiles, design and code reviews, and secrets in Git.
- [Integration design](../ontwerprichtlijnen/README-integratieontwerp.md) covers design reviews for APIs, messages and device protocols. Also check [compatibility](MAINTAINING.md#studio-and-panel-firmware-compatibility), [Homey data exchange](../homey-app/README.md#gegevensuitwisseling-tussen-homey-en-het-paneel) and [component responsibilities](Homey-Componentarchitectuur.md).

Before making changes, read the relevant application profiles for [Homey](../homey-app/README.md#applicatieprofiel), [Desktop](../standalone-studio/README.md#application-profile), [Home Assistant](../home-assistant-studio/native/README.md#applicatieprofiel) and [panel firmware](../native-v2/README.md#application-profile). See [AGENTS.md](../AGENTS.md#gedeelde-functionaliteit-in-homey-en-studio-desktop) for shared features and the release guidance for [dependency checks](MAINTAINING.md#check-dependencies-before-publication-or-a-full-build) and the [license inventory](third-party-licenses/README.md).

The [Git workflow](git-workflow.md#commits) specifies the Button+ commit format, branch rules and release process. See the [GitHub publishing guide](GITHUB-PUBLICATION.md) for publication steps and the [documentation guidelines](../ontwerprichtlijnen/README-documenteren.md#commitberichten-pull-requests-en-release-notes) for what belongs in commit messages, pull requests and release notes.

<a id="bronnen"></a>

## Sources

For initial USB setup and pairing, open **Info → Quick Start** in Desktop, Homey or the Home Assistant sidebar. Studio starts here when it knows of no paired or shared panels. Otherwise it opens **Panels**. In Desktop, **Guide for** lets you select Desktop, Homey, Home Assistant or Philips Hue. **Info** also contains the user guide and English developer reference.

- `../homey-app/settings/quick-start.js` provides the built-in guide in Dutch, English, German and Spanish, including Philips Hue in Desktop. See the [Quickstart](INSTALLATIE.md) and [installation, updates and recovery](INSTALLATIE-DETAILS.md).
- `../homey-app/settings/documentation.js` contains the user guide in Dutch, English, German, Spanish and French.
- `../homey-app/settings/documentation.css` styles the built-in guides and visual examples.
- `../homey-app/settings/visual-examples.js` provides interactive examples under **Info**.
- [Firmware-Developer-Reference.html](Firmware-Developer-Reference.html) is the standalone English reference and the source of the built-in developer documentation. It includes standalone styles.
- [examples/firmware-client.cjs](examples/firmware-client.cjs) is a runnable integration example. Keep the corresponding code in the developer reference in sync.
- [firmware-api-topics.json](firmware-api-topics.json) lists documented MQTT commands checked against the firmware source.

<a id="synchronisatie-en-controle"></a>

## Synchronization and verification

After editing the built-in guides, run this from the repository root.

```sh
node scripts/sync-documentation.cjs
```

This generates `homey-app/settings/developer-documentation.js` from HTML and synchronizes the guides to `standalone-studio/vendor/studio/settings/`. Never edit generated files or Desktop copies separately. Check the standalone HTML when changing shared styles.

For protocol or example changes, run the focused checks.

```sh
node --test Docs/examples/firmware-client.test.cjs
node Docs/examples/firmware-client.cjs --self-test
```

Verify changed content and screen examples in the relevant environment. Include updated documentation in any app package you deliver. Report what you updated or confirm that the review found no changes necessary. See [AGENTS.md](../AGENTS.md).

<a id="actuele-bronnen-kiezen"></a>

### Selecting current sources

Opening the value or device template picker retrieves the current list from the design’s controller. Search filters it locally.

For device buttons, selecting an action starts loading the list. You can type while it loads. Choose **Refresh** for new devices or **Retry** after an error. Studio shares concurrent requests and reuses the full list for up to one minute within the same design. Switching designs or releasing the list requires a new request. Studio keeps only a timestamp and weak references in memory. Live value updates run independently.

With a direct Hue connection, Desktop reads the paired Hue Bridge. Add a light in Philips Hue first, select it in Studio and deploy the updated design.

<a id="open-en-dicht-omwisselen"></a>

### Swapping Open and Close

A window coverings page stores the order of the existing Open and Close commands per device. The editor preserves it on reopening and in previews while both commands remain available. Hover over the swap icon or focus it with the keyboard to see its tooltip. Swapping uses existing validation and deployment without extra device queries, firmware changes or controller permissions.

<a id="apparaatgroepen-op-sjabloonpaginas"></a>

### Device groups on template pages

Drag a device by the dots or empty space in its block. Drag a group by the dots next to its name. Keyboard focus reveals move buttons in the sidebar. A line marks the insertion point. A frame with a plus sign indicates group membership. Changes take effect on drop. Choose **Save** to keep them. A blank name defaults to **Group** on the panel.

Each group has an ID, a name and references to 2–30 devices on that page. Each device can belong to one group. The editor, compiler and confirmed design use the same tile order. Links to members open the group until it dissolves, then open the individual device again. The first light, player, covering or thermostat supplies the displayed values and controls.

Each eligible member’s controller executes its action. Lights receive the same On or Off command. A group toggle checks current states and turns all lights off if any light is on. Partial failures appear in the preview or controller log. Media groups support play, next and volume. Synchronization, Favorites and linking rooms remain individual player functions. Each thermostat uses its own temperature step and an available equivalent mode. Each covering uses its configured directions.

The design stores only group metadata and existing source references. Local members require no new persistent subscriptions. On Homey-managed panels, members from other controllers can use an existing direct status binding to validate each action against the active design. Actions use existing deployment confirmation, device permissions and secure controller connections. Redeploying or changing the connection invalidates old group commands. Studio does not retry partially failed group actions automatically.

<a id="studio-verificatie-over-drie-edities"></a>

## Verifying all three Studio editions

The [shared test design](examples/studio-verification/placement.json) contains a Roboto main screen and one panel configuration. All editions use it for validation, compilation, preview and deployment confirmation. Tests verify compilation from firmware 0.3.123, rejection on 0.3.122 and identical binary output for the same supported panel inventory. An edit made during transfer must remain a draft.

Run these commands from the repository root with Desktop’s Node dependencies installed and a Python environment containing Home Assistant and the compiler runtime specified in the native manifest.

```sh
node home-assistant-studio/native/stage.cjs
node --test Docs/examples/studio-verification/studio-verification.test.cjs
node --test --test-name-pattern='an edit saved during deployment|saving before and during placement' \
  standalone-studio/tests/panels.test.cjs homey-app/tests/studio.test.js
(cd home-assistant-studio/native && python -m unittest discover -s tests -p test_design_compiler.py -v)
```

Preview tests use each edition’s editor file and a simulated page. Desktop and Homey use their Node workers. Home Assistant uses its packaged worker and starts deployment through its editor. Compiler comparison stops before the controller-specific configuration archive. Tests simulate panels and acknowledgments. Windows interaction, physical deployment and display require separate hands-on checks.

<a id="notificatiebalk"></a>

## Notification bar

From firmware 0.3.328 the main screen cycles through automation notifications and selected incidents for three seconds each in insertion order. Incidents always appear in red. Automations work without an incidents page. From 0.3.339 the bar appears only in the default view of the configured home page. Returning there restores active notifications.

| Homey Flow card | Home Assistant action | Inputs besides the panel |
| --- | --- | --- |
| Add or update notification | `buttonplus_studio.upsert_notification` | `notification_id`, `text`, `color` |
| Remove notification | `buttonplus_studio.remove_notification` | `notification_id` |
| Block notification color | `buttonplus_studio.block_notification_color` | `color`, `duration_minutes` (0 for permanent) |
| Unblock notification color | `buttonplus_studio.unblock_notification_color` | `color` |

Both platforms use the same color IDs. For example, use `green` with ID `garden-waste`. Update or remove the notification using that same ID. Each panel and controller has twelve slots. Active notifications and color blocks survive panel restarts. Red stays visible when another color is blocked. See the [developer reference](Firmware-Developer-Reference.html#notification-bar) for the secure panel protocol.

<a id="storingsmeldingen-in-de-ontwikkelbranch"></a>

## Incidents on the development branch

From firmware 0.3.299, use the mute icon in incident details to dismiss an incident permanently. From 0.3.302 choose **Never again** at the bell icon. Studio preview supports this from 0.3.364. In **Recent** and **All**, this affects open sources across all pages of that list. Check the count and choose **Confirm**. Studio also shows the names returned by the panel. If the selection would exceed 32 permanent dismissals per panel, the panel rejects the entire selection.

Confirmation hides the source from the overview, Recent and the red bar on this panel. In the managing edition, open **Panels**, select the panel and choose **Incidents → Settings → Permanent dismissals** above it. Studio loads the list on opening and refreshes it when you lift a dismissal. Each row shows room, device and category. Lifting a dismissal immediately reveals an active incident. A refresh during confirmation preserves the selected source.

Configure and preview the Incidents template in the editor. It stores appearance and the optional automatic dismissal period, which defaults to 28 days. The panel page stores the category selection. Ordinary dismissal applies only to the current incident. The paired controller sends the live list over secure local HTTP.

| Panel firmware | Behavior introduced |
| --- | --- |
| 0.3.247 | Minimum for deployment. Includes the category overview, physical buttons, dismissal from details and a read-only red bar. |
| 0.3.248–0.3.250 | 0.3.248 rotates urgent messages every three seconds. 0.3.249 adds standard unlabeled arrows and right-aligned counters. 0.3.250 matches device icons where possible, colors status by category and displays battery percentages in orange. |
| 0.3.252–0.3.257 | 0.3.252 allows two device-name lines on dark gray tiles and button modules with a compact red icon. 0.3.254 scales full-width button text above the icon to one or two lines. 0.3.255 places a larger icon above a full-width category name with the count on the right. 0.3.256 slightly reduces font size to fit one line. 0.3.257 aligns label tops above larger icons. |
| 0.3.258–0.3.260 | 0.3.258 centers the large icon and device name in Unavailable details, with room and time below. 0.3.259 applies this order to tiles and shows the category once above the list. 0.3.260 applies the layout to battery details with an orange percentage below the name. |
| 0.3.264 | Category tiles share the layout and configured color. Roboto Condensed titles align, with orange counts at top right. Button modules show an icon at top left and a larger title at a fixed height below. Tiles, buttons and details share device icons. Long names truncate. Details show the room below the name and icon, with low battery percentage in red at bottom right. Back and paging use standard arrows. Redeploy to apply Back, Dismiss and room/time colors. |
| 0.3.283 | Default tiles use the same dark blue as Lighting, with a centered icon and name and a top-right count. Paging appears on overflow, on the main screen for one module. Names use up to two lines with an ellipsis. Details show the room between name and status and low percentages beside Battery level. Redeploy to apply template and tile color changes. |
| 0.3.286 | Fixed icon sizes and text lines per tile layout and button display. Buttons center icons above labels. The first line keeps its position and font size. Long labels wrap to a second line and may end in an ellipsis. |
| 0.3.287 | Larger Dismiss checkmark and label and Battery level heading. Details allow two lines with an ellipsis. The controller also marks names shortened at the 56-byte UTF-8 limit. |
| 0.3.288 | Unavailable uses red for tile and button icons and for the detail icon, heading and status. |

The controller uses short category names in Dutch, English, French, German and Spanish. Custom source names remain available. Homey and Home Assistant map source metadata to panel icons, falling back to device or category icons. Confirmed updates reuse the note field for room and status for battery level. No extra per-tile queries, storage or network routes are needed. Reconnection uses the existing recovery path to resend required state.

From firmware 0.3.263, the panel receives initial state when it first needs incidents after startup or a new design. Normally each Homey event sends only a change. After app restart or reconnection, Studio checks once for missed changes. From Homey Studio 0.1.625, panels with a list receive only differences. Homey keeps a fingerprint per active incident and only the device fields and zone names needed. It processes events with new values directly and requests missing details selectively. The panel maintains the list and dismissals. A Flow can resubmit custom incidents lost on panel restart. Home Assistant and Desktop use the existing controller protocol.

<a id="recente-meldingen-in-één-keer-afmelden"></a>

### Dismiss recent incidents together

Open **Incidents → Recent** and press the top-left dismissal button. From 0.3.340 it reads **Dismiss**. Versions 0.3.332–0.3.334 use **Dismiss recent** and earlier versions with this feature use **Dismiss all**. On 0.3.295 or panels with one button module, use the left main-screen button. The module button is available from 0.3.296.

Check the selected count. On the first module, choose **Confirm** to dismiss or **Back** to cancel. Selection includes urgent incidents across all Recent pages. Older incidents and new arrivals during confirmation stay in their respective lists.

From 0.3.297 the main-screen list starts at the top left again. Double-click **Back** in Incidents to return to the configured home page. Redeploy existing default designs from updated Studio to enable the same shortcut on menu back buttons.

Homey panel firmware applies the confirmed selection locally in one pass per affected list using the existing relay format. Controller dismissals use authenticated events per incident. The panel briefly retries when the send queue is full. It keeps the bounded selection only during confirmation and dismissal and clears it on a design change. Home Assistant and Desktop briefly batch incoming dismissals and refresh the red bar on receipt of the updated list.

<a id="alle-actieve-meldingen-bekijken-en-afmelden"></a>

### View and dismiss all active incidents

From firmware 0.3.333, **All** appears beside **Recent** in **Incidents**. It includes active incidents from every category on the page, including older incidents. The main screen fits seven rows. Use **More** on the button module to browse. With one module, **More** and **Back** share a button that shows **Back** on the last page.

Choose **Dismiss all** on the module. The confirmation shows the count across all pages and explains that dismissal lasts until recovery. Later arrivals stay visible.

From 0.3.334 Homey panels persist dismissals for incidents with a known start time. Restarting keeps the same incident dismissed. After recovery a new incident on that device can appear. If storage fails, the panel reports the failure so you can retry. Existing deployed incident pages also support this.

<a id="meldingen-in-de-rode-balk-kiezen"></a>

### Choose incidents for the red bar

Name a page when adding it or later under **Settings → General → Page name**. The shared template keeps its name. Edit the page button under **Incidents → Settings → Page button**. Free layouts also provide the object list there.

Under **Incidents → Appearance → Icons**, change category, incident, navigation and dismissal icons. **Restore default icon** restores the device or source icon, falling back to the category icon. Custom icons require firmware 0.3.373 or later.

New pages open **Incident categories** automatically. Select categories under **Incidents → Settings → Incident categories**. Set the automatic dismissal period under **Dismiss**. Open **Notification settings** to set durations for Recent and the red bar and choose all active incidents or urgent incidents only.

From 0.3.294, updated Studio deployments default to **All active incidents**. Older firmware uses the urgent bar and requires an update for an explicit all-incidents selection. On other pages, the bar cycles through incidents in selected categories. Recovery or dismissal removes them.

Studio stores this choice once per panel in the controller-managed design. The panel applies it locally on activation. One flag in the existing layout record adds no queries, notification packets, storage transactions or recovery points. Homey and Home Assistant retain original urgency. Interrupted deployments follow existing confirmation and recovery procedures.

<a id="eigen-storingsmeldingen-vanuit-automatiseringen"></a>

### Report custom incidents from automations

Enable the category on an incidents page and deploy. Use the Homey Flow cards **Report incident** and **Withdraw incident**. Home Assistant uses the same names with action IDs `buttonplus_studio.report_incident` and `buttonplus_studio.withdraw_incident`, restricted to administrators and automations.

Choose **Device alarm** (`alarm`), **Low battery** (`battery`), **Unavailable** (`unavailable`) or **Custom incidents** (`custom`, default). Use the same ID for both actions. Reporting the same ID updates the incident and moves it if the category changes. **Dismiss** in panel details hides the incident. Reporting it again in the same category preserves dismissal. Withdrawing and reporting again lets it reappear.

In Home Assistant, leave **Homey panel** blank for local panels. Select a shared Homey panel to target only that panel. Use the same panel and ID to withdraw. The panel stays paired with Homey, which forwards the incident to the deployed design and waits for acknowledgment. The action fails if the category is disabled or the panel is unreachable. Retry with the same ID. Resubmit after a panel restart if needed.

Homey deployment requires firmware 0.3.263 or later. Home Assistant supports incidents pages from 0.3.247. The urgent bar displays the incident when enabled. In Homey, search **Built-in icon** by name or ID. In Home Assistant, optionally enter an existing Studio ID such as `alarm`. Firmware 0.3.250 or later displays the selected icon. Leave blank for the category default.

```yaml
action: buttonplus_studio.report_incident
data:
  incident_id: pump-outage
  title: Pump unavailable
  detail: Utility room
  category: alarm
  severity: urgent
  icon: alarm
```

On recovery call `buttonplus_studio.withdraw_incident` with only `incident_id: pump-outage`. Include the same `device_id` in both actions when selecting a **Homey panel** in Home Assistant.

Add a source under **Settings → MQTT → Incidents**. Select the saved source name in your incident template categories and deploy. In Homey and Desktop, add another server under **Settings → MQTT** first if needed.

<a id="mqtt-storingsgroepen"></a>

### MQTT incident groups

Open **Settings → MQTT → Incidents → Add group**. For example, create *Downstairs incidents* with separate MQTT topics for pumps and sensors. For each topic choose the broker, message format and exact incident and recovery values. JSON supports field paths such as `sensor.status`. Use **Check value** for a sample and **Refresh source status** for all saved topics. Select the group when configuring the incidents page and deploy. Home Assistant uses its MQTT integration’s broker.

For individual values or JSON fields, Studio can display a name, description, built-in icon and urgency. A JSON start field can supply UTC time such as `2026-12-09T08:00:00Z`. Without a valid start, Studio uses first observation. Repeats do not open new incidents. An explicit recovery value closes the current incident. Connection loss, an unknown value or optional expiry makes only that topic unknown. Use expiry for periodic publishers. Retain the current state on the broker for restarts. On Homey panels with multiple categories, names remain stable during outages. Check individual topic status in MQTT settings.

Existing sources stay linked as single-topic groups. Choose **Full JSON list** for the format below. Limits are 16 topics per group and 32 per configuration.

A source subscribes to an exact topic on a configured broker. Publish the entire current list as retained JSON. Use UTC for `timestamp` and `validUntil`, and stable IDs within each source.

```json
{
  "timestamp": "2026-12-06T09:00:00Z",
  "validUntil": "2026-12-06T09:10:00Z",
  "incidents": [
    {"id": "pump-outage", "name": "Pump unavailable", "detail": "Utility room", "severity": "urgent"}
  ]
}
```

A new valid message omitting the ID indicates recovery. Expiry or connection failure means unknown status. Allow urgency explicitly for each source. Native Home Assistant uses the broker configured in its MQTT integration.

The direct controller manages topics through secure Studio settings and uses read-only subscriptions to configured exact topics. The design stores group IDs. Controller storage retains only required incident fields and recovery data. Rules reading the same topic share a broker connection and subscription. Panel messages reuse the existing incident format and firmware requirements.

For the optional Desktop integration test, use a local MQTT test broker. Set `BUTTONPLUS_TEST_MQTT_URL`, `BUTTONPLUS_TEST_MQTT_USER` and `BUTTONPLUS_TEST_MQTT_PASSWORD`. Run `node --test standalone-studio/tests/mqtt-incidents.test.cjs` from the repository root. The test publishes to unique topics under `studio/test/incident-groups/` and removes retained test messages afterward.

<a id="recent-op-storingspaginas"></a>

### Recent incidents

From firmware 0.3.289 the first tile, **Recent**, lists active incidents in selected categories that started less than 72 hours ago, newest first. Dismissal and recovery apply to the same incident in both views. **Since** shows the original start time or the controller’s first observation if the source supplied none at that time. Existing designs and regular categories keep their configuration.

From 0.3.290 use **Edit** on each deployed incidents page to set the duration in hours for **Recent** and the **red bar**. Recent defaults to 72 hours. A blank bar duration keeps urgent incidents visible until recovery or dismissal. A specified duration runs from the start time and hides the incident only in the bar. **Save** and deploy to apply. Older designs use defaults.

<a id="storingen-in-de-standaardconfiguratie"></a>

### Incidents in the default configuration

Panels with a button module and compatible firmware include **Incidents** by default. Press the bottom module’s left button for **More…** and its right button for **Back**. With three modules, this menu includes **Window coverings** when suitable devices exist, and **Incidents**. Fewer buttons may require more menu screens. Homey and Home Assistant use their built-in incident categories. Desktop uses configured MQTT sources.

<a id="typografie-van-storingen"></a>

### Incident typography

Standard cards use the same 17-pixel Roboto SemiBold names as Lighting. Compact cards and button labels use Roboto Condensed SemiBold. The heading and counter use the Lighting overview’s Condensed style. Battery details use a larger value. Long device names retain two lines with an ellipsis if needed.

<a id="een-pagina-kopiëren"></a>

## Copy a page

Choose **Add page → Copy existing page**. Select a page on this or another panel, review its child pages and name the copy. Adding once creates an independent design with its own screens, button modules, settings and internal links. Shared subpages appear once. Back links point to the new origin. Device links stay intact.

The 64-page panel limit includes disabled pages and button pages. Deploying more than 15 pages requires `pages64` support in both the storage controller and editor, plus firmware 0.3.384 or later. The 1.5 MiB limit includes recovery configuration. If space is insufficient, Studio adds nothing.

Under **Add ready-made module**, select the module by its default page button icon. Studio retains existing designs and uses their data internally without a separate Library. Homey and Desktop edit screens directly on the panel. Home Assistant uses the Desktop editor. Saved designs and backups retain existing group data without loading a separate management screen.

Under **Panel settings → Reset**, choose an empty or factory configuration. Like the default design, an empty configuration starts with one page called **Home** in English or **Thuis** in Dutch. Studio uses the editor language at creation and lets you rename the page later. Use **Copy existing page** to bring in a page from another panel.

<a id="overstappen-vanuit-de-oude-bibliotheek"></a>

### Migrating from the old Library

At the first startup after updating, the design owner creates a backup. This replaces any previous backup, including one made before an earlier import. To keep it, choose **Settings → Manage → Download previous backup**. The next import reuses that slot.

Under **Add page → Copy existing page → Earlier designs**, select an undeployed main screen, button bar or template to create a page. For device pages, supply the source or devices afterward. Select an earlier PIN screen under **Require a PIN**.

Migration follows existing pages, including disabled pages, temporarily unmounted button bars and screens reached via buttons. Each page gets its own copy of shared components. Migration preserves the panel, page IDs, navigation, devices, palette, global objects and panel-wide PIN settings. It deploys nothing.

Homey, Desktop or Home Assistant stores one-time migration status with the local configuration. The panel’s design version remains separate. If conversion fails, for example because it requires more than 100 screens, button bars or templates, the original remains available. Studio warns about shared components and retries at the next startup. Intentionally restoring a backup preserves its original links.

<a id="pin-scherm"></a>

## PIN screen

Select a button with a page link and enable **Require a PIN** under **Actions**. Studio immediately links the panel’s default PIN screen. Choose **Set up PIN screen** to expand **Panel settings → PIN screen**. Under **Appearance**, select the icon, background and text color. The preview uses sample input to show the prompt and number of digits. Styling applies to every link using this panel’s default screen. Existing custom PIN templates stay linked.

Under **Panel settings → PIN screen**, first choose **Digits per PIN**. The length of **3, 4, 5 or 6** applies to everyone on the panel. New panels default to four. Add a name and unique PIN per person. Optional screen text overrides the template text. Leave an existing row’s PIN blank to keep it when the length is unchanged. Saving a different length requires confirmation to clear incompatible codes. Enter replacements and deploy.

The panel displays the destination page name above the prompt and opens it after a valid PIN. Check other routes to the page too. Studio requires a valid code for each protected link before deployment. The panel keeps using previously deployed codes until it confirms the new deployment.

Three modules expose all digits. With one or two modules, use the right screen button to cycle through digits. With one module, **Clear** appears to the right of **9 / 0**. Click once for the first digit in a pair or twice for the second. From 0.3.304 buttons show larger orange digits with a vertical separator. Entered digits appear as dots. Protected transitions show the configured number of boxes. Automation prompts with mixed PIN lengths can add boxes as you type.

In Homey choose **Then → Add card**. In Home Assistant choose **Then do → Add action → By target**. Select the directly paired panel and **Open PIN screen**. In either editor, select a built-in icon by name under **Icon**, for example **Locked**. Supply a fresh request ID, heading, prompt, duration and one or more PINs. You may disable cancellation. Homey accepts a comma-separated list or JSON objects with `name` and `code`. Home Assistant accepts a list of strings or objects with those fields. Use strings to preserve leading zeros.

In the PIN template or **Open PIN screen**, set **Failed attempts before lockout** and **Lockout time (minutes)**. Defaults are **5 attempts** and **1 minute**. During lockout, visible boxes turn red and the panel counts down. All PIN controls including **Cancel** are disabled. The normal timeout pauses. The same screen then resumes with a fresh set of attempts. These settings require firmware **0.3.305** or later. Redeploy after editing the template.

For a follow-up Flow choose **When → Add card** in Homey. In Home Assistant choose **When → Add trigger → By target**. Select the same panel and **PIN screen completed**. Templates can read `trigger.outcome` and `trigger.request_id`. The response contains the request ID, outcome, heading and, on success, the matching name. Denial or failure leaves the automation inactive. A custom deadline can end the wait. Studio logs successful access with panel, name and destination. Home Assistant shows access in **Activity** and publishes `buttonplus_studio_pin_access`. The event contains no PIN.

PIN screens require firmware **0.3.299** or later, a main screen and at least one button module. The panel validates PINs locally. New panel PINs are stored with the design as salted verification values. Keep designs and backups containing PIN settings confidential. See the [developer reference](Firmware-Developer-Reference.html#pin-test-prompts) for the binary contract and error handling.

<a id="volumestap-in-multimediabeheer"></a>

### Media volume step

The template supplies the initial step for new devices. The panel page stores it in existing relative volume button actions. Saved steps, including the former 5% value, survive reopening, copying and restoration. Homey, Desktop and the native Home Assistant editor share the model. Per-device changes use existing design and deployment paths, revision checks and panel confirmation without extra source requests.

<a id="afvalbeheer"></a>

## Waste collection

The icon library includes the default icons for ready-made modules. **Waste collection** contains the title icon and seven waste symbols. In collection rows these symbols use no extra panel SVG slots.

Choose **Add page → Add ready-made module → Waste collection**, select one active waste app and location, then deploy to firmware 0.3.329 or later. The controller processes only selected sources in deployed designs. The page shows known collections for the next seven days starting tomorrow. Each bar shows the weekday and waste type. Empty rows stay hidden. Edit the page button under **Settings → Page button**.

The default view fits seven collections per screen. Under **Appearance → Text and icon size**, select **Double text size and larger icons** for four taller rows with doubled text and waste icons. **More** opens one additional screen, for totals of eight large or fourteen standard rows. Use **Appearance → Colors** for background, bars and text, and **Appearance → Icons** for symbols. Studio saves these settings with the page template. Redeploy to apply changes. Fixed and switchable pages use colors from their linked screens and button modules. On firmware supporting hidden navigation buttons, pressing a blank button does not open a second page.

Under **Waste collection → Settings → Notifications → Show notification**, select the day before, collection day or both. Existing templates default to the day before. Redeploy on each panel using the template. The schedule still covers seven days starting tomorrow.

Kliko Kalender supplies tomorrow’s schedule only. For each selected Kliko source, Homey stores the next confirmed date and waste types for collection-day reminders, including after a restart. Without a previously retrieved date, Homey cannot send that day’s reminder.

To change sources, select **WASTE COLLECTION** above the panel and open **Settings → Waste app**.

The source catalog supplies devices and entities to the editor. The Homey adapter reads selected device values. For Afval Herinnering 2.0 it converts labels such as Today, Tomorrow and Day after tomorrow to calendar dates in the configured time zone. The Home Assistant adapter retrieves the selected calendar via the calendar action and reads RAD sensors directly. Explicit dates take priority. For RAD, it can also derive dates from the reported day offset and RAD reading time. Otherwise it interprets relative labels against the local calendar day. The shared compiler uses the same layout and colors across all editions. Desktop uses the paired controller’s source.

The optional template field `notificationDays` accepts `tomorrow`, `today` or `both`. The controller reads the confirmed design. Home Assistant shares one calendar request per source across both reminder days and the page display.

Under **Appearance → Notifications**, select one of twenty fixed panel colors per waste type. Organic waste, Christmas trees and other types default to green, PMD and plastic to orange, paper to blue, glass to yellow, textiles to purple, residual waste to charcoal and chemical waste to red. The panel chooses black or white lettering. Red cannot be blocked.

The optional `notificationColors` field stores only selected color IDs per category. Both controllers read the deployed design. Each waste name gets one notification per day even if different types share a color. For shared sources, the first active template for that day determines colors. The controller processes today before tomorrow and shares twelve slots with other notifications. The secure panel command expires notifications at local midnight. From firmware 0.3.335 all visible colors rotate every three seconds. Red takes priority on 0.3.329–0.3.334.

Temporary data gaps display source status. The panel retains an existing reminder until expiry or confirmed cancellation. After restart it uses a valid clock to show saved reminders and expire them on time. The paired controller determines which sources it can read.

Supported Homey apps include Afval Herinnering 2.0, Kliko Kalender and Recycle België. Supported Home Assistant integrations include Waste Collection Schedule, RecycleApp, Afvalbeheer, Afvalwijzer, Afvalkalender NL, Afvalhulp, RD4, RWM, Spaarnelanden and RAD Hoeksche Waard.
