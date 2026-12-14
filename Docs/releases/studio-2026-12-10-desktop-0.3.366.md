# Button+ Studio

Deze onderhoudsrelease volgt op de [stabiele release van 9 december](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/releases/tag/studio-2026-12-09-desktop-0.3.365).

| Onderdeel | Versie |
| --- | --- |
| Studio Desktop voor macOS Apple Silicon en Windows x64 | 0.3.366 |
| Studio voor Homey | 0.1.696 |
| Studio voor Home Assistant | 0.1.250 |
| Ondertekende paneelfirmware | 0.3.306 |
| Overgangsfirmware voor panelen met 2 MiB-slots | 0.3.280 |

## Opgelost

- **Firmware bijwerken vanuit Desktop.** De firmwareweergave en netwerkupdate gebruiken hetzelfde gebundelde pakket voor rechtstreeks gekoppelde panelen. Bij Homey-panelen toont Desktop welk pakket Homey aanbiedt als het paneel al nieuwere firmware draait. [#9](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/issues/9)
- **Desktop koppelen aan Home Assistant.** Verbinden en panelen vernieuwen proberen een ongewijzigd ontwerp niet meer op te slaan. Als er wel wijzigingen wachten en opslaan mislukt, toont Studio die fout voordat het koppelt. [#11](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/issues/11)
- **Achtergronden uploaden.** De editor gebruikt de bestaande opslaggrens van het volledige ontwerp. De oude, lagere grens kon een derde hoofdschermachtergrond al weigeren. [#12](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/issues/12)
- **Studio via lokaal HTTP.** Achtergronden, groepen, sjablonen, pagina’s en andere editoronderdelen kunnen hun ID ook aanmaken wanneer de browser Studio via een lokaal HTTP-adres opent.

## Installatie en compatibiliteit

- Voor de basisverbinding is paneelfirmware 0.3.152 of hoger nodig. Voor directe Home Assistant-bediening van een Homey-paneel is minimaal 0.3.251 nodig. Firmware 0.3.306 blijft de aanbevolen versie. De softwarefixes vereisen geen nieuwe paneelfirmware.
- Bestaande ontwerpen en koppelingen gebruiken dezelfde opslag, revisiecontrole en paneelprotocollen. De meegeleverde firmware en overgangspakketten zijn ongewijzigd ten opzichte van de vorige release. Dit telt niet als een nieuwe eindfirmware-upgrade.
- De Apple Silicon-app is met Apple Development ondertekend en is niet genotariseerd. De Windows-pakketten zijn ongetekend. [Installatiehandleiding](https://github.com/matiediep/buttonplus-alternative-firmware-homey-standalone/blob/main/Docs/INSTALLATIE.md)
- Vergelijk gedownloade bestanden met `SHA256SUMS.txt`.
