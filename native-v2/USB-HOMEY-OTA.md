# Button+ V2 installeren via USB en daarna bijwerken via Homey

Het USB-pakket installeert Studio 0.3.69 in `app1` en maakt `app2` beschikbaar voor de eerstvolgende update. De originele applicatie blijft in `app0`. De eenmalige installatie vervangt de bootloader en schrijft een partitietabel met één extra partitie. De bestaande partitie-adressen blijven gelijk. De bootloader en partitietabel worden tijdens Homey-updates alleen gelezen.

| Adres | Bestand | Functie |
| --- | --- | --- |
| `0x0000` | `bootloader.bin` | ESP-IDF-bootloader met proefstart, terugval en watchdog |
| `0x8000` | `partitions.bin` | Bestaande tabel met extra `app2` vanaf `0x810000` |
| `0x210000` | `studio-app1.bin` | Eerste Studio-versie met Homey-updatefunctie |
| `0xa000` | `otadata-app1.bin` | Initiële selectie van Studio in `app1` |

## Eenmalige installatie

Deze stappen zijn uitgevoerd op het testpaneel. Gebruik per volgend paneel een eigen verse back-up en installatiemap.

1. Zet de V2 in USB-downloadmodus. Lees met esptool de chip, MAC, flashgrootte en eFuse-informatie uit. Ga uit van de geverifieerde ESP32-S3 met 16 MiB flash, Secure Boot uit en flashversleuteling uit. Bewaar een verse volledige flashback-up per paneel, met MAC-adres en SHA-256. De eerste 16 MiB lees je uit met `read-flash 0 0x1000000 PANEL-BACKUP.bin`.
2. Maak met de build en die back-up het installatiemapje voor dat paneel. De tool controleert de bestaande partitie-indeling, dat ruimte voor `app2` leeg is en dat het Studio-image past. Hij bewaart ook de originele bootloader, partitietabel en een opstartselectie voor de leveranciersfirmware. Plaats deze bestanden bij de back-up van het juiste paneel.

   ```sh
   python3 native-v2/tools/prepare-ota.py usb native-v2/build-ota PANEL-BACKUP.bin INSTALLATIEMAP
   ```

3. Controleer het MAC-adres en de hashes uit `manifest.json`. Voer vanaf de projectmap uitsluitend de volgende schrijfopdracht uit. Gebruik de werkelijke seriële poort voor `PORT`. De standaardopdracht `idf.py flash` kiest `app0` als applicatieadres en overschrijft de leveranciersfirmware.

   ```sh
   esphome-v2/.venv/bin/esptool --chip esp32s3 --port PORT write-flash \
     0x0 INSTALLATIEMAP/bootloader.bin \
     0x8000 INSTALLATIEMAP/partitions.bin \
     0x210000 INSTALLATIEMAP/studio-app1.bin \
     0xa000 INSTALLATIEMAP/otadata-app1.bin
   ```

4. Controleer dat Studio 0.3.69 uit `app1` draait en dat het paneel reageert op knoppen, schermen, wifi en MQTT. Configureer wifi en koppel het paneel in Homey als dit de eerste Studio-installatie op dat paneel is. Controleer bij de eerste hardwareproef ook via USB dat `app0` byte voor byte overeenkomt met de verse back-up.

In [het voorbereide pakket](output/usb-ota-0.3.69/manifest.json) zitten de bestanden voor de bekende indeling uit de bestaande USB-back-up. De originele herstelbestanden in dat pakket horen bij die back-up. Gebruik voor een echt paneel een verse uitlezing en de daaruit gemaakte installatiemap.

## Volgende versies vanuit Homey

Bouw een nieuwere versie met dezelfde publieke sleutel die in de USB-versie zit. Onderteken het applicatiebestand lokaal. Homey ontvangt het ondertekende `.bpf`-bestand. Bewaar de privésleutel in de afgeschermde lokale map en maak er een beveiligde reservekopie van. Verlies van de sleutel vereist een nieuwe USB-installatie voordat je weer eigen pakketten kunt ondertekenen voor deze panelen.

```sh
BUTTONPLUS_OTA_PUBLIC_KEY="$PWD/backups/buttonplus-ota-signing/public.pem" \
  bash native-v2/build.sh ota 0.3.139
python3 native-v2/tools/prepare-ota.py release \
  native-v2/build-ota/buttonplus-native.bin \
  backups/buttonplus-ota-signing/private.pem Studio-0.3.139.bpf
```

Open in de aangepaste Studio-app **Configuratie → Firmware**, kies het paneel, selecteer het bestand en klik op **Update starten**. Het paneel controleert de handtekening, schrijft alleen naar het andere Studio-slot en controleert de opgeslagen bytes voordat de opstartselectie wijzigt. Het paneel herstart voor één proefstart. Studio meldt succes zodra de geselecteerde versie met het verwachte slot definitief is bevestigd en teruggelezen.

Studio verstuurt het pakket in blokken van maximaal 4096 bytes via WSS. Vanaf firmware 0.3.140 verzamelt en verifieert het paneel het hele bestand in PSRAM voordat het het inactieve slot wist en schrijft. Een onderbreking vóór die stap geeft de tijdelijke buffer vrij. De paneelfirmware verifieert de handtekening en het volledige image voordat de opstartselectie wijzigt. Na de herstart bevestigt Studio de proefstart via dezelfde WSS-verbinding. Installeer bij een paneel met een oude verbinding de actuele Studio-firmware via USB en koppel opnieuw met de vijftekencode.

## Ontwerpen en herstelconfiguratie

Ontwerpplaatsing, iconen en het teruglezen van de herstelconfiguratie verlopen via WSS. Tijdelijke HTTP-diensten zijn beschikbaar voor wifi-instelling en de eerste Studio-koppeling.

## Herstel en eerste hardwareproef

- Bij een afgebroken overdracht, ongeldige handtekening of beschadigde inhoud blijft de bestaande opstartversie actief. De nieuwe versie wordt pas geselecteerd na verificatie op het paneel.
- Als de proefversie crasht of de watchdog een vastloper reset, kiest de bootloader weer de vorige bevestigde Studio-versie. Studio controleert de initialisatie van hardware, weergave, opslag en netwerk. Als Homey de proefstart binnen 90 seconden niet kan bevestigen, maakt het paneel de proef ongeldig en herstart het. Studio bevestigt via de updateverbinding van het paneel.
- Test op het eerste fysieke paneel een geslaagde update van `app1` naar `app2` en van `app2` naar `app1`. Forceer daarna een onvolledige overdracht, een herstart tijdens de onbevestigde proef en het uitblijven van Homey-bevestiging. Controleer telkens de draaiende versie, het slot, het ontwerp en de livewaarden via WSS. Voor nieuwe firmwareversies moet gedeelde opslag ook leesbaar blijven door de vorige versie.
- Voor herstel naar leveranciersfirmware via USB schrijf je alleen de drie originele herstelbestanden uit de installatiemap van dat paneel. De ESP32-S3 USB-downloadmodus biedt ook toegang als de geprogrammeerde bootloader zelf onbruikbaar is.

  ```sh
  esphome-v2/.venv/bin/esptool --chip esp32s3 --port PORT write-flash \
    0x0 INSTALLATIEMAP/restore-vendor-bootloader.bin \
    0x8000 INSTALLATIEMAP/restore-vendor-partitions.bin \
    0xa000 INSTALLATIEMAP/restore-vendor-app0.bin
  ```

[ESP-IDF-documentatie over veilige OTA en terugval](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-reference/system/ota.html)

## Uitgevoerde hardwareproef

Op 21 november 2026 startte Panel 1 na de USB-installatie met Studio
0.3.69 uit app1. Homey Pro Diepenveen met Studio 0.1.126 verstuurde
een normaal firmwarepakket. Het paneel startte 0.3.70 uit app2 en
Homey bevestigde de proef. De configuratie-identificatie bleef gelijk.

De ondertekende testversie 0.3.71 reset zichzelf bij de eerste proefstart.
Homey rapporteerde de terugval en het paneel startte zelfstandig opnieuw
met 0.3.70 uit app2. De USB-uitlezing daarna bevestigde dat app1
`ABORTED` was, app2 `VALID` bleef en de volledige originele app0
byte voor byte overeenkwam met de back-up van vóór installatie.
De testversie is alleen bedoeld voor de terugvalproef.

De eerste draadloze overdracht duurde enkele minuten. De gecorrigeerde
Studio-app biedt de bestandskiezer in **Configuratie → Firmware**.

## Desktop-herinstallatie vanaf 0.3.16

De bovenstaande losse migratietool blijft bedoeld voor een eerste installatie met leeg app2-vak. De Desktop-USB-installer kan vanaf 0.3.16 daarnaast een geldige eerdere Studio-image in app2 herkennen na terugzetten naar leveranciersfirmware. Hij bewaart dit hele vak, inclusief eventuele ontwerpgegevens aan het einde, en controleert het na schrijven met SHA-256. Hij schrijft of wist app2 niet. Onbekende of beschadigde inhoud blijft geblokkeerd. Kies in Desktop het gewenste ondertekende .bpf-bestand; de oorspronkelijke leveranciersapplicatie en data blijven beschermd.
