# Vierbyte-tekst op Button+ en kosten van emoji

[Issue 2](https://github.com/matiediep/buttonplus-studio/issues/2) beschrijft een agendatitel van 23 bytes die een compleet waardepakket blokkeerde. De voorbeeldtitel `Demo: 🎅🏻 testdata` bevat twee codepunten van vier bytes. Firmware 0.3.389 bewaart beide. Die versie toont hiervoor twee vraagtekens. Vanaf 0.3.393 kan het paneel de complete combinatie in kleur tonen.

## Stap 3 in firmware 0.3.393

Homey, Desktop en de native Home Assistant-integratie leveren dezelfde lokale bibliotheek van 2.284.025 bytes. De eigenaar leest per aanvraag één tegel op een vaste positie. Het paneel vraagt alleen het volgnummer van de emoji op. De omringende tekst blijft op het paneel. De bestaande versleutelde HTTP-verbinding gebruikt [twee eigen berichten](Firmware-Developer-Reference.html#emoji-tiles). Een verzoek bevat 15 bytes en het antwoord 575 bytes vóór versleuteling en HTTP.

De index in flash bevat 48.877 bytes tekst en 7.926 bytes posities. De 64 tegels van 32 × 32 pixels gebruiken samen hoogstens 35 KiB PSRAM. Daar komen de administratie en de bestaande tekstmaskers bij. Een masker bewaart per getekende emoji een tijdelijke kopie van 560 bytes plus positie en verwijzing, zodat een scrollende titel geldig blijft bij vervanging van een tegel. De cache schrijft geen flash. De weergave kiest de langste volledige reeks binnen de bestaande veldgrens. Bij meer dan 64 verschillende zichtbare emoji blijven de overige tijdelijk vraagtekens.

Een onderbroken aanvraag wordt opnieuw geprobeerd zolang de tegel nodig is. Het paneel controleert het ontwerp en de aanvraag bij ontvangst. Een nieuw ontwerp of een herstart leegt de cache. De hosttest controleert alle 3.963 posities, samengestelde tekens, de kleurweergave, verouderde antwoorden en vervanging. In 0.3.392 kon het hoofdscherm een eerder getekend vraagteken hergebruiken nadat Studio de afbeelding had geleverd. De schermvergelijking zag alleen de ongewijzigde tekst. Vanaf 0.3.393 vallen schermen met herkende emoji buiten deze optimalisatie. De gewone pixelvergelijking beperkt het SPI-verkeer nog steeds tot de gewijzigde gebieden. De editor gebruikt de lokale emojiweergave van de browser.

De bron voor versie 1 is `homey-app/lib/native/emoji-v1.bin`. Draai `python3 scripts/sync-emoji.py` om de index en de twee andere edities te reproduceren. Het bestand begint met vier u32 LE-waarden voor de zijde, het aantal reeksen, de lengte van de teksttabel en het aantal tegels. Daarna volgen per reeks twee u16 LE-waarden voor de tekstpositie en het nulgebaseerde tegelnummer, vervolgens de nulgescheiden UTF-8-reeksen met afsluitende nul en vanaf byte 64.745 de tegels. Wijzig de volgorde binnen versie 1 nooit.

## Praktijkmeting op ESP32-S3 met 0.3.393

Homey 0.1.799 leverde de afbeeldingen via wifi. De Homey-, Desktop- en Home Assistant-zenders schreven afwisselend een korte tekst met één emoji in hetzelfde zichtbare weerveld. De USB-console registreerde voor alle 64 nieuwe emoji eerst de tijdelijke tekst en vervolgens een tweede overdracht met gewijzigde pixels. De mediaan van verzenden tot de laatste schermoverdracht was 1.157 ms. Eén geweigerde HTTP-uitdaging is opnieuw aangevraagd. De tijd van de mislukte poging zit niet in de meting.

Met volle cache duurde de eerste weergave van negen nieuwe emoji mediaan 1.441 ms. Direct herhalen met een andere voorletter duurde mediaan 285 ms. De laatste tekenbewerking inclusief pixeloverdracht kostte respectievelijk 93,1 en 93,6 ms. De console meldde 64 toegewezen tegelbuffers met 35.840 bytes aan beelddata. De hardwarediagnose gaf op dat moment 6.198.480 bytes vrij PSRAM en 164.595 bytes vrij intern geheugen. De grootste vrije PSRAM-ruimte bleef 5.898.240 bytes. Bij vervanging werd een recent gebruikte emoji direct getoond en moest de oudste opnieuw worden opgehaald.

De metingen betreffen een hoofdscherm en één gekoppelde Homey. Ze verifiëren de pixeloverdracht, niet de visuele kwaliteit of een zelfstandige koppeling van de andere twee edities.

## Ontwerp en herstel in 0.3.389

- De firmware leest UTF-8 begrensd per veld. Hetzelfde leespad geldt voor de weergave, het hoofdscherm, de knoppen, waarderegels, meldingen en livewaarden. Ongeldige UTF-8, stuurtekens en afgebroken reeksen blijven geweigerd. De veldlengtes blijven in bytes. Er zijn geen nieuwe lettertypen, buffers per teken, SQL-aanroepen of opslagmigraties.
- Homey en Desktop passen de uitvoer van de ontwerpcompiler en livewaarden aan de doelversie aan. Home Assistant gebruikt dezelfde Desktop-compiler en een eigen Python-zender. Tot en met 0.3.388 vervangen de zenders elk vierbyte-codepunt in de schermtekst door een vraagteken. Bij gedelegeerde Home Assistant-waarden ontbreekt de paneelversie. Na een geïsoleerde 422 probeert de zender dan de oudere representatie. Zonder pakketondersteuning gebruikt hij deze direct. Verschillende sleutels met dezelfde vervanging kunnen op oude firmware samenvallen.
- De normale route blijft één geauthenticeerd verzoek per pakket van maximaal 100 velden en 4096 bytes. De firmware past alleen een volledig geldig pakket toe. Bij HTTP 422 delen de zenders het pakket op in kleinere groepen met nieuwe verzoek-ID’s en dezelfde ontwerptoken. Een enkel fout veld vergt bij 100 waarden maximaal 14 extra verzoeken voor isolatie. Elke oorspronkelijke groep heeft ruimte voor 24 extra verzoeken. Bij veel fouten kunnen groepen onbevestigd blijven. Rechten, adres, authenticatie en controle van de ontvangstbevestiging blijven gelijk. Time-outs, fouten in bevestigingen en 403 leiden niet tot opsplitsen.
- Alleen bevestigde waarden tellen als afgeleverd. Elke wachtrij onthoudt maximaal 100 geweigerde velden in het werkgeheugen. Een identieke waarde mag na 120 seconden weer mee met een normale update. Veranderde tekst mag direct mee. De foutmelding noemt het veld en de lengte, zonder de tekst zelf. Een nieuwe volledige synchronisatie haalt de actuele bronwaarden op. Opnieuw invoeren van de agenda is overbodig.

## Eerdere metingen voor stap 3

De ESP-IDF 5.5.7-testbuild voor ESP32-S3 is 2.226.032 bytes groot. In een Studio-slot van 3 MiB blijft 919.696 bytes vrij vóór eventuele extra ondertekeningsgegevens. De tabel vergelijkt voorbeelden per 100 tekens op 32 × 32 pixels. Afmetingen en kleur bepalen de opslag van ongecomprimeerde beelden. Een index, uitlijning, extra code, reeksen en varianten komen erbij.

| Methode | Opslag voor 100 | Extra geheugen tijdens de proef | Gemeten deelbewerking per teken op de Mac |
| --- | ---: | ---: | ---: |
| Monochrome vectoren | 23.340 B | 42.388 B piek plus 1.024 B uitvoer | 3,87 µs rasteren |
| Voorbereid 4-bits masker | 51.200 B | 512 B per masker indien gekopieerd | 0,85 µs mengen |
| Voorbereide RGBA-kleur | 409.600 B | 4.096 B per tegel indien gekopieerd | 0,84 µs mengen |
| Gecomprimeerde PNG-kleur | 211.618 B | 44.548 B piek plus 4.096 B uitvoer | 28,85 µs uitpakken, daarna mengen |

De metingen zijn deelbewerkingen met warme gegevens op een Apple M3 Max, met Clang -O2 en de mediaan van vijf reeksen van 10.000 bewerkingen. De vectorproef gebruikte fontTools en de eerste 100 beschikbare symbolen tussen U+1F300 en U+1FAFF in Apple Symbols. De firmwarebibliotheek stb_truetype rasterde de tekens. De kleurproef gebruikte de eerste 100 passende RGBA-PNG’s uit hetzelfde bereik in Apple Color Emoji en libpng. Het gaat om verschillende selecties. De maskers en RGBA-pixels zijn afzonderlijk naar een bestaande RGB565-buffer gemengd. De piekcijfers tellen de bijgehouden heapallocaties van de decoders. Stack, flashlezen, tekstindeling, compositie van combinaties en schermoverdracht zijn buiten de meting gehouden. Er zijn geen systeembestanden overgenomen.

Alleen al de 3.580 PNG’s van 32 pixels in de onderzochte kleurverzameling vragen samen 7.232.021 bytes. Ook de 20-pixelvariant vraagt 3.677.321 bytes. Geen van beide past in de vrije ruimte. De selecties van 100 passen qua ruwe omvang wel. Een tegel van 48 × 48 vraagt 2,25 keer zoveel ongecomprimeerde opslag als een tegel van 32 × 32.

**Advies voor een proef** — Begin met 100 monochrome maskers op één grootte. Ze kunnen direct uit flash worden gelezen en de tekstkleur volgen. Meet daarnaast een kleine selectie kleurenafbeeldingen als kleur belangrijk is. Leg per ondersteunde combinatie, ook voor huidtinten, vast welke tegel erbij hoort. Een lettertype alleen verzorgt die samenstelling niet. Gebruik voor distributie uitsluitend geschikt gelicentieerde bronnen.

De tijden in deze eerdere vergelijking zijn op een Mac gemeten. Meet vóór een keuze op het paneel de vrije interne heap, de grootste vrije blokken, PSRAM en de mediaan en p95 van de tekentijd met 0, 1 en 8 symbolen per regel. Test koude en warme cache, scrollende tekst, knopinvoer en meldingen tijdens updates. De controle van 0.3.389 betrof de testbuild, de firmware-hosttests, de Studio-tests en lokaal HTTP-verkeer. De fysieke schermen en de verwerkingstijden op hardware zijn nog niet geverifieerd.
