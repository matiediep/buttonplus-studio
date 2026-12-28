# Button+ Studio installeren

Kies hieronder de installatie- of updateroute voor je editie van Button+ Studio. Desktop kan zelfstandig werken en kan ook met Homey verbinden. Elk fysiek paneel heeft één directe controller.

## Als Studio een update adviseert

Controleer eerst welke Studio-app het ontwerp opslaat. Werkt Desktop met een gekoppelde Homey, open dan in Homey **Meer → Apps → Button+ Studio**. Controleer het versienummer en werk zo nodig de bestaande installatie bij via de testpagina hieronder. Gebruik in Home Assistant **Instellingen → Updates**. Als een reservekopie een functie vereist die Desktop nog niet kent, werk dan ook Desktop bij.

Een oude Homey-app kan soms geen versie of functielijst doorgeven. Studio toont dan een versie waarvan de ondersteuning bekend is. Laat je ontwerp open en probeer na het bijwerken opnieuw op te slaan. Controleer vervolgens de firmware van het gekozen paneel. Tekst passend maken vereist 0.3.350, media-afbeeldingen 0.3.351 en MQTT-afbeeldingen 0.3.355.

<a id="install-on-homey"></a>

## Button+ Studio voor Homey

### Via Homey Test of de App Store

Open de [testpagina van Button+ Studio](https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/) in je browser, klik op **Installeren** en kies je Homey. Voor een definitieve versie gebruik je de reguliere app-pagina zodra die op Live is gepubliceerd. Homey installeert nieuwe versies automatisch op het kanaal dat bij je installatie hoort. Wil je direct bijwerken, klik dan opnieuw op **Installeren** op de bijbehorende pagina en kies dezelfde Homey met je bestaande installatie. [Homey over app-updates](https://apps.developer.homey.app/app-store/updates)

### Handmatig via de Homey CLI

Je hebt een Homey Pro met Homey-software 12.9.0 of nieuwer nodig en een computer met Node.js 24 of nieuwer en npm.

1. Download of kloon de [openbare broncode](https://github.com/matiediep/buttonplus-studio) en open een terminal in de map `homey-app`. Raadpleeg de [Homey-bouwinstructies](../homey-app/README.md) voor de vereiste afhankelijkheden.
2. Voer deze opdrachten uit. Bij `homey login` meld je je aan met je Athom-account. Bij `homey select` kies je de Homey Pro waarop je Button+ Studio wilt installeren.

   ```sh
   npm ci
   npm install -g homey@4.6.4
   homey login
   homey select
   npm run install:homey
   ```

3. Controleer in Homey bij **Meer → Apps → Button+ Studio** of het versienummer overeenkomt met `homey-app/app.json`. Bij een bestaande installatie voer je dezelfde installatieopdracht uit op dezelfde Homey Pro, zodat de app wordt bijgewerkt.
4. Voor een nieuw paneel open je **Apparaten → Toevoegen → Button+ Studio → Button+ panel**. Zet het paneel op je lokale netwerk, druk twee keer kort op **CONFIG** en voer het IP-adres en de vijftekencode in. Open daarna de instellingen van de app om Button+ Studio te gebruiken.

[Homey CLI-documentatie](https://apps.developer.homey.app/the-basics/getting-started/homey-cli)

## Home Assistant

### Via de Marktplaats

Vanaf Home Assistant 2026.11. [Open Button+ Studio in Home Assistant](https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&repository=buttonplus-studio-home-assistant&category=integration). Koppel zo nodig je eigen GitHub-account en klik op **Opnieuw proberen**. Kies **Toevoegen → Installeren → Instellen**.

Je kunt de integratie ook vanuit **Instellingen → Marktplaats → Toevoegen via link** toevoegen. Plak `https://github.com/matiediep/buttonplus-studio-home-assistant` in het GitHub-veld en kies **Toevoegen**. Selecteer **Integratie** als de Marktplaats om een type vraagt. [Installatiestappen op GitHub](https://github.com/matiediep/buttonplus-studio-home-assistant#install-from-home-assistant-marketplace)

Open voor **bèta-updates** onder **Instellingen → Apparaten en diensten → Marktplaats** de apparaatpagina van Button+ Studio. Schakel de entiteit **Pre-release** in en zet daarna de schakelaar aan. Installeer de update via **Instellingen → Updates** en herstart Home Assistant. [Marktplaats-documentatie](https://www.home-assistant.io/integrations/marketplace/#keeping-installations-up-to-date)

### Handmatig installeren met een ZIP-bestand

1. Download `ButtonPlus-Studio-Home-Assistant.zip` bij de gewenste [openbare Home Assistant-release](https://github.com/matiediep/buttonplus-studio-home-assistant/releases). Pak de inhoud uit in `custom_components/buttonplus_studio` van je Home Assistant-configuratie. Bij Container staat `manifest.json` dan op `/config/custom_components/buttonplus_studio/manifest.json`, naast de map `www`. Als een ouder pakket zelf een map `custom_components/buttonplus_studio` bevat, gebruik dan de inhoud van die map.
2. Voor fysieke panelen moet het LAN-adres van Home Assistant vanaf het paneel bereikbaar zijn op TCP **49880** en **49881**. Publiceer die poorten op het lokale netwerk als je bij Docker portmapping gebruikt. Home Assistant moet het paneel op TCP **8081** en **8082** kunnen bereiken.
3. Herstart Home Assistant. Open bij een eerste installatie **Instellingen → Apparaten en diensten → Integratie toevoegen → Button+ Studio**. Studio kiest één geschikt netwerk automatisch. Zijn er meerdere, kies dan het netwerk van je paneel. Gebruik ✎ voor een vast adres. Bij Docker met portforwarding kies je het LAN-adres van de host en vink je de poortdoorschakeling aan. Klik in het koppelvenster op **Netwerkinstellingen van Button+ Studio** en kies **⋮ → Herconfigureer** om dit later te wijzigen. Controleer bij verschillende IP-adressen welk adres van Home Assistant vanaf het paneel bereikbaar is. Voor een update vervang je de bestanden in dezelfde map en herstart je Home Assistant. De bestaande integratieconfiguratie blijft behouden.
4. Open **Button+ Studio** in de zijbalk. Voor een nieuw paneel kies je **Add panel**. Druk twee keer kort op **CONFIG** en kies het gevonden paneel. Voer de vijftekencode in. Voor deze koppeling is Button+ Studio-firmware **0.3.152 of nieuwer** nodig. Als je wisselt van controller, vraagt Button+ Studio om bevestiging.

[Uitgebreide handleiding voor de native integratie](../home-assistant-studio/native/README.md) · [Home Assistant over de map voor aangepaste integraties](https://contributors.home-assistant.io/core/integrations/file-structure/#where-home-assistant-looks-for-integrations)

## Paneelfirmware

Voor de rechtstreekse Home Assistant-bediening van een Homey-paneel is minimaal paneelfirmware 0.3.251 nodig. De Storingen-lijst **Alles** vereist minimaal 0.3.333. Gebruik 0.3.334 om Homey-storingsafmeldingen ook na een herstart te behouden.

Het bestand `ButtonPlus-Studio-Firmware.bpf` bij de [Studio-release](https://github.com/matiediep/buttonplus-studio/releases) is het losse, ondertekende firmwarepakket. De Studio-pakketten van die release bevatten hetzelfde pakket.

### Een gekoppeld paneel bijwerken

Onder de header staat op elk Studio-scherm een oranje balk zolang paneelfirmware achterloopt. Met **Bekijk firmware** open je de firmware-instellingen. In Desktop meldt de balk ook beschikbare updates voor rechtstreeks gekoppelde Homey- en Home Assistant-installaties waarvan Studio de versie kan lezen. Installeer die updates in Homey of via **Instellingen → Updates** in Home Assistant. Het gekozen Desktop-updatekanaal bepaalt of de balk ook bèta’s meldt.

Studio toont bij het openen en bij schermwisselingen een overzicht als een gekoppeld paneel achterloopt. Met **Panelen bijwerken** werk je de bereikbare panelen één voor één bij. Vink overslaan aan om de aangeboden versie voor die panelen te verbergen. Zodra er een nieuwere versie is, verschijnt de melding weer. Studio vergelijkt de al geladen gegevens en controleert het ingestelde GitHub-firmwarekanaal dagelijks.

- **Button+ Studio Desktop, Homey en Home Assistant** — Open **Configuratie → Firmware**, kies het paneel en laat **Meegeleverde firmware** geselecteerd en klik op **Bijwerken**. Studio controleert de slotgrootte en voert een ondersteunde migratie automatisch uit vóór installatie van de definitieve firmware.
- **Van leveranciersfirmware naar Studio via USB** — Kies **Button+ Studio installeren via USB**. Desktop controleert het paneel. Alleen bij een eerste installatie vanaf de originele leveranciersfirmware gaat de wizard zonder volledige back-up verder.
- **Herstel via USB** — Open **Configuratie → Firmware → Firmware herstellen** in Desktop en sluit het paneel met een USB-datakabel aan.
- **Home Assistant als directe controller** — Gebruik **Configuratie → Firmware → GitHub** voor updates uit het aparte firmwarekanaal als je daarvoor leestoegang hebt. De knop **Bijwerken** gebruikt de meegeleverde firmware vanuit het lokale Studio-pakket.

In Studio Desktop kunnen Home Assistant-panelen onder **Panelen** zichtbaar zijn. Werk ze bij vanuit **Configuratie → Firmware** in de Button+ Studio-zijbalk van Home Assistant. De Desktop-editie verwijst voor deze panelen naar hun beheercontroller.

Voor de ondersteunde netwerkherindeling leveren de Studio-pakketten ook de ondertekende overgangsfirmware 0.3.280 mee. Een paneel met slots van 2 MiB op bijvoorbeeld 0.3.253 blijft bij zijn huidige controller gekoppeld. Kies de meegeleverde firmware zoals hierboven en laat het paneel de overgang en eindupdate voltooien. Eén klik op **Bijwerken** volstaat. De oude indeling duurt wat langer doordat het paneel een extra keer herstart en de ontwerpgegevens worden verplaatst. Voor deze netwerkherindeling is geen leveranciersback-up nodig. Studio bevestigt de nieuwe slotgrootte, het actieve ontwerp en de uiteindelijke firmwareversie. Een paneel met slots van 3 MiB slaat de overgang over. Raadpleeg de release-opmerkingen voor de geteste firmwarecombinaties.

Je kunt vóór een netwerkupdate een Button+ Studio-back-up van je ontwerp en instellingen maken. Houd Button+ Studio open en laat het paneel aangesloten tot Button+ Studio de herstart heeft bevestigd. Controleer daarna de versie in Button+ Studio of druk op het paneel één keer kort op **CONFIG** om de diagnose te openen. Een netwerkupdate accepteert alleen een hogere firmwareversie.

### Eerste installatie of herstel via USB

Stap met de USB-installatie eenmalig over van de originele leveranciersfirmware naar Button+ Studio-firmware. Kies **Bestaand paneel koppelen** als die firmware al werkt. Wil je dezelfde firmware opnieuw installeren, open dan de USB-wizard. Na de reservekopie vraagt Button+ Studio om bevestiging voor de herinstallatie.

Gebruik je Homey? Installeer dan eerst [Button+ Studio op Homey](https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/) als de app daar nog niet staat.

1. Open Button+ Studio Desktop op Mac of Windows. Sluit je **Button+-paneel** aan met een USB-datakabel en zet het paneel volgens de Button+-instructies in USB-downloadmodus.
2. Om een paneel opnieuw of voor het eerst in te richten kies je **Panelen → Paneel toevoegen → Button+ Studio installeren via USB**. Kies Homey, Home Assistant of Philips Hue. Staat je koppeling in een andere woning? Kies die onder **Andere woningen** en bevestig met **Doorgaan in** gevolgd door de woningnaam. De USB-wizard gaat daar verder met de opgeslagen koppeling. Voor herstel kies je **Configuratie → Firmware → Firmware herstellen**.
3. Kies **Verbinden en paneel controleren**. Vanaf Desktop 0.3.532 vervalt de back-up bij een herkende eerste installatie vanaf de originele Button+-firmware. Bij **Paneel toevoegen** wist Studio het volledige paneel, inclusief het oude ontwerp, wifi en koppelingen. Via **Terug naar de leveranciersversie** kun je later de officiële firmware met fabrieksinstellingen installeren. Zonder eerdere back-up kun je de vorige instellingen niet herstellen. Bij herinstallatie maakt Studio nog steeds een volledige back-up. Kies de firmware en klik op **Firmware uploaden naar Button+-paneel**. Volg de bevestiging in Button+ Studio. De statusregel toont de voortgang en meldt wanneer het paneel na de herstart is herkend.
4. Stel wifi in en laat de kabel aangesloten. Vanaf Desktop 0.3.533 koppelt **Paneel toevoegen** het paneel ook automatisch als er al Studio-firmware op stond. Kies voor automatische USB-inrichting firmware 0.3.214 of hoger. Bij een update of herstel met behoud van gegevens blijven de koppelingen behouden.
5. Na de firmwarecontrole krijgt een nieuw, leeg paneel automatisch het startontwerp van de gekozen installatie. Home Assistant gebruikt de beschikbare apparaten, Philips Hue de lampen en kamers van de gekozen Bridge en Zelfstandig de lokale functies van het paneel. Alleen als een woonplaats bekend is, neemt Desktop lokaal weer op.
6. Voeg na de USB-installatie het paneel als apparaat toe in **Homey**. Open **Apparaten → Nieuw apparaat → Button+ Studio → Button+-paneel**. Kies binnen 110 seconden **Button+ [paneel-ID] · Button+ Studio Desktop**. Homey koppelt het nieuwe paneel en plaatst automatisch de standaardconfiguratie. Sluit de USB-wizard. Het paneel verschijnt automatisch in Desktop onder **Panelen** bij dezelfde Homey. Je hoeft geen API-sleutel, IP-adres of paneelcode in te voeren. Een al geregistreerd paneel wordt herkend aan het MAC-adres.
7. Voor **Home Assistant** installeer je eerst Button+ Studio via de Marktplaats. Kies in de USB-wizard je Home Assistant-installatie. Bij een nieuwe Desktop-koppeling zoek je het adres en gebruik je een toegangstoken uit **Profiel → Beveiliging**. Desktop plaatst het startontwerp via Home Assistant. Start je vanuit de Home Assistant-zijbalk? Bevestig het adres in Desktop en kies na het koppelen **Home Assistant openen**. Laat Button+ Studio in de zijbalk open voor de automatische plaatsing.
8. Voor **Philips Hue** controleer je vooraf of je een lamp via de Bridge kunt bedienen en of het paneel een knopmodule heeft. Kies de Bridge in de wizard. Druk bij de eerste koppeling op de Bridge-knop zodra de blauwe ringen verschijnen. Desktop plaatst het startontwerp automatisch op een nieuw, leeg paneel. Open het daarna onder **Panelen**.
9. Voor handmatig koppelen aan Homey of Home Assistant druk je, zodra het paneel op wifi zit, twee keer kort op **CONFIG** en voer je de vijftekencode in bij de gewenste controller. Gebruik **Repareren** in Homey als het apparaat daar al bestaat. De instelhotspot blijft beschikbaar voor handmatige wifi-instelling.

Vanaf firmware **0.3.216** toont een leeg paneel na de wifi-installatie het Button+-icoon en **Create your first config in Button+ Studio**. De knoppenbalken zijn leeg en de leds voor en achter blijven uit, ook tijdens de eerste wifi-installatie. Zodra Studio een ontwerp plaatst, neemt dat de schermen en verlichting over.

Vanaf firmware **0.3.217** loopt onder het opstartlogo eenmaal een regenbooggolf langs de leds aan de voor- en achterkant. De animatie duurt drie seconden en stopt eerder bij een knopdruk. Daarna gaan de leds van een leeg paneel weer uit.

Vanaf Desktop **0.3.544** toont een volledige USB-installatie vijf stappen. Desktop bereidt het paneelgeheugen voor, uploadt de firmware, controleert de firmware, start het paneel opnieuw op en stelt de gekozen verbinding in. Het percentage in stap 2 loopt over de hele upload. Bij 100% volgen nog de eindcontrole, de herstart en de inrichting. Bij Homey voeg je vervolgens het aangeboden paneel als apparaat toe zodat Homey het startontwerp plaatst.

Bij herstel van de originele firmware of een paneelback-up geeft **3/5** nog steeds het derde van vijf geheugenblokken aan. Laat de USB-kabel aangesloten tot de wizard klaar is.

Studio Desktop zoekt bij het opstarten op de achtergrond naar wifi-netwerken in de buurt. Als er nog toestemming nodig is, kan macOS of Windows bij het opstarten om locatietoegang vragen. Ontbreekt de toestemming, kies dan in de USB-wizard **Locatie-instellingen openen** en geef Button+ Studio Desktop toegang. Op de Mac zoekt Studio automatisch zodra de toestemming is verleend. Op Windows zoekt Studio opnieuw zodra je terugkeert uit de instellingen. Bij **Wifi instellen via USB** vult Studio de lijst twee minuten lang aan. Klik op een naam om het SSID-veld in te vullen. Kies een netwerk dat 2,4 GHz ondersteunt. De lijst bevat ook namen op andere frequenties. **Opnieuw wifi-netwerken zoeken** start een nieuwe zoekperiode en behoudt je invoer. Je kunt de netwerknaam ook zelf invullen. Met het oogje kun je het wachtwoord tonen en weer verbergen.

Zodra een leeg paneel aan standalone Desktop is gekoppeld, plaatst Button+ Studio automatisch het startontwerp met datum, tijd, paneeltemperatuur en, als een locatie bekend is, het weer voor die plaats.

Open **Configuratie → Firmware → Firmware herstellen** in Button+ Studio Desktop. Met **Terug naar de leveranciersversie** downloadt Studio de nieuwste stabiele Button+-firmware voor V2. Na een lokale back-up en je bevestiging wist Studio de hele paneelflash en schrijft en controleert het de officiële firmware en partitie-indeling. Studio start het paneel daarna automatisch opnieuw. Druk op **RESET** als het scherm zwart blijft. Zodra het leveranciersscherm verschijnt, stel je het paneel opnieuw in vanaf de fabrieksinstellingen. **Button+ Studio installeren via USB** opent dezelfde installatie als **Paneel toevoegen**.

Na een USB-installatie koppelt Studio een bekend paneel opnieuw op basis van het volledige MAC-adres. Bij een leeg paneel plaatst Studio het standaardontwerp en bewaart het eerdere ontwerp als concept. Voor een Homey-paneel doet Homey de koppeling en plaatsing met het bestaande apparaat.

Bij een offline Homey blijft de opgeslagen paneelkaart zichtbaar. Open **Configuratie → Koppelingen → Homey → Opnieuw verbinden** om een Homey-verbindingscode in te voeren. Vanaf Studio-firmware **0.3.220** sluit het diagnosescherm bij het starten van de koppeling of het plaatsen van het eerste ontwerp. Een gewone paneelknop sluit Diagnose of het wachtende koppelscherm. Bij een leeg paneel zie je daarna weer het scherm voor de eerste configuratie. Druk tweemaal kort op CONFIG om de koppelmodus opnieuw te openen.

**USB-paneelback-up terugzetten** zet de volledige flash terug naar het moment van de back-up. Kies de map met de volledige USB-back-up van hetzelfde paneel. In die map staan `flash-full.bin` en de bijbehorende back-upgegevens. Studio controleert het paneel en bewaart de huidige flash voordat je bevestigt. De firmware, partitie-indeling, het ontwerp, wifi en de koppeling worden samen teruggezet. Een Studio-ontwerpexport kun je via de gewone back-upfunctie importeren.

Voor een losse Studio-configuratie ga je naar **Configuratie → Beheer → Reservekopie**. Download of importeer de configuratie daar als JSON. Voor back-ups met versiegegevens leest Studio vóór import de actuele paneelfirmware uit. Het doelpaneel moet dezelfde of nieuwere ondersteunde firmware draaien. De import zet het ontwerp klaar als concept. **Plaatsen** controleert de firmware en de gebruikte functies opnieuw. Bij oudere bestanden zonder versienummer vindt de functiecontrole plaats bij het plaatsen.

Open **Info → Snelstartgids** in Button+ Studio Desktop, Button+ Studio voor Homey of de Home Assistant-zijbalk voor de stappen voor USB, wifi en koppelen. Gebruik je het paneel zonder hub? Kies in de Desktop-snelstartgids **Standalone (MQTT)** en in de USB-wizard **Zelfstandig**. MQTT is optioneel. Je kunt ook HTTP gebruiken.

Koppel je een leeg paneel met firmware **0.3.195 of hoger** aan zelfstandige Button+ Studio Desktop, dan plaatst Button+ Studio een startindeling met datum, tijd en paneeltemperatuur. Ontbreekt een thuislocatie, dan vraagt Studio eenmalig om je woonplaats. Kies de juiste plaats uit de zoekresultaten. **Weather** gebruikt die keuze voor Open-Meteo en de twee-uursbuiengrafiek van Buienradar GPS. Button+ Studio Desktop haalt die gegevens via internet op. De locatie kun je in de weerpaginasjabloon wijzigen.

### Bestaand Desktop-paneel overdragen

**Naar Homey.** Verbind Desktop met de verbindingscode uit Button+ Studio op Homey. Als het paneel nog niet in Homey staat, open je daar **Apparaten → Apparaat toevoegen → Button+ Studio**. Kies **Button+ [paneel-ID] · Button+ Studio Desktop**. Ga terug naar Desktop en kies **Paneel toegevoegd, doorgaan**. Homey maakt een eigen startindeling wanneer de Desktop-startindeling ongewijzigd is. Bij een eigen indeling bewaart Homey je ontwerp.

**Naar Home Assistant.** Open in Desktop **Configuratie → Koppelingen → Home Assistant**. Klik op **Verbinden**. Vanaf Desktop 0.3.307 draagt Studio zelfstandige panelen automatisch over aan Home Assistant 0.1.182 of hoger. Studio opent zelf de koppelmodus via de bestaande beveiligde paneelverbinding (firmware 0.3.223 of hoger). Bij een onderbreking kun je het opnieuw proberen met **Panelen vernieuwen**.

Een aantoonbaar ongewijzigde Desktop-startindeling maakt plaats voor een Home Assistant-startindeling met de beschikbare apparaten. Bij een eigen of oudere indeling bewaart Home Assistant de actieve indeling en eventueel apart opgeslagen wijzigingen. Voor een ontwerp met Desktop-MQTT-bronnen of -acties toont Studio vóór overdracht welke soort koppeling eerst moet worden aangepast. Na bevestigde plaatsing staat het paneel onder Home Assistant in Desktop.


## Button+ Studio Desktop installeren en bijwerken

In de **Snelstartgids** van Homey en Home Assistant vind je bij stap 2 de directe download voor Mac (Apple Silicon) of Windows (x64). Op een telefoon of bij een onbekend platform zie je beide opties. De gids kiest de nieuwste stabiele versie voor jouw platform. Ontbreekt die, dan krijg je de nieuwste beschikbare bèta met het versienummer en de aanduiding **beta**. Kan Studio de versies niet ophalen, dan blijft de link naar de releasepagina beschikbaar.

Installeer Button+ Studio Desktop op de computer die via USB met het paneel is verbonden. Ga op die computer terug naar de snelstartgids in Homey of Home Assistant. Klik in stap 3 op **Ga verder in Button+ Studio Desktop** en daarna op **Open Button+ Studio Desktop**. Controleer het adres in de Desktop-app en kies **Doorgaan**. De USB-wizard opent automatisch.

Je kunt de USB-wizard ook rechtstreeks in de geïnstalleerde Desktop-app openen via **Panelen → Paneel toevoegen → Installeren via USB…**. Kies daar je installatie.

Open de [openbare releases voor Studio Desktop](https://github.com/matiediep/buttonplus-studio/releases) en kies de release die je wilt installeren. Een versie met **Pre-release** is een bèta. Controleer het downloadbestand met `SHA256SUMS.txt` bij die release.

- **Mac met Apple Silicon**. Open de DMG en sleep Button+ Studio Desktop naar **Programma’s**. Start daar de app. De release-opmerkingen vermelden de ondertekening en notarisatie.
- **Windows x64**. Gebruik de Setup-EXE om Studio te installeren en vanuit Start te openen. De portable EXE start rechtstreeks vanuit een eigen map. Voor installatie vanuit Studio gebruik je de geïnstalleerde versie.

Open in de geïnstalleerde app **Configuratie → App-updates**. Kies **Bèta** als je testversies wilt ontvangen en klik op **Nu controleren**. Zodra een nieuwere versie beschikbaar is, verschijnt **Nieuwe versie** naast het versienummer in de zijbalk. Klik op **Bijwerken** in het updatescherm. Je kunt daar ook kiezen voor **Updates automatisch installeren bij afsluiten**.

Zie je alleen **Nu controleren** terwijl er een nieuwere versie is? Bij Mac-versies 0.3.506 en 0.3.511 ontbreekt de ingebouwde updateconfiguratie. Installeer eenmalig een herstelde Mac-release via de DMG uit de [GitHub-releases](https://github.com/matiediep/buttonplus-studio/releases). Vervang de app in Programma’s en behoud je gebruikersprofiel. Vanaf 0.3.512 opent **Update downloaden** de releases als installatie vanuit Studio niet beschikbaar is. Kies de getoonde versie en het bestand voor jouw platform. Windows Portable blijft handmatig bijwerken.

Download een Windows-bèta met een zelfondertekend certificaat handmatig bij de betreffende release. Windows kan om bevestiging vragen omdat de uitgever niet standaard wordt vertrouwd. De release-opmerkingen vermelden de ondertekenaar en de checksum van het bestand.

Bij **Bèta-updates voor controllers** opent **Open Homey Test** de testpagina van Button+ Studio in je browser. **Open Homey App Store** opent de algemene catalogus. Gebruik **Installeren** op de testpagina om de Homey-app bij te werken.

### Homey of Home Assistant ontkoppelen in Desktop

Open in de zijbalk onder **Koppelingen** de gekoppelde dienst. Kies **Homey ontkoppelen** of **Home Assistant ontkoppelen**. Je kunt meteen opnieuw koppelen. De panelen en ontwerpen op de controller blijven bestaan.

Desktop verwijdert de gekozen aanmeldgegevens van deze computer. Als de andere controller onbereikbaar is, probeert Desktop de oude onderlinge koppeling bij een volgende verbinding alsnog in te trekken. Houd daarvoor de betreffende woning actief. Was de ontkoppelde controller zelf offline, dan kan Desktop die kant pas afhandelen zodra je daar opnieuw mee verbonden bent.
