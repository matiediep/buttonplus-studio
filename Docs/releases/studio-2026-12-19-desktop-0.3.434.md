# Button+ Studio 0.3.434 bèta

Deze bèta combineert Desktop 0.3.434 voor macOS en Windows, Homey 0.1.751, Home Assistant 0.1.281 en de ondertekende paneelfirmware 0.3.363.

## Wat verandert er?

- Desktop, Homey en Home Assistant kunnen een albumhoes of MQTT-afbeelding in één keer naar het paneel sturen. Dat vermindert het aantal afzonderlijke berichten bij het wisselen van een afbeelding.
- Met Homey kun je een Sonos-groep vanaf het paneel dempen en het geluid weer aanzetten. Studio kan bij het zoeken van een Sonos-speler verder zodra de juiste speler reageert.
- Homey bewaart dezelfde afbeelding één keer voor meerdere ontwerpversies. Eerdere versies blijven beschikbaar voor herstel. Bij het plaatsen hergebruikt Studio geldige afbeeldingen van favorieten en verwerkt het maximaal zes aanvragen tegelijk.

## Installeren

Werk eerst Studio bij en kies daarna onder **Instellingen → Firmware** de meegeleverde firmware 0.3.363. Plaats je ontwerp opnieuw om de actuele indeling op het paneel te gebruiken. Een fabrieksreset is niet nodig.

De basisverbinding vereist firmware 0.3.152. Albumhoezen vereisen 0.3.351, dynamische MQTT-afbeeldingen 0.3.355 en de nieuwe binaire overdracht 0.3.359. Home Assistant vereist Core 2026.11 of hoger. Schakel bètaversies in voor deze uitgave.

De Windows-installatie en de draagbare app zijn voor deze bèta niet ondertekend. Windows kan een waarschuwing tonen. Gebruik de handmatige download en controleer de SHA-256-controlesom.

De snelheid blijft afhankelijk van het netwerk en de beschikbaarheid van de afbeeldingen. Een ontbrekende hoes kan bij een volgende plaatsing opnieuw worden opgehaald. De aparte proef met snellere opslag op de ESP32 is geen onderdeel van deze bèta.

[Installatiehandleiding](https://github.com/matiediep/buttonplus-studio/blob/desktop-v0.3.434/Docs/INSTALLATIE.md) · [Homey Test](https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/) · [Home Assistant 0.1.281](https://github.com/matiediep/buttonplus-studio-home-assistant/releases/tag/0.1.281)

De Homey-ZIP is een uit te pakken CLI-pakket voor ontwikkelaars. Voor normaal gebruik installeer je de app via Homey Test.
