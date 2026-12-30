# Button+ Studio Desktop

Standalone Electron app for designing and managing Button+ panels, connecting to
Homey, and installing signed Button+ Studio firmware over USB.

- **Mac:** Apple Silicon app, DMG installer and app ZIP.
- **Windows:** x64 installer and portable executable. Windows USB is included;
  physical USB validation on Windows remains separate from Mac validation.
- **Source version:** 0.3.574.
- **Included panel update:** signed firmware 0.3.340. Network migration bundles transition builds 0.3.240 and 0.3.280 for panels with 2 MiB slots. USB recovery for the older flash layout uses its dedicated starter image.

See the [project overview](../README.md), [publication guide](../Docs/GITHUB-PUBLICATION.md),
and [USB worker build instructions](native-tools/README.md).
Desktop packages Espressif esptool with its own runtime. The renderer only
sends USB requests to Electron and requires no JavaScript flash library.

The app follows the computer's preferred language at startup. The editor, Quick Start, USB setup and app menus are available in Dutch, English, German and Spanish. English is used when the computer has no supported language preference. The panel's clock language and the text saved in designs are separate.

Button+ Studio opens Quick Start automatically at startup when no connected panel is available. The orange Quick Start button in the sidebar opens the guide again. Go to **Panels → Add panel** and choose **Install a new panel** to switch from the original vendor firmware to Button+ Studio firmware once over USB. Use **Pair an existing panel** when Button+ Studio firmware is already installed.

With firmware 0.3.395, Desktop uses UDP 8081 to find panels in pairing mode on the entire selected subnet. The progress counter counts individual address checks. Enter the panel address manually if broadcasts are blocked or older firmware is outside the nearby search range.

Desktop recommends the current listener or the computer's default IPv4 route when scanning. With several adapters, choose another in **Add panel** to scan that network. USB setup and reconnection use the route to the panel when there is no working listener. All directly paired panels share a listener.

When Desktop cannot verify which installation manages a panel, check the named connection before trying again. A check through Homey can also depend on Home Assistant. The panel retains its existing connection until ownership is verified and pairing succeeds.

Desktop checks the saved interface at startup and every 15 seconds. If the address disappears, saved designs remain available. Restore the original address or use **Reconnect** on each affected panel with a fresh five-character code. A retry stays bound to its original listener. Desktop cannot change the address stored on an offline panel.

## Panel preview images · 0.3.574

**Nederlands** — Vraag “Laat me een afbeelding van de pagina Poort zien” of “Toon het concept naast de opgeslagen pagina”. De chat ontvangt per aanvraag een PNG van de Studio-voorvertoning met knoppen en leds. Een camera toont het vlak CAM. Een echte camerafoto vereist aparte toestemming. Werk de Claude-extensie eenmalig bij via **Claude Desktop → Verbinden** om PNG’s te ontvangen. Herstart de chatapp als de nieuwe functie ontbreekt.

**English** — Ask for an image of a saved page or screen draft. Each request shares one PNG of the Studio preview with the chat, including buttons and LEDs. Camera views show a CAM placeholder. Sharing a real camera image requires separate approval. Update the Claude extension once via **Claude Desktop → Connect** for PNG support. Restart the chat app if the tool is missing.

**Français** — Demandez une image de la page enregistrée ou du brouillon. Chaque demande partage avec la conversation un aperçu PNG de Studio avec ses boutons et voyants. Les caméras affichent un cadre CAM. Une vraie photo nécessite un accord distinct. Mettez à jour l’extension via **Claude Desktop** pour les PNG. Relancez l’application de chat si la fonction manque.

The read-only preview_panel tool takes panelId and pageId, optionally draftId and the secondary controller. Without a draft ID it always reads the saved page. A stale or unrelated draft fails before rendering. The preview represents Studio’s design, not a readback from deployed hardware. Values and labels visible on the preview may be sent to the AI provider. The normal placement and snapshot permissions are unchanged.

The authenticated loopback client negotiates PNG handling before rendering. Electron main requests the normal Studio panel markup with an isolated model, then captures only the device in a temporary sandboxed, offscreen document with no preload. One serialized request renders at a time. The 448-pixel-wide device is height-bounded, with a 12-second offscreen deadline and a 4 MB PNG limit. No preview is persisted by Studio. The window is destroyed on errors and success. Test with `node_modules/.bin/electron scripts/test-mcp-preview.cjs` and the MCP protocol tests.

## ChatGPT desktop · 0.3.573

**Nederlands** — Kies **Koppelingen → ChatGPT → Verbinden** onder Claude Desktop of **MCP → ChatGPT koppelen**. Laat Studio open en start een nieuwe lokale chat in de ChatGPT-desktopapp. Herstart ChatGPT als de plug-in Button+ Studio nog ontbreekt. Vraag bijvoorbeeld “Welke camera staat op Poort?”. Studio gebruikt dezelfde lokale toestemming als voor Claude. Plaatsen, echte bediening en het delen van een foto vragen apart akkoord. ChatGPT heeft ook eigen rechten.

**English** — Select **Connections → ChatGPT → Connect** below Claude Desktop or **MCP → Connect ChatGPT**. Keep Studio open and start a local chat in the ChatGPT desktop app. Restart ChatGPT if Button+ Studio is missing. Studio shares the Claude local grant and confirms placement, real operations and each shared image separately. ChatGPT may have additional permissions.

**Français** — Choisissez **ChatGPT** sous Claude Desktop dans les connexions ou **MCP → Connecter ChatGPT**. Gardez Studio ouvert et ouvrez une conversation locale dans l’application de bureau ChatGPT. Redémarrez ChatGPT si Button+ Studio est absent. Studio réutilise l’autorisation locale de Claude et demande un accord pour chaque envoi au panneau, commande réelle ou photo partagée. ChatGPT conserve ses propres autorisations.

The desktop plugin uses the [local plugin marketplace](https://developers.openai.com/plugins/build/plugins) and requires a ChatGPT desktop installation with Codex plugin commands. The installer uses the bundled macOS CLI or the Windows codex.exe application alias. It runs only when requested. Electron main supplies fixed CLI arguments and checks the enabled plugin. It reuses a matching standalone stdio entry, otherwise the generated plugin declares that local server. Conflicting registrations are left alone. No cloud endpoint, mobile pairing, inbound network listener or token export is added. A local chat with local tools is required. Classic and web chats are outside this integration.

The generated marketplace lives under the Studio user directory in chatgpt-plugin. Staging protects the previous package during file generation. Repeating setup checks the local registration and skips unchanged enabled installations. Retry after a CLI failure. Removing the plugin through ChatGPT leaves a pre-existing standalone server intact. Revoke local client access in Studio via **MCP → Local AI access**.

## Claude Desktop and local MCP from 0.3.568

From 0.3.569 the Desktop sidebar and compact connections view also open the same installer.

**Nederlands** — Klik onder Philips Hue op **Claude Desktop → Verbinden**. Geef eenmalig toegang aan lokale MCP-clients van dit gebruikersaccount en installeer de extensie. Laat Studio open. Vanaf 0.3.570 vraagt Studio bij bestaande koppelingen bij het eerste gebruik om toegang. Uitlezen, wisselen van woning en opslaan gaan daarna zonder extra vraag. Bevestig **Opslaan en op paneel plaatsen** per plaatsing. Annuleren laat eerder opgeslagen wijzigingen staan. Beheer de toestemming via **MCP → Lokale AI-toegang…**. Claude heeft eigen rechten onder **Instellingen → Plug-ins → Button+ Studio Desktop → Instellingen**. Kies daar desgewenst **Sta altijd toe** voor beide groepen.

**English** — Click **Claude Desktop → Connect** below Philips Hue. Allow access once for local MCP clients of this user account and install the extension. Keep Studio open. From 0.3.570 existing connections ask once on first use. Reading, switching homes and saving need no further prompts. Confirm **Save and place on panel** for each deployment. Cancelling leaves previous saves intact. Manage consent under **MCP → Local AI access…**. Claude has separate permissions under **Settings → Plugins → Button+ Studio Desktop → Settings**. Both groups support **Always allow**.

**Français** — Sous Philips Hue, cliquez sur **Claude Desktop**. Autorisez une fois les clients MCP locaux de ce compte et installez l’extension. Gardez Studio ouvert. Depuis la version 0.3.570, les connexions existantes demandent cet accord au premier accès. La consultation, le changement de logement et l’enregistrement se font ensuite sans confirmation. Confirmez chaque envoi au panneau. Annuler conserve les enregistrements précédents. Gérez cet accord dans le menu **MCP**. Claude gère séparément les droits des deux groupes d’outils dans les paramètres de l’extension.

The extension runs locally and can read names, designs and sources in the active installation. Data returned to chat may be processed by the AI provider. The same tools work with the copied stdio configuration. Recopy older configurations that reference an installations subdirectory once. The endpoint now stays at the Desktop user-data root across home changes and receives a new token per launch. No token ships in the extension. Packaging requires Python 3 for the standard-library ZIP writer.

Use list_homes and select_home to change the active editor after pairing. Use get_panel with a page ID for details, find_actions for writable targets and find_sources for measurements. configure_panel accepts ordered changes and optionally multiple screen drafts. Use check for validation only. A save is tied to the installation and controller revision. Studio uses the existing device and screen models and checks unsaved work before saving or changing installations. Saving and placing are separate controller operations. Check placement_status after a request, including an unconfirmed response. A failed transfer can leave a saved design. Read it again before retrying. Demo placement compiles locally. Secrets, pairing codes, raw MQTT messages and arbitrary controller calls remain outside the chat interface. No new firmware is required.

### Camera on a page · 0.3.572

**Nederlands** — Vraag “Vervang de tekst op deze pagina door een livebeeld van camera Poort”. De chat kan de camera op naam kiezen met `set_page_camera`. De opdracht werkt ook op een nieuwe conceptpagina. Je deelt geen foto.

**English** — Ask to replace a placeholder with a camera view. Use `get_screen` for the revision and zero-based object index, then `set_page_camera` with the camera name or ID, replaceIndex and mode check or draft. Omit replaceIndex to append. A new draft page works before adoption. No snapshot is shared.

**Français** — Demandez de remplacer le texte d’une page par la vue d’une caméra. La commande `set_page_camera` accepte le nom de la caméra, même sur une nouvelle page en brouillon. Aucune photo n’est partagée.

### Camera and controller tools · 0.3.571

**Nederlands** — Werk de Claude-extensie eenmalig bij via **Claude Desktop → Verbinden**. Vraag bijvoorbeeld “Welke camera staat op Poort?” of “Controleer beide concepten samen zonder op te slaan”. Voor het kiezen van een camera zijn alleen naam en bron nodig. Studio vraagt apart toestemming voordat het één foto ophaalt en naar de AI-chat stuurt, en voor elke echte apparaatopdracht of Flow. Beheer opent in Studio. Controleer en voltooi de opdracht daar.

**English** — Update the Claude extension once via **Claude Desktop → Connect**. Ask which camera appears on a page or check several drafts together without saving. Camera selection uses metadata only. Studio asks separately before fetching each image to share with the AI chat and before each real device or flow command. Review and finish management tasks in Studio.

**Français** — Mettez à jour l’extension via **Claude Desktop**. Demandez quelle caméra figure sur une page ou vérifiez plusieurs brouillons sans les enregistrer. Le choix de la caméra utilise uniquement ses références. Studio demande votre accord avant chaque photo envoyée au service IA et avant chaque commande réelle ou Flow. Vérifiez et terminez les opérations de gestion dans Studio.

The authenticated local client loads the current tool list from Desktop on discovery and falls back to the bundled definitions offline. The server validates each request independently. Source searches page through 40 matches. Only camera_snapshot requests image bytes, after native consent, and returns a single JPEG as MCP image content. Studio does not store that result as a draft. The AI service may retain shared images. A failed or unconfirmed real command must not be replayed automatically.

| Area | Chat coverage and boundaries |
| --- | --- |
| Artwork | find_sources kind camera or player. Read sourceName and source with get_screen. For a full screen use artwork at x 0, y 0, width 100 percent, boxHeight 240 pixels. Fit preserves the frame, fill crops. Free button layouts use 160 × 80 pixels. |
| Design | configure_panel checks a private candidate against Studio’s existing model. Adopt drafts together and edit screens, shared objects, page links, buttons, backgrounds and palette entries in one save. get_panel includes template and asset references. Use Studio for template-specific editors, PINs, file imports and broker configuration. |
| Ownership | For secondary panels pass controller and panelId from list_panels. Use direct screen operations there. Draft previews use the primary editor. Offline or conflicting secondary drafts block saves. Secondary placement reports its result directly. |
| Operations | run_action accepts the active catalogue’s supported actions. studio_task opens the existing firmware, restart, removal, Wi-Fi, backup or settings workflow. An open window is not a successful operation. Local file selection, destructive confirmations and Homey removal stay with their owning UI. |

## Homes and installations in Desktop

Choose a home in the dropdown above **Panels**. Open the gear beside the dropdown to rename the selected home. Choose **+ Add a new home** at the bottom left to create a separate home. The trash icon beside the home name removes the selected home after confirmation. Use **+** beside Connections to add an installation. Use a unique name such as Upstairs for each additional installation of a platform. The first Homey, Home Assistant and Bridge use the home's original Desktop profile. Each extra Homey, Home Assistant or Hue Bridge has an independent connection, credentials, drafts, local designs and panel registrations. Choosing a second installation never replaces the first. On the first visit, an untouched extra installation can be cancelled in this menu.

All installations of the selected home run at once. The Panels screen shows the open installation with previews and lists other installations and their panels below it. Select a panel to open the corresponding editor. During USB or network setup, choose a saved installation or add another even when just one is known. The installation picker lists saved connections separately from local network results. Use **Choose** next to a name and address, or **+** beside Connections to add an installation manually. A replacement gets a separate registration. Existing panels keep their original installation. Switching homes opens Panels even for an empty home. It cancels outstanding Homey reads, drains pending writes and stops the previous home's Desktop listeners and monitoring. Standalone panels that rely on Desktop for live data require their home to be active. A direct Homey–Home Assistant peer link stays within the original profile. Additional installations are independent and are not automatically paired with one another.

Removing a home stops its sessions and opens the first remaining home. Desktop checks the current profile and home IDs and requires at least one remaining home. Only the local index changes, after the next profile opens. A failed index write restores the previous home. Even the original home can be removed. Its directory also holds shared app files, so Desktop leaves all local profile files in place. There is no restore button. Reusing the name creates a new profile. No panel or controller is reset.

**Disconnecting Homey or Home Assistant.** Open the linked service in the Desktop sidebar and choose Disconnect. Desktop removes the selected local login and releases its installation slot. A pending offline Homey draft keeps its identity reserved for the original Homey. Other logins and panel designs stay in place.

Desktop commits local sign-out and pending peer withdrawals together. Each withdrawal uses the original controller IDs and an encrypted grant identifier. It cannot authorize requests. No disconnected login or peer key is stored for retries. Each controller checks the intended recipient and original grant so a later link survives. Desktop sends a bounded request using the closing session and retries missing confirmations on normal successful controller checks, at most once a minute per side while that home is active. If the disconnected side was unreachable, it needs an authorized session again before its withdrawal can finish. Older pending Home Assistant disconnects finish locally when the home opens.

**Continuing in another home.** In the USB wizard, choose Homey, Home Assistant or Philips Hue. Under **Other homes**, select the home with your existing installation and confirm the switch. If that home has multiple installations for the platform, choose one there. Desktop resumes setup using the connection saved in that home. If you enter a new link instead, Desktop offers the matching home after verifying the controller identity. Cancel to stay in the current home.

The chooser uses the local index, without opening other homes or polling their controllers. Only local profile references and platform types accompany the home names. Switching homes never transfers credentials, panel codes or network addresses. The selected home checks its own connection before USB setup. A disconnected installation may require reconnection.

**Storage and recovery.** Electron main owns the local `/desktop/homes` request. GET returns names and scoped panel summaries, POST validates the expected selection, operation and opaque IDs before switching. The original profile stays at the user data root. A local atomic index (`studio-homes.json`) maps home names and verified controller identities to generated directories. It holds no tokens. Existing profile encryption and separate browser partitions protect the installation data. The same native window hosts each selected editor. When switching, only the incoming view can use Studio IPC. The outgoing view stays visible while the next editor loads and is then closed, including its listeners. Backups and MCP drafts belong to the selected installation. Only the active home's runtimes are started. Other installations check inventories once per minute, keep cached panels offline and skip loading unchanged Homey designs. A failed home startup restores the previous selection. Cancelling an empty entry removes only its index entry.

The installation chooser uses the current home’s summaries immediately. Hue scans on opening and matches a verified Bridge ID to an opaque profile ID. A changed LAN address is saved only after the Bridge certificate and authenticated identity agree. Place the design again to update a panel that stores the old address. Select **Find Home Assistant** to discover other systems. Once a result fills the address field, **Open Profile → Security in Home Assistant** turns green. Editing the address or starting a new search clears the highlight. An address alone never proves ownership. A new Homey requires its own one-time connection code.

After reinstalling Button+ Studio on a Homey, open its existing home in Desktop and use a fresh connection link. Desktop recognises the physical Homey even if its address changes. If an older connection lacks a Homey ID and the app has already been reinstalled, confirm once that the link belongs to the same Homey. Cancel for a different hub and add it separately. The home index keeps the original installation ID for older profiles and pins the hub ID after authenticated contact. Existing working links learn it on an editor read. The new connection still uses the current app installation ID for panel access. No panel is transferred by this check.

For network setup, a switch to another editor in the same home passes the panel identity and any five-character code once in memory. Desktop reads the panel again, requests explicit confirmation and checks the MAC and ownership before forwarding a new pairing to the selected controller. Complete a pending Homey offer under **Devices → Add device → Button+ Studio**. The controller owns its panel registration. No automatic transfer or firmware update occurs.

For a Homey panel, the trash icon opens instructions and a link to Homey. Removing the device in Homey permanently deletes its layout on Homey Studio 0.1.807 or later without a recovery copy. The existing five-second check picks up the changed revision in the active Desktop overview. Open edits are protected. Offline devices remain visible. If an older Homey version already lost the device, use the existing missing-panel action to remove its saved layout.

## Homey and Home Assistant connections

The USB wizard keeps the automatic backup directory out of the installation dialog and progress messages.

Starting with Desktop 0.3.532, **Connect and check panel** skips the 16 MiB USB backup for a verified first install from vendor firmware. The installer checks the partition table, boot and application headers, reserved update slot, panel identity and installation history. For all supported first-install packages it erases the entire flash before writing Studio, including for older packages using app1. During inspection it reads four 4 KiB sectors and checks the full flash digest on the panel again before authorizing the write. A receipt in `usb-installs` tracks installation history without storing a flash image. A later factory restore installs official vendor firmware with factory settings. Exact restoration requires a pre-existing backup. Reinstallations and normal updates still use full backups.

For a new USB installation, choose Homey, Home Assistant, Philips Hue or Standalone. All four options remain available before connecting anything. Homey and Home Assistant offer installation links and connection help. Hue checks the Bridge and guides you through pressing its button. Back returns to the choices. Once connected, continue in the existing USB installer. From Desktop 0.3.533, Add panel uses a clean installation for every supported incoming firmware layout. After the applicable backup, it writes a blank Studio image, configures Wi-Fi, pairs and deploys the selected starter. Firmware before 0.3.214 lacks USB setup and is rejected before writing in the automatic wizard. A successful firmware write alone does not confirm starter placement. Hue uses the selected Bridge directly. Standalone and Hue use saved weather settings if present. The separate firmware update route keeps the design and pairing.

After a clean USB reinstall of a known panel, linked Home Assistant and Philips Hue automatically place the starter again. Home Assistant must report USB recovery and empty hardware. Desktop uses the same reset preparation as the sidebar, preserving the saved Home Assistant draft. Hue requires an unpaired, verified panel with an empty design and updates the local layout after successful placement. A normal firmware update does not trigger this reset.

The Desktop renderer keeps the choice only for the open dialog. It checks the selected service on demand, reuses the connection forms and allows only the specific Button+ Studio Marketplace link in Electron. For a new Homey panel, confirmationRequired tells Desktop to show the device picker instructions. Select the Studio Desktop offer in Homey within 110 seconds. Homey then pairs the panel and deploys the starter automatically. Desktop does not poll while waiting for selection or request a Homey API key. Controller handoffs and USB maintenance skip this chooser.

Desktop uses the same status area for Homey, Home Assistant and Philips Hue. Blue shows instructions or progress, red explains how to retry and green confirms the connection. Select the service in the sidebar to return after closing a dialog. During panel setup, **Back** returns to the selected panel while the dialog remains open.

If Desktop loses contact with Homey, the saved Homey panels remain editable and their cards show **Panel unreachable**. Desktop checks again automatically and reads fresh panel information before restoring availability, even when the design has not changed.

For Homey, [install Button+ Studio](../Docs/INSTALLATIE.md#install-on-homey) and open the Button+ Studio app from **Settings** in Homey. Choose **Configuration → Connections → Homey → Create connection code**. Paste the entire code into Desktop. It works once and expires after five minutes. Closing the window clears the field. If Homey already received the code, check the sidebar before creating another one. A late reply does not reopen panel setup. Choose **Homey → Set up a panel in Homey** to continue if needed.

For Philips Hue, use the same local network as your Bridge. Select it or enter its private IPv4 address. Press the physical button when the blue rings appear. After about 20 seconds, Desktop reminds you to check the selected Bridge if it still reports that it is waiting. Closing stops further attempts. A registration in flight can finish and update the sidebar. If a saved Bridge is offline, check the address and network and retry before considering **Forget Bridge**.

The two connection bars in Desktop can stay connected at the same time. First [install and set up the Button+ Studio integration](https://github.com/matiediep/buttonplus-studio-home-assistant#install-and-update) in Home Assistant. If Home Assistant accepts the token but reports an unknown Studio command, check that the integration is enabled and up to date before retrying with the same token. To link Home Assistant, enter the instance URL and a long-lived access token from an administrator profile. The connection is saved on this computer. Use the Home Assistant bar to view or refresh its panel inventory and open its native Studio editor. After USB pairing to linked Home Assistant, its panel card appears in the open Desktop panel overview. The panel’s direct controller determines where its design is deployed and where device actions run. See the [native integration guide](../home-assistant-studio/native/README.md#verbinden-via-button-studio-desktop).

The installation guide and **Open Profile → Security** open in your browser. Return to the same Desktop window to continue. If you close the dialog or restart Desktop, choose **Home Assistant** in the sidebar, then **Connect to Home Assistant** under **Settings → Connections**. Enter the address and token again for an unfinished first connection. If you no longer have the token, create a new long-lived access token in your administrator profile.

Closing the dialog clears its password field. If Desktop is still saving a design, leaving the form stops the pending link before it sends credentials. A request already sent can finish in the background. Check the connection status in the sidebar before retrying. Desktop saves credentials only after successful linking. A failed replacement leaves the saved connection intact.

Linking or refreshing Home Assistant saves the current Studio design only when it has pending edits. If saving fails, the connection dialog shows the save error and keeps the entered address. Resolve any version conflict using the usual design recovery dialog before retrying.

**Find Home Assistant** uses local mDNS. [Discovery](src/discovery.cjs) tests advertised HTTPS origins automatically when DNS and mDNS agree on a local address, using that address for the connection and the advertised hostname for TLS. An HTTPS address that could not be verified automatically is shown with its full URL and checked when selected. The search and selection use the same unauthenticated WebSocket greeting, with a connection deadline and payload limit. Advertised local HTTP and manually entered addresses remain available. Discovery results are discarded when the dialog is closed or a new search starts.

An explicit search also checks the Home Assistant WebSocket on port 8123 for unadvertised installations, even when localhost or a known system has answered. Desktop skips addresses already verified on that port and preserves advertised names and verified HTTPS links. It uses the same [local subnet selection](src/local-networks.cjs) as panel discovery, limits the search to four directly connected private IPv4 networks and at most 254 neighboring addresses per network, and runs up to 48 probes at a time with a 400 ms limit per probe. It does this only on request, reuses results from the current search and retains any HTTPS addresses awaiting user selection. For a server reachable only through a proxy or a different port, enter the URL if no usable address appears.

Select **WASTE COLLECTION** above the panel and open **Settings → Waste app** to choose a configured source from its owning controller. Desktop saves the page and shows the controller’s forecast. The owner places the design and maintains separate pickup reminders even after Desktop closes. Set the timing under **Settings → Notifications** and the per-type colours under **Display → Notifications**. For a Home Assistant panel, connect Desktop directly to that Home Assistant instance.

The orange update banner is visible below the header across Studio screens when
panel firmware or a linked controller app has a newer release. Desktop reads
only the installed app version through the existing direct controller grant.
Homey must support the version read on that grant. The controller catalogue
uses the public Homey App Store and Home Assistant release repository. Regular
offers stable builds and Beta includes test releases. Install a controller app
update in Homey or in the Home Assistant update settings.

For on/off buttons on panels linked through Desktop, the direct Homey or Home Assistant controller synchronizes the buttons even when Desktop is closed. An unavailable source keeps its own panel indication until the controller can read it again. Other buttons remain usable. The shared panel client reads narrow and wide button masks through the existing authenticated connection.

## Application profile

- **Use and runtime.** The macOS and Windows Electron app supports interactive editing, panel management and USB setup. Prioritise a responsive editor and reliable USB and placement workflows. The Homey idle-memory target applies to the Homey runtime.
- **JavaScript, Electron and USB tooling.** Follow [package.json](package.json) and the existing npm build and tests. Preserve the boundaries between Electron main, preload and renderer. Keep heavy I/O off the renderer and release listeners and timers with their owner. Reuse shared editor HTML, CSS and components. For the Python USB helper, follow the [native tooling and packaging instructions](native-tools/README.md) and verify the affected flow with the packaged helper on the relevant OS.
- **Data and loading.** Keep local designs and controller connections intact across upgrades. The [shared design model](vendor/studio/lib/StudioDesignModel.js) validates designs when loading, saving, importing and preparing them for compilation. The panel’s direct controller owns deployment and device actions. Follow the established [connection rules](#homey-and-home-assistant-connections) and keep the early Wi-Fi scan needed by USB setup.
- **UI and verification.** Reuse the shared editor patterns and icon set. Check the first usable screen and affected workflows with representative designs. Apply the [Desktop verification procedure](../Docs/MAINTAINING.md#local-mac-verification-after-each-desktop-change); record Windows-specific checks separately when relevant. Set numerical response and memory targets locally when representative measurements are available.
- **Design and compatibility.** Follow the [shared design guidance](../Docs/README.md#ontwerpdocumenten-en-applicatieprofielen) and [supported Studio and firmware combinations](../Docs/MAINTAINING.md#studio-and-panel-firmware-compatibility).

Incident pages use a [dedicated Desktop component](src/features/incidents/DesktopIncidentPages.cjs) for MQTT sources, the editor catalogue and delivery to paired panels. It uses the shared incident model, wire encoder and [editor component](vendor/studio/settings/incident-pages-ui.js). The standalone preview saves each dismissal against the displayed occurrence before confirming it. Bulk dismissal shares one panel refresh with nearby physical dismissals. A recurring fault has a new generation and remains visible. The Desktop runtime and panel adapter supply the existing storage and authenticated transport.

### Component boundaries

| User task | Entry point and owner |
| --- | --- |
| Open Studio, use native menus or open a file | [Electron main](src/main.cjs) and [preload](src/preload.cjs) own the window, native dialogs, trusted IPC and app lifecycle. The [runtime](src/runtime.cjs) wires the services and dispatches Studio requests. |
| Edit a panel or page | The [editor](vendor/studio/settings/studio.js) owns temporary edit and preview state. The [shared design model](vendor/studio/lib/StudioDesignModel.js) owns validity. [Desktop storage](src/features/storage/DesktopStorage.cjs) applies revision checks and coordinates validation and saving. [Panel workspace](src/panel-workspace.cjs) checks the selected controller and revision for remote edits. |
| Save, export or restore a configuration | The runtime dispatches the existing routes to [Desktop storage](src/features/storage/DesktopStorage.cjs). Storage owns the local profile, backup validation, the commit of `studio.json` and the saved pre-import backup. [Design versions](src/design-versions.cjs) owns the referenced design files. The runtime supplies the panel firmware read-back and applies broker and editor updates after a restore. |
| Discover, pair, reconnect or remove a Desktop panel | [Desktop panel connection](src/features/panel-connection/DesktopPanelConnection.cjs) owns registration, discovery, network binding and availability. The existing Desktop and Studio routes use the [Panels entry points](src/panels.cjs). The [panel transport](vendor/studio/lib/native/PanelHttp.js) owns authenticated protocol operations. |
| Place or recover a design | [Desktop placement](src/features/placement/DesktopPlacement.cjs) owns placement requests, confirmed designs and archive recovery. The [compiler](vendor/studio/lib/native/CompileDesign.js) owns binary design generation. The [runtime](src/runtime.cjs) and [Panels](src/panels.cjs) retain the existing route and adapter entry points. |
| Send live values or handle a button event | [Desktop live values](src/features/live-values/DesktopLiveValues.cjs) owns subscriptions, initial values, refresh and queued writes for the confirmed design. [Desktop button actions](src/features/panel-control/DesktopButtonActions.cjs) validates the active design and handles authenticated button events. [Panels](src/panels.cjs) routes events. [MQTT](vendor/studio/lib/StudioMqtt.js) owns broker connections. |
| Edit or transfer a panel managed by another controller | [Homey](src/homey-connection.cjs), [Home Assistant](src/home-assistant-link.cjs) and [handover](src/home-assistant-handover.cjs) own controller access, snapshots and transfer. The controller that manages the panel owns placement and device actions. When the editor is using Homey, Studio backup requests also go to Homey. |
| Check Homey and Home Assistant versions | [Controller app updates](src/features/app-updates/ControllerAppUpdates.cjs) reads the installed app version through the existing controller grants, caches the public catalogues for one day and returns newer releases to the header. |
| Update the Desktop app | [App updates](src/features/app-updates/DesktopAppUpdates.cjs) owns release selection, preferences and download state. [Electron main](src/main.cjs) accepts update actions from the bundled editor and coordinates saving and shutdown before installation. |
| Install, update or recover firmware | [Desktop firmware](src/desktop-firmware.cjs) owns network update operations. [USB setup](src/usb.cjs) and the [USB session](src/usb-session.mjs) own local flash installation, recovery and session cleanup. |
| Adopt an MCP draft or inspect diagnostics | [MCP designs](src/mcp-designs.cjs) owns concept storage and adoption checks. [Studio diagnostics](vendor/studio/lib/StudioDiagnostics.js) owns diagnostic events and reports. |

Desktop uses the same verified signed firmware package for the bundled version
shown in Configuration and for planning and starting a network update on a
Desktop-managed panel. The paired panel reports its active version and slot size.
The network updater loads the separate transition package only when the old
flash layout requires it. When Desktop is connected to Homey, the Firmware
view identifies Homey as the source for bundled network updates and shows the
controller’s bundle version if the panel already runs a newer build.

When Studio is hidden with a shared panel open, the renderer retains the mounted
workspace design and releases its device catalogue. Returning refreshes the
catalogue and panel metadata in the same workspace.

The runtime and Panels currently implement several rows. When extracting a
responsibility, keep callers on the existing IPC routes and let the component
that owns the rule handle validation and state changes. Use the
[Homey component overview](../Docs/Homey-Componentarchitectuur.md) to compare
shared responsibilities before moving behavior.

Desktop panel connection owns the discovery results and secure local HTTP
listener. It verifies the panel identity and controller ownership before
registering or reconnecting a panel. It uses the existing profile to reopen
saved connections and calls the placement and live-value workflows for
starter designs, configuration read-back and subscription refresh.

On reconnect, the live-value component replaces the panel's subscriptions
after checking the confirmed design. It sends visible initial values first
and lets current readings take precedence over replay. The button component
checks the confirmed design before resolving an action, suppresses duplicate
events and limits overlapping repeat actions.

For a local configuration restore, Desktop validates the backup and checks
the connected panel firmware before preparing a candidate profile. It writes
the referenced designs and replaces `studio.json` before exposing the restored
configuration to the editor or restarting affected MQTT connections. A write
failure keeps the current design and connections active so the import can be
retried. After a successful restore, the previous configuration is available
as a separate backup. The Desktop backup and panel firmware formats stay the
same.

### Desktop refactoring plan

| Step | Scope | Verification |
| --- | --- | --- |
| 1. Placement and read-back | Give Desktop placement one owner for requests, progress, initial and default layouts, confirmed designs and configuration archive recovery. Keep the existing Studio routes, compiler, panel transport and profile storage. | Exercise demo and authenticated simulated placement, repeated operation IDs, failed confirmation, edits during an upload and archive recovery. Verify compatibility with a previously saved profile. |
| 2. Live values and button actions | Extract live bindings and button input from the Panels adapter. Use the confirmed design for subscriptions and actions. Keep transport and controller routing at their existing boundaries. | Verify initial value order, live updates during initialization, cleanup after reconnect and the existing short, repeated and long-press actions. Compare with the Homey and Home Assistant paths. |
| 3. Editor performance | Measure from launch to a usable Panels view, first-response size, editor opening and save time. Use small and large libraries, cold and warm starts, standalone and Homey-connected modes. Optimize the measured bottlenecks first. | Compare the same profiles and scenarios before and after each change. Check late responses, available controls during loading and the save and placement workflows. |
| 4. Verification across editions | Add shared examples for design validation, compiler output, previews, placement confirmation and supported firmware capabilities. Exercise each edition through its normal adapters. | Run the same examples in Desktop, Homey and Home Assistant and document intentional platform differences. Record Windows and physical-panel checks separately from automated and simulated results. |

The [three-edition verification](../Docs/README.md#studio-verificatie-over-drie-edities)
covers the same design, preview, firmware boundary and placement confirmation
in Desktop, Homey and Home Assistant.

### Button layout selection and renderer diagnostics

Keep the button layout list mounted through mouse press. The label activates its radio on click.
Closing the list on press can invalidate Chromium’s text selection target. Check the preview,
name and radio with a mouse, and keyboard navigation with Tab, Escape and Enter.
If a renderer stops, the main process records the reason and exit code through the opt-in
diagnostic log. The Desktop log appends synchronously and needs no separate flush.

### Desktop editor performance

One runtime response derives the saved and active revisions from the same
placement calculation. The status route reuses that calculation for both
existing fields. The next request recalculates the placement status so newly
saved designs and new panel confirmations are visible immediately.

Desktop compares the full Homey response with its cached offline copy before
writing the profile. A change to sources or panel settings is persisted even
when Homey reports the same design revision. Local drafts and successful saves
keep their existing persistence and revision checks.

On Apple Silicon, with synthetic libraries of 5 and 96 screens, the warm
standalone editor route took 0.46 → 0.32 ms and 3.42 → 1.91 ms respectively
(medians). With a simulated Homey link, it took 0.58 → 0.18 ms and
4.55 → 1.58 ms. These measurements cover the Desktop runtime and local
storage. First responses stayed the same size, about 17 kB and 166 kB
respectively. Startup in a new runtime process and save timings showed
no consistent change across the four scenarios.

### Desktop UI profile

The shared editor layout and icon set cover Panels and Configuration.
The desktop window supports sizes from 1000 × 720, with native dialogs for
file selection and critical USB or firmware actions. Verify the affected route
with keyboard and pointer, at the minimum window size and with longer
translated labels. Record time to a usable first screen and response size for
a small and a large library before choosing performance budgets.

### Desktop security profile

The Electron main process handles local writes, controller authorisation, USB
and firmware. The sandboxed editor uses the preload bridge and the main
process accepts IPC only from the main frame of the Studio window at the
bundled editor file. It compares the decoded file path so equivalent Windows
URL escaping for short user-directory names works. Local MCP listens on authenticated loopback. The local MCP endpoint has one shared permission across installations and local clients under the same OS account. The transport does not identify individual applications. Desktop stores only a versioned allow/deny decision in mcp-access.json, written atomically outside the per-home folders. A missing decision requires local consent. An invalid or revoked decision blocks requests until a user reconnects in Studio. Every placement still requires a separate native confirmation. Removing a client from Claude does not revoke the shared Studio permission. Treat designs, controller and broker
credentials, configuration exports and USB snapshots as sensitive. The Home
Assistant token uses platform secure storage. [Desktop profile credentials](src/profile-credentials.cjs)
uses Electron safeStorage to protect the key for authenticated encryption of
Homey access tokens and MQTT login details in the local profile, including
MQTT details in the saved pre-import restore point. The key stays in the main
process. MQTT configuration responses report whether a password is set.

On the first successful launch after the update, Desktop saves existing
credentials in the protected format as part of the normal profile save. The
saved connections continue using their existing credentials. If the operating
system credential store is locked or unavailable, unlock it and reopen Studio.
The profile belongs to the same operating system account and an older Desktop
build cannot use the migrated credentials. Explicitly exported portable
backups and panel recovery archives can still contain MQTT passwords under
their existing formats. For changes to backup or pairing, verify validation at
the main process boundary and that errors and diagnostic output avoid exposing
secrets.

## App updates

In Studio Desktop, open **Configuration → App updates** to compare the
installed and available versions. **New version** next to the sidebar version
opens the same screen. **Update now** downloads and verifies the update,
installs it and reopens Studio. Studio asks you to finish active work when it
cannot safely restart.

Turn on **Install updates automatically when Studio closes** to download in
the background after a check and install a prepared update on normal exit.
The option starts off. If the download is still running when you close Studio,
it can be retried on the next launch. Studio opens silently after an upgrade.
Designs and controller
connections continue using their existing local profile.

**Regular** offers stable releases. **Beta** also considers prereleases and
shows **Open Homey Test** and **Open Homey App Store** under controller beta
updates. Homey Test opens the Button+ Studio test listing. The App Store link
opens the Homey catalogue in the default browser. Homey handles the app update.

The updater checks the [public Button+ Studio release repository](https://github.com/matiediep/buttonplus-studio/releases)
at startup and once a day while open. It picks a newer Desktop version that
has both the metadata and the package for its platform. It checks the package
checksum and uses Electron's native macOS installer or the Windows NSIS
installer. The portable Windows executable can check for updates. Install the
signed Windows Setup package to use the in-app installer. Unsigned Windows builds require manual downloads.

If only manual updates are available, **Download update** opens the official
release list. Select the version shown in Studio. Mac users on 0.3.506 and
0.3.511 need to install a corrected DMG once, keeping their existing profile.

Electron Builder skips the embedded feed for Mac `--dir` builds. The existing
afterPack hook supplies it before signing from the same publish settings and
cache name. The hook checks the ASAR version, feed, cache and installer eligibility
for Mac and Windows Setup. Ad-hoc Mac builds and unsigned Windows builds use check-only mode.
Run the read-only [final package checks](../Docs/git-workflow.md#desktop-ondertekenen-voor-publicatie)
on the extracted release packages too. They reject local Mac builds.
A passing metadata check does not establish signature validity.

For a public update, publish the macOS ARM64 ZIP and `latest-mac.yml`, and the
Windows x64 Setup EXE and `latest.yml`, in the same correctly tagged Desktop
release. Keep the DMG for first-time installation. Use a Developer ID
Application certificate from the same Apple team for the Mac baseline and
update, and verify notarization before distribution. On Windows, use an
Authenticode certificate whose publisher is pinned by the installed app.
Before publishing any release, including a beta, follow the
[Desktop signing and update checks](../Docs/git-workflow.md#desktop-ondertekenen-voor-publicatie).
See [local Desktop test builds](#local-desktop-test-builds) for development.
The published Windows beta 0.3.387
predates this policy. Install the first signed Windows Setup manually to
establish the publisher trust used by subsequent in-app updates.

On macOS, provide a working notarytool Keychain profile and select the Developer
ID certificate to prepare the distribution package:

```sh
CSC_NAME="<Developer ID Application certificate fingerprint>" \
  APPLE_KEYCHAIN_PROFILE=ButtonPlus-Notary npm run dist:mac -- --arm64
```

The build produces local files. Verify the app's signature, the stapled
notarization ticket and the manifest's checksum before publishing the assets.
Users coming from an older app that lacks the updater or the required signing
identity first install a compatible release using its DMG or Windows Setup.

## Development

Use a supported Node.js installation and run inside `standalone-studio/`:

```sh
npm ci
npm test
npm start
```

### Desktop packaging checks

Use Node.js 22.12 or newer on the build host and install with `npm ci`. The
Desktop packager uses `@electron/asar` 4 with the patched glob 14 line. The
`temp` 0.9.4 dependency of the Windows build tools uses a build-only adapter
in `vendor/temp-cleanup` for its two cleanup calls. Node removes the tracked
paths literally, including names containing braces. Remove the scoped override
and adapter when the installer tools drop that dependency.

The shared afterPack hook preserves Mac network identity and checks the
unpacked files and ASAR member names before installer creation. It rejects
local environment files, private key filenames and credential stores.
It also requires the app archive and its manifest. This path check complements
the repository's secret scanner. Run `node --test tests/package-security.test.cjs`,
`npm audit` and both platform builds after changing the build dependencies.

### Local Desktop test builds

Use release certificates only for releases, including published betas and other prereleases. These rules apply to local development, intermediate builds and manual tests on a feature or bugfix branch.

| Platform | Local test build | Release |
| --- | --- | --- |
| macOS | Ad-hoc signature only. Skip Apple Development, Developer ID and notarization. | Developer ID Application and Apple notarization |
| Windows | Leave the app, Setup EXE and portable EXE unsigned. | Authenticode with a timestamp for all three |

For a local Apple Silicon app, run this command from `standalone-studio/`. The explicit identity prevents automatic certificate selection. The Mac build uses the Xcode command-line tools to compile the CoreWLAN Wi-Fi reader.

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false npm run pack:mac -- --arm64 \
  --config.mac.identity=- --config.mac.notarize=false \
  --config.extraMetadata.manualDesktopUpdates=true
```

Follow the [local Mac installation and verification steps](../Docs/MAINTAINING.md#local-mac-verification-after-each-desktop-change). Check that `codesign -dv "/Applications/Button+ Studio Desktop.app"` reports `Signature=adhoc`.

For local DMG and ZIP files use `npm run dist:mac:unsigned`. For a local Windows x64 Setup EXE use `npm run dist:win:unsigned`. To build Setup and Portable together, run `npx electron-builder --win nsis portable --x64 --config.win.signExecutable=false --config.extraMetadata.manualDesktopUpdates=true --publish never`. Each target has its own download name. Keep release credentials out of these builds. Reserve the Parallels VM for final Windows release checks.

Build fresh release packages using the [release signing and update checks](../Docs/git-workflow.md#desktop-ondertekenen-voor-publicatie) before publication. Panel firmware still requires its own signature in every build.

### Build prerequisites and startup

Studio Desktop starts scanning for Wi-Fi networks in the background at launch.
Keep this startup scan so the network list is ready when the USB setup reaches
Wi-Fi selection. Waiting until the Wi-Fi screen opens can delay the list by
20–30 seconds.
The USB wizard reuses the startup scan and offers **Open location settings** if access is missing. Electron opens a fixed privacy pane for the host OS. The wizard retries on focus. On macOS, while it waits for permission, it also checks Core Location every two seconds without starting a radio scan until authorized. Windows runs the WLAN helper on return to avoid repeatedly starting a process. The USB Wi-Fi step keeps a clickable list of unique SSIDs, including the current connection and names seen only on other bands. Only a connected network also detected on 2.4 GHz can prefill the field. The panel requires 2.4 GHz. Clicking or typing a name takes precedence over automatic suggestions.

Startup results expire after two minutes. While Wi-Fi setup is visible, the wizard requests a fresh scan eight seconds after each result for up to two minutes. New names are appended without removing previous buttons. Closing the wizard, disabling Wi-Fi setup or starting the upload stops the search. Manual rescan restarts the two-minute window. Names stay in memory and are rendered as text.
The firmware bundling hook requires a signed BPF in `native-v2/output/`;
see the publication guide for clean checkout preparation. Build artifacts are
written to `dist/` and distributed as GitHub Release assets, not committed to Git.

## Release history

## 0.3.47 — KNMI quota feedback

Recognizes KNMI anonymous WMS quota exhaustion reported as HTTP 403 as well as 429.
Shows a specific message, stops immediate retries and leaves other weather sources selectable.
This cannot restore an exhausted KNMI quota; no firmware update is required.


## 0.3.45 — Buienradar GPS location requests

Buienradar requests use its two-decimal grid. Saved location coordinates and bindings keep their original precision.

## 0.3.44 — rain forecast templates

Choose Buienradar GPS or KNMI WMS in Weather templates. The three layouts use
rain onset, 15-minute intensity or rainfall totals from the selected location.
The providers work in standalone and Homey-connected mode.

## 0.3.43 — weather retries

Weather search and place selection retry after 1 second and then 5 seconds.
After three failed attempts, the picker keeps the results and enables its controls.
A fixed deadline handles requests that never return. Homey-connected mode uses
the same UI behavior; Homey 0.1.212 also fixes failed-cache backoff for explicit retries.


## 0.3.42 — sidebar logo spacing

The large sidebar card centers the original 68 px logo and Button+ Studio label. The
desktop card keeps its larger dimensions in both connection modes.

## 0.3.41 — sidebar identity

The logo occupies 75% of the desktop sidebar width. The installed Desktop version
appears at the bottom as `V0.3.41`, in both standalone and Homey-connected mode.
This changes only the Desktop shell; Homey and panel firmware are unchanged.
Firmware documentation was reviewed; no protocol or firmware instructions changed.


## 0.3.26 — macOS local network identity

The Mac app includes `NSLocalNetworkUsageDescription` and declares `_button._tcp` and `_mqtt._tcp` Bonjour services. The usage text covers panels, Homey and local MQTT servers. The Mac packaging hook now replaces Electron’s shared executable UUID with an app-specific UUID before signing. It changes no executable instructions or network permissions. The build still uses an ad-hoc signature; Apple recommends an Apple-issued signing identity for reliable privacy identity tracking across installations and updates.

On macOS 15 or later, allow Button+ Studio in **System Settings → Privacy & Security → Local Network** and retry the connection. This controls local-network destinations, not arbitrary public Internet MQTT brokers. Test the installed app from Finder or the Dock: Terminal-launched tools may be automatically allowed. A successful connection on an existing account does not validate the first-use prompt. Use a clean Mac user account or a VM snapshot for that test. This release does not reset privacy decisions or alter system-wide network allowances.

Reference: https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy

## Downloads — 0.3.25

All packages contain the same English editor and orange Library-to-panel introduction.

- Mac (Apple Silicon), direct use: `dist/Button+ Studio Desktop-0.3.25-Mac-arm64.zip`. Extract and open the app.
- Mac installer: `dist/Button+ Studio Desktop-0.3.25-arm64.dmg`. Drag the app to Applications.
- Windows x64, direct use: `dist/Button+ Studio Desktop 0.3.25 Portable.exe`.
- Windows x64 installer: `dist/Button+ Studio Desktop Setup 0.3.25.exe`.

The Mac app is installed in Applications and linked from the Dock. Windows packages include the native Windows USB engine. Their package contents are verified on Mac; these Windows executables have not been launched on a Windows machine for this packaging run. No source-code or firmware changes were needed to package the existing 0.3.25 release.

## 0.3.25 — Panel design introduction

A compact orange card with green accents at the top of Panels explains how Library main screens and button modules combine into pages. Open Library uses the existing Library navigation. The card is available in both standalone and Homey-connected Desktop mode; the Homey app itself is unchanged.

## Mac downloads — 0.3.20

Button+ Studio Desktop 0.3.20 requires Apple Silicon (M1 or later) and macOS 13 or later. Open `dist/Button+ Studio Desktop-0.3.23-arm64.dmg` and drag the app to Applications, or extract `dist/Button+ Studio Desktop-0.3.20-arm64-mac.zip` and move the app there yourself.

The Mac build uses a valid ad-hoc code signature and has no Apple notarization ticket. After trying to open Button+ Studio, macOS may offer **Open Anyway** under **System Settings → Privacy & Security**. Use it only for a release obtained from a trusted source. This authorizes that app through the normal macOS prompt. [Apple's instructions for opening a trusted app](https://support.apple.com/en-us/102445).

The package includes signed panel firmware **0.3.125**. In **Configuration → Firmware**, Desktop displays the bundled version and offers it by default for network updates, USB installation and USB update or recovery. Choose **Choose my own signed firmware…** to select another `.bpf`. Network updates require a newer firmware version than the panel is running. USB recovery can reuse the bundled version.

Run the Desktop packaging commands from `standalone-studio/`. Before packaging, the build selects and validates the highest versioned signed Button+ Studio release in `native-v2/output/`. The build reports an error if the newest package is missing, invalid or ambiguous. The app reads the displayed version from the signed firmware included in the package.

## Mac downloads — 0.3.16

For Apple Silicon Macs (M1 or newer), use either package:

- **Open directly:** extract `dist/Button+ Studio Desktop-0.3.16-Mac-arm64.zip`, then double-click `Button+ Studio Desktop.app`. No installer or developer tools are needed.
- **Install:** open `dist/Button+ Studio Desktop-0.3.16-arm64.dmg`, then drag the app to Applications and open it there.

Both contain the same English 0.3.16 app and bundled USB engine. Existing Button+ Studio data is kept in the same user-data folder. This is packaging only; no code or firmware change. Current Windows USB support requires a Windows-native engine and is not included in these Mac downloads.

## 0.3.16 — reinstall Button+ Studio after vendor restoration

A restored vendor layout may still contain the previous Button+ Studio image and saved designs in the update slot at 0x810000. The USB installer now recognizes a valid earlier Button+ Studio image instead of requiring that entire slot to be erased. It preserves the full 2 MiB and verifies its SHA-256 after installation, including any trailing design bytes. Unknown or corrupt contents remain blocked. Fresh backup, signed package, MAC and vendor-data protection remain required. Simulated install → restore → reinstall and preservation-failure tests cover the change. Physical reinstallation to Button+ Studio 0.3.121 after vendor 3.1.8-V2 passed all write and preservation checks, including the entire prior 0.3.116 slot. The default installation now uses the bundled signed 0.3.121 package; choosing a different signed BPF remains supported. Evidence: `validation/reinstall-studio-0.3.16.json`. This is Desktop USB-specific; shared documentation is synchronized in Homey and Desktop.

## Factory recovery via USB

Open Configuration → Firmware → Restore firmware. Return to vendor firmware downloads the latest stable Button+ V2 package directly from the vendor. After a verified local backup and confirmation, Studio erases the entire 16 MiB flash, restores the official bootloader, partition table, initial OTA data and firmware, and verifies the entire flash before reboot. Reinstall Button+ Studio via USB opens the existing Add panel USB installer.

Restore USB panel backup accepts the full `flash-full.bin` snapshot and its metadata for the same panel. Studio verifies the MAC and backup checksums, backs up the current flash, and asks for confirmation. It restores and verifies the entire 16 MiB, including the original firmware, partition layout, design, Wi-Fi settings and pairing. This uses the Desktop USB connection.

## 0.3.15 — previous official vendor installer

In that release, Settings → Firmware → Latest official vendor checked the official Button+ catalogue and downloads the latest stable **3.1.x-V2** release. It excludes beta/V1 and other version series. After a full USB backup and separate confirmation, the unchanged vendor image replaces Button+ Studio in app1. Official bootloader and partition-table bytes are used; app0 and vendor data are preserved and verified. The archive and image SHA-256 are recorded in the session manifest. Download needs internet; all panel reads, writes and verification use USB ROM/stub. The original-backup restore remains available separately. This is Desktop-specific because Homey has no direct USB transport. Shared NL/EN/FR source guides and English developer reference are synchronized. Automatic official download, GUI USB installation and preservation checks were physically verified with 3.1.8-V2; the panel reported that version after reboot. Evidence: `validation/official-vendor-install-0.3.15.json`.

## 0.3.14 — English interface

Button+ Studio Desktop uses English throughout, including Homey connection mode, USB progress, native dialogs and the built-in guide. Labels and help text are shorter. Existing design names, panel text and clock-language settings are preserved. Button+ Studio voor Homey remains multilingual. Firmware, pairing and USB protocols are unchanged.

## 0.3.13 — esptool-schrijfaanroep

De USB-engine geeft gevalideerde firmwarebytes rechtstreeks aan de officiële esptool-API door. Een naamloos BytesIO-object veroorzaakte eerder een fout vóór de eerste schrijfopdracht. De regressietest gebruikt nu de werkelijke esptool-invoerverwerking, naast controles op schrijfregio’s en opstartselectie als laatste. Leveranciersherstel is vervolgens fysiek via het appvenster uitgevoerd: volledige back-up, drie herstelbestanden geschreven, MD5-terugleescontrole en SHA-256-controle van beschermde regio’s geslaagd, gevolgd door reset. Zie `validation/usb-vendor-restore-0.3.13.json`.

## 0.3.12 — USB na annuleren opnieuw verbinden

Button+ Studio wacht bij afsluiten op het volledig beëindigen van de esptool-worker voordat de USB-poort opnieuw wordt gebruikt. De native reset- en afsluitfase krijgt maximaal tien seconden. Een volledige fysieke annuleer-/herhaalproef wordt onder validation vastgelegd.

## 0.3.11 — rechtstreekse native USB

Lezen en schrijven verlopen via de officiële Espressif esptool 5.7.0-engine als lokaal hulpproces. De app bevat de Python-runtime, pyserial en ESP32-S3 RAM-stub; een aparte installatie is niet nodig. De renderer ontvangt alleen voortgang en bedient de sessie via IPC. WebSerial, de paneelwebserver en werkende paneelfirmware zijn niet nodig. De huidige native engine is gebouwd voor macOS arm64; een nieuwe Windows-release vereist een overeenkomstig Windows-workerbestand.

De volledige 16 MiB flash, MAC-adres, chip- en beveiligingsinformatie worden via USB/ROM gelezen, ook als de geïnstalleerde firmware niet werkt. Wifi, een paneelwebserver, MQTT en Homey zijn geen vereisten. De bestaande controles vóór schrijven en de controle van geschreven en beschermde regio’s blijven verplicht. Er wordt pas geschreven na de afzonderlijke bevestiging.

Een geslaagde huidige back-up blijft bewaarbaar en exporteerbaar als de oorspronkelijke leverancierskopie ontbreekt. De sessie is dan alleen een back-up; terugschrijven blijft geblokkeerd. Een snapshot van de huidige of corrupte Button+ Studio-firmware is geen vervanging voor de oorspronkelijke leveranciersherstelkopie.

Deze integratie is Desktop-specifiek. De gedeelde handleidingen NL/EN/FR en de Engelstalige referentie zijn bijgewerkt. De firmware en netwerkprotocollen veranderen niet.

## 0.3.6 — USB-herstelkopie uitlezen

De USB-pakketparser is hersteld. Bij gesplitste USB-data en opeenvolgende SLIP-scheidingstekens konden ontvangen bytes opnieuw worden verwerkt. Dat kon een onvolledig of beschadigd pakket veroorzaken. De uitlezer laat maximaal vier pakketten (16 KiB) uitstaan en bevestigt elk ontvangen blok. Overbodige wachttijden en duizenden identieke schermupdates zijn verwijderd. De volledige checksumcontrole wordt niet meer ten onrechte na tien seconden afgebroken; annuleren blijft mogelijk. Onvolledige pakketten blijven geblokkeerd; de foutmelding toont nu de flashpositie en het ontvangen aantal bytes. De controles per leesblok en over de volledige 16 MiB blijven verplicht.

Na een leesfout herstart Button+ Studio het paneel bewust om de downloadmodus af te sluiten. Deze herstart gebeurt na de fout en betekent niet dat de normale paneelfirmware door geheugengebrek is vastgelopen. Er worden tijdens het maken van de herstelkopie geen flashschrijfopdrachten verstuurd.

Dit is een Desktop-specifieke USB-correctie. Homey heeft geen USB-uitlezer; de gebruikershandleidingen NL/EN/FR en de ontwikkelaarsreferentie zijn in de gedeelde bron bijgewerkt en gesynchroniseerd. Firmware en netwerkprotocol zijn niet gewijzigd. Zie `validation/usb-read-0.3.6.json` voor de fysieke leescontrole.

## Tekst en iconen laten mee oplichten

Bij een knopmodule, onder **Kort oplichten bij indrukken**, kun je nu ook
**Tekst en iconen op het knopscherm laten mee oplichten** aanvinken. Dit gebruikt
per knop de gekozen highlightkleur gedurende dezelfde 0,6 seconde. Het bovenlabel,
inline tekst-iconen en vectoriconen kleuren mee; daarna verschijnt de actuele
normale weergave weer. Rasterafbeeldingen behouden hun eigen kleuren.

Deze optie staat standaard uit en vereist paneelfirmware **0.3.119**. Plaats het
ontwerp opnieuw na het bijwerken. De werking is identiek in Homey en Desktop en
is met native timing- en kleurtests gecontroleerd; een fysieke proef is nog niet
uitgevoerd. De nieuwe firmware wordt als ondertekend .bpf-pakket meegeleverd.

## Slaapbediening via MQTT (paneelfirmware 0.3.118)

De gedeelde paneelclient ondersteunt eenmalig slapen, herhaald slapen na vijf minuten inactiviteit, wakker maken en wakker houden. De slaapstatus rapporteert onafhankelijk of het paneel nu slaapt en of automatisch slapen aanstaat. De runtimekeuze vervangt het ontwerpschema tot een andere opdracht of paneelherstart; ze wijzigt het opgeslagen ontwerp niet. Homey voegt hiervoor Flow-kaarten en twee uitleesbare apparaatstatussen toe; Desktop heeft dezelfde MQTT-encoder, decoder, statusfeedback en eigen adapter. Beide editors tonen de twee statuswaarden bij de paneelslaapinstellingen zodra het paneel ze bevestigd heeft. De handleiding NL/EN/FR en de Engelstalige protocolreferentie beschrijven de commando’s en versiegrens. Tests dekken de firmwaretoestanden en beide clients; fysieke slaapbediening is nog niet getest.

## 0.3.3 — USB-herstel en veilig koppelen

De volledige leveranciersherstelkopie wordt via USB uitgelezen. De chip draait
tijdens die uitlezing in downloadmodus; het paneelscherm staat dan stil.
De uitlezer verwerkt nu ook het afsluitende MD5-pakket van iedere leesopdracht,
controleert ieder blok en blijft tussendoor reageren op de bediening.

Met **Uitlezen afbreken**, **Sluiten**, het kruisje of Escape kun je een lopende
uitlezing afbreken. Vastgelopen leesopdrachten en opruimen hebben een tijdslimiet.
Button+ Studio probeert het paneel na afbreken of een leesfout opnieuw te starten.
Druk zo nodig op RESET en controleer de kabel voordat je opnieuw verbindt.
Tijdens schrijven en terugleescontrole kun je niet afbreken of sluiten.
De foutpaden zijn met simulaties getest; een fysieke USB-herproef staat nog open.

Deze gezamenlijke release bevat ook de controle van de bestaande beheeromgeving
vóór broker-overname en het lokaal verwijderen van gekoppelde panelen.

## 0.3.3 - beheeromgeving controleren en lokaal verwijderen

Desktop controleert eerst de bekende Homey-configuratie of de bereikbare herstelkopie op het paneel. Een Homey-paneel wordt geopend via **Verbinden met Homey** en kan niet via de zelfstandige koppelroute worden overgenomen. Zonder bereikbare beheerinformatie staat er **onbekend**. Zelfstandig overnemen vereist een afzonderlijk aangevinkte bevestiging; CONFIG-koppelmodus betekent niet dat een paneel vrij is. De backend controleert dit opnieuw voor het wijzigen van de broker.

**Paneel verwijderen** is ook voor gekoppelde lokale panelen beschikbaar. De ontbrekende Desktop-route is hersteld. Verwijderen bewaart de bibliotheek, trekt lokale paneelaanmeldgegevens in en stopt abonnementen. Het verandert geen instellingen op het fysieke paneel en herstelt geen eerdere Homey-verbinding. Herstel daarvan verloopt via de CONFIG-koppelmodus en Homey.

De Desktop-adapter en lokale verwijdering zijn omgevingsspecifiek. Homey houdt zijn bestaande apparaatbeheer en verwijderbeveiliging. De gedeelde handleidingen (NL/EN/FR) en Engelstalige firmware-referentie zijn bijgewerkt en gesynchroniseerd naar beide clients. Firmware en firmwareprotocol zijn niet gewijzigd. De bescherming en lokale verwijdering zijn automatisch getest; fysiek omkoppelen blijft afzonderlijk te controleren.

## 0.3.2 — verbinding en concepten behouden

Buiten het lokale Homey-netwerk opent Button+ Studio Desktop vanaf 0.3.64 de laatst opgeslagen Homey-inrichting als offline kopie zodra de korte verbindingspoging afloopt. Ontwerpen blijven lokaal toegankelijk. Live apparaatwaarden en plaatsing op panelen worden weer beschikbaar zodra Desktop Homey kan bereiken.

De verbindingsmelding herstelt automatisch wanneer Homey terugkomt. Een geweigerd of offline concept blijft apart bewaard, ook nadat je de nieuwste configuratie laadt en opslaat. Wisselen naar de zelfstandige omgeving kan ook tijdens een Homey-storing.

# Button+ Studio Desktop — 0.3.0

## Firmware beheren zonder losse tools

Open **Configuratie → Firmware**. Deze versie voegt het volgende toe:

1. **Bijwerken via netwerk** voor een gekoppeld Button+ Studio-paneel. Kies een ondertekend `.bpf`-pakket. De app verifieert pakket, image en vertrouwde handtekening, leest het fysieke MAC-adres en de huidige firmware uit, verstuurt de update en controleert de bevestigde proefstart. Alleen nieuwere netwerkversies worden geaccepteerd. Vanaf paneelfirmware 0.3.74 loopt upload via HTTP; oudere ondersteunde firmware vanaf 0.3.69 gebruikt MQTT.
2. **Button+ Studio installeren via USB** op een ondersteund leverancierspaneel. De meegeleverde versie blijft 0.3.89; je kunt ook een nieuwer ondertekend `.bpf`-pakket kiezen. Eerst wordt een verse volledige 16 MiB back-up gemaakt en met de checksum op de chip vergeleken.
3. **Button+ Studio via USB bijwerken / herstellen** op een reeds gemigreerd paneel. Kies het gewenste ondertekende `.bpf`-pakket. Bij een geldige Button+ Studio-opstartomgeving worden alleen app1 en de opstartselectie geschreven. Reparatie van bootloader/partitietabel vereist daarnaast een oorspronkelijke leveranciersherstelkopie met hetzelfde MAC-adres. USB kan bewust een oudere versie installeren; controleer dan ook de configuratiecompatibiliteit.
4. **Terug naar leveranciersfirmware** via USB. De originele bootloader, partitietabel en app0-opstartselectie worden uit de oorspronkelijke herstelkopie teruggezet. De leveranciersapplicatie zelf blijft op het paneel staan en wordt nooit overschreven. Ook een beschadigde Button+ Studio-opstartomgeving kan worden hersteld zolang USB-toegang werkt en de oorspronkelijke kopie en app0 intact zijn.

Alle USB-functies gebruiken de meegeleverde Espressif JavaScript-tool via Electron Web Serial. Gebruikers hoeven geen esptool, Python, Node.js of firmware-bouwomgeving te installeren.

Voor iedere USB-schrijfopdracht worden een verse back-up, identiteit, flashindeling en beveiligingsstatus gecontroleerd. De opstartselectie wordt als laatste geschreven. Daarna worden alle geschreven bestanden en de beschermde leveranciersapplicatie, NVS en leveranciersdata teruggelezen. Opnieuw schrijven met dezelfde sessie of op een ander paneel is geblokkeerd. Netwerk- en USB-firmwarebewerkingen kunnen niet tegelijk starten en de app kan tijdens een actieve firmwarebewerking niet normaal worden afgesloten.

De oorspronkelijke leveranciersherstelkopie blijft apart van latere Button+ Studio-snapshots. Gebruik **Herstelkopie kiezen…** om een oorspronkelijke kopie van een andere computer te importeren. De app controleert MAC-adres, bestandshash, oorspronkelijke indeling en de nog aanwezige app0. Een Button+ Studio-snapshot vervangt geen ontbrekende oorspronkelijke bootloaderkopie. **Herstelkopie elders bewaren…** kopieert de oorspronkelijke herstelmap, of de huidige snapshot als geen oorspronkelijke kopie beschikbaar is. Bewaar deze bestanden privé bij het betreffende paneel.

USB meldt pas succes na schrijf- en terugleescontrole. Controleer de opstartversie ook op het paneel. Voor gekoppelde panelen leest Desktop na opnieuw verbinden met MQTT de werkelijke firmwareversie uit; een afwijking van de verwachte USB-versie wordt gemeld.

**Validatiestatus:** netwerkoverdracht, bevestiging en terugval zijn met gesimuleerde panelen getest; USB-installatie, update, herstel, behoud van leveranciersgegevens, import van oorspronkelijke kopieën, MAC- en checksumfouten zijn eveneens gesimuleerd getest. Er is in deze wijziging geen fysiek paneel bijgewerkt, teruggezet of omgekoppeld. De nieuwe Desktop-netwerk- en USB-schrijf-/herstelroutes moeten nog op fysieke hardware worden beproefd. Windows-pakketten zijn gebouwd, maar niet op Windows uitgevoerd.

**Gedeelde code en documentatie:** de netwerkupdater gebruikt dezelfde `FirmwareUpdate.js` als de Homey-app; de firmwareprotocollen zijn niet veranderd. De nieuwe lokale adapter en USB-integratie zijn Desktop-specifiek. De gebruikershandleiding (NL/EN/FR) en Engelstalige ontwikkelaarsreferentie zijn bijgewerkt in hun gedeelde bron en naar beide clients gesynchroniseerd. Er is geen Homey-app geïnstalleerd of opnieuw gepubliceerd.

De eerdere release-informatie hieronder blijft als achtergrond beschikbaar; de beschrijving hierboven vervangt oudere vermeldingen dat netwerkupdates of grafisch USB-herstel nog ontbreken.

# Button+ Studio Desktop — 0.2.2

## Documentatiecontrole bij softwarewijzigingen

Houd de gedeelde functionaliteit van Button+ Studio Desktop en de Homey-app gelijk. Neem bij iedere softwarewijziging gedeelde toevoegingen, foutoplossingen en firmwareondersteuning binnen dezelfde wijziging in beide omgevingen mee. Dit geldt in beide richtingen. Behoud Electron, desktop-IPC, lokale opslag en USB-integratie in Desktop en Homey SDK, apparaten en Flows in Homey. De kopie onder `vendor/studio/` wordt niet automatisch vanuit Homey bijgewerkt; vergelijk de betrokken onderdelen gericht en behoud de Desktop-aanpassingen. Controleer beide omgevingen en vermeld bij afronding wat is overgenomen of waarom een onderdeel omgevingsspecifiek is. Zie [AGENTS.md](../AGENTS.md).

Controleer bij **iedere softwarewijziging** of de documentatie over firmwarefuncties nog klopt. Dit geldt ook voor wijzigingen aan de Desktop-interface, installatie, koppeling en communicatie met het paneel. Werk noodzakelijke aanpassingen tegelijk bij, controleer de relevante talen en synchroniseer de gedeelde handleidingen voordat het werk als afgerond wordt gemeld. Vermeld bij afronding dat de documentatie is bijgewerkt of dat de controle geen aanpassingen vereiste. Zie [AGENTS.md](../AGENTS.md) en [Docs/README.md](../Docs/README.md) voor de projectafspraken, bronnen en werkwijze.

## Panelen vinden en koppelen

**Paneel toevoegen** zoekt op het gekozen lokale netwerk. Druk voor Button+ Studio-firmware twee keer kort op CONFIG. Button+ Studio vindt het tijdelijke koppelvenster en vraagt de installatiecode van vijf tekens. Button+ Studio herkent leveranciersfirmware via mDNS en `/config` voor de USB-installatie. Een bekende Homey-koppeling open je via **Verbinden met Homey**.

# Button+ Studio Desktop — 0.2.2

## Handleiding in Button+ Studio

Open **Configuratie → Documentatie** voor de ingebouwde, offline handleiding in Nederlands, Engels en Frans. De handleiding volgt de Button+ Studio-taal en heeft ook een eigen taalkeuze. Hij behandelt eerste installatie via USB, CONFIG/RESET, wifi, MQTT-koppelen, een eerste ontwerp plaatsen en probleemoplossing. Vier schematische schermvoorbeelden tonen de letterlijke Engelse firmwareteksten met fictieve netwerkgegevens.

Onder Documentatie staat ook **Developer reference (English)**: de volledige firmware-interface voor eigen integraties, met WSS-paden, binaire formaten, koppelprotocol, schermontwerpen, images/iconen, bronbrokers en signed OTA. De referentie richt zich op de huidige 0.3.115-broncode en benoemt oudere versiegrenzen. De zelfstandige HTML-versie staat in `../Docs/Firmware-Developer-Reference.html`; het voorbeeld en offline tests staan onder `../Docs/examples/`. De synchronisatie bouwt hieruit `developer-documentation.js`.

Dezelfde handleidingen staan in de Homey-editor. De bron staat in `../homey-app/settings/documentation.js` en `documentation.css`. Werk die bestanden bij en voer vanuit de projecthoofdmap `node scripts/sync-documentation.cjs` uit om de Desktop-kopie bij te werken. Navigatie en installatieverschillen worden per omgeving getoond.

De Desktop-USB-route is nog niet op een fysiek paneel beproefd. De handleiding vermeldt die status. De handmatige USB-downloadhandeling hangt af van de uitvoering van het paneel; hiervoor verwijst de handleiding naar de leverancier.

Onderstaande beschrijving betreft de oorspronkelijke 0.1.0-proefversie en beschrijft niet alle inmiddels toegevoegde paneel- en USB-functies.

# Button+ Studio Desktop — 0.2.0

Zelfstandige Electron-app voor macOS en Windows, in een aparte map en gebaseerd op een eigen kopie van de Button+ Studio-editor. De verpakte app heeft geen Homey, Node.js, Python of losse MQTT-installatie nodig.

## Openen

- **macOS Apple Silicon:** `dist/mac-arm64/Button+ Studio Desktop.app`, of het 0.2.0 `.dmg`-bestand in `dist`.
- **Windows x64:** `dist/Button+ Studio Desktop Setup 0.2.0.exe`.

De Mac-interface is lokaal geopend en gecontroleerd. Windows is gebouwd, maar niet op Windows uitgevoerd. De pakketten hebben nog geen distributiecertificaat of Apple-notarisatie.

## Een bestaand Button+ Studio-paneel koppelen

1. Zorg dat computer en paneel elkaar kunnen bereiken. Met paneelfirmware 0.3.231 of nieuwer en een Desktop-versie met ondersteuning voor gerouteerde privénetwerken mag dat via verschillende VLAN’s. Selecteer in Desktop het bereikbare netwerkadres van de computer en vul zo nodig het paneeladres handmatig in.
2. Druk op het paneel twee keer kort op **CONFIG**, totdat **BROKER KOPPELEN** verschijnt.
3. Kies in Desktop **Panelen → Paneel toevoegen**. Button+ Studio begint direct te zoeken. Zijn er meerdere lokale netwerken beschikbaar, dan kun je bij **Bestaand paneel koppelen** het netwerk kiezen.
4. Kies het gevonden paneel, of voer het IP-adres handmatig in en klik **IP-adres controleren**.
5. Controleer het paneel, geef het een naam en bevestig de koppeling aan deze computer.
6. Button+ Studio geeft de lokale MQTT-verbinding door en controleert daarna identiteit en hardware via echte MQTT-verzoeken. Het paneel verschijnt in je overzicht.
7. Stel schermen en knopmodules samen en kies **Op paneel plaatsen**. Button+ Studio leest de bevestigde ontwerpversie terug voordat het plaatsen als geslaagd wordt gemeld.

De koppeling vervangt de brokerinstelling op het paneel. Een bestaande verbinding met Homey of een andere computer stopt daardoor. Het actieve ontwerp blijft bij koppelen staan. Een nieuw gekoppeld paneel krijgt lege ontwerpslots als concept; er worden niet automatisch voorbeeldacties op hardware geplaatst.

De tijdelijke koppelserver opent tijdens Button+ Studio-koppelmodus. Leveranciersfirmware wordt herkend via `/config` en mDNS voor de USB-installatie.

## Een nieuw paneel of leveranciersfirmware

Kies **Paneel toevoegen → Button+ Studio via USB installeren**. Dit kan ook zonder dat het paneel al op wifi zit.

1. Sluit je Button+-paneel aan met een USB-datakabel. Zet het paneel zo nodig in USB-downloadmodus.
2. Kies **USB verbinden en herstelkopie maken** en kies de juiste USB-poort in het native venster.
3. Button+ Studio controleert ESP32-S3, 16 MiB flash, beveiliging en MAC-adres. Daarna wordt de volledige flash uitgelezen en vergeleken met de MD5-checksum die de chip zelf teruggeeft.
4. De volledige back-up, SHA-256, MAC-adres en herstelbestanden worden op deze computer bewaard. De originele partitie-indeling en vrije ruimte voor het extra Button+ Studio-slot worden gecontroleerd. Afwijkingen blokkeren installatie.
5. **Button+ Studio installeren** vraagt een afzonderlijke bevestiging met MAC-adres, back-uplocatie en de wijzigingen die worden uitgevoerd.
6. Na schrijven worden alle vier geschreven bestanden teruggecontroleerd. De originele leveranciersapplicatie, NVS en leveranciersdata worden uitgelezen en met de back-up vergeleken.
7. Controleer op het paneel dat Button+ Studio 0.3.89 opstart. Stel wifi in, open CONFIG-koppelmodus en koppel via het netwerk.

**De nieuwe desktop-USB-route is nog niet op fysieke hardware beproefd.** De interface, poortkeuze, bundeling, controles en afwijzingsroutes zijn gecontroleerd; de write/verify-route moet nog met een geschikt fysiek testpaneel worden doorlopen. De meegeleverde binaries en indelingscontrole komen uit het bestaande USB-pakket `ButtonPlus-V2-USB-0.3.89`. Er is tijdens de ontwikkeling van deze versie geen fysiek paneel omgekoppeld of geflasht.

De eenmalige migratie vervangt de bootloader en partitietabel en schrijft Button+ Studio in app1. De originele leveranciersapplicatie op `0x10000` blijft staan. Het pakket voegt app2 toe voor toekomstige Button+ Studio-updates. Er wordt nooit `eraseAll` gebruikt. Alleen de vier vaste, op grootte en SHA-256 gecontroleerde schrijfregio’s worden aangeboden aan de flashtool.

Een onverwachte stroomonderbreking kan USB-herstel noodzakelijk maken. De herstelbestanden worden daarom vóór installatie aangemaakt. Terugschakelen naar de leveranciersfirmware gebruikt de oorspronkelijke bootloader, oorspronkelijke partitietabel en app0-opstartselectie uit de back-up van precies dat paneel. Er is in deze desktopversie nog geen grafische herstelwizard; de bestanden kunnen met Espressif esptool worden teruggeschreven volgens de bestaande USB-herstelprocedure. Gebruik nooit een back-up van een ander MAC-adres.

## Ontwerpen en dagelijkse bediening

De editor heeft een gedeelde bibliotheek, kleurenpalet en pagina-indeling. MQTT-bronnen, systeemwaarden en expliciete MQTT-knopacties werken zonder Homey. De eerste pagina’s en voorbeeldknoppen demonstreren temperatuur en een gesimuleerde lamp via een echte lokale broker.

Voor fysieke panelen gebruikt Button+ Studio de bestaande native ontwerpcompiler en paneelclient. Plaatsing, teruglezen en ondertekende firmware-updates verlopen via WSS. Live MQTT-bronnen worden door de Desktop-service naar het paneel doorgestuurd. De service verwerkt enkel-, dubbel-, triple- en langdruk-MQTT-acties uit het laatst bevestigde ontwerp. Paginanavigatie is in de paneelindeling opgenomen. Homey-bronnen en Homey-knopacties worden bij fysieke plaatsing geweigerd.

De demonstratiebroker luistert alleen lokaal. Een fysiek paneel verbindt zelf met Button+ Studio Desktop via WSS op TCP-poort **49879**. Bij een gewijzigd computeradres koppel je het paneel opnieuw.

Computer en app moeten blijven draaien voor live waarden en MQTT-knopacties. Een achtergrondservice na afsluiten, NAS-installatie en automatische adreswijzigingen zijn nog niet ingebouwd.

## Opslag en reservekopieën

Concepten worden automatisch lokaal opgeslagen; afsluiten via het venster voert een laatste opslag uit.

macOS: `~/Library/Application Support/Button+ Studio Desktop/studio.json`.
Windows: de Electron `userData`-map van Button+ Studio Desktop onder het gebruikersprofiel.
USB-herstelkopieën: `usb-backups/<MAC>-<sessie>/` onder die gegevensmap.

`studio.json` bevat ontwerpen, fysieke koppelingen en MQTT-wachtwoorden. Schrijven gebeurt via een tijdelijk bestand en beperkte bestandsrechten waar het platform die ondersteunt. Beschadigde opslag wordt niet stilzwijgend overschreven. **Configuratie → Beheer** exporteert/importeeert Desktop-reservekopieën en bewaart de inrichting van vóór een import. Fysieke panelen moeten op een andere computer eerst opnieuw gekoppeld worden voordat hun ontwerpen worden geïmporteerd. USB-flashback-ups kunnen netwerk- en andere privéinstellingen bevatten.

## Nog niet beschikbaar

Draadloze firmware-updates vanuit de desktopapp, grafisch USB-herstel, eigen iconen uploaden, Homey-reservekopieën importeren, Homey-apparaten/Flows, een los draaiende achtergrondservice, NAS-installatie, automatisch bijwerken, distributiecertificaten, Mac Intel-build en Windows ARM-build.

## Ontwikkeling en controles

De onderstaande opdrachten horen bij deze historische versie. Gebruik voor nieuwe lokale tests de [actuele bouwinstructies](#local-desktop-test-builds).

Node.js 22.12+ en npm zijn alleen voor ontwikkeling nodig.

```sh
npm ci
npm run build:usb
npm start
npm test
npm run dist:mac
npm run dist:win
```

Op de huidige ontwikkel-Mac staat npm niet in PATH. Hier kan `node /opt/homebrew/lib/node_modules/npm/bin/npm-cli.js` worden gebruikt. De automatische Electron-extractor kon zijn native binding niet laden; het officiële, door `@electron/get` opgehaalde archief is met `ditto` uitgepakt. De Mac-build gebruikt daarom:

```sh
node node_modules/electron-builder/cli.js --mac dmg zip --config.electronDist=node_modules/electron/dist
```

De tests omvatten opslag, broker-authenticatie en topicrechten, native/vendor-herkenning zonder schrijfopdrachten, expliciete koppelgegevens, USB-indeling en beveiligingscontroles, herstelkopie en MAC-controle. Een gesimuleerd fysiek paneel doorloopt bovendien de echte MQTT-inventaris, ontwerpplaatsing, versiebevestiging, live waarden en knopacties. Het laatste resultaat staat in `validation/runtime-tests.txt`. Een simulatie bevestigt geen fysieke USB- of hardwarewerking.

## Aparte codebasis

- `src/main.cjs` en `src/preload.cjs`: Electron, begrensde IPC, USB-poortkeuze en bevestigingen.
- `src/runtime.cjs`: opslag, broker, voorbeelden en API.
- `src/panels.cjs`: netwerkdetectie, koppelen, plaatsen en dagelijkse MQTT-bediening.
- `src/usb.cjs`: herstelkopieën, veiligheidscontroles en begrensde installatieplannen.
- `src/usb-renderer.js`: Espressif Web Serial-verbinding, uitlezen en write/verify.
- `vendor/studio`: zelfstandige kopie van editor, compiler en paneelclient. Desktop-aanpassingen staan in `desktop-ui.js`, `desktop-bridge.js` en `desktop.css`.
- `vendor/usb-0.3.89`: het bestaande, gecontroleerde initiële firmwarepakket.
- `validation/source-snapshot.json`: vingerafdrukken van de oorspronkelijk gekopieerde Homey-bronbestanden.

De bestaande Homey-app en firmwareprojecten zijn hiervoor niet gewijzigd. Deze map heeft eigen afhankelijkheden en kan afzonderlijk worden gebouwd. Wijzigingen in Homey worden niet automatisch overgenomen.

## Een zelfstandig Desktop-paneel in Homey gebruiken

Verbind Desktop met de verbindingscode uit Button+ Studio op Homey. Voor een nieuw Homey-apparaat opent Desktop een instructie. Kies in Homey **Apparaten → Apparaat toevoegen → Button+ Studio** en voeg het paneel met **Button+ Studio Desktop** in de naam toe. Kies daarna in Desktop **Paneel toegevoegd, doorgaan**. Homey maakt een eigen startindeling voor een ongewijzigde Desktop-startindeling en bewaart aangepaste ontwerpen.

## 0.3.1 — dezelfde configuratie via Homey en Desktop

Kies in Button+ Studio voor Homey **Configuratie → Koppelingen → Homey → Verbindingscode maken**. Open in
Desktop **Configuratie → Koppelingen → Homey → Verbinden met Homey…** en plak die code binnen vijf minuten. Dit is
één keer per computer nodig; daarna opent Desktop automatisch dezelfde Homey.
De bestaande paneelbroker blijft staan. Ontwerpen, bronnen en directe
emulatoracties worden via Homey afgehandeld. Onder **Koppelingen → Home Assistant** gebruik je het adres en een langlevend toegangstoken van je Home Assistant-installatie. De iconen in de zijbalk tonen de status per verbinding en openen het bijbehorende blok.

Paneelfirmware **0.3.117** voegt een volledige bewerkbare herstelkopie en oplopende
configuratierevisies toe. Plaats na de firmware-update eenmaal vanuit de nieuwe
Button+ Studio om de eerste herstelkopie vast te leggen. Homey kan deze terughalen na
verlies van de appinstellingen. Homey-apparaten en Flow-definities zelf vallen
buiten die kopie. Ontbrekende verwijzingen moeten opnieuw worden gekoppeld.

Bij gelijktijdig bewerken wordt een verouderd concept geweigerd. Desktop bewaart
dat concept lokaal. Zonder
Homey kun je een opgeslagen concept bekijken en wijzigen; Homey-acties en
plaatsen wachten op een verbinding. Automatisch samenvoegen van conflicten is
niet beschikbaar. Een actieve paneeloverdracht blokkeert andere schrijvers en
verloopt na maximaal twee minuten zonder voortgang.

De netwerkbridge, het herstellen na een lege Homey-installatie en twee gelijktijdige
Desktop-clients zijn met lokale simulaties getest. Firmware 0.3.117 en dit herstel
zijn nog niet op fysieke hardware getest. De fysieke paneelfirmware is niet gewijzigd.
De gedeelde protocolcode en handleidingen staan in beide clients; de Homey-bridge
en Electron-verbinding hebben elk een eigen omgevingsspecifieke adapter.

## Lettertypen per tekstveld (0.3.19 / Homey 0.1.193)

Roboto SemiBold en Roboto Condensed SemiBold zijn beschikbaar voor vaste tekst, waarden (inclusief datum/tijd), knopteksten, vrije knopvelden en bovenlabels. Lettertype en grootte staan naast elkaar, ook in de smalle Homey-editor. Bovenlabels hebben hun eigen lettertype en grootte. Bestaande ontwerpen behouden Inter tot je een andere keuze opslaat. Voor Roboto is firmware 0.3.122 vereist; Desktop bundelt het ondertekende pakket. De browser en firmware gebruiken dezelfde statische subsets. Kleine letters behouden hinting op 8–22 px. Documentatie is bijgewerkt in NL/EN/FR en in de Engelse ontwikkelaarsreferentie. Fysieke beoordeling van de nieuwe fonts is nog niet uitgevoerd.

## Roboto-herstel (firmware 0.3.123)

Gebruik voor Roboto minimaal firmware 0.3.123. Firmware 0.3.122 kan bij het uitpakken van de lettertabellen in een herstartlus raken. De herstelversie bewaart de decodeertoestand in apart geheugen. Beide clients controleren de nieuwe minimumversie; Desktop bundelt het ondertekende 0.3.123-pakket. Het draadformaat en de bestaande ontwerpen blijven gelijk. De gedeelde NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt.

## Weericoon en lettergrootte (Homey 0.1.195 / Desktop 0.3.22)

Op het hoofdscherm vullen iconen en afbeeldingen uit ‘Weergave per waarde’ weer hun ingestelde vak. De lettergrootte beperkt deze iconen niet. Tekstregels behouden hun gekozen lettergrootte en lettertype. Gemengde regels gebruiken twee overlappende, afwisselend zichtbare firmware-objecten met dezelfde gegevensbron. Beide clients hebben dezelfde correctie; firmware 0.3.123 blijft bruikbaar en wordt in Desktop meegeleverd. De NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt.

## Nieuwe firmwarepublicatie 0.3.124 (Desktop 0.3.23)

Desktop bundelt de nieuw gebouwde en ondertekende paneelfirmware 0.3.124. De paneelversie en de Desktop-versie hebben elk hun eigen reeks. Firmware 0.3.124 behoudt de stabiele fontdecoder van 0.3.123; protocol en ontwerpformaat zijn gelijk. De gedeelde icoongroottecorrectie blijft gelijk aan Homey 0.1.195 en Desktop 0.3.22. Controle van de ingebouwde NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie leverde voor deze versiepublicatie geen functionele aanpassingen op.

## Windows-installer 0.3.24

`dist/Button+ Studio Desktop Setup 0.3.24.exe` is de volledige Windows x64-installer. Dezelfde editor, Roboto SemiBold en Roboto Condensed SemiBold, ontwerpcompiler, Homey-koppeling en netwerkfuncties als de Mac-versie worden meegeleverd, plus de eigen Windows USB-engine en het ondertekende firmwarepakket 0.3.124. Er is geen aparte Python- of esptool-installatie nodig. USB gebruikt dezelfde begrensde lees-/schrijfprocedure; de Windows-runtime is onderdeel van de installatie. Desktop 0.3.24 volgt op de laatst gepubliceerde Mac-versie 0.3.23. Homey blijft 0.1.195: deze wijziging betreft alleen de Desktop-processtart en Windows-distributie; de gedeelde editor en protocollen veranderen niet. Windows-installatie en fysieke Windows USB-werking zijn nog niet uitgevoerd. De NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt.

## Gekleurde custom SVG-iconen (Homey 0.1.197 / Desktop 0.3.27 / firmware 0.3.125)

Custom iconen behouden hun eigen kleuren en transparantie. Statische lineaire en radiale verlopen zijn toegestaan; animatie, scripts, externe bronnen en use-verwijzingen blijven geweigerd. Tekst en eenvoudige tspan-regels worden bij import met de meegeleverde Roboto SemiBold naar vaste vectorpaden omgezet. Het paneel is daardoor niet afhankelijk van lettertypen. Andere fonts, ontbrekende tekens en complexe tekst moeten vooraf naar contouren worden omgezet. De grens blijft 16 KiB vóór én na normalisatie, 64 iconen en 512 KiB per bibliotheek en 16 per paneelontwerp.

Bestaande witte iconen houden hun paletkleur en hun ID. Voor het herstellen van eerder weggegooide bronkleuren moet het oorspronkelijke SVG opnieuw worden geïmporteerd. Gekleurde iconen en verlopen vereisen firmware 0.3.125; oude firmware wordt vóór plaatsing afgevangen. Beide clients ondersteunen dezelfde import, voorbeelden, compiler, uitlezing en grenzen. Desktop ondersteunt ook zelfstandig importeren, verwijderen, terughalen en bewaren van de iconen in reservekopieën. De firmware gebruikt voor gekleurde iconen dezelfde begrensde RGB565+alpha-texturecache als voor ingebouwde kleuriconen. De NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt. Gerichte tests in beide clients en native render-, kleur-, verloop- en cachetests slagen; fysieke weergave is nog niet beoordeeld.

## MQTT-bronnen en topics

Kies een opgeslagen broker en vul het exacte topic zelf in bij een MQTT-bron of knopactie. Eerder ingestelde topics en brokerinstellingen blijven bruikbaar. De app ruimt oude scancatalogi bij het opstarten op. MQTT-verkeer voor gekoppelde panelen en ingestelde bronnen blijft lopen.

## Desktop 0.3.30 — SVG-import en distributie

De Mac- en Windows-pakketten bevatten dezelfde SVG-import als Button+ Studio voor Homey 0.1.200. Button+ Studio laat gewone SVG-titels weg met een melding per bestand en geeft bij afwijzing waar mogelijk een concrete reden. De gedeelde NL/EN/FR-handleiding en Engelse firmwareontwikkelaarsreferentie bevatten de importregels. Beide pakketten bundelen de bestaande ondertekende paneelfirmware 0.3.125. De Windows-uitgaven bestaan uit een x64-installatiebestand en een draagbare executable.

## Desktop 0.3.31 — Paneeltemperatuur

Kies Paneeltemperatuur als systeemwaarde in een ontwerp voor een V2-paneel met Button+ Studio-firmware 0.3.127 of nieuwer. Bij een Homey-koppeling levert Homey de waarde, en in zelfstandige modus ontvangt Desktop ze rechtstreeks via MQTT.

## Desktop 0.3.32 — Button+-waarden kiezen

De bronkiezer toont temperatuur, omgevingslicht, IP-adres en overige systeemwaarden van het geselecteerde paneel onder **Button+**. In zelfstandige modus leest Desktop de paneeldiagnose ook uit voor de hardwarewaarden in het ontwerp.

## Desktop 0.3.33 — Objectselectie en verwijderen

Nieuwe schermobjecten worden meteen geselecteerd. Delete en Backspace verwijderen de selectie en gaan terug naar het vorige object. Datum- en tijdsjablonen selecteren het laatste ingevoegde object.

## Desktop 0.3.34 — KNMI weather templates

Homey-connected Desktop groups configured devices from both KNMI apps in Weather templates. Six layouts insert editable objects with automatic icon/temperature bindings and relative or short day labels. Three/five-day choices require complete source fields. Standalone mode without Homey has no KNMI source. The selected-object trash button is next to Button actions and Date and time templates. Shared guides updated in NL/EN/FR plus English developer reference. No firmware or USB protocol changes.

## Open-Meteo — Homey 0.1.206 / Desktop 0.3.35

This release also includes 14 weather layouts, Roboto Condensed defaults, full or short weekday labels in Dutch/English/French, four-day columns, a five-day bottom strip and larger today blocks.

Open Weather templates in the main-screen library editor, search a town or postcode, select the region/country and choose a layout. Open-Meteo provides current conditions and five forecast days without an account, API key or extra Homey weather app. Both clients use the same provider and source adapter; Desktop connected to Homey uses the Homey source. Locations survive restarts and backups. Forecasts are shared and refreshed every fifteen minutes; after two hours without successful updates, stale values are cleared. Place-local dates prevent yesterday being labelled today. Save the design, assign it to a panel page and deploy when ready. No firmware change or physical deployment is performed by this app update. The free provider is for personal/non-commercial use. Data: [Open-Meteo](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shared NL/EN/FR user guides and English developer reference are updated.


## Desktop 0.3.37 — Full weather screen

Added Today — full weather screen with a large condition icon, low/high temperatures and up to six source-aware metrics. Open-Meteo now supplies humidity, maximum wind force (Bft), UV, radiation and precipitation totals. KNMI uses available source fields. Panel labels follow the date language; shared guides updated in NL/EN/FR. No firmware or USB changes.

## Weather source picker — Homey 0.1.208 / Desktop 0.3.37

Weather source starts empty. Select Open-Meteo to show saved places and place search. Select a supported Homey weather device to use its data without Open-Meteo fields. Homey-connected Desktop also lists the available Homey sources; standalone Desktop offers only Open-Meteo. Both editors and shared NL/EN/FR/English developer guides are updated; no firmware change is required.

## Desktop 0.3.38 — Multi-day rain forecasts

Six additional editable layouts combine day, weather icon, maximum temperature and rain chance: three/four/five columns, three rows, a five-day bottom strip and three days with low/high temperatures. Source availability is checked per day; zero rain chance remains visible. Shared Homey/Desktop implementation and NL/EN/FR plus English developer guides updated. No provider, USB or firmware changes.

## Desktop 0.3.39 — Quarter-screen UV and wind

Eight new corner layouts combine today’s icon/high temperature, rain probability and UV or wind. Four automatic variants prefer a valid UV reading, including zero, and fall back to wind; four variants always use wind. Captions distinguish maximum/daily/current wind and follow the panel date language (NL/EN/FR). Source-aware availability, Roboto Condensed and editable objects are shared by both clients. Guides updated; no provider, firmware or USB changes.

## Desktop 0.3.40 — Coloured weather reading icons

Weather templates use the new UV, wind-force, humidity, rain-probability, rainfall and pressure icons. Coloured valueIcon selection, preview and native compilation retain the icon palette independently of numeric colour scales in both clients. New weather reading icons require firmware 0.3.129; no firmware installation is performed. Existing objects keep their chosen icons. Shared guides updated in NL/EN/FR plus English developer reference.

## 0.3.46 — Readable rain status

Rain status variants fit their text box, including live preview updates. The first rain template no longer clips the dry forecast. Shared with Homey 0.1.215; includes the DWD/Bright Sky and MET Norway rain providers. No firmware change. The RGB565 rain-chart example remains a rendering prototype, not a live template.

## 0.3.48 — Live rain chart template

Rain sources offer a two-hour chart with provider/place heading, 24 blue five-minute bars, local clock times, mm/h scale and rainfall total. Missing data remains distinct from dry conditions. Shared with Homey 0.1.217; requires firmware 0.3.130, bundled with this release. No periodic image/design writes. Physical chart rendering has not yet been confirmed.

## 0.3.49 — Rain chart in demo mode

Demo compilation uses the bundled firmware capabilities, so the new rain chart also compiles for demo panels. It remains a local preview and performs no physical deployment. The chart integration is unchanged from 0.3.48 / Homey 0.1.217.

## 0.3.50 — Compact rain chart

The chart reserves the bottom 20% for navigation. Scale labels align with grid lines and clear the clock labels. Opening an existing standard chart updates only untouched standard geometry in the draft; saving commits it. Custom positions and unrelated objects remain unchanged. Shared with Homey 0.1.218; firmware minimum remains 0.3.130.

## 0.3.51 — Complete packaged runtime

Repackages the compact rain-chart release with its complete transitive MQTT dependencies. The isolated build uses a physical dependency tree rather than a node_modules symlink. Chart behaviour remains shared with Homey 0.1.218. User settings, designs and firmware are unchanged by this packaging repair.

## 0.3.52 — Buienalarm through Homey

Weather sources are grouped as direct internet providers and installed Homey apps. With Homey linked, Buienalarm 4+ supplies the existing two-hour rain chart and other rain templates through its Homey app API. Local Desktop does not query or list Buienalarm. Location comes from that app. Shared with Homey 0.1.219; chart firmware minimum remains 0.3.130.

## 0.3.54 — lokaal schermconcept via MCP

Button+ Studio Desktop start bij het openen een lokale MCP-koppeling. Die werkt zowel
zelfstandig als wanneer Desktop met Homey is verbonden. In Homey-modus gebruikt
de koppeling de bestaande Desktop-verbinding en de revisiecontrole van Homey.
De app luistert voor MCP alleen op loopback en gebruikt per appstart een nieuw
toegangstoken. Er is geen hosting nodig.

1. Open Button+ Studio Desktop en kies **MCP → Copy local MCP configuration**.
2. Voeg in Codex onder **Settings → MCP servers** een **STDIO**-server toe met
   de gekopieerde `command`, de twee `args` en
   `ELECTRON_RUN_AS_NODE=1` uit `env`. Herstart Codex en open een nieuwe chat.
   Voor Claude Code kun je de gekopieerde JSON als basis gebruiken voor
   [een lokale stdio-server](https://code.claude.com/docs/en/mcp#option-3-add-a-local-stdio-server).
   In Claude Desktop kun je bij **Settings → Developer → Edit Config** de
   gekopieerde server aan `mcpServers` toevoegen en Claude Desktop herstarten.
3. Vraag bijvoorbeeld: “Maak op het keukenpaneel een pagina Energie en zet
   het huidige verbruik groot bovenaan.” Je kunt een bestaande pagina aanpassen
   of een nieuwe maken, tekst, waardes en iconen bewerken en de fysieke
   hoofdschermknoppen instellen op vorige of volgende pagina.
4. Het concept verschijnt in de bestaande Button+ Studio-preview. Heb je al een dialoog
   open, gebruik dan daarna **MCP → Open latest draft preview**. Kies
   **Adopt in Button+ Studio** om het concept in de werkconfiguratie over te nemen.
   **Plaatsen** op het paneel doe je zelf in Button+ Studio.

Concepten worden lokaal bewaard. Een wijziging aan de oorspronkelijke pagina
wordt bij overnemen gecontroleerd. Een andere lokaal bewaarde Homey-bewerking
blijft beschikbaar en moet eerst worden afgehandeld. Gebruikt een andere pagina hetzelfde
hoofdscherm, dan krijgt de aangepaste pagina bij overnemen een eigen kopie.
Bestaande MQTT-waardebindingen blijven bewerkbaar qua opmaak. Voor nieuwe
waardebindingen zoekt MCP in de leesbare Button+ Studio-bronnen, waaronder Homey-apparaten
in Homey-modus. Nieuwe vrije MQTT-bindingen stel je in de editor in.

De koppeling voegt geen firmwarefuncties, payloads of nieuwe firmwarevereisten
toe. De bestaande Button+ Studio-compiler en het bestaande plaatsingsproces blijven
van toepassing.

## 0.3.55 — Diagnostiek en betrouwbaarheid

Uitgebreide logging bewaart recente gebeurtenissen en het piekgeheugen. Bekijk, download of wis het logboek via **Configuratie → Beheer → Diagnostiek**. De MQTT-topicscanner is verwijderd. De serverkeuze en bestaande MQTT-koppelingen blijven bruikbaar. Afgekapt radarverkeer geeft wachtende schermupdates weer vrij. Gedeeld met Button+ Studio voor Homey 0.1.221.

## 0.3.56 — Beheer en firmware

Diagnostiek en Diagnostiekrapport staan direct onder elkaar.

### Editing panels from different controllers

**Your panels** shows Homey, Home Assistant and locally paired panels together. Logos beside a name identify the panel's registrations and the sources used by its device pages. Connecting a service in the sidebar does not assign that service to every panel. Open the local card to edit the saved design. **Save** keeps the draft on this computer. **Place design** sends it to the selected panel. A new Hue pairing still places its starter automatically.

Open **Library** from **Your panels** to see the main library and the designs used by other panels under their panel names. This includes screens, button modules and page templates such as Weather. Editing an item opens its own panel library. Use **Back · Library** to return to the overview. Desktop reuses saved panel previews, reads missing designs one at a time and keeps their IDs and saves separate. No import or new pairing is needed.

When creating a local Desktop starter without a saved home location, choose your town once for Open-Meteo and Buienradar GPS or continue without weather. The choice belongs to the individual Studio instance. Hue uses the local Desktop profile, independently of any connected Homey or Home Assistant. Existing Weather templates keep their sources. Edit them to change their location.

The Desktop pairing request accepts a separate `weather` operation with a controller and action (`home`, `search` or `select`). These requests never pair hardware. A selected location is validated before saving both local sources in one profile update. Homey and Home Assistant never display this prompt, even when their own location is unavailable. No coordinates are written to the system settings.

Panel notifications are stored separately from designs. A previous controller's expiring waste reminder can remain visible until local midnight.

Every Desktop card uses the same header, firmware and configuration labels, placement status, room, module and page counts, and action order. A changed design offers placement through its own controller. The trash button asks for confirmation. Removing a local registration deletes the panel layout without creating a recovery copy. The device and library assets stay intact. Removing a directly managed Home Assistant panel also removes its Home Assistant device. An indirect peer connection does not grant removal rights.

POST /desktop/panel-workspace accepts action `remove` with explicit confirmation, panel ID, storage owner and expected design revision. Direct Home Assistant removal additionally checks the installation revision and uses its existing removal endpoint. Desktop never falls back to another controller. The overview reuses the saved projection and refreshes the card when its status changes.

GET /desktop/panel-workspaces returns panel summaries and registered Home Assistant IDs. GET and POST /desktop/panel-workspace with controller `desktop` operate only on a locally paired panel. Reads project its referenced assets. Writes and placement check the owner and revision. Shared assets require a copy before editing. The same endpoint handles scoped catalogue, values, weather search and selection, and hardware reads. The overview uses saved metadata without probing hardware. When reconnecting, Desktop reuses the authenticated design read for placement status and restores bindings only on a matching design token. Live previews request at most 128 sources per batch and use the existing Bridge read coalescing. A failed Assistant query falls back to saved summaries. No changes to the panel protocol or remote controller interfaces are required.

### Weather with the computer off

Place a local design again with Desktop 0.3.411 or later and firmware 0.3.348
or later. Open-Meteo and Buienradar GPS in the standard weather template now
refresh on the panel, including the five-day temperature ranges and rain chart.
Keep the panel clock synchronized via NTP and allow internet access. Only the
configured coordinates and forecast parameters go to the corresponding provider.
Open-Meteo uses the location time zone. Buienradar uses a two-decimal grid.
A lost connection leaves the last readings visible for up to two hours for
Open-Meteo or ten minutes for rain. The next successful refresh restores them.
Homey and Home Assistant placements retain their existing providers. Other radar
services, custom trend processing and externally supplied values still use their
existing controller routes. The editor preview can query providers independently.

### Philips Hue Bridge in Desktop

Desktop reads the time zone from the certificate-bound Hue v2 Bridge response
during the existing status check and refreshes it before placing a design that
uses Hue devices. Only the validated zone and Bridge identity are retained with
the local registration. Concurrent checks share a single request. An
unavailable Bridge or invalid field leaves the previous zone in place. If no
valid zone has been read, the computer supplies the time zone. The same
selection feeds the editor, controller clock and existing panel clock encoder.
Place an existing design again to refresh the independent panel clock.

In **Add panel**, choose **Connect to Philips Hue**. After reading a Studio panel, choose **Connect** beside the Homey, Home Assistant or Philips Hue logo and name. Opening a connection dialog leaves the panel owner unchanged. **Back** returns to the same panel’s platform list and restores focus to the selected service without rescanning. The close button dismisses the dialog. Opening Hue directly from **Add panel** returns there instead. When the blue rings appear, press the indicated button on the Bridge. Studio connects automatically. The rings stay still when reduced motion is enabled. After pairing, Studio keeps the panel selected in **View / pair**. If you started directly from the Bridge shortcut, first select a physical panel and choose Philips Hue. For a new secure pairing press CONFIG twice on the intended panel. Choose the active panel by name and address, enter the five-character code once above the platform list and select Philips Hue. The code stays in memory only for that selection. Closing the dialog clears it. Transferred records without an active local connection do not count as discovery results. The Hue screen shows the Bridge connection and selected panel without requesting the code again. **Continue** switches the panel to Studio Desktop and replaces its design automatically. The previous controller loses control of that panel. Other panels and the Homey and Home Assistant connections stay intact.

The standard Studio home page shows the date and time. Use the lighting shortcut to open the existing Lighting template with the Bridge's individual lamps. Switch lights and, where supported, adjust brightness, color, saturation and white temperature. This requires at least one button module and Studio firmware 0.3.195 or later. With Desktop 0.3.410 and panel firmware 0.3.347 or newer, place the direct Hue design again. The panel then runs the Lighting, Rooms and Smart plugs pages, their live readings and room scenes over local HTTPS with the computer off. Keep the Bridge and network online. Place again after the Bridge IP or membership changes. Older placements and other Desktop-only widgets may still need Desktop. Lamp names and membership come from the inventory at placement. Replacing the design rebuilds this selection. The sidebar checks the Bridge on startup and once per minute while the app is visible outside dialogs. Open **Philips Hue** there to forget the connection. Forgetting removes only this computer’s key. To stop standalone operation, replace the panel design or revoke the application key on the Bridge. Revocation affects all users of that key. **Connect to Home Assistant** opens the existing connection and transfer options. Transfers still require separate confirmation.

New direct Hue designs include **Rooms** alongside **Lighting** when the Bridge has rooms with supported lamps. The lighting template shows one tile per room. The room is on if any lamp is on. Brightness, colour, saturation and white tone use an active compatible lamp as the reference when possible. Available controls also depend on button module count. The lighting and room pages count separately towards the 30-entry limit on firmware 0.3.195. Larger designs require 0.3.196 or later. No automatic changes are made to existing designs or other controllers.

When you create a design directly from a Hue Bridge, **Smart plugs** appears automatically if the Bridge has plugs. The page uses the Lighting tiles with plug icons. Press a plug’s button once to switch it on or off. There is no detail page. Direct switching requires panel firmware 0.3.235 or later. An existing design stays unchanged until you explicitly replace it. Homey and Home Assistant do not create this page.

Desktop checks the Bridge’s device product type for on/off lights, since a lamp can also lack dimming. This read uses the same pinned local connection as rooms. Individual plug controls still use the light endpoint. The editor exposes only on/off for a plug. The saved template uses the existing lamp overview with optional `deviceType: "socket"`, direct toggle, no detail fields and only the power action.

In **Choose a value → Device values → Room**, choose a Hue room to see the functions of its lights. All rooms appear, including those without supported lights. **Unassigned** includes lights without a room. Reopen the editor after changing rooms in Hue.

For older, controller-driven placements, Desktop reads rooms over the same authenticated HTTPS connection as lights. It joins room children to each light owner. Active room subscriptions share the five-second refresh. Each room action rereads membership, validates the paired Bridge and targets the room’s current grouped_light service. In mixed rooms Desktop addresses compatible lights individually so plugs remain separate. Only physical product types for on/off owners are cached for up to a minute per registration. Missing product data excludes uncertain on/off devices from room commands. An unavailable room list leaves individual devices accessible in the editor and prevents an incomplete new placement. A failed command is not replayed. The next refresh reads actual state.

After placement on firmware 0.3.346 or later, the first right button opens Scenes for rooms with saved lighting scenes and at least two button modules. The editor and compiler use the same function to pack the available controls. More and Previous change only the button modules. The preview browses locally and does not send Hue commands. Older 0.3.345 and single-module designs retain the hold gesture.

Desktop reads /clip/v2/resource/scene at catalogue time and keeps only IDs and names for nonempty scenes with explicit light targets inside the same Hue room. Missing scenes leave ordinary controls available. The list is a snapshot when adding the room. Re-add the room and place the design again to refresh names or choices. From panel firmware 0.3.345 the active design maps the selection to a UUID. The active controller or standalone panel rechecks current room membership and the complete scene target list before a single authenticated scene recall. Deleted or mixed scenes fail closed. There is no scene polling, new credential or automatic Homey or Home Assistant discovery.

The existing POST /desktop/pair accepts starter “hue”. The optional prepareHue phase is read-only. The wizard skips it and reads lights and rooms at placement. Placement requires the selected panel ID and MAC, expected controller, the Hue starter selection and a valid panel pairing code unless Desktop already controls the target. Desktop verifies the hardware identity and design token before replacing a design. A failure after secure pairing can leave Desktop as controller without the new design. Inspect the panel again before retrying. No firmware or panel protocol change is required.

Desktop reads GET /clip/v2/resource/light via the registered Bridge with a six-second timeout and 2 MiB limit. Only authenticated button events from the active design can issue a PUT to a matching light, grouped_light or scene UUID. Identifiers include the Bridge identity. No credentials enter templates. Active panels share one five-second inventory refresh. Commands are serialized and reread the actual light state. A failed write is never replayed automatically. The firmware path has automated coverage with simulated hardware. Physical placement and switching still need a user test.

The trusted Desktop renderer calls GET /desktop/hue for a live check, POST /desktop/hue/link with address, or POST /desktop/hue/disconnect. Desktop owns one encrypted Bridge registration per profile. No bridge key crosses IPC or goes into design exports. The main process accepts private IPv4 only, checks the Hue certificate chain and binds future requests to the registered certificate identity. The public [Hue roots](https://developers.meethue.com/develop/application-design-guidance/using-https/) in src/hue-roots.crt come via [OpenHue](https://github.com/openhue/openhue-go/blob/main/certs.go). While the pairing dialog is waiting, Studio repeats the local registration request two seconds after each explicit button-pending response (Hue error 101). Only one request runs at a time. No redirects. Success, a different response or an error stops the loop. Use **Try again** after a failure. Changing the address, rescanning or leaving the dialog cancels scheduled attempts. An already sent request may still complete. Forgetting a Bridge ends the session. On loss of connectivity retain the registration for retry. A lost registration response or failure to save may leave an unused authorization on the Bridge.

When **View / pair** or **Read again** fails, Desktop retries the read once. A persistent error stays visible with **Try again** and **Back**. A changed panel identity requires a fresh scan. No pairing or transfer is repeated.
The scan keeps each result button in place while updating progress and panel details, so you can select a panel before the scan finishes.

#### Automatic Bridge selection

Opening the unlinked dialog or choosing **Scan again** searches the local network. One verified Bridge fills in its IP address automatically. The list shows each verified Bridge by name and model category, even with just one result. Matching labels include the address to distinguish them. With several, choose one to update the address, product photo and blue button marker together. You can also enter an address manually. A single detected Bridge starts waiting immediately. For multiple Bridges, waiting starts on selection. A typed address is used after a one-second pause. A Bridge already accepting registrations can connect immediately. To change a linked Bridge, forget it first.

The Desktop Hue service shares one in-flight GET /desktop/hue/discover between callers. It queries _hue._tcp twice over 1.8 seconds, repeating that window once if no private address is available. Studio keeps each verified IP address in memory for five minutes from its own last successful check and rechecks them even when a multicast reply is missed. It never displays a saved result without current verification. Each scan checks at most 12 unique private IPv4 addresses using unauthenticated HTTPS GET /api/config, with a 2.5 second deadline per parallel request and a 64 KiB limit. Only a matching certificate and reported Bridge ID qualify. Results are deduplicated by ID and limited to display name, model category and address. No cloud requests, background polling, key access or profile changes are involved. A failed check omits that Bridge. Retry or use manual input if multicast is unavailable. Closing the dialog discards late results.

The local Philips Hue logo and product images are sourced from Signify's [Hue Bridge](https://www.philips-hue.com/nl-nl/p/hue-bridge/8719514342620) and [Hue Bridge Pro](https://www.philips-hue.com/nl-nl/p/hue-bridge-pro/8720169155114) pages. Check distribution rights before publication.
