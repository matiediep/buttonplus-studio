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

1. Bekijk de wijzigingen in Homey, Home Assistant, Desktop en de paneelfirmware. Voer de [verplichte contentcontrole](../ontwerprichtlijnen/README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release) uit tegen de versies en opslagtoestand op de doelomgevingen. Leg vast of bestaande ontwerpen, bibliotheken, instellingen en koppelingen bereikbaar blijven en of eventuele omzettingen volledig zijn. Rond open bevindingen af vóór publicatie. Voer de [afhankelijkhedencontrole](MAINTAINING.md#check-dependencies-before-publication-or-a-full-build) uit, werk de relevante handleidingen en licentievermeldingen bij en volg de [versieafspraken](../AGENTS.md#versienummers-bij-codewijzigingen) voordat je bouwt.
2. Bouw alle drie de [Studio-edities](MAINTAINING.md#maintain-and-build-all-three-studio-editions) vanaf de releasecommit en voeg de compatibele ondertekende paneelfirmware toe. Voer de [firmwarecontrole](#firmwarecontrole-per-release) uit. Test de gewijzigde functies en de vereiste [versiecombinaties](MAINTAINING.md#studio-and-panel-firmware-compatibility) op de toepasselijke doelen. Controleer de pakketversies en leg de uitgevoerde en resterende controles en bekende beperkingen vast.
3. Voer bij iedere Desktop-release, inclusief bèta’s, eerst de [controle op ondertekening en updatecompatibiliteit](#desktop-ondertekenen-voor-publicatie) uit. Voer daarna op de definitieve desktoppakketten de [verplichte installatie- en startcontrole](MAINTAINING.md#test-desktop-release-packages-before-publication) uit. Gebruik de Parallels-VM alleen voor deze controle van definitieve Windows-pakketten en laat de instellingen van macOS ongemoeid. Leg de uitkomst per bestand vast. Een open of mislukte controle blokkeert publicatie van het pakket, tenzij Mathijs expliciet toestemming geeft.
4. Controleer de bronlinks in de README en controleer vlak voor publicatie of de versies en de tag beschikbaar zijn. Tag de exacte broncommit van de build. Maak een conceptrelease met de [vaste bestandsnamen](MAINTAINING.md#permanent-release-and-download-links), het SHA-256-controlebestand en release notes. Vermeld de versies per onderdeel, de aanbevolen firmware, de minimumversies voor de basisfuncties en de gewijzigde functies, de geteste versiecombinaties en bekende beperkingen. Link naar de [installatiehandleiding](INSTALLATIE.md).
5. Gebruik op GitHub **Set as the latest release** voor een complete stabiele release. Verspreid je een testbuild via GitHub, gebruik dan een prerelease met een tag op de gebouwde commit van de testbranch. Controleer na publicatie de releaselink en alle directe downloads aan de hand van de gepubliceerde checksums. Lees op de afgesproken doelen de geïnstalleerde versies terug. Volg voor een Mac-release de [afspraken over installatie en verificatie](../AGENTS.md#mac-releases-ook-lokaal-installeren).

### Desktop ondertekenen voor publicatie

Gebruik Developer ID, Apple-notarisatie en Authenticode uitsluitend voor releasepakketten. De controles hieronder gelden ook voor gepubliceerde bèta’s en andere prereleases, inclusief testversies die via GitHub worden verspreid.

- **macOS.** Onderteken de app met de **Developer ID Application**-identiteit van M.J. Tieleman Beheer B.V. (Apple-team `3RYYZ2WU2G`). Behoud de bundle-ID `nl.tielemanbeheer.buttonplus.desktop`. Laat Apple de distributiebestanden notariseren via `ButtonPlus-Notary`. Controleer de handtekening van de definitieve DMG en controleer de handtekening, team-ID en het notarisatieticket van de app uit zowel de DMG als de update-ZIP.
- **Windows.** Onderteken de app, de Setup-EXE en de portable EXE met Authenticode en een tijdstempel. Controleer met `Get-AuthenticodeSignature` dat de definitieve EXE’s `Valid` zijn en een tijdstempel hebben. Vergelijk de uitgever met `publisherName` in `resources/app-update.yml` van de geïnstalleerde ondertekende versie én de nieuwe versie. Leg bij de eerste ondertekende Windows-release de uitgever vast en controleer de handmatige overstap van de ongetekende bèta naar die versie.
- **Ingebouwde updater.** Draai vanuit `standalone-studio` op de definitieve app uit de gemounte DMG én afzonderlijk op de uitgepakte update-ZIP `npm run verify:updates -- darwin "<app>/Contents/Resources"`. Draai op de uit Setup geïnstalleerde Windows-app `npm run verify:updates -- win32 "<installatiemap>/resources"`. Een fout blokkeert publicatie. Controleer daarnaast de handtekeningen en uitgever zoals hierboven. Portable ondersteunt alleen handmatige downloads. Test bij een nieuwe distributiebasis de overgang naar een volgende versie met behoud van het profiel.
- **Updatebestanden.** Controleer dat `latest-mac.yml` en `latest.yml` naar de definitieve ZIP en Setup-EXE verwijzen en dat de versies en checksums overeenkomen. Leg per platform de gecontroleerde ondertekenaar en uitkomst vast bij de release. Publiceer de Desktop-release pas zodra de controles slagen.

Bewaar de sleutels in de daarvoor ingerichte sleutelopslag. Controleer bij certificaatvernieuwing de update vanaf een bestaande installatie vóór publicatie, zodat bestaande installaties de nieuwe ondertekening blijven accepteren. Zie de [Desktop-bouwinstructies](../standalone-studio/README.md#app-updates).

### Firmwarecontrole per release

Bij elke release, ook een bèta, mogen per installatiepakket maximaal **vier** ondertekende `.bpf`-bestanden mee. Vervang bij een nieuwe firmware de vorige eindversie in alle drie de edities. Verwijder verouderde bestanden uit de bronmappen in dezelfde commit. Bewaar oude testbestanden uitsluitend onder `tests/firmware`. Behoud het installatiebestand voor de betreffende editie, beide benodigde overgangsversies en de actuele eindversie.

- **Homey** — Houd `.homeyignore` gelijk aan de starter uit `starter-design.js` en de netwerkversies uit `BundledFirmware.json`. Draai `npm run build` in `homey-app`. De laatste stap controleert heel `.homeybuild`.
- **Desktop** — Vervang de vermelding in `build.files` van `standalone-studio/package.json` samen met de doelversie in `bundled-firmware.cjs`. Gebruik de USB-starter van Desktop. Controleer bij Mac en Windows met de verplichte `afterPack`-controle de losse bestanden en ASAR-inhoud tegen de gedeelde netwerkversies.
- **Home Assistant** — Bouw na `stage.cjs` met `package_marketplace.py`. De selectie volgt `firmware_packages.py`. Zowel de ZIP als de som van de uitgepakte bestanden mag maximaal 100 MiB (104.857.600 bytes) zijn.

Leg per pakket de vier versies vast en voor Home Assistant ook beide groottes. Bij ontbrekende, afwijkende of extra firmware of een overschreden limiet stopt de bouw. Herstel de selectie en bouw opnieuw vóór publicatie.

### Flashmigratie bij de komende tien firmware-upgrades

Voer vanaf de eerste release met eindfirmware 0.3.281 bij elk van de tien volgende reguliere firmware-upgrades deze controle uit. Tel eindfirmware-upgrades. Een overgangsbuild is een tussenstap in dezelfde upgrade.

1. Inventariseer voor de ondersteunde upgradepaden de actieve firmwareversie en de uitgelezen slotgrootte. Neem panelen met 2 MiB en onbekende indeling mee in de beoordeling.
2. Bundel een ondertekende overgangsbuild die in 2 MiB past, nieuwer is dan elke nog ondersteunde reguliere firmware op de oude indeling en lager is dan de nieuwe eindfirmware. Hergebruik het ondertekende pakket zolang het deze combinaties dekt. Reserveer anders een nieuw versienummer voor de overgangsbuild vóór het volgende versienummer voor de eindfirmware.
3. Controleer via de eigenaar van het paneel het pad van 2 MiB via overgangsbuild en herstart naar 3 MiB. Controleer dat het ontwerp behouden blijft, de eindfirmware bevestigd wordt en een paneel met 3 MiB rechtstreeks bijwerkt. Leg per upgrade het volgnummer (1 t/m 10), de versies, de geteste combinaties en de open bevindingen vast bij de release.
4. Beoordeel na de tiende upgrade op basis van deze resultaten of er nog ondersteunde panelen met de oude indeling zijn. Behoud de overgang zolang die nodig is of de indeling voor ondersteunde upgradepaden nog onbekend is. Verwijder haar pas na een afzonderlijk releasebesluit.
