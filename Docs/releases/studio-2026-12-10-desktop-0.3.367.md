# Button+ Studio

| Onderdeel | Versie |
| --- | --- |
| Studio Desktop voor macOS Apple Silicon en Windows x64 | 0.3.367 |
| Studio voor Homey | 0.1.706 |
| Studio voor Home Assistant | 0.1.250 |
| Ondertekende paneelfirmware | 0.3.306 |
| Overgangsfirmware voor panelen met 2 MiB-slots | 0.3.280 |

## Mediagroepvoorvertoning op Homey

De mediagroepvoorvertoning hergebruikt maximaal één minuut een compacte lijst met mediaspelers. Bij elke voorvertoning leest Homey de actuele status van de betrokken spelers. Studio gebruikt deze aanpak ook wanneer je de Homey-editor vanuit Desktop opent.

Op Homey Diepenveen leverden 422 vergelijkingen dezelfde Sonos-voorvertoning op. Per reeks van 71 vergelijkbare aanvragen daalde het aantal aanroepen voor de volledige apparatenlijst van 72–91 naar 6–9. De meting via de beveiligde WebSocket-route gaf vergelijkbare reactietijden. In het totale appgeheugen was geen herhaalbare daling zichtbaar.

## Installatie

- Voor de basisverbinding is paneelfirmware 0.3.152 of hoger nodig. Voor directe Home Assistant-bediening van een Homey-paneel is minimaal 0.3.251 nodig. Dezelfde ondertekende paneelfirmware blijft aanbevolen.
- De Apple Silicon-app is met Apple Development ondertekend. De Mac-app is niet genotariseerd en de Windows-pakketten zijn ongetekend. [Installatiehandleiding](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/blob/main/Docs/INSTALLATIE.md)
- Vergelijk gedownloade bestanden met `SHA256SUMS.txt`.
