# Git-werkwijze voor Codex

De hoofdtak van dit project is `main`. Gebruik de openbare repository [matiediep/buttonplus-studio](https://github.com/matiediep/buttonplus-studio) als standaardbestemming voor broncode en Studio-releases. Stel de Git-remote `origin` in op `https://github.com/matiediep/buttonplus-studio.git` en laat lokaal `main` de tak `origin/main` volgen. Push projectbranches en `main` naar `origin`. De Home Assistant Marketplace-pakketten gaan naar de eigen distributierepository. Volg deze afspraken bij het maken van wijzigingen, het bouwen van het project en het terugbrengen van werk naar `main`.

## Commits

Laat vóór iedere commit de [controle op geheimen](../ontwerprichtlijnen/README-beveiliging.md#houd-geheimen-uit-git) slagen.

- Maak voor elke afzonderlijke wijziging een eigen commit. Behandel een wijziging in code en de bijbehorende test als één wijziging als ze samen dezelfde bugfix of functie vormen.
- Geef elk commitbericht een korte titel die de wijziging benoemt. Leg eronder in één of twee zinnen uit waarom de wijziging nodig is of wat ze oplost. Sluit af met een lijst van concrete wijzigingen, met één bullet per inhoudelijk punt.
- Houd onafhankelijke wijzigingen in aparte commits, ook als je ze in dezelfde opdracht uitvoert. Neem bestaande lokale wijzigingen alleen mee als ze bij de opdracht horen.
- Behoud de afzonderlijke commits bij het integreren van een branch. Gebruik daarvoor geen squash-merge.

## Bugfixes

- Maak voor elke bugfix een eigen branch vanaf `main` voordat je aan de fix begint. Commit de bugfix op die branch en breng hem via diezelfde branch terug naar `main`.
- Houd een bugfix die voor een lokale test of testuitrol is klaargezet op zijn eigen branch. Zodra ik bevestig dat de lokale test is geslaagd, of zodra de fix is uitgerold en getest in de afgesproken testomgeving, vraag je: **‘Wil je dat ik deze bugfix nu terugbreng naar `main`?’** Wacht op bevestiging voordat je de bugfix integreert.

## Features

- Maak voor elke feature een aparte branch vanaf `main` en commit het werk op die branch.
- Rapporteer na het testen of uitrollen naar de testomgeving de uitkomst. Laat de feature op haar branch staan totdat ik expliciet opdracht geef om haar naar `main` te brengen. Wacht die opdracht af zonder zelf om toestemming te vragen.

## Bouwen

- **Testbuild.** Bouw de wijziging vanaf haar eigen branch zodat ik die lokaal kan testen. Volg de [lokale Desktop-bouwinstructies](../standalone-studio/README.md#local-desktop-test-builds). Gebruik op de Mac alleen een ad-hochandtekening zonder Apple-certificaat of notarisatie. Laat de Windows-app, de Setup-EXE en de portable EXE ongetekend.
- **Releasebuild.** Als ik vraag om te bouwen, verzamel dan op `main` alle afgeronde, gecommitte wijzigingen die volgens de afspraken voor bugfixes en features mee mogen. Controleer welke wijzigingen al op `main` staan. Bouw vervolgens vanaf de releasecommit.
- Meld vanaf welke commit je hebt gebouwd, of de build is geslaagd en welke relevante wijzigingen nog buiten de release staan.

## Releases

- Maak voor elke release één aparte releasecommit boven op de verzamelde wijzigingscommits. Vermeld de releaseversie of release-ID in het commitbericht en neem eventuele wijzigingen aan versiebestanden of release notes in deze commit op. De releasecommit wijst de exacte bronversie aan waaruit je bouwt. De afzonderlijke wijzigingscommits blijven in de geschiedenis staan.
- Push bij elke release automatisch `main` met de releasecommit naar `origin`. Controleer daar of de exacte commit waaruit je hebt gebouwd op `main` staat voordat je de release als afgerond meldt.

### Voorbereiden, bouwen en publiceren

1. Werk bij elke Desktop- of Home Assistant-release de betreffende versie en directe downloadlinks in de [Quickstart](INSTALLATIE.md) bij vóór de releasecommit. Bekijk de wijzigingen in Homey, Home Assistant, Desktop en de paneelfirmware. Voer de [verplichte contentcontrole](../ontwerprichtlijnen/README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release) uit tegen de versies en opslagtoestand op de doelomgevingen. Leg vast of bestaande ontwerpen, bibliotheken, instellingen en koppelingen bereikbaar blijven en of eventuele omzettingen volledig zijn. Rond open bevindingen af vóór publicatie. Voer de [afhankelijkhedencontrole](#check-dependencies-before-publication-or-a-full-build) uit, werk de relevante handleidingen en licentievermeldingen bij en volg de [versieafspraken](../AGENTS.md#versienummers-bij-codewijzigingen) voordat je bouwt.
2. Bouw alle drie de [Studio-edities](#maintain-and-build-all-three-studio-editions) vanaf de releasecommit en voeg de compatibele ondertekende paneelfirmware toe. Test de gewijzigde functies en de vereiste [versiecombinaties](#studio-and-panel-firmware-compatibility) op de toepasselijke doelen. Controleer de pakketversies en leg de uitgevoerde en resterende controles en bekende beperkingen vast.
3. Voer bij iedere Desktop-release, inclusief bèta’s, eerst de [controle op ondertekening en updatecompatibiliteit](#desktop-ondertekenen-voor-publicatie) uit. Voer daarna op de definitieve desktoppakketten de [verplichte installatie- en startcontrole](#test-desktop-release-packages-before-publication) uit. Gebruik de Parallels-VM alleen voor deze controle van definitieve Windows-pakketten en laat de instellingen van macOS ongemoeid. Leg de uitkomst per bestand vast. Een open of mislukte controle blokkeert publicatie van het pakket, tenzij Mathijs expliciet toestemming geeft.
4. Controleer de bronlinks in de README en controleer vlak voor publicatie of de versies en de tag beschikbaar zijn. Tag de exacte broncommit van de build. Maak een conceptrelease met de [vaste bestandsnamen](#permanent-release-and-download-links), het SHA-256-controlebestand en release notes. Zet bij iedere Desktop-release, ook bij bèta’s, de [directe downloads voor Mac en Windows](GITHUB-PUBLICATION.md#direct-desktop-downloads) direct onder de titel. Zet bij iedere Home Assistant-release de [directe ZIP-download](GITHUB-PUBLICATION.md#direct-home-assistant-downloads) bovenaan en werk tijdens de open bèta ook de bètalink op de stabiele release bij. Vermeld de versies per onderdeel, de aanbevolen firmware, de minimumversies voor de basisfuncties en de gewijzigde functies, de geteste versiecombinaties en bekende beperkingen. Link naar de [installatiehandleiding](INSTALLATIE.md).
5. Gebruik op GitHub **Set as the latest release** voor een complete stabiele release. Verspreid je een testbuild via GitHub, gebruik dan een prerelease met een tag op de gebouwde commit van de testbranch. Controleer na publicatie de releaselink en alle directe downloads aan de hand van de gepubliceerde checksums. Lees op de afgesproken doelen de geïnstalleerde versies terug. Volg voor een Mac-release de [afspraken over installatie en verificatie](../AGENTS.md#mac-releases-ook-lokaal-installeren).

### Desktop ondertekenen voor publicatie

Gebruik Developer ID, Apple-notarisatie en Authenticode uitsluitend voor releasepakketten. De controles hieronder gelden ook voor gepubliceerde bèta’s en andere prereleases, inclusief testversies die via GitHub worden verspreid.

- **macOS.** Onderteken de app met de **Developer ID Application**-identiteit van M.J. Tieleman Beheer B.V. (Apple-team `3RYYZ2WU2G`). Behoud de bundle-ID `nl.tielemanbeheer.buttonplus.desktop`. Laat Apple de distributiebestanden notariseren via `ButtonPlus-Notary`. Controleer de handtekening van de definitieve DMG en controleer de handtekening, team-ID en het notarisatieticket van de app uit zowel de DMG als de update-ZIP.
- **Windows.** Onderteken de app, de Setup-EXE en de portable EXE met Authenticode en een tijdstempel. Controleer met `Get-AuthenticodeSignature` dat de definitieve EXE’s `Valid` zijn en een tijdstempel hebben. Vergelijk de uitgever met `publisherName` in `resources/app-update.yml` van de geïnstalleerde ondertekende versie én de nieuwe versie. Leg bij de eerste ondertekende Windows-release de uitgever vast en controleer de handmatige overstap van de ongetekende bèta naar die versie.
- **Updatebestanden.** Controleer dat `latest-mac.yml` en `latest.yml` naar de definitieve ZIP en Setup-EXE verwijzen en dat de versies en checksums overeenkomen. Leg per platform de gecontroleerde ondertekenaar en uitkomst vast bij de release. Publiceer de Desktop-release pas zodra de controles slagen.

Bewaar de sleutels in de daarvoor ingerichte sleutelopslag. Controleer bij certificaatvernieuwing de update vanaf een bestaande installatie vóór publicatie, zodat bestaande installaties de nieuwe ondertekening blijven accepteren. Zie de [Desktop-bouwinstructies](../standalone-studio/README.md#app-updates).

### Flashmigratie bij de komende tien firmware-upgrades

Voer vanaf de eerste release met eindfirmware 0.3.281 bij elk van de tien volgende reguliere firmware-upgrades deze controle uit. Tel eindfirmware-upgrades. Een overgangsbuild is een tussenstap in dezelfde upgrade.

1. Inventariseer voor de ondersteunde upgradepaden de actieve firmwareversie en de uitgelezen slotgrootte. Neem panelen met 2 MiB en onbekende indeling mee in de beoordeling.
2. Bundel een ondertekende overgangsbuild die in 2 MiB past, nieuwer is dan elke nog ondersteunde reguliere firmware op de oude indeling en lager is dan de nieuwe eindfirmware. Hergebruik het ondertekende pakket zolang het deze combinaties dekt. Reserveer anders een nieuw versienummer voor de overgangsbuild vóór het volgende versienummer voor de eindfirmware.
3. Controleer via de eigenaar van het paneel het pad van 2 MiB via overgangsbuild en herstart naar 3 MiB. Controleer dat het ontwerp behouden blijft, de eindfirmware bevestigd wordt en een paneel met 3 MiB rechtstreeks bijwerkt. Leg per upgrade het volgnummer (1 t/m 10), de versies, de geteste combinaties en de open bevindingen vast bij de release.
4. Beoordeel na de tiende upgrade op basis van deze resultaten of er nog ondersteunde panelen met de oude indeling zijn. Behoud de overgang zolang die nodig is of de indeling voor ondersteunde upgradepaden nog onbekend is. Verwijder haar pas na een afzonderlijk releasebesluit.

## Build and release checks

### Local Mac verification after each Desktop change

When Mathijs requests a change that affects Button+ Studio Desktop, build and install the updated Mac app locally as part of the task. This also applies between releases.

1. Quit the current Desktop app even if an editor or dialog is open. Discard unsaved edits in the open editor as part of the restart. This is the default and needs no separate confirmation. Wait for any active USB, firmware or panel operation to finish before quitting.
2. For a [local test build](../standalone-studio/README.md#local-desktop-test-builds), verify the ad-hoc signature. For a release, follow the [release signing checks](git-workflow.md#desktop-ondertekenen-voor-publicatie). Install the verified app at `/Applications/Button+ Studio Desktop.app`. Keep the existing user profile, saved designs, settings and controller connections.
3. Launch the installed copy from Applications in Mathijs’s existing Studio environment. Verify that the updated build opened and the existing connections are available. Leave the app open in the foreground so Mathijs can check the change immediately.

<a id="studio-and-panel-firmware-compatibility"></a>

### Button+ Studio and panel firmware compatibility

Button+ Studio for Homey, Button+ Studio Desktop, the Home Assistant integration and panel firmware can reach users at different times. Each edition targets the firmware running on the panel at placement time. Keep basic operation working on the recommended firmware and, by default, at least the previous stable firmware release that uses the current five-character pairing and secure local HTTP connection. Track the oldest firmware supported for basic operation in the release notes. Raise that minimum only for a documented technical reason and include the upgrade path.

- **Set a minimum per feature.** Reuse the shared design compiler and its firmware checks in all three editions. Use a compatible encoding or simpler behavior when it still meets the purpose of the feature. When firmware is too old for a requested feature, show the required version and stop before replacing the active design. Keep the saved draft available so the user can adjust it or retry after updating.
- **Preserve existing behavior when firmware ships first.** Keep published commands, replies and design records working for the published Button+ Studio editions. Add new functionality through compatible extensions or a versioned format. If the new firmware cannot safely preserve an existing workflow, wait for the compatible controller release to become available on its distribution channel before offering the firmware update to its users.
- **Check both upgrade orders.** For each affected edition, check the candidate Button+ Studio build with the target firmware and with the oldest supported firmware. Check the candidate firmware with the latest Button+ Studio version users can actually install from each affected channel, including the live Homey Store build while its successor is pending approval. Verify that an existing design survives an update and that the applicable basic workflows still work, including connection, design placement, button actions and live values. Check the changed feature on supported firmware and verify its fallback or placement error below the feature minimum. Record exact versions and whether the checks used a simulator or physical hardware.

Apply the compatibility check to the controller that places the design. When Desktop is connected to Homey, Homey compiles and sends the design. Each physical panel has one direct controller, and panels managed by different controllers can run different supported firmware versions.

### Editor compatibility contract

The storage controller includes optional `designSupport` metadata in authenticated `GET /studio`, `GET /studio/editor` and panel workspace snapshots, including unchanged revision replies. The existing permission and panel scope still apply. Example for the Homey app:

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

Build the Home Assistant integration alongside Homey and Desktop for Button+ Studio releases, from the same source snapshot. Run `node home-assistant-studio/native/stage.cjs` from the project root to refresh the bundled editor and browser compiler. Run `python3 home-assistant-studio/native/package_marketplace.py <output-directory>` to package the integration files and generated `www` assets with `manifest.json` at the archive root for Home Assistant Marketplace. Check the editor and the changed workflows in Home Assistant before distributing its ZIP. The [native integration guide](../home-assistant-studio/native/README.md#onderhoud-en-builds) documents its build and verification.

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

### Review translations with every change

Button+ Studio Desktop follows the operating system's preferred language for the full app, including the editor, Quick Start, USB setup and native menus. It supports Dutch (`nl`), English (`en`), German (`de`) and Spanish (`es`) and defaults to English when none of those languages is available. The shared editor uses the host language in Homey and Home Assistant.

Maintain Dutch (`nl`), English (`en`), German (`de`) and Spanish (`es`) in the shared Quick Start guide and its setup dialogs for Homey, Button+ Studio Desktop and Home Assistant. The guide uses the controller or app language when available, otherwise the computer or browser preferences. Use English when none of the detected languages is supported. Preserve regional variants such as `de-AT` and `es-MX` by resolving them to their supported base language.

For every change, review whether interface copy, dialogs, documentation or accessibility labels need translation updates. Update the four required language versions wherever the affected content supports them. Preserve existing translations, user-entered names and interpolation tokens such as `⟦0⟧`. The built-in user manual also remains available in French. The firmware developer reference is written in English.

Before releasing, check the affected screens and messages in each supported language and edition. Use the existing translation catalogues in both Button+ Studio editors for shared interface copy. Keep the language of panel content and settings separate from the language of Button+ Studio and the Quick Start guide.
