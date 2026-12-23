# Button+ Studio installeren, bijwerken en herstellen

**[Naar de Quickstart voor Mac, Windows, Homey en Home Assistant](INSTALLATIE.md)**

[Home Assistant](#home-assistant) · [Homey](#homey) · [Paneel koppelen](#paneel-koppelen) · [Updates](#updates) · [Herstel](#herstel)

## Home Assistant

### Via de Marktplaats

Vanaf Home Assistant 2026.11 kun je Button+ Studio rechtstreeks in Home Assistant installeren.

1. Open **Instellingen → Marktplaats → Toevoegen via link**.
2. Kopieer dit adres naar het veld **GitHub-link** en kies **Toevoegen**.

   ```text
   https://github.com/matiediep/buttonplus-studio-home-assistant
   ```

3. Koppel je GitHub-account als daarom wordt gevraagd en kies **Opnieuw proberen**. Vraagt de Marktplaats om een type? Kies **Integratie**.
4. Open **Button+ Studio → Installeren → Instellen**. Open daarna **Button+ Studio** in de zijbalk.

### Met een ZIP-bestand

1. Open de [Quickstart](INSTALLATIE.md) en klik op **Download voor Home Assistant**. Pak de inhoud uit in de configuratiemap van Home Assistant, onder `custom_components/buttonplus_studio/`. In die map moeten `manifest.json` en `www/` direct zichtbaar zijn.
2. Herstart Home Assistant. Kies **Instellingen → Apparaten en diensten → Integratie toevoegen → Button+ Studio** en vul het lokale IPv4-adres van Home Assistant in.

Gebruik je Docker of aparte netwerken? Controleer de [lokale netwerkpoorten](../home-assistant-studio/native/README.md#handmatige-installatie).

## Homey

Open de [Homey-testpagina](https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/), klik op **Installeren** en kies je Homey. Open de app via **Meer → Apps → Button+ Studio**.

## Paneel koppelen

- **Nieuw paneel** — Open in Homey of Home Assistant **Info → Snelstartgids → Ga verder in Button+ Studio Desktop**. Opent Desktop niet? Kopieer de installatielink en kies in de USB-wizard **USB-installatielink plakken…**. De link is vijf minuten geldig.
- **Studio-firmware staat al op het paneel** — Controleer of het paneel op je lokale netwerk zit en druk tweemaal kort op **CONFIG**. Kies **Paneel toevoegen** in Studio of **Apparaten → Nieuw apparaat → Button+ Studio** in Homey. Vul het IP-adres en de vijftekencode in. Bestaat het apparaat al in Homey? Kies **Repareren**.

Een paneel heeft één directe controller. Bij een overstap vervangt de nieuwe controller de vorige.

## Updates

| Wat wil je bijwerken? | Zo doe je dat |
| --- | --- |
| Desktop | Open **Configuratie → App-updates → Nu controleren** en kies **Bijwerken**. Kies eerst **Bèta** voor testversies. |
| Homey | Klik op de [Homey-testpagina](https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/) opnieuw op **Installeren** en kies dezelfde Homey. |
| Home Assistant via de Marktplaats | Ga naar **Instellingen → Updates** en herstart na installatie. Voor bèta’s schakel je eerst op de Marktplaats-apparaatpagina van Button+ Studio de entiteit **Pre-release** in en zet je de schakelaar aan. |
| Home Assistant via ZIP | Vervang de bestanden in [dezelfde map](#met-een-zip-bestand) en herstart Home Assistant. |
| Paneelfirmware | Open in de Studio-app die het paneel beheert **Configuratie → Firmware**. Kies je paneel, laat **Meegeleverde firmware** geselecteerd en klik op **Bijwerken**. Laat het paneel aangesloten tot Studio de herstart bevestigt. |

## Herstel

**Alleen je ontwerp terugzetten?** Importeer het JSON-bestand via **Configuratie → Beheer → Reservekopie**. Controleer het concept en kies **Plaatsen**.

**Het hele paneel herstellen?** Sluit het paneel met een USB-C-datakabel aan en open in Desktop **Configuratie → Firmware → Firmware herstellen**.

- Kies **USB-paneelback-up terugzetten** en selecteer de map met `flash-full.bin` van ditzelfde paneel. **Dit vervangt ook de firmware, wifi-instellingen en koppeling.**
- Kies **Oorspronkelijke leveranciersback-up terugzetten** als je terug wilt naar de originele installatie van Button+.

Laat de kabel aangesloten tot de wizard klaar is.
