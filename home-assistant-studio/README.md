> Vervangen door de [native integratie voor Home Assistant](native/README.md). De proef hieronder blijft beschikbaar als historische documentatie en is niet de actuele installatieroute.

# Button+ Studio voor Home Assistant 0.1.0

Eerste afzonderlijke webversie van Button+ Studio. De scherm- en knopeditor, bibliotheek, preview en paneelcompiler komen uit Studio Desktop. De webversie bewaart eigen ontwerpen en instellingen in `/data`. Een nieuwe installatie begint met een demopaneel.

Je kunt Home Assistant-entiteiten kiezen als schermbron of als knopactie. Voor aan/uit, omschakelen, scènes, scripts en Home Assistant-knoppen gebruik je in het actieveld **Send to → Home Assistant**. Het veld staat onder het bestaande actietype **Home Assistant / MQTT**. Voor een schermwaarde kies je **Source → Home Assistant**. Enkelklik, dubbelklik, driedubbelklik en lang indrukken gebruiken dezelfde keuzelijst. Voor schermwaarden leest de dienst alleen gekozen entiteiten periodiek opnieuw. De eerste versie gebruikt de Home Assistant REST API. Dimmen, toevoegen van Button+ als apart Home Assistant-apparaat en synchronisatie tussen de drie Studio-edities vallen buiten deze versie.

## Home Assistant Container (Docker)

Het installatiepakket bevat een compleet buildcontext. Vanuit de bronmap van dit project kun je het opnieuw samenstellen met `node home-assistant-studio/stage.cjs`. In het uitgepakte installatiepakket is deze stap al gedaan.

Maak in de map van het pakket een lokaal bestand `.env` met een uniek wachtwoord en, voor fysieke panelen, het IPv4-adres waarmee panelen de machine met Docker kunnen bereiken:

```text
BUTTONPLUS_WEB_PASSWORD=vervang-dit-door-je-eigen-lange-wachtwoord
BUTTONPLUS_PANEL_ADDRESS=192.168.1.10
BUTTONPLUS_PANEL_NETMASK=255.255.255.0
```

Start `docker compose up -d --build`. Open [Studio op poort 8099](http://127.0.0.1:8099) vanaf dezelfde computer. Meld je aan als `studio` met het zojuist ingestelde wachtwoord. Open **Home Assistant settings**. Voer het adres in waarop de Studio-container Home Assistant kan bereiken en maak in het Home Assistant-profiel een langlevend toegangstoken aan. Als Home Assistant op dezelfde Mac via poort 8123 bereikbaar is, probeer dan `http://host.docker.internal:8123`. Studio bewaart het token in het eigen volume en neemt het niet op in Studio-ontwerpback-ups.

Voor één fysieke Button+ opent TCP-poort 49879 het beveiligde paneeltransport op het opgegeven LAN-adres. Kies **Add panel**, zoek het paneel of voer zijn IP-adres in en volg de netwerkkoppeling. De vijftekencode vereist Studio-firmware **0.3.138 of nieuwer**. Het pakket bevat **0.3.139** voor ondersteunde netwerkupdates. Voor eerste USB-installatie en USB-herstel gebruik je Studio Desktop. Gebruik voor deze eerste proef een vrij testpaneel. Een bestaand Homey-paneel blijft bij zijn huidige controller.

## Home Assistant OS

Pak het installatiepakket uit en kopieer de complete map `buttonplus_studio` naar de gedeelde map `/addons` van Home Assistant OS, bijvoorbeeld via Samba. Herlaad de appwinkel, kies **Button+ Studio** onder lokale apps en installeer de app. Start haar en kies **Open webinterface** of zet **Tonen in zijbalk** aan. De app gebruikt de Supervisor-verbinding naar Home Assistant. Voor deze opzet is er geen handmatig toegangstoken nodig. De app gebruikt het hostnetwerk voor het paneeltransport en stelt de webinterface via Ingress beschikbaar.

Deze release is op Home Assistant Container getest. Installatie via de appwinkel en Ingress op Home Assistant OS plus het koppelen en plaatsen op een fysiek paneel zijn nog niet in deze editie beproefd.

## Onderhoud

Het bronbestand `stage.cjs` haalt de editor en het paneelgedeelte op uit Studio Desktop en past uitsluitend de kopie van deze editie aan. De webbrug, de koppeling met Home Assistant en de installatiemetadata staan in `buttonplus_studio/`. De oorspronkelijke Homey-, Desktop- en firmwarebestanden worden niet aangepast. Er is geen nieuw firmwareprotocol. De meegeleverde firmwarehandleidingen zijn overgenomen. De bovenstaande stappen beschrijven de afwijkende installatie en koppeling van de Home Assistant-editie.

Voer de adaptertests uit met `node --test home-assistant-studio/tests/*.test.cjs` vanaf de projecthoofdmap.
