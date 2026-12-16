# Button+ Studio 0.3.432 bèta

Deze bèta combineert Desktop 0.3.432 voor macOS en Windows, Homey 0.1.740, Home Assistant 0.1.280 en de ondertekende paneelfirmware 0.3.357.

## Wat is er nieuw?

- **Wifi.** Vanaf firmware 0.3.357 controleert het paneel elk uur de signaalsterkte. Bij −75 dBm of zwakker probeert het opnieuw verbinding te maken met hetzelfde netwerk. Dit kan de verbinding kort onderbreken. De functie staat standaard aan. Zet haar zo nodig uit onder **Paneelinstellingen → Wifi van het paneel** en plaats het ontwerp opnieuw. Ook met de optie uit blijft herstel na verbindingsverlies werken.
- **Pagina’s ontwerpen.** Begin in Bibliotheek → Pagina’s met een eigen pagina of kies een kant-en-klare module. Bij verlichting, verwarming, multimedia en raambekleding kun je de indeling verder aanpassen. Onder Pagina’s en navigatie verbind je de knoppen met de juiste pagina.
- **Tekst en afbeeldingen.** Kies per tekstveld hoe langere tekst past. Lijn teksten uit op hun basislijn en selecteer objecten via het overzicht. Voeg albumhoezen en dynamische MQTT-afbeeldingen toe aan het hoofdscherm of een vrije knopindeling.
- **Verlichting.** Kies bestaande lichtscènes vanuit de lampbediening. Bij een directe Hue-koppeling kan Studio de tijdzone van de Bridge gebruiken.
- **Koppelingen en updates.** Studio ververst de beschikbare bronnen bij een nieuwe apparaatkeuze. Desktop geeft meer uitleg als een koppeling ontbreekt. Onder de kop van Studio zie je beschikbare updates voor panelen en gekoppelde controllers.
- **Aan de slag.** De verkorte snelstartgids leidt je door de installatie via USB. Op een telefoon kun je vanuit een updatemelding direct naar de firmware-instellingen.

## Bijwerken

Werk eerst de Studio-editie bij die je paneel beheert. Open daar **Instellingen → Firmware** en kies de meegeleverde firmware. Gebruik **Op paneel plaatsen** om een gewijzigd ontwerp te activeren.

Voor de basisverbinding is minimaal firmware 0.3.152 nodig. Tekst passend maken vereist 0.3.350, albumhoezen 0.3.351, het aangepaste verlichtingssjabloon 0.3.353, de scènekiezer 0.3.354 en dynamische MQTT-afbeeldingen 0.3.355. De meegeleverde firmware 0.3.357 bevat ook de bijgewerkte ESP-IDF 5.5.7.

De Windows-installatie en de draagbare Windows-app zijn voor deze bèta niet ondertekend. Windows kan daarom een waarschuwing tonen. Gebruik de handmatige download en controleer de SHA-256-controlesom.

De rechtstreekse updates van 0.3.349 en 0.3.355 naar 0.3.357 zijn op twee panelen gecontroleerd. De uurgrens en signaalsterkte zijn in simulatie getest. Een overstap naar een sterker toegangspunt bij zwakke ontvangst is nog niet fysiek bevestigd.

[Installatiehandleiding](https://github.com/matiediep/buttonplus-studio/blob/desktop-v0.3.432/Docs/INSTALLATIE.md) · [Homey Test](https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/) · [Home Assistant 0.1.280](https://github.com/matiediep/buttonplus-studio-home-assistant/releases/tag/0.1.280)
