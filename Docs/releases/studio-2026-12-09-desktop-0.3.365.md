# Button+ Studio

Voor Studio Desktop op macOS en Windows, Studio voor Homey, Studio voor Home Assistant en ondertekende ButtonPlus-Studio-paneelfirmware. Deze release volgt op de stabiele versie van 7 december 2026. [Vorige stabiele release](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/releases/tag/studio-2026-12-07-desktop-0.3.347)

| Onderdeel | Versie |
| --- | --- |
| Studio Desktop voor macOS Apple Silicon en Windows x64 | 0.3.365 |
| Studio voor Homey | 0.1.695 |
| Studio voor Home Assistant | 0.1.249 |
| Ondertekende ButtonPlus-Studio-paneelfirmware | 0.3.306 |
| Overgangsfirmware voor nieuwere panelen met 2 MiB-slots | 0.3.280 |

## Nieuw

- **Schermen beveiligen met een PIN.** Koppel een PIN-sjabloon aan een schermovergang, bijvoorbeeld **Menu → Storingen**. Kies per paneel één lengte van 3, 4, 5 of 6 cijfers. Alle persoonlijke codes op dat paneel gebruiken die lengte. Het PIN-scherm toont evenveel vakjes.
- **PIN-schermen in Homey en Home Assistant.** Kies het paneel in je Flow of automatisering om een PIN-scherm te openen met een eigen tekst en pictogram. Gebruik de afrondingstrigger om te reageren op de uitkomst en de aanvraag-ID.
- **Storingen in het standaardontwerp.** Open de vernieuwde storingspagina via **Meer…**. De tegel **Recent** toont standaard meldingen van de afgelopen 72 uur. Per pagina stel je de duur in en bepaal je of de rode balk alle actieve meldingen of alleen urgente meldingen toont. Vanuit het menu en de storingspagina keer je met een dubbelklik op **Terug** terug naar je startpagina.
- **Meldingen in één keer of blijvend afmelden.** Met **Alles afmelden** handel je recente meldingen tegelijk af. Een terugkerende melding kun je blijvend afmelden voor dat paneel. In **Storingen → Bewerken** zie je welke meldingen je blijvend hebt afgemeld en kun je ze weer toelaten.
- **Meer mogelijkheden voor storingsbronnen.** Maak benoemde MQTT-storingsgroepen en kies per storingspagina een groep. Elke bron kan een losse waarde, een JSON-veld of een bestaande JSON-lijst gebruiken. In Homey Flows en Home Assistant kies je ook de categorie van een eigen melding. Vanuit Home Assistant kun je meldingen op een Homey-paneel indienen en intrekken.
- **Ethernet op Button+ V2.** Bij een aangesloten Ethernet-module zie je de verbindingsstatus en kun je de snelheid en duplex instellen. Bij verbindingsverlies na een wijziging herstelt het paneel de vorige Ethernet-instelling.
- **Open en Dicht omwisselen bij raambekleding.** Verwissel de twee opdrachten direct in de apparatenlijst. Je keuze blijft zichtbaar in de editor en werkt door op het paneel.
- **Duidelijkere firmware-updates in Desktop.** De firmwareweergave neemt ook de gedeelde Home Assistant-panelen op en toont waar je een door Home Assistant beheerd paneel kunt bijwerken.

## Opgelost

- Desktop opent de MQTT-instellingen van het gekoppelde Homey weer. Bij uitval van een MQTT-storingsbron in Homey blijven de overige categorieën beschikbaar.
- Een paneel dat in Home Assistant is vrijgegeven, kan weer aan Homey worden gekoppeld wanneer de opgeslagen eigendomsinformatie verouderd was.
- Studio blijft in de gekozen paneelwerkruimte wanneer je het venster verbergt en later terugkomt. Bij geheugendruk geeft Homey tijdelijk editorgeheugen eerder vrij.
- Een aangepaste naam van een storingspagina blijft behouden wanneer je de instellingen wijzigt.
- Na het wekken tijdens de geplande slaapstand hervat het paneel het slaapschema na vijf minuten zonder bediening.
- Desktop kan via USB bijwerken op geverifieerde Studio-slots van 3 MiB. De USB-helper controleert of de basisprint geschikt is voordat hij de flash benadert. Een geweigerde installatie wordt duidelijk gemeld.

## Verificatie en installatie

- Voor de basisverbinding is paneelfirmware 0.3.152 of hoger nodig. Voor rechtstreekse Home Assistant-bediening van een Homey-paneel is minimaal 0.3.251 nodig. Gebruik firmware 0.3.306 voor alle functies in deze release.
- [Installatiehandleiding](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/blob/main/Docs/INSTALLATIE.md)
