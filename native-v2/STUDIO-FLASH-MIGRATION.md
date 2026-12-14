# Eenmalige overstap naar Studio-flashindeling

Geldt voor Button+ V2/ESP32-S3 met 16 MiB flash, twee bevestigbare Studio-slots
op de oude indeling en een volledige, geverifieerde leveranciersback-up
van dezelfde MAC. De automatische update gebruikt 0.3.240 als overgangsfirmware en eindigt op 0.3.244. Normale firmware vanaf
0.3.239 kan beide indelingen gebruiken, vergroot LittleFS naar 6 MiB en
bevat de migratieopdracht niet.

## Indeling voor en na

| Regio | Oude indeling | Nieuwe indeling |
| --- | --- | --- |
| Bootloader, tabel, opstartselectie | onder `0x10000` | dezelfde adressen |
| Leveranciersfirmware | `0x10000`, 2 MiB | opgenomen in Studio app1 |
| Studio app1 | `0x210000`, 2 MiB | `0x10000`, 3 MiB |
| Studio app2 | `0x810000`, 2 MiB | `0x310000`, 3 MiB |
| Leveranciersinstellingen en bestanden | `0x410000–0x613fff` | opgenomen in Studio app2 en 16 KiB gewiste uitlijning |
| Studio-instellingen en oudere opslag | `0x614000–0x80ffff` | dezelfde adressen |
| Studio LittleFS | `0xa10000`, 4 MiB | `0x810000`, 6 MiB |

De oude leveranciers-partitietabel, originele bootloader, firmware, opstartmetadata,
NVS en SPIFFS worden samen bewaard in het volledige 16 MiB-bestand
`flash-full.bin`. Bewaar ook het manifest waarin de MAC en SHA-256 staan.
Een leveranciersdownload herstelt fabrieksfirmware, maar bevat de
oorspronkelijke instellingen van het paneel niet.

## Bijwerken via wifi

Open het paneel in Studio Desktop, Homey of Home Assistant en kies
**Paneelinstellingen → Firmware updaten → Bijwerken**. Studio leest de actieve
firmware, de MAC en de slotgrootte via de beveiligde paneelverbinding uit.
Studio vraagt bij de oude indeling alleen om de oorspronkelijke
leveranciersback-up als er nog geen gevalideerde back-up bekend is.
Selecteer dan de betreffende map en laat Studio verdergaan. Het volledige
flashbestand blijft lokaal. Studio bewaart per MAC de gecontroleerde SHA-256.

Studio bevestigt eerst de ondertekende overgangsfirmware 0.3.240, start de
migratie, controleert het nieuwe 3 MiB-slot en het actieve ontwerp en
installeert 0.3.244 automatisch. Een paneel met de nieuwe indeling gaat
rechtstreeks naar 0.3.244. Laat het paneel aanstaan tijdens de herstarts. De
actieve app is daarna 0.3.244. Op een zojuist gemigreerd paneel blijft
0.3.240 in het terugvalslot tot de volgende normale firmware-update.

## USB-noodbeeld

Kies op een paneel met leveranciersfirmware **Button+ Studio installeren via USB**.
Desktop leest en verifieert de volledige oorspronkelijke flash en bewaart de
back-up op de Mac. Het meegeleverde pakket schrijft **0.3.244** rechtstreeks
naar beide Studio-slots op de nieuwe indeling. Bij de eerste start maakt
Studio 6 MiB LittleFS aan en kan het paneel opnieuw worden gekoppeld.
Voor geforceerd USB-herstel op de oude indeling is 0.3.239 apart beschikbaar.

1. Als de omschakeling mislukt, lees zo nodig de huidige 16 MiB-flash via
   ESP32-S3 USB-downloadmodus uit als reguliere Studio USB-back-up. Het
   noodbeeld kan ook uit een eerdere volledige Studio-back-up worden opgebouwd.
   De voorbereiding gebruikt bij een onderbroken kopie het flashjournaal om
   de nog niet verplaatste ontwerpblokken uit hun oorspronkelijke adres te lezen.

   ```sh
   node standalone-studio/scripts/prepare-studio-usb.cjs STUDIO_BACKUP LEVERANCIERSBACKUP \
     native-v2/build-studio/partition_table/partition-table.bin Studio-0.3.244.bpf NIEUWE_MAP
   ```

2. Kies in Studio Desktop **USB-paneelback-up terugzetten** en kies de in
   stap 1 gemaakte map. Studio controleert de MAC en verifieert de volledige
   geschreven flash.

De firmware schrijft eerst een geverifieerde app naar het nieuwe slot A
en maakt de opstartselectie geldig onder beide partitietabellen. Daarna
vervangt ze de tabel. Een stroomonderbreking tijdens het wissen of schrijven
van die ene sector vereist USB. Na de eerste boot verplaatst de overgangsfirmware
LittleFS per sector met een voortgangsbitmap in flash en stelt ze
het tweede Studio-slot samen. De normale firmware vergroot het
verplaatste bestandssysteem bij het opstarten naar 6 MiB. De migratiecode
staat alleen in het overgangsprofiel.

## Terug naar de eigen leveranciersomgeving

Kies via USB **Oorspronkelijke leveranciersback-up terugzetten** met de oorspronkelijke
USB-back-up. Als de leveranciersregio’s zijn overschreven, wordt het
volledige beeld teruggeschreven en geverifieerd. Dit geldt ook als
overgangsfirmware 0.3.240 het leveranciersslot al heeft gewist of
overschreven en de oude partitietabel nog actief is. De herstelknop is
ook beschikbaar als het paneel offline is. Dezelfde geverifieerde
back-up kan ook via **Volledige paneelback-up terugzetten** worden gebruikt.
Maak vóór het terugzetten een nieuwe Studio-back-up als dat ontwerp later
terug moet. De keuze voor een actuele leveranciersdownload is een
fabrieksinstallatie.

## Buildprofielen

- `bash native-v2/build.sh migration 0.3.240` bouwt de eenmalige overgang
  met ondersteuning voor de oude en de nieuwe indeling.
- `bash native-v2/build.sh studio 0.3.244` bouwt de normale release en
  genereert de Studio-only partitietabel voor de USB-installer.
- Voor beide is de bestaande `BUTTONPLUS_OTA_PUBLIC_KEY` nodig. Onderteken
  de applicatie met `native-v2/tools/prepare-ota.py release`.

Flash deze buildbestanden via de geverifieerde procedure hierboven.
De standaard `idf.py flash`-opdracht bewaart de paneeldata niet.
