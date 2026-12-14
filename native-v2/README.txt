Historisch ontwikkellogboek. Voor de actuele WSS-koppeling, bestandsoverdracht
en firmwareprocedure zie README.md en de ontwikkelaarsreferentie.

Button+ V2 paneelkern 0.3.65
============================

Deze zelfstandige ESP-IDF-applicatie is bedoeld voor app1 op de uitgelezen
Button+ V2. Zij start de proef alleen vanuit app1 op 0x210000 met 2 MiB.
App0 op 0x10000 bevat de leveranciersfirmware en blijft gereserveerd.
De bestaande bootloader en partitietabel blijven in gebruik.

Uitgangspunten voor vervolg
--------------------------
De leveranciersbootloader blijft in gebruik zolang die bruikbaar is.
Zie ORIGINAL-FIRMWARE-POLICY.txt voor behoud van app0, instellingen en
de geteste terugkeer via USB.

De applicatie is eigen C-code. ESP-IDF en andere passende componenten
mogen worden gebruikt. ESPHome blijft een technische referentie voor onder
meer pinnen, scherminitialisatie en ledtiming.

Voor normale werking is een actieve webserver op het paneel niet gewenst.
Een eventuele instelpagina hoort bij de tijdelijke wifi-instelmodus.
Eigen wifi-instellingen staan in bp_wifi, 12 KiB op 0x614000 buiten de
leverancierspartities. De firmware registreert dit bereik tijdens het draaien.
De partitietabel in flash blijft dezelfde.

Geheugenindeling
----------------
- Intern RAM is voor kleine, vaak gebruikte gegevens en voor onderdelen die
  snel en voorspelbaar moeten reageren, zoals knoptoestanden en korte
  overdrachtsbuffers.
- Gebruik PSRAM voor grote buffers voor schermopbouw, uitgepakte afbeeldingen
  en tijdelijke gegevens bij beeldverwerking. Reserveer zulke buffers
  expliciet in PSRAM.
- Flash bevat de firmware en vaste bestanden, waaronder afbeeldingen en
  lettertypes. Lees vaste gegevens waar mogelijk in delen uit flash.

De huidige proef bewaart het RGB565-landschap en het vaste bitmaplettertype
in flash. Zij stuurt het beeld in stukken via een herbruikbare DMA-buffer van
3.840 bytes in intern RAM. Er is daardoor geen volledig werkbeeld in RAM
nodig. PSRAM is beschikbaar voor toekomstige grotere beeldbewerkingen.

De normale schermstrook vermeldt vrij intern RAM en vrije PSRAM in KiB
met het vrije percentage. Druk kort op CONFIG voor het diagnoseoverzicht
op het grote scherm. Het toont de firmwareversie, het IP- en MAC-adres,
de belasting van beide CPU-cores, vrij en totaal intern RAM en PSRAM met
het grootste vrije blok, vrije ruimte in het actieve firmwareslot,
oningedeelde flash en de vaste groottes van instructie- en datacache.
Na één minuut verschijnt de actieve pagina weer. Een gewone paneelknop
sluit het overzicht direct en voert zijn ingestelde actie uit. Nogmaals
kort op CONFIG drukken sluit het ook. Vijf seconden vasthouden en loslaten opent de
wifi-instelmodus.

Intern RAM in dit overzicht betekent de interne heap die bytegegevens
kan opslaan. Ruimte voor vaste gegevens, code en cache valt buiten die
teller. Vrij in app1 vergelijkt de draaiende image met het app1-slot
van 2 MiB. Onverdeelde flash is ruimte buiten de geregistreerde gebieden
en is geen meting van welke flashbytes gewist zijn.

MQTT proef met Homey
-------------------
Na wifi verbindt de firmware met de MQTT-broker uit de aparte opslag
bp_mqtt (12 KiB op 0x617000). Die opslag ligt buiten app1, de leveranciers-
partities en bp_wifi. De app-image bevat geen brokeradres of aanmeldgegevens.

Wifi instellen en een broker koppelen zijn afzonderlijke stappen.
Bij lege brokerinstellingen blijft de koppeldienst na verbinding met wifi
beschikbaar totdat een broker succesvol is gekoppeld. Een client die later
op hetzelfde LAN opstart, kan de broker alsnog doorgeven. Twee korte
drukken op CONFIG openen bij een al ingestelde broker een herinstelvenster
van twee minuten. Eén korte druk opent het diagnoseoverzicht één minuut.
Na vijf seconden vasthouden verschijnt de Wi-Fi-bevestiging. Het tijdelijke
MQTT-instelscherm toont het IP-adres, MAC-adres, de firmwareversie en de
koppelstatus. Kies in Homey bij Button+ Studio voor handmatig verbinden en
voer het IP-adres in. Studio geeft het adres van zijn broker door.

- Stuur POST /mqtt/pair naar het IP-adres van het paneel op poort 8081.
  Gebruik Content-Type application/json en een JSON-body met host, port
  en optioneel username en password. Voor
  deze proef zijn een koppelcode en authenticatie van het HTTP-verzoek
  uitgeschakeld. Het paneel accepteert aanvragen op zijn wifi-IP vanaf
  hetzelfde subnet. De koppeldienst bevat geen webpagina.
- Status 202 betekent dat de controle loopt. GET /mqtt/pair meldt ready,
  checking, failed of saved. De firmware bewaart de broker pas na een
  geslaagde MQTT-aanmelding. Bij een fout blijft een eerder opgeslagen
  broker bewaard. De proef gebruikt MQTT 3.1.1 via TCP.
- Na opslaan of afloop van het handmatige venster stopt de koppeldienst.
  Bij volgende starts gebruikt het paneel de opgeslagen broker. De
  wifi-instelpagina en het gebruikelijke sluiten van poort 80 staan hier los van.

Op dit paneel is het topicvoorvoegsel buttonplus/a63fe4/probe. Stuur JSON
met een requestId van 1 tot 32 letters, cijfers, koppeltekens of underscores.
Gebruik het antwoord met dezelfde requestId.
- config/get leest de actuele helderheid van de knopleds.
- config/set accepteert config met schema 1 en buttonLedPercent van 0 tot
  100 als geheel getal. Dit wijzigt de fabrieksconfiguratie van de
  paneelkern. Bij een ingestelde paginaconfiguratie loopt de wijziging
  via core/config/set. Ongeldige invoer laat de actieve waarde staan.
- info/get geeft via info/result firmwareversie, slot en uptime. Voor
  intern RAM en PSRAM geeft het vrij, totaal en het grootste aaneengesloten
  vrije blok. Voor flash geeft het fysieke totaal, onverdeelde ruimte en
  totaal, gebruikt en vrij binnen app1. Beide vaste cachegroottes staan
  erbij. Alle geheugengroottes zijn in bytes.
- availability geeft online of offline. Configuratieopdrachten en antwoorden
  worden zonder retain verstuurd. De proef accepteert maximaal 384 bytes
  per aanvraag.

De geïnstalleerde Studio-app op Homey Pro Diepenveen heeft via de
Docker-broker de waarde uitgelezen, gewijzigd en uit de JSON-backup
hersteld. De USB-proef bevestigde dat een gewijzigde waarde ook na een
herstart terugkomt. De oorspronkelijke proefwaarde is hersteld.
De codevrije proef gebruikt dezelfde koppeldienst. De huidige Studio-app
is voor deze koppeling nog niet aangepast.
validation/check-native-mqtt.cjs herhaalt de proef met de lokale Studio-code
en een opgegeven uitvoermap. De bestaande Studio-backup en volledige
paneelconfiguratie hebben nog geen integratie met deze proeftopics.

Paneelkern en MQTT-payloads
---------------------------
Een pagina is een set voor het hele paneel. Bij het wisselen veranderen
de vier helderheden en de ledkleuren en functies van alle knoppen samen.
De grote en kleine schermen tonen de Roboto-proef voor de actieve pagina.
Het grote scherm vermeldt ook het paginanummer. De indeling van
schermobjecten volgt later.

Gebruik buttonplus/<id>/core/ als voorvoegsel. Dit paneel heeft id a63fe4.
Gebruik binaire MQTT-payloads, bijvoorbeeld Node.js Buffer, met QoS 1.
Stuur opdrachten zonder retain en wacht per opdracht op het bijbehorende
antwoord voordat je de volgende stuurt. De beschikbaarheid blijft onder
buttonplus/<id>/probe/availability, met keepalive van 30 seconden en de
Last Will offline.

Opdracht             Payload                     Antwoord
hardware/get         1 byte [0]                  hardware/state, 6 bytes
config/get           1 byte [0]                  config/state, configuratie
config/set           configuratie                config/ack, 1 byte
page/set             1 byte [pagina]             page/state, [pagina, aantal]
led/rear/set         3 bytes [rood, groen, blauw]

config/ack geeft 0 voor opgeslagen, 1 voor ongeldig, 2 voor opslagfout.
Een nieuwe configuratie gaat direct naar pagina 1. Een herhaalde identieke
configuratie bewaart de huidige pagina. Bij herstart leest het paneel zijn
configuratie uit bp_mqtt en opent het pagina 1. Een ongeldige pagina opent
ook pagina 1. Vooruit en terug lopen door aan het einde en het begin.
page/state wordt retained gepubliceerd bij aanmelden, wisselen of page/set.
led/rear/set vervangt tijdelijk alle achterkleuren van de huidige pagina
met behoud van de ingestelde achterhelderheid. Een paginawissel haalt de
achterkleuren weer uit de configuratie.

De configuratie bestaat uit 5 headerbytes en precies 60 bytes per pagina.
Een set van 16 pagina's past in één bericht van 965 bytes.
- Header, 5 bytes: [1, aantal pagina's (1–16), feedback R, G, B].
- Per pagina, 4 bytes: [helderheid knopleds, helderheid achterleds,
  helderheid hoofdscherm, helderheid knopschermen]. Elk percentage is 0–100.
- Daarna acht knoprecords van 7 bytes per pagina, op volgorde 01–08.
  Elk record bevat [voor R, G, B, achter R, G, B, flags]. Kleurkanalen
  lopen van 0–255. De twee laagste bits van flags geven 0 gewoon,
  1 vorige pagina, 2 volgende pagina aan. Voeg 4 toe voor feedback aan de
  voorkant en 8 voor feedback aan de achterkant. De feedback duurt 600 ms
  en gebruikt de gezamenlijke RGB-kleur uit de header.
- Op pagina 1 begint het eerste knoprecord bij byte-offset 9. Op pagina 2
  begint het eerste knoprecord bij 69. Pagina- en knopnummers beginnen bij 1.
  Knopnummers blijven gelijk als een aansluiting onbezet is.

Het paneel publiceert button/event als drie bytes [pagina, knop, event].
Code 0 is down en 1 is up. Code 2 is single, 3 double en 4 triple. Na
elke down begint een venster van 350 ms op die knop. Single en double
volgen als het venster is verstreken. Triple volgt direct op de derde down.
Down en up komen afzonderlijk, ook tijdens een klikreeks. Alle events van
die reeks houden de pagina van de eerste down. Die eerste down voert de
eventuele paginawissel meteen lokaal uit. Homey kan voor klikacties alleen
codes 2, 3 en 4 gebruiken. MQTT QoS 1 kan een bericht bij opnieuw leveren
dupliceren. Het paneel voegt geen nieuw event aan de MQTT-wachtrij toe
terwijl de brokerverbinding weg is.

hardware/state bevat [hardware-gereed, schermmasker, J0, J1, J2, J3].
Een bit in het schermmasker staat aan als de scherminitialisatie voor die
aansluiting is geslaagd. J0–J3 bevatten 0 leeg, 1 knoppenbalk met twee
ST7735-schermen, 2 groot V2-scherm (ST7789V), 3 vermoedelijk ouder groot
scherm, 4 expander met instabiele of onbekende identiteit. De driver
initialiseert type 1 en 2. Er wordt bij het opstarten op de bekende V2-pinnen
gezocht. De GPIO's zelf zijn onderdeel van de hardware, geen instellingen.
- MCP23008 op I2C 0x20–0x23: GPIO1 SDA, GPIO2 SCL. Per expander GP6 links
  en GP2 rechts, actief laag. GP5 selecteert groot of links, GP1 rechts
  uitsluitend bij een knoppenbalk. De identiteit volgt uit de straps.
- SPI-schermen: GPIO5 MOSI, GPIO6 klok, GPIO7 data/commando. Hoofdscherm
  PWM op GPIO3 en knopschermen samen op GPIO46.
- RGB-leds: GPIO4 (RMT, GRB). Op het V2-hoofdscherm gebruiken de drie
  achterleds per knop dezelfde kleur en intensiteit.

tests/panel-model.c controleert het byteformaat en de timing. De Docker-proef
tests/check-panel-mqtt.cjs bevat een voorbeeldencoder, test de maximale
configuratie en laat een demo van twee pagina's achter. Knop 07 linksonder gaat terug
en knop 08 rechtsonder vooruit. P01 gebruikt blauw, P02 oranje en paars.
De Homey-app kan dit protocol in een volgende stap gebruiken.

Getest op het V2-paneel in app1. De inventaris meldt één groot scherm op
J0 en drie knoppenbalken op J1–J3. Alle vier de aansluitingen melden een
geslaagde scherminitialisatie. Via de Docker-broker is een configuratie
van 16 pagina's geschreven en identiek teruggelezen. Ongeldige helderheid
is geweigerd en een ontbrekende pagina opent P01. De democonfiguratie las
na herstart identiek terug. Fysieke drukken bevestigden single, double,
triple, down en up. Knop 08 wisselde lokaal van P01 naar P02 en publiceerde
de nieuwe pagina naar de broker. De leveranciergebieden zijn na de proef
via USB bytegetrouw geverifieerd.

Roboto-proef in 0.3.23
----------------------
Het grote scherm toont een temperatuur en dezelfde tekst Verlichting in
twee vakken van 96 x 37 en 184 x 37 pixels. De zes knopschermen tonen
Licht, Verlichting, Klimaat, 21,5 °C, Vorige en Volgende. De bestaande
statusstrook onderaan gebruikt het oude 5 x 7-pixellettertype.

Eén Roboto Medium TrueType-bestand van 17.896 bytes staat in flash.
De subset bevat ASCII, Latin-1, euro en ellips. Hij is gemaakt met
FontTools 4.61.1 uit Roboto[wdth,wght].ttf van Google Fonts, op
wdth=100 en wght=500. Bij subsetten zijn de hint-instructies en de
OpenType-layoutfeatures weggelaten. De OFL staat bij de asset.
stb_truetype 1.26 is opgenomen uit commit
31c1ad37456438565541f4919958214b6e762fb4 van nothings/stb.

font_fit_render meet de letterbegrenzingen en kiest een maat op basis van
de breedte en hoogte van het vak. De firmware bouwt per tekstvak tijdelijk
een alfamasker in PSRAM en zet dit via de bestaande DMA-buffer om naar
RGB565. De tijdelijke buffers worden na elk tekstvak vrijgegeven.
De proef tekent de Roboto-vakken bij het opstarten.

De firmware meet per vak de tijd voor passen en rasteriseren en de tijd
voor RGB565-compositie en SPI-overdracht. Het A/B-gemiddelde van vijf
metingen gebruikt dezelfde tekst (P01 BTN 08), hetzelfde vak (120 x 16)
en dezelfde overdracht. De referentie gebruikt de bestaande 5 x 7-tabel
op 2x in datzelfde vak. De geheugennulmeting komt van de draaiende 0.3.21.

Op het paneel kost 0.3.23 37.040 bytes extra in app1. Er blijft
990.112 bytes vrij. De linkerkaart toont gelijk statisch intern RAM.
Na de opstart blijft 8.384.760 bytes PSRAM vrij. De hoogste gemeten
PSRAM-allocatie tijdens één tekstvak was tijdelijk 78.080 bytes.
In de A/B-proef ging de totale tijd van 11,24 naar 15,14 ms.
De zes knopschermvakken namen 28,23 tot 29,91 ms per vak met overdracht.
De gebruiker bevestigde dat de tekst op groot en klein rechtop en
leesbaar staat. In 0.3.23 wist de rechterachtergrond ook de vier extra
kolommen van het eerdere testbeeld. De gebruiker bevestigde het herstel.

Wisselende tekst in 0.3.24
------------------------
Roboto Semibold (gewicht 600) vervangt Medium. De tekenaar houdt rondom
minstens twee pixels vrij in de demonstratievakken. De hoofddisplayproef
gebruikt witte letters op egaal zwart. P01 bevat 21,5 °C en Verlichting.
P02 bevat Energie, 428 W en Stroomverbruik. De vier knopschermlabels
erboven wisselen mee. Vorige en Volgende blijven staan.

Een lokale paginadruk of MQTT page/set activeert dezelfde tekenroute.
Bij de wissel worden alleen de tekstvakken die veranderen overschreven.
De seriële regel font: Pxx redraw_us meet vanaf het starten van de
tekentaak tot na de laatste tekstoverdracht. De losse statusstrook en
de tijd van de fysieke knopdruk tot verwerking vallen buiten die meting.
Op het paneel duurde de wissel via MQTT 293 ms naar P02 en 297 ms
terug naar P01, tot de laatste tekstoverdracht. Zeven vastgelegde
fysieke wissels duurden 292–316 ms. De gebruiker bevestigde de nieuwe
letters en de zwarte achtergrond op het paneel.

Europese Roboto-tekenset in 0.3.25
--------------------------------
assets/roboto_semibold.ttf bevat 553 Unicode-tekens en is 41.248 bytes.
De eerdere subset in 0.3.24 bevatte 193 tekens en was 17.988 bytes.
De letterdikte blijft 600. Voor de UI zijn gewone Europese letters,
Grieks, gangbaar Cyrillisch, cijfers, leestekens en valutasymbolen
opgenomen. Voorbeelden zijn œ, Œ, ß, ẞ, ñ, ¿, å, ł, ș, € en $.
Gebruik bijvoorbeeld 125 kr of 125 SEK voor Zweedse kronen.

Voor samengestelde letters wordt gewone UTF-8 in NFC gebruikt.
Maak de subset met FontTools 4.61.1 uit dezelfde Roboto-Semibold-bron
van gewicht 600 en breedte 100. Gebruik --no-hinting,
--layout-features= en --name-IDs=0,1,2,3,4,5,6,13,14.
Het argument --unicodes bevat deze kommagescheiden bereiken.
  U+0020-007E,U+00A0-017F,U+0218-021B,U+1E9E,U+2000-206F,
  U+20A0-20CF,U+2116,U+2122,U+2212,U+0370-03FF,U+0400-045F,U+0490-0491

De tekentoets controleert 248 verschillende voorbeeldtekens in de
werkelijke Unicode-tabel van het TTF. Het tekenen is op de computer
gecontroleerd met Franse, Duitse, Spaanse, Griekse en Oekraïense tekst.
De complete app-image is 1.131.072 bytes. In app1 is 966.080 bytes vrij.

Roboto-statusstrook in 0.3.26
----------------------------
De vier statusregels onderaan het hoofdscherm gebruiken hetzelfde Roboto
Semibold als de pagina's. De links uitgelijnde tekst is zachtgeel op zwart.
Elke regel past automatisch in zijn eigen vak. Alleen vakken waarvan de
tekst verandert worden na de eerste weergave opnieuw geschreven.
De oude 5 x 7-tabel en de opstartvergelijking zijn verwijderd.
CONFIG opent en sluit het geheugenoverzicht zoals eerder. De gebruiker
bevestigde de weergave van lettertype en kleur op het paneel.

Letterberekening op CPU 1 in 0.3.27
-----------------------------------
CPU 1 past en rasteriseert Roboto voor de pagina's en de statusstrook.
CPU 0 zet het masker om naar RGB565 en stuurt het via de bestaande SPI-
en DMA-route naar het scherm. Tijdens de overdracht van een tekstvak
kan CPU 1 alvast het volgende vak maken. Er is één taak van 3.072 bytes
stack en maximaal één extra tekstmasker tegelijk in PSRAM. De fonttaak
wacht op werk tussen de tekenopdrachten. Bij gebrek aan geheugen voor
de fonttaak kan de displaytaak de letters ook zelf berekenen.

De seriële regels core en redraw_us geven aan welke kern rasteriseerde
en hoeveel tijd is verstreken tot het laatste gewijzigde tekstvak.
De aparte statusstrook en de knopverwerking vallen buiten die paginatijd.
De gemeten mediaan op hetzelfde paneel ging van 292,54 ms bij zeven
wissels met 0.3.26 naar 263,95 ms bij acht wissels met 0.3.27.
De laagste resterende stackruimte op CPU 1 was 696 bytes.

Kleinere tekenvensters in 0.3.28
--------------------------------
Per tekstvak worden de vorige lettergrenzen als vier 16-bits getallen
bewaard. Als tekst verandert, stuurt de firmware één rechthoek die de
vorige en de nieuwe letters omvat. Zwarte of gekleurde achtergrondpixels
in die rechthoek wissen de oude letters. Dit geldt op het hoofdscherm,
op de knopschermen en in de statusstrook. De bestaande alfamaskers en
DMA-buffer worden hiervoor hergebruikt. Buiten de rechthoek kan het
scherm zijn pixels behouden. De seriële regel pixel_bytes telt alleen
de RGB565-pixels, exclusief SPI-commando's en statusstrook.

Acht wissels op hetzelfde paneel per versie gaven een mediaan van
264,40 ms voor 0.3.27 en 202,54 ms voor 0.3.28. De overdracht per
wissel ging van 126.640 naar 89.132 pixelbytes. De linkerkaart meldt
168 bytes extra statisch intern RAM, waarvan 160 bytes voor de
rechthoeken. De gebruiker bevestigde dat oude letters verdwijnen.

Samenvoegen van tekstvensters in 0.3.29
-------------------------------------
Bij opstart meet de firmware het dichtst bij elkaar liggende paar
onderaan het grote scherm. Op de zwarte achtergrond liggen beide vakken
vrij. In beide wisselrichtingen worden losse en gezamenlijke overdracht
drie keer afgewisseld gemeten met dezelfde twee gerasteriseerde maskers.
De backlight blijft tijdens de proef uit. De firmware kiest samenvoegen
alleen als de gemeten winst in beide richtingen ook de geschatte verloren
overlap met de volgende berekeningen ruim dekt.

In een gecombineerd venster worden pixels uit de bestaande twee maskers
en de zwarte tussenruimte in de gedeelde DMA-buffer gemengd. Er zijn
maximaal twee maskers tegelijk. De selectie geldt voor dit paar in de
P01/P02-demolayout. Overdracht op verschillende schermen blijft per
scherm geselecteerd. De statusstrook gebruikt de eigen vensters.

Op het paneel kostten de twee losse vensters 35,3 ms en het gezamenlijke
venster 37,9–38,0 ms. Daarom koos de firmware losse vensters. De mediaan
van de volledige wissels was 202,1 ms met 0.3.28 en 206,3 ms met de
proefversie, ook na een tweede meetreeks. De gebruikte pixeldata bleven
89.132 bytes per wissel. De proef voegt 8 bytes vast intern RAM en 1.952
bytes aan de app-image toe. De bestaande buffers worden hergebruikt.

Schermklok op 8 MHz in 0.3.30
-----------------------------
De tekenroute van 0.3.28 is de basis. De SPI-klok van het gedeelde
schermtransport is verhoogd van 5 naar 8 MHz. De seriële opstartlog
geeft de door de SPI-driver bepaalde frequentie aan. De beperkte
tekstvensters, PSRAM-maskers, DMA-buffer en taakstacks zijn gelijk
aan die van 0.3.28. De vergelijking gaat over het tekenen tot en met
de laatste pixeloverdracht van de veranderde paginavakken.
Acht wissels per versie gaven een mediaan van 202,08 ms op 5 MHz en
146,72 ms op 8 MHz. Beide versies stuurden 89.132 pixelbytes per
wissel. De linkerkaart meldt nul bytes extra vast intern RAM. De
gebruiker bevestigde goed beeld op het hoofdscherm en de zes
knopschermen.


Schermklok op 10 MHz in 0.3.31
------------------------------
De SPI-driver meldt 10.000 kHz voor dezelfde tekenroute en buffers.
Acht wissels per versie gaven een mediaan van 146,72 ms bij 8 MHz en
127,40 ms bij 10 MHz. Beide versies stuurden 89.132 pixelbytes per
wissel. Het statische interne RAM en de gemeten PSRAM-piek per tekstvak
zijn gelijk. De gebruiker bevestigde goed beeld op alle zeven schermen.

Schermklok op 11,43 MHz in 0.3.32
---------------------------------
De instelling van 12 MHz geeft door de hardwaredeler effectief
11.428 kHz volgens de SPI-driver. Acht wissels per versie gaven een
mediaan van 127,40 ms bij 10 MHz en 120,47 ms bij 11,43 MHz.
Beide versies stuurden 89.132 pixelbytes per wissel. Het statische
interne RAM en de PSRAM-piek per tekstvak zijn gelijk. De gebruiker
bevestigde goed beeld op alle zeven schermen. De 10 MHz-app-image is
bewaard voor herstel via USB in app1.

Schermklok op 13,33 MHz in 0.3.33
---------------------------------
De SPI-driver meldt 13.333 kHz. Acht wissels per versie gaven een
mediaan van 120,47 ms bij 11,43 MHz en 111,93 ms bij 13,33 MHz.
Beide versies stuurden 89.132 pixelbytes per wissel. Het statische
interne RAM en de PSRAM-piek per tekstvak zijn gelijk.
De gebruiker bevestigde dat er geen strepen of flitsen zichtbaar waren.
De 11,43 MHz-app-image is bewaard voor herstel via USB in app1.

Schermklok op 16 MHz in 0.3.34
------------------------------
De SPI-driver meldt 16.000 kHz. Acht wissels per versie gaven een
mediaan van 111,93 ms bij 13,33 MHz en 102,68 ms bij 16 MHz.
Beide versies stuurden 89.132 pixelbytes per wissel. Het statische
interne RAM en de PSRAM-piek per tekstvak zijn gelijk. De gebruiker
bevestigde goed beeld op alle zeven schermen. De 13,33 MHz-app-image
is bewaard voor herstel via USB in app1.

Schermklok op 20 MHz in 0.3.35
------------------------------
Voorlopige werkversie voor het vervolg, bevestigd op het paneel.
De SPI-driver meldt 20.000 kHz. Acht wissels per versie gaven een
mediaan van 102,68 ms bij 16 MHz en 92,09 ms bij 20 MHz.
Beide versies stuurden 89.132 pixelbytes per wissel. Het statische
interne RAM en de PSRAM-piek per tekstvak zijn gelijk. De 16 MHz-app-image
is bewaard voor herstel via USB in app1. De gebruiker bevestigde goed
beeld op alle zeven schermen.

Sitronix geeft voor de ST7789V en de ST7735S bij 4-draads SPI een minimale
schrijfcyclus van 66 ns, circa 15,15 MHz. De 20 MHz-instelling is daarmee
een proef boven de gepubliceerde timing van die controllers. De volgende
standaardstap in deze ESP-IDF-klokdeling is 26,67 MHz.

Studio-iconen en texturecache in 0.3.38
-------------------------------------
De firmware bevat de 116 standaardiconen uit Studio als A8-maskers van
24 en 40 pixels. Genereer deze met assets/generate-icon-masks.cjs. De
maskers blijven in app1. Op pagina 2 staat een bliksem bij de meetwaarde
op het hoofdscherm. De zes knopschermen op J1–J3 tonen huis, zon, stekker,
aan/uit, vorige en volgende bij de bestaande labels. Pagina 1 behoudt de
twee witte lampiconen.

Wanneer een icoon na het opstarten voor het eerst wordt getekend, maakt de
firmware in PSRAM een RGB565-texture voor het icoon, de maat, de voorgrond-
en achtergrondkleur. De cache bewaart maximaal twaalf varianten. De
pixels gaan vanuit PSRAM via de bestaande DMA-buffer naar het scherm.
Bij een herstart begint de cache leeg en ontstaat elke texture opnieuw
bij gebruik.

Paginawissel in 0.3.39
---------------------
Per scherm wordt één rechthoek opgebouwd in PSRAM. De rechthoek omvat
oude en nieuwe inhoud, zodat verdwenen tekst en iconen in dezelfde
overdracht worden vervangen door de achtergrond. Elk tekstvak houdt
zijn eigen voor- en achtergrondkleur. De statusstrook behoudt haar
afzonderlijke updates.

Knopschermen configureren in 0.3.40
-----------------------------------
In examples/button-views.json staat per pagina en knopnummer een
weergave. Knopnummers 03–08 hebben een eigen LCD. Type 1 is tekst,
2 icoon, 3 icoon met bovenlabel, 4 tekst met bovenlabel. Gebruik text
of een bestaande Studio-icoonnaam in icon, color als #RRGGBB en size
als een geheel aantal pixels of "auto". Auto kiest een passende maat
in het beschikbare vak. Een expliciete tekstmaat blijft vast en wordt
aan de vakgrenzen afgeknipt als de tekst te lang is. Voor het label
gebruik je label en labelColor. De firmware zet het label in
hoofdletters en tekent het met Roboto Semibold op een vaste maat van
20 px. Ontbrekende knoppen gebruiken de standaardweergave van de proef.

Vanuit de hoofdmap verstuur je het JSON-bestand via de Docker-broker.
  node native-v2/tools/apply-button-views.cjs native-v2/examples/button-views.json

De tool vertaalt het JSON-bestand per pagina naar core/views/set onder
buttonplus/<id>. De bestaande core/config-route beheert ledinstellingen
en knopfuncties. De nieuwe instellingen worden bewaard in bp_views,
16 KiB vanaf 0x61a000 buiten leverancierspartities en onze eerdere NVS.
Alleen de weergaves van de actieve pagina staan uitgepakt in intern RAM.

De binaire payload begint met [versie 1, pagina]. Daarna volgen zes
records op volgorde 03–08. Type 0 bestaat uit één byte en gebruikt de
standaardweergave. Type 1–4 bestaat uit [type, maat (0 voor auto), R, G, B],
gevolgd door [UTF-8-bytelengte, tekst] of één nulgebaseerd Studio-icoon-ID
uit main/studio_icon_ids.inc. Type 3 en 4 eindigen met de RGB-kleur en
de lengte en UTF-8-bytes van het label. Tekst en labels zijn begrensd
op 48 en 24 UTF-8-bytes. Gebruik voor tekst NFC. Maximale maat is 72 px
zonder bovenlabel en 50 px met bovenlabel. De aanvraag [pagina] op
core/views/get geeft de opgeslagen bytes terug onder core/views/state.
core/views/ack bevat [pagina, status] met status 0 voor opgeslagen,
1 voor ongeldig en 2 voor opslagfout. Gebruik QoS 1 zonder retain.
De pagina moet al in de bestaande paneelconfiguratie bestaan.

De vier voorbeelden op P01 zijn met 67 bytes via Docker aangeleverd
en na een herstart bytegetrouw teruggelezen. De firmware weigerde een
melding met een onbekend type. De gebruiker bevestigde visueel de
vier weergaves. De schermklok draait op 20 MHz.

Losse tekstwaarde via MQTT in 0.3.42
------------------------------------
Stuur [pagina, knop, lengte, UTF-8-tekst] naar core/value/set onder
buttonplus/<id>. Lengte is het aantal UTF-8-bytes, maximaal 48. Gebruik
QoS 1 zonder retain. Knoppen met een geconfigureerde tekstweergave
(type 1 of 4) accepteren deze opdracht op elke bestaande pagina.
core/value/ack geeft [pagina, knop, status] terug. Status 0 is verwerkt,
1 is een ongeldige aanvraag en 2 betekent dat de update is mislukt.

De update schrijft de rechthoek rond de oude en nieuwe letters binnen
het waardegebied. Het bovenlabel wordt bij deze opdracht niet gerenderd.
Vanaf 0.3.43 bewaart de firmware livewaarden per pagina en knop in RAM.
Bij terugkeer naar een pagina komen die waarden weer in beeld. Een
herstart of het opslaan van een nieuwe weergaveconfiguratie voor die
pagina herstelt de vaste tekst uit de configuratie.
Het nogmaals sturen van dezelfde waarde schrijft geen pixels. Vanaf
0.3.44 werkt een update voor een verborgen pagina uitsluitend het RAM
bij. Het paneel wisselt hierbij niet van pagina.

Op het paneel getest via de Docker-broker met P01, knop 06, van
21,5 °C naar 22,3 °C. De firmware stuurde één venster (6.240 bytes)
en de opgeslagen paginaconfiguratie bleef byte voor byte gelijk.
Ook P01 → P02 → P01 is via Docker getest. Knop 06 behield 22,3 °C
en dezelfde waarde nogmaals sturen na terugkeer schreef geen pixels.
Via Docker getest in 0.3.44: terwijl P02 openstond werd 23,1 °C
voor P01, knop 06, geaccepteerd zonder schermupdate. Na terugkeer
stond de nieuwe waarde op P01 en de opgeslagen configuratie bleef gelijk.

Vrije knopindeling in 0.3.47
---------------------------
Kies type 5 met een objects-lijst van 1 tot 4 objecten. Dit kan per
knopscherm 03–08, naast de vier vaste indelingen. Het nulpunt van het
160 × 80 pixels grote knopscherm ligt linksboven. Elk object krijgt
x, y, width, height, size en color (#RRGGBB). Het hele vak moet binnen
het scherm vallen. De objecten worden in lijstvolgorde over elkaar
getekend. Tekst en iconen hebben een transparante achtergrond.

- text   gebruikt text, met maximaal 48 UTF-8-bytes, en Roboto.
- icon   gebruikt icon, met de naam uit de bestaande Studio-bibliotheek.
- image  gebruikt image, met de naam uit main/button_images.inc.
  Wit (#FFFFFF) behoudt de oorspronkelijke kleuren. Andere kleuren
  kleuren de afbeelding in door de RGB-kanalen te vermenigvuldigen.

size "auto" past de inhoud zo groot mogelijk in het vak. Een getal
van 1 tot 160 stelt de lettergrootte of de langste zijde van het beeld
in pixels in. De inhoud staat gecentreerd. Een vaste grootte kan aan
de rand van het vak worden afgesneden. Iconen en afbeeldingen behouden
hun beeldverhouding.

Gebruik examples/button-views-free.json als voorbeeld en lever het aan via
tools/apply-button-views.cjs BESTAND.json. De firmware ontvangt via
core/views/set dezelfde binaire configuratie als voor de vaste indelingen.
Type 5 bevat een objectaantal en per object [soort, x, y, breedte, hoogte,
grootte, R, G, B, inhoud]. Soort 1 is tekst met lengtebyte, soort 2 is een
icoonindex en soort 3 is een afbeeldingsindex. Grootte 0 is automatisch.
Het bestaande maximum van 512 bytes per pagina geldt ook hier. De live
MQTT-waarde core/value/set blijft beschikbaar voor vaste tekstindelingen.

Afbeeldingen kunnen als RGB565 in de firmware worden opgenomen.
Voer assets/prepare-button-image.py BRON BESTANDSNAAM uit met Pillow.
Voeg de uitvoerregel toe aan het einde van main/button_images.inc en
bouw opnieuw. Het paneel kan de afbeelding dan via haar naam kiezen.

Op het paneel getest via Docker met vier objecten op knop 05 en twee
op 06. De firmware verstuurde één schermvenster per knop. De oorspronkelijke
pagina-indeling is hersteld. De app-image groeide met 2.288 bytes. Het
actieve objectpakket gebruikt bij een vrije indeling 512 bytes PSRAM.

Afbeeldingen uploaden via MQTT in 0.3.49
----------------------------------------
Gebruik bij een image-object imageId (128–159 per pagina) en imageFile.
imageFile is één bestandspad, relatief aan het JSON-bestand. De uploader
accepteert SVG, RGB565 en gewone bitmapbestanden zoals PNG. Het paneel
ontvangt in alle gevallen RGB565 van maximaal 160 × 80 pixels.
Bij een al opgeslagen afbeelding is imageId voldoende. Kies een vrij ID
wanneer je een bestaand plaatje vervangt. Per opgeslagen pagina kan één
nieuwe afbeelding tegelijk worden toegevoegd.

Installeer de lokale SVG-renderer eenmalig met npm ci --prefix native-v2/tools.
Een SVG wordt op de computer gerasterd met behoud van de beeldverhouding.
Gebruik een zelfvoorzienende SVG met ingesloten afbeeldingen. Transparante
delen krijgen de donkere achtergrond van het knopscherm.

Bij een los .rgb565-bestand geef je imageWidth en imageHeight op. Dit
zijn de afmetingen van de bron, los van het schermvak width en height.
Standaard staan de bronpixels rij voor rij van linksboven (imageOrder
"rows"), met per pixel het hoge byte eerst (imageByteOrder "big").
Gebruik "little" voor het lage byte eerst of imageOrder "native" voor
een raster dat al 90° rechtsom is gedraaid. Het bestand moet precies
breedte × hoogte × 2 bytes bevatten. De uploader past alleen de
pixelvolgorde en bytevolgorde aan en behoudt de RGB565-kleurwaarden.

  node native-v2/tools/apply-button-views.cjs native-v2/examples/button-views-upload.json

Gebruik bij eigen MQTT-clients de volgende topics onder buttonplus/<id>.
  core/image/set   [pagina, id, breedte, hoogte, token(4), offset(2), pixels]
  core/image/ack   [pagina, id, status, token(4), ontvangen(2)]
  core/image/get   [pagina, id]
  core/image/state [pagina, id, status, opgeslagen blobgrootte(2)]

Stuur maximaal 768 pixelbytes per bericht, in volgorde vanaf offset 0,
met QoS 1 en zonder retain. Offset, ontvangen en grootte zijn little-endian.
Gebruik één willekeurige token van vier bytes per afbeelding. De pixels
staan in RGB565 met het hoge byte eerst, 90° rechtsom gedraaid, rij voor rij.
Wacht op de bevestiging per blok. Status 0 is geslaagd, 1 is een ongeldige
aanvraag (of een ontbrekende afbeelding bij image/state), 2 is een andere
fout, bijvoorbeeld een actieve upload van een andere afbeelding.

Eén uploadbuffer in PSRAM vervalt na twee minuten zonder nieuwe blokken.
Na ontvangst van alle pixels stuurt de client core/views/set met het nieuwe
imageId in een image-object. Pas bij het opslaan van die indeling gaan de
pixels naar flash. Een bevestigde indeling kan na herstart lokaal tekenen.
Afbeeldingen staan in de eigen opslag bp_images van 256 KiB op 0x620000.
De opslaggrootte uit image/state omvat twee bytes voor de afmetingen.

Na opslaan ruimt de firmware alle afbeeldingen op die geen object op die
pagina meer gebruikt. Zo komt ruimte vrij bij wissen of vervangen, terwijl
een afbeelding behouden blijft zolang een andere knop ernaar verwijst.
Bij opstarten wordt deze controle herhaald voor onderbroken opslagen.

Via Docker getest met 12.288 pixelbytes op P02, knop 05. Verwijderen
en opnieuw gebruiken van ID 128 zijn bevestigd. In 0.3.51 probeert de
modulebus een mislukte opstartprobe opnieuw na een korte pauze en zo
nodig een busreset. Na USB-herstart laadde het paneel de afbeelding uit
flash en tekende het alle zeven schermen. P02 bleef open voor controle.

Netwerkbuffers in 0.3.41
-----------------------
ESP-IDF geeft geschikte wifi- en TCP/IP-allocaties voorrang in PSRAM.
ESP-MQTT en de eigen MQTT-ontvangstbuffer proberen PSRAM eerst. De
uitgaande berichtgegevens in de MQTT-wachtrij worden in PSRAM bewaard.

Pagina-instellingen in PSRAM in 0.3.45
---------------------------------------
De geladen pagina-instellingen en actieve knopweergaven worden bij
opstart bij voorkeur in PSRAM toegewezen. De firmware meldt de locatie
van beide structuren in het USB-log.

Livewaarden in PSRAM in 0.3.46
-----------------------------
De index per pagina en knop deelt de PSRAM-toewijzing met de actieve
knopweergaven. De tekstbuffer per livewaarde wordt pas bij de eerste
geldige update toegewezen, bij voorkeur in PSRAM.

Flashadministratie in PSRAM in 0.3.52
-----------------------------------
Afbeeldingen blijven in flash. Hun upload- en tekenbuffers worden
uitsluitend in PSRAM toegewezen en na gebruik vrijgegeven. De gedeelde
interne SPI-DMA-buffer verstuurt alleen stroken naar het scherm.
ESP-IDF reserveert de NVS-paginacache en index bij voorkeur in PSRAM
via CONFIG_NVS_ALLOCATE_CACHE_IN_SPIRAM. Bij dezelfde P01/P02-configuratie
steeg vrij intern RAM van 239.175 naar 247.431 bytes, gemeten via MQTT.
Het grootste vrije interne blok ging van 160 naar 168 KiB. De meting
gebruikte dezelfde app-bronnen voor beide versies.

Lichtmeting en automatisch dimmen in 0.3.57
------------------------------------------
De Lite-On LTR-303 op de sensorbus (GPIO47/48, I²C-adres 0x29) meet
eens per seconde. De firmware controleert de sensor-ID voor gebruik.
Met automatisch dimmen aan levert 5 lux of minder 20% van de ingestelde
schermhelderheid voor de pagina. Vanaf 500 lux geldt de volledige
ingestelde helderheid. Daartussen loopt de helderheid geleidelijk op.
De percentages van hoofdscherm en knopschermen zijn afzonderlijke
maxima. Een scherm op 0% blijft uit. De regeling dempt schommelingen
in de luxwaarde. Als er vijf seconden geen geldige meting is, geldt
de ingestelde paginahelderheid. De regeling werkt ook zonder broker.

MQTT onder buttonplus/<id>:
  core/auto-dim/set         stuur tekst 1 of 0 (ook één binaire byte 01/00)
  core/auto-dim/ack         één binaire byte, 0 geslaagd, 1 ongeldig, 2 opslagfout
  core/auto-dim/state       behouden JSON: {"enabled":true,"main":36,"mini":20}
  core/illuminance/state    behouden geheel getal in lux, of null bij signaalverlies

Stuur de opdracht met QoS 1 en zonder retain. De stand is standaard uit
en wordt bij wijziging lokaal opgeslagen. De luxmeting blijft beschikbaar
als automatisch dimmen uitstaat. Een gewijzigde geldige luxwaarde wordt
maximaal elke vijf seconden gepubliceerd, na verbinden ook direct.

Via Docker getest op P02 bij 0 lux. In de automatische stand ging het
hoofdscherm van 65% naar 13% en gingen de knopschermen van 30% naar 6%.
Uitschakelen zette beide handmatige waarden terug. De pagina-instellingen
bleven byte voor byte gelijk. Tijdens de telefoonlamptest steeg de
meting van 0 naar 9 lux en gingen de schermen een stap helderder.
Na USB-herstart werd de LTR-303 opnieuw geïdentificeerd en stond de
automatische helderheid al aan voordat MQTT verbinding maakte.

Schermhelderheid rechtstreeks via MQTT in 0.3.58
------------------------------------------------
Stuur een geheel getal als tekst van 0 tot en met 100 naar
core/brightness/main/set voor het hoofdscherm of core/brightness/mini/set
voor de knopschermen. Gebruik QoS 1 zonder retain. De bijbehorende
ack-topic eindigt op /ack en levert één binaire byte (0 geslaagd,
1 ongeldige waarde, 2 opslagfout).

De firmware bewaart de waarde voor de actieve pagina. Bij automatisch
dimmen uit is dat de werkelijke helderheid. Bij automatisch dimmen aan
is het de bovengrens. Een instelling op 0% schakelt die groep uit.
core/brightness/state publiceert de bewaarde waarden als retained JSON
met page, main en mini. core/auto-dim/state geeft de werkelijke percentages.

Via Docker op het paneel getest met 0%, 100% en tussenwaarden voor
beide schermgroepen. De waarden van de andere pagina bleven behouden.
Na de test zijn de oorspronkelijke percentages teruggezet.

Externe MQTT-databrokers in 0.3.63
---------------------------------
De bestaande gekoppelde broker verzorgt het beheer en de native
MQTT-opdrachten. Extra brokers leveren rechtstreeks waarden aan het paneel.
Definieer per bron een broker-ID, een exact topic en een valueId van 1–255.
Geef hetzelfde valueId aan de schermobjecten die de waarde gebruiken.
Zo kan één bron meerdere knopschermen en hoofdschermobjecten bijwerken.
De waarde kan ook een kleurenschaal of statusafhankelijk icoon voeden.

Zie examples/mqtt-sources.json. In dat voorbeeld betekent broker energie,
topic huis/energie en pad meter.watt dat {"meter":{"watt":42.5}} de tekst
42.5 W naar valueId 42 schrijft. Zonder path gebruikt het paneel de
hele tekstpayload. Een optionele suffix voegt bijvoorbeeld een eenheid
toe. Een JSON-pad kan naar een getal, tekst of boolean wijzen. Ongeldige
berichten bewaren de laatste geldige waarde. Gebruik een retained
bronpublicatie om de actuele waarde na verbinding of herstart te krijgen.

Gebruik BUTTONPLUS_MQTT_PANEL_ID, MQTT_URL en zo nodig MQTT_USERNAME en
MQTT_PASSWORD voor de beheerbroker, bijvoorbeeld met:
  node native-v2/tools/apply-mqtt-sources.cjs native-v2/examples/mqtt-sources.json

De configuratie kent maximaal twee extra brokers (mqtt://host:poort)
en zestien koppelingen. Per topic is maximaal 96 bytes toegestaan en per
bronbericht maximaal 1.024 bytes. De uiteindelijke tekst inclusief suffix
mag maximaal 48 UTF-8-bytes groot zijn. username en password zijn optioneel
per bronbroker. De volledige bronconfiguratie is maximaal 3.072 bytes JSON.
Gebruik één koppeling per valueId. Bij een andere bronconfiguratie worden
de eerdere bronwaarden vrijgegeven en opnieuw ingelezen.

MQTT-topics onder buttonplus/<id> op de beheerbroker:
  core/sources/set     volledige JSON-configuratie, QoS 1 zonder retain
  core/sources/ack     één byte (0 geslaagd, 1 ongeldig, 2 opslag- of RAM-fout)
  core/sources/state   behouden JSON met broker-ID's, connectiestatus en aantal koppelingen
  core/values/get      één byte valueId
  core/values/state    [valueId, lengte, UTF-8-tekst], lengte 0 zonder livewaarde

Sla lege brokers- en bindings-lijsten op om alle extra bronnen te
verwijderen. De bronconfiguratie staat lokaal in bp_mqtt. De ontvangen
berichten en de werkbuffers voor databrokers staan in PSRAM.

Getest op het paneel via twee aparte Docker-brokers. Het paneel ontving
gewone tekst en een JSON-veld, ook bij een opgesplitst MQTT-bericht.
Na USB-herstart haalde het beide retained waarden opnieuw op. De
tijdelijke testkoppeling en hoofdschermindeling zijn daarna teruggezet.

Bouwen en controleren
---------------------
  bash build.sh
  ../esphome-v2/.venv/bin/python check-build.py

De offline controle vergelijkt de gebouwde partitietabel byte voor byte met
de USB-backup, controleert de app-image en grootte, en herleidt de originele
opstartselectie uit de backup. De bestanden in output/ zijn de app-image,
de originele bootselectie en de verificatieresultaten.

Gebruik geen standaard idf.py flash of build/flash_args. De standaard
ESP-IDF-installatie richt zich op app0 en omvat de bootloader en partitietabel.
Voor een toekomstige test is uitsluitend de app-image voor app1 bedoeld.
Zie USB-TERUGSCHAKELEN.txt voor de grenzen en de voorbereide herstelstap.

Proef op het paneel
-------------------
- Zonder opgeslagen wifi opent het paneel ButtonPlus-Setup-XXXXXX. Met
  opgeslagen wifi probeert het paneel bij opstarten 30 seconden zelf te
  verbinden. Valt een werkende verbinding weg, dan blijft het paneel lokaal
  werken en probeert het twee minuten te herstellen vóór het instelnetwerk
  opengaat. Bij herstel binnen die tijd blijft het instelnetwerk uit.
- Houd CONFIG vijf seconden ingedrukt tot de Wi-Fi-bevestiging verschijnt.
  Laat CONFIG los en kies rechts Yes om het instelnetwerk te openen. Dit kan ook als het
  paneel al op de thuiswifi zit. Dit is een
  instelactie zonder herstart of fabrieksreset. De lokale bediening en
  bestaande wifi-verbinding blijven actief. De opgeslagen wifi-gegevens
  blijven behouden totdat er via de instelpagina nieuwe werkende gegevens
  zijn doorgegeven. Is het instelnetwerk al open, dan blijft dezelfde
  sessie met dezelfde naam en hetzelfde wachtwoord actief. Een volgende
  hotspotsessie krijgt zes nieuwe hextekens in de netwerknaam en een nieuw
  WPA2-wachtwoord van acht tekens.
- Verbind een laptop of telefoon met het WPA2-instelnetwerk. Gebruik de
  wachtwoord bij AP password op het grote scherm.
  De hotspotdetectie biedt de instelpagina aan via het systeemvenster voor
  netwerkaanmelding. Open zo nodig http://buttonplus.test of direct
  http://192.168.4.1. De Engelstalige pagina toont bereikbare 2,4 GHz-netwerken
  één keer per netwerknaam. Je kunt een naam ook handmatig invoeren. Het
  wachtwoord blijft zichtbaar en wordt hoofdlettergevoelig verstuurd. Na versturen meldt de
  instelpagina dat de Button+ gaat proberen te verbinden en dat je de
  pagina kunt sluiten. Het scherm op het paneel toont het IP-adres zodra
  dit is toegekend.
- De proef slaat nieuwe wifi-gegevens pas op zodra het gekozen netwerk
  een IP-adres heeft gegeven. Tot dat moment blijven eerder opgeslagen
  instellingen bewaard. Een nieuwe poging krijgt maximaal 20 seconden.
  Bij een mislukte poging toont de pagina een fout en kun je meteen nieuwe
  gegevens invoeren. Als het vorige netwerk in de tussentijd weer werkt,
  blijft de instelpagina twee minuten beschikbaar om de invoer te verbeteren.
- Houd CONFIG in totaal tien seconden ingedrukt tot Factory reset? verschijnt.
  Laat CONFIG los en kies links Cancel om terug te gaan of rechts Yes om te
  wissen. Beide bevestigingsschermen sluiten dertig seconden na loslaten.
  Deze procedure vereist een werkende Studio-firmware. Als Studio niet
  opstart, gebruik de voorbereide USB-herstelroute. Een fabrieksreset wist onze wifi, MQTT-koppeling,
  instellingen, ontwerpen en afbeeldingen. Het paneel herstart in Wi-Fi-setup.
  De leveranciersfirmware en de instellingen op Homey blijven bewaard.
- Bij normale wifi-werking stopt de instelserver en schakelt de radio terug
  naar station-modus. De tijdelijke HTTP- en DNS-sockets, DHCP-interface
  en inzendwachtrij worden opgeruimd. De code en de kleine HTML-pagina blijven in flash voor
  hergebruik. Het LAN krijgt geen instelpagina of firmware-uploaddienst.
- De wifi-driver gebruikt RAM-opslag. Alleen onze aparte NVS-opslag bewaart
  wifi-gegevens tussen herstarts. De proef gebruikt geen versleuteling van
  deze afzonderlijke opslag. Behandel volledige USB-dumps daarom privé.
- USB-diagnose toont IP-adres, vrij intern RAM, PSRAM, CPU en moduleherkenning.
  MCP23008 op 0x20 t/m 0x23 meldt de bezette aansluitingen J0 t/m J3. De
  signatuur wordt vóór de schermselectie gelezen.
- De beeldproef toont een RGB565-landschap in 320x240 landschapsoriëntatie
  op het grote V2-scherm. Het interne schermraster blijft 240x320.
  Langs de fysieke onderrand ververst een strook
  ongeveer om de twee seconden. RAM en PS tonen vrij intern heapgeheugen
  en vrije PSRAM in KiB. CPU0 en CPU1 tonen de belasting per kern.
  USB toont het geheugen in bytes. De laatste regel toont WIFI gevolgd
  door het IPv4-adres op het thuisnetwerk of WIFI GEEN IP. In de instelmodus
  verschijnt AP CODE op de regel erboven.
- De knopproef toont BTN -- tot de eerste druk. Daarna blijft het nummer van
  de laatst ingedrukte knop staan, ook na loslaten. De knopdruk verschijnt
  ook in het USB-log. Vanaf 0.3.11 verandert een knopdruk de helderheid met
  10 procentpunten. Links dimt en rechts maakt feller, tussen 0% en 100%.
  De knopregel toont het knopnummer, de groep en het percentage.
  Ook met het grote scherm op 0% kun je het met knop 02 weer aanzetten.
- Beginwaarden zijn 35% voor de knopleds, 25% voor de leds onder en achter,
  90% voor het grote scherm en 50% voor de kleine schermen samen. De kleine
  schermen tonen kleurvlakken. Dimwaarden blijven in RAM tot de herstart.
- Knopleds zijn 01, 03, 09, 11, 13, 15, 17 en 19. Alle overige leds
  volgen de regelaar voor onder en achter, inclusief de leds 05 t/m 08.

Knopvolgorde bevestigd op het paneel
-----------------------------------
In versie 0.3.9 zijn alle acht fysieke knoppen één voor één ingedrukt.
Het grote scherm toonde bij elke knop het nummer uit deze tabel.

Module              Aansluiting  Links  Rechts
Groot scherm        J0           01     02
Bovenste balk       J1           03     04
Middelste balk      J2           05     06
Onderste balk       J3           07     08

Links en rechts zijn gezien vanaf de voorkant. Het nummer volgt de
aansluiting, ook als een balk ontbreekt. Per MCP23008 is GP6 de linkerknop
en GP2 de rechterknop. De proef detecteert een druk op de overgang naar laag
na twee overeenkomende metingen.

Dimproef bevestigd op het paneel
--------------------------------
De gebruiker heeft de fysieke dimbediening van versie 0.3.11 in app1 op
zijn Button+ V2 getest en bevestigd dat de proef werkt.

Lichtgroep                         Dimmen (links)  Feller (rechts)
Groot scherm                       01              02
Knopleds aan de voorkant           03              04
Leds onder en achter de knoppen     05              06
Alle kleine schermen samen         07              08

Elke druk verandert de waarde met 10 procentpunten, tussen 0% en 100%.
Onderaan het grote scherm verschijnen het knopnummer, de groep en het
nieuwe percentage.

De ledproef in versie 0.3.8 toonde eerst LED ALL en daarna LED 01 t/m LED 20.

Ledvolgorde bevestigd op het paneel
----------------------------------
Nummers zijn ééngebaseerd zoals op het scherm. Links en rechts zijn gezien
vanaf de voorkant van het paneel.

Module              Links voor  Links achter      Rechts voor  Rechts achter
Groot scherm        01          02 onder de knop  03           04 bij de knop
                                05, 06 erboven                 07, 08 erboven
Bovenste balk       09          10                11           12
Middelste balk      13          14                15           16
Onderste balk       17          18                19           20

De volgorde van de twee bovenste leds onderling is links en rechts nog niet
afzonderlijk bevestigd. Voor de knoppenbalken betekent achter de led onder
de betreffende knop aan de wandzijde.
- Bit 1 hoog wijst op een knoppenbalk, anders wijst bit 0 hoog op het grote
  V2-scherm. Bij beide laag wordt een ouder scherm gemeld. Instabiele
  herkenningsbits blijven onbekend. De herkomst van de beslisregel staat in
  research/module-signature-analysis.txt.
- Voer per herkend slot een schermtest uit. De ST7789V-proef stuurt het
  grote scherm aan. De ST7735-proef stuurt beide kleine schermen aan. Een
  ander of instabiel type wordt geweigerd. Beoordeel het kleurenpatroon,
  de randen en de knopwaarden zelf, omdat SPI geen schermdata terugleest.

App1 en de terugkeer naar app0 zijn via USB getest. Bij zwart beeld is de
scherminitialisatie uitgebreid en de hoofdverlichting op geïnverteerde
PWM van 500 Hz gezet. Versie 0.3.4 las op GPIO3 270 lage van 300 monsters
bij een ingestelde duty van 230/256. De USB-diagnose meldt doorlopend uptime
en geheugen. Zichtbaar beeld moet op het scherm worden bevestigd.
Sinds versie 0.3.5 gebruikt het grote scherm dezelfde afzonderlijke
chipselectmomenten als ESPHome V2. Het beeld staat in assets/landscape.rgb565
en is rechtstreeks ingebed. Alle pixelbytes worden na RAMWR verstuurd.
De gebruiker bevestigde zichtbaar beeld bij 0.3.5 en leesbare telemetrie
bij 0.3.6. In 0.3.7 controleert de gebruiker de nieuwe oriëntatie.

Opstartlicht in 0.3.48
---------------------
Zodra de eerste pagina en statusstrook zijn getekend, loopt één rustige
regenbooggolf in slingerende volgorde langs de knoppen. De achterleds
volgen iets vertraagd als zachte gloed. Een gezamenlijk warm licht vloeit
over naar de actuele paginakleuren. De hele sequentie duurt drie seconden,
onafhankelijk van wifi of MQTT. De lokale bediening blijft actief; een
knopdruk beëindigt het opstartlicht meteen. De helderheid is begrensd op
30% voor en 22% achter, of de lagere ingestelde waarde. Uit blijft uit.
De sequentie wijzigt geen opgeslagen instellingen.

Vanaf 0.3.86 schakelt de firmware bij een softwareherstart de leds en
schermverlichting uit. Bij het opstarten wist ze de ledketen direct.
De knoppen, wandleds en kleine schermen blijven donker tot de eerste
pagina is opgebouwd. Tijdens die opstartfase blijft het logo op het
grote scherm zichtbaar. De gebruikelijke paginakleuren komen daarna terug.

Aan/uitknoppen in 0.3.51
------------------------
Een knopscherm 03–08 kan één vaste weergave of twee standen hebben. Alle
vijf typen ondersteunen dit: tekst, icoon, icoon met label, tekst met label
en vrije indeling. Elke stand heeft een eigen weergave en RGB-kleur voor
voor en achter. Zwart (#000000) schakelt die led uit. De achterkleur mag
in de JSON ontbreken en is dan zwart. De helderheden blijven die van de
pagina. Een tijdelijke algemene achterkleur vervangt de kleuren van
gewone knoppen; de expliciete achterkleur van een schakelknop heeft voorrang.
De bestaande drukfeedback blijft van toepassing.

Voorbeeld: examples/button-views-toggle.json. Gebruik de bestaande tool:
  node native-v2/tools/apply-button-views.cjs native-v2/examples/button-views-toggle.json

Een gewone knop blijft een weergaveobject met type 1–5. Een schakelknop
krijgt initial (true/false, standaard false), off en on. Off en on bevatten
elk een gewoon weergaveobject plus leds: {front: "#RRGGBB", rear: "#RRGGBB"}.
Front is verplicht, rear is optioneel. Beide standen mogen verschillende
typen gebruiken. Een knop met de functie vorige/volgende pagina accepteert
geen dubbele weergave; ook het achteraf toekennen van navigatie aan een
schakelknop wordt geweigerd. Dit voorkomt dat een paginadruk ook schakelt.

Vanaf 0.3.53 wisselt uitsluitend een herkende single klik de stand lokaal.
Het bestaande klikvenster van 350 ms wordt eerst afgewacht. Double en triple
publiceren uitsluitend hun gewone klik-event; zij wijzigen geen lokale
stand en publiceren geen button/action. Een eventuele statusupdate van
Homey bepaalt daarna de weergave. Single schakelt na herkenning meteen,
zonder op Homey te wachten. De klik blijft bij de pagina waarop hij begon.
Schakelknoppen tonen geen tijdelijke drukflits.
Een gewone actieknop wisselt geen stand. De stand
blijft in RAM bewaard bij paginawissels. Na herstart of het opslaan van de
weergaveconfiguratie geldt initial totdat Homey de actuele stand doorgeeft.
De firmware bevestigt hiermee haar lokale stand, niet het fysieke resultaat
van een lamp of poort. Homey kan de stand corrigeren op basis van het apparaat.

MQTT onder buttonplus/<id>/core/, binair met QoS 1 zonder retain:
- button/set [pagina, knop, stand] met stand 0 uit of 1 aan. Dit stelt een
  absolute stand in; een herhaling wisselt niet opnieuw. Het paneel antwoordt
  met button/ack [pagina, knop, status] en bij succes button/state
  [pagina, knop, stand]. Status: 0 verwerkt, 1 ongeldig, 2 interne fout.
- button/get [pagina, knop] geeft dezelfde ack en bij succes button/state.
- button/action [pagina, knop, stand] wordt uitsluitend bij een lokale
  single-klikschakelactie gepubliceerd, gevolgd door button/state. Laat Homey op dit
  action-topic de echte lamp of poort aansturen. Laat generieke klik-events
  voor diezelfde actie weg om dubbele bediening te voorkomen.
- button/state is een melding/antwoord en veroorzaakt geen nieuwe actie.
  Updates via button/set publiceren geen button/action, dus geen terugkoppellus.
- button/states/get [0] vraagt alle standen op. Antwoord button/states:
  [1, aantal pagina's], gevolgd door [pagina, schakelmasker, aanmasker] per
  pagina. Bit 0 is knop 03, bit 5 knop 08. Alleen bits in het schakelmasker
  hebben betekenis. De snapshot verschijnt ook na brokerverbinding en na
  het opslaan van een weergaveconfiguratie. Homey kan na availability online
  de actuele apparaatstanden opnieuw met button/set doorgeven.

Een update voor een verborgen pagina wisselt de zichtbare pagina niet.
Een identieke stand veroorzaakt geen nieuwe schermopbouw. De bestaande
core/value/set blijft beschikbaar voor gewone tekstknoppen; tekst van
een schakelknop wordt via de twee opgeslagen weergaves bepaald.

Bestaande schema-1-weergaves blijven leesbaar. De JSON-tool gebruikt schema
2 zodra een pagina een schakelknop bevat. Schema 2 begint met [2, pagina]
en heeft zes knoprecords op volgorde 03–08. Een gewone knop is [0, weergave].
Een schakelknop is [1, initial, uit voor-RGB, uit achter-RGB, uit-weergave,
aan voor-RGB, aan achter-RGB, aan-weergave]. Een weergave gebruikt exact
het bestaande formaat van type 1–5. Type 0 is alleen toegestaan voor een
gewone knop als standaardweergave. Maximaal 4096 bytes per pagina; MQTT
ontvangstbuffers en tijdelijke weergavepakketten gebruiken bij voorkeur PSRAM.
De bestaande 16 KiB weergaveopslag begrenst het totale aantal rijke pagina's.
Afbeeldingen uit beide standen blijven behouden bij het opschonen van assets.

Offline functionele controle met AddressSanitizer en UndefinedBehaviorSanitizer:
  bash native-v2/tests/check-button-toggle.sh
De controle gebruikt de echte weergave- en paneelkerncode met nagebootste
opslag en hardware. Hij dekt alle vijf typen, lokale en externe wijzigingen,
verborgen pagina's, ledkleuren, navigatie, dubbelklikken, teruglezen,
onjuist geformatteerde aanvragen en afbeeldingsreferenties van beide standen.

Vrije inrichting hoofdscherm in 0.3.54
-------------------------------------
Het V2-hoofdscherm krijgt per pagina één vrij canvas van 320 × 240 pixels.
Gebruik tools/apply-main-view.cjs met examples/main-view-free.json. De
knopschermen houden hun bestaande vier vaste indelingen en vrije indeling.
Voor het grote scherm zijn alle objecten los: tekst of icoon. Een label
bij een icoon is dus een tweede tekstobject. Er zijn maximaal 64 objecten
per pagina; 20 of 30 elementen passen binnen dit model. Dit maximum staat
los van de limiet van vier objecten per klein knopscherm.

Elk object heeft:
  id             uniek nummer 1–255 binnen de pagina; blijft gelijk bij updates
  type           "text" of "icon"
  x, y           positie van de linkerbovenhoek, in pixels vanaf linksboven
  width, height  objectvak; moet volledig binnen 320 × 240 vallen
  size           "auto" of 1–320 pixels; 0 is de binaire auto-waarde
  color          #RRGGBB; tekstkleur of icoonkleur
  text           bij tekst: 1–96 UTF-8-bytes; Roboto, één regel, NFC
  icon           bij icoon: naam uit main/studio_icon_ids.inc

Vanaf 0.3.65 begint tekst links in het eigen vak en blijft deze verticaal
gecentreerd. Iconen staan in het midden van hun vak. Beide hebben een
transparante achtergrond. De objectlijst bepaalt de laagvolgorde: het
laatste object wordt boven eerdere objecten getekend. Een vaste grootte
kan aan de rand van het eigen vak worden afgesneden. "auto" past de
inhoud in het vak. Een icoon blijft vierkant. Gebruik afzonderlijke
teksten voor meerdere regels. De achtergrondkleur geldt voor het hele
canvas, inclusief de vroegere diagnostische footer. Op een pagina met
een eigen hoofdschermindeling wordt de diagnostische footer niet over
de inhoud heen getekend. Een pagina zonder eigen indeling houdt de demo.
Een lege objects-lijst is geldig en toont alleen de achtergrondkleur.

Twee fysieke knoppen en de leds
-------------------------------
In dezelfde JSON-pagina is buttons optioneel. Gebruik buttons.left en
buttons.right. De tool zoekt het V2-hoofdscherm op via core/hardware/get;
het fysieke aansluitpunt bepaalt de knopnummers. Op J0 zijn dit 01 en 02.
Per kant kun je afzonderlijk opgeven:
  front       kleur van de voorste led
  rear        één kleur voor alle drie achterliggende leds van die kant
  action      "event", "previous" of "next"
  flashFront  true/false: voorste led laten pulsen bij indrukken
  flashRear   true/false: de groep van drie achterste leds laten pulsen

"rear": "#000000" schakelt de drie achterliggende leds van die kant uit.
Een ontbrekend veld behoudt zijn bestaande instelling. Er zijn geen
velden of individuele adressen voor de drie afzonderlijke achterleds.
De bestaande firmware schrijft dezelfde RGB-kleur naar alle drie.
De helderheid blijft per pagina geregeld via front_percent/rear_percent
in core/config. Deze gedeelde helderheid geldt ook voor de knoppenbalken.
De twee knoppen sturen hun bestaande down/up/single/double/triple-events
via core/button/event. "event" laat de MQTT/Homey-client daarop reageren;
"previous" en "next" laten het paneel zelf van pagina wisselen.

De tool leest core/config, wijzigt alleen opgegeven velden van de twee
hoofdknoppen en schrijft deze via core/config/set terug. Hij leest het
resultaat ter controle opnieuw. De knopconfiguratie en schermindeling
zijn twee afzonderlijke MQTT-opdrachten en vormen geen gezamenlijke
transactie. Een fout na opslaan van de indeling kan dus betekenen dat
de indeling al is gewijzigd terwijl de knopinstellingen nog oud zijn.
core/config/set selecteert zoals voorheen pagina 1. Gebruik zo nodig
core/page/set om daarna de gewenste pagina te openen. De tool maakt geen
nieuwe pagina’s aan: maak deze eerst aan in de bestaande core/config.

Voorbeeld aanleveren
--------------------
Stel MQTT_URL, MQTT_USERNAME, MQTT_PASSWORD en BUTTONPLUS_MQTT_PANEL_ID
in voor je eigen broker en paneel. De tool gebruikt geen vast paneel-ID
en leest geen wachtwoordbestand. Gebruik dezelfde MQTT-server als het
paneel. Voer vanaf de projectmap uit:

  node native-v2/tools/apply-main-view.cjs native-v2/examples/main-view-free.json encode
  node native-v2/tools/apply-main-view.cjs native-v2/examples/main-view-free.json apply
  node native-v2/tools/apply-main-view.cjs native-v2/examples/main-view-free.json verify

encode werkt volledig lokaal en toont de binaire payload in hex. apply
slaat de indeling op, leest haar bytegetrouw terug en verwerkt optionele
knopinstellingen. verify controleert de opgeslagen indeling en opgegeven
knopinstellingen zonder iets te wijzigen. Verificatie van de opgeslagen
indeling leest de vaste configuratie, niet eventuele live wijzigingen.
Een hexstring is een hulpmiddel bij inspectie; publiceer de echte binaire
bytes op MQTT, niet de ASCII-tekens van de hexstring.

Live objecten wijzigen
-----------------------
Gebruik dezelfde JSON-structuur met uitsluitend de te wijzigen objecten
en zonder buttons. Elk object bevat zijn bestaande id en alle objectvelden.

  node native-v2/tools/apply-main-view.cjs native-v2/examples/main-view-live.json update

Dit kan tekst, kleur, icoon, grootte en positie van bestaande objecten
wijzigen. Objecten toevoegen of verwijderen gebeurt met apply. De live
wijzigingen blijven per pagina in RAM bewaard, ook wanneer de pagina niet
zichtbaar is. Een update van een verborgen pagina wisselt het scherm
niet. Een herstart of apply voor die pagina herstelt de vaste configuratie.
Een zichtbare update componeert en schrijft nu het volledige hoofdscherm
opnieuw; dit is nog geen update van alleen de gewijzigde rechthoek.
De objectvakken, maskers en framebuffer gebruiken dezelfde bestaande
Roboto-/icoonrenderer. De framebuffer gebruikt 153.600 bytes PSRAM tijdens
het tekenen. De pagina-cache reserveert 8 KiB per bezochte pagina, maximaal
128 KiB bij zestien pagina’s. Maskers worden na elk object vrijgegeven.

MQTT-protocol voor eigen clients
--------------------------------
Alle topics staan onder buttonplus/<id>/. Gebruik QoS 1, retain=false.
Aanvragen worden achtereenvolgens verstuurd: wacht telkens op het antwoord.

  core/main/set         volledige binaire indeling opslaan
  core/main/ack         [pagina, status]
  core/main/get         [pagina]
  core/main/state       opgeslagen indeling; [0, pagina] als deze ontbreekt
  core/main/object/set  [pagina, volledig objectrecord]
  core/main/object/ack  [pagina, object-id, status]

Status 0 = verwerkt, 1 = ongeldige aanvraag, 2 = opslag-/geheugenfout.
Een opslag-ack bevestigt de opslag; de supervisor tekent het scherm daarna.
Een object-ack bevestigt de wijziging in RAM. Hij garandeert nog niet dat
het display de nieuwe pixels al heeft ontvangen. core/main/get geeft
altijd de opgeslagen configuratie terug en biedt geen live-status.

De volledige indeling begint met zes bytes:
  [schema=1, pagina, achtergrond-R, achtergrond-G, achtergrond-B, aantal]
Daarna volgen aantal objectrecords in tekenvolgorde. Maximaal 64 records,
maximaal 8192 bytes voor het hele bericht. Een objectrecord bevat:
  [id, soort, x(2), y(2), breedte(2), hoogte(2), grootte(2), R, G, B, inhoud]
De vijf getallen van twee bytes zijn unsigned little-endian. Grootte 0
betekent auto. Soort 1 is tekst: inhoud is [UTF-8-bytelengte, tekstbytes].
Soort 2 is icoon: inhoud is één nulgebaseerd icoon-ID in de bestaande
Studio-catalogus. De hoofdschermrecords gebruiken dus bredere coördinaten
dan de kleine knopschermen. Dubbele object-ID’s, ongeldige UTF-8, tekst
buiten de ondersteunde BMP-tekens, ongeldige iconen, objectvakken buiten
het canvas, afgebroken records en extra bytes worden afgewezen.

Permanente hoofdschermconfiguratie staat apart in bp_main, 192 KiB vanaf
0x660000. Dit sluit aan op het einde van bp_assets en ligt buiten de
bestaande leverancierspartities. De partitietabel wordt niet aangepast.
check-build.py controleert dit gebied tegen de oorspronkelijke flashdump.
De build blijft uitsluitend bestemd voor de eigen app1.

Validatie 0.3.54
----------------
Lokaal gebouwd met ESP-IDF 5.5.6; image en opslaggrenzen gecontroleerd met
check-build.py. Hosttests met AddressSanitizer en UndefinedBehaviorSanitizer
controleren 64 objecten, tekstvalidatie, ongeldige en afgebroken berichten,
opslag, live wijzigingen van verborgen pagina’s, lengteveranderingen en
het behoud van latere objecten. De encodertests controleren onder meer
coördinaten boven 255 en het behouden van andere knop- en paginavelden.
De bestaande schakelknoptests slagen eveneens. Deze nieuwe versie is nog
niet op het paneel geïnstalleerd of visueel/MQTT op hardware getest.

Gedeelde livewaarden in 0.3.55
-----------------------------
Geef een tekstobject in de hoofdschermindeling of in een vrije
knopindeling een valueId van 1–255. Het gewone text-veld is de
begintekst, bijvoorbeeld "—". Hergebruik hetzelfde valueId voor dezelfde
bron op verschillende schermen, pagina's of aan/uitstanden. Het id van
een hoofdschermobject bepaalt welk object je met main/object/set
vervangt. Het valueId bepaalt welke livewaarde dat object toont.

De firmware ontvangt op buttonplus/<id>/core/values/set een binaire
payload [valueId, UTF-8-bytelengte, UTF-8-tekst] met 1–48 tekstbytes.
Gebruik QoS 1 zonder retain. Voorbeeld in Node.js voor temperatuur:

  const text = Buffer.from('23,7 °C', 'utf8');
  const payload = Buffer.concat([Buffer.from([42, text.length]), text]);
  await client.publishAsync('buttonplus/a63fe4/core/values/set', payload, {qos: 1});

Het antwoord staat op core/values/ack en bevat [valueId, status].
Status 0 betekent verwerkt, 1 ongeldige invoer en 2 opslag in RAM
mislukt. Het paneel accepteert ook waarden voordat de gekoppelde
indeling actief is. Een gewijzigde zichtbare waarde laat de bestaande
paginaweergave opnieuw tekenen. Een update die alleen op verborgen
pagina's of standen wordt gebruikt, wordt zichtbaar wanneer die open gaan.
Een identieke waarde veroorzaakt geen nieuwe schermopbouw.

Homey kan later een bron koppelen aan één paneelbreed valueId en de
waarde met de gewenste eenheid opmaken. Stuur de actuele waarden bij
verbindingsherstel en daarna bij wijzigingen. Waarden blijven in RAM
tot herstart en worden gescheiden van de opgeslagen indeling bewaard.

Bij de binaire indeling wordt een gekoppeld tekstobject voor een
knopscherm type 4, en voor het hoofdscherm type 3. Het normale
objectformaat blijft gelijk, met één valueId-byte direct vóór het
bestaande tekstlengteveld. Beide JSON-encoders zetten valueId om.
De oudere per knop en per object MQTT-opdrachten blijven beschikbaar.

Docker-proef: node native-v2/tests/check-shared-values.cjs
De proef gebruikt de bestaande Mosquitto-container, een eigen tijdelijk
topic en de echte firmwarecode voor het verwerken en invullen van tekst.
Schermen, flash en de MQTT-client op het fysieke paneel zijn geen
onderdeel van deze proef.

Hardware-installatie hoofdschermproef 0.3.54
-------------------------------------------
Op verzoek van de gebruiker via USB uitsluitend app1 bijgewerkt. De beschermde
leveranciersgebieden zijn voor en na de installatie bytegetrouw gecontroleerd.
Via MQTT meldt het paneel 0.3.54 in app1. Op pagina 2 staat een voorbeeld met
zes losse teksten/iconen; de configuratie en beide hoofdknopinstellingen zijn
teruggelezen. Links cyaan/blauw, rechts amber/oranje, witte drukpuls van 600 ms
op voor- en achterleds. Beide hoofdknoppen blijven op deze pagina als eventknop.
De bestaande knopschermconfiguraties van P01 en P02 zijn bytegetrouw behouden.
De USB-log meldt P02 render ESP_OK; de visuele controle en fysieke knopproef
zijn nog aan de gebruiker. Bewijs en reservekopieën:
backups/buttonplus-main-screen-0354/.

Herstel paginaovergang in 0.3.56
-------------------------------
Een vrij hoofdscherm overschrijft ook pixels buiten de gecachete demo-tekst-
vakken. Bij terugkeer naar de demo wordt daarom het volledige inhoudsvlak
van 320 × 166 pixels gewist en opnieuw opgebouwd. De vier statusregels
worden na elke vrije canvas-write ongeldig verklaard en opnieuw getekend,
ook als tekst zoals het IP-adres gelijk is gebleven. Gewone tekstupdates
behouden de bestaande begrensde vensters; live vrije canvas-updates schrijven
vooralsnog het hele canvas. Hosttest tests/main-refresh.c controleert de
overgang en invalidatie. Op hardware tweemaal P02 → P01 getest: beide
P01-renders ESP_OK en beide keren een footer-cache-reset. Op app1 staat
0.3.56; pagina 1 blijft open voor visuele controle. Gegevens en beschermde
leveranciersgebieden zijn behouden. Bewijs: backups/buttonplus-main-refresh-0356/.

Verschillen versturen in 0.3.57
--------------------------------
Alle normale schermwrites gebruiken nu één pixelvergelijker. Elk fysiek
scherm heeft een RGB565-kopie van de laatst succesvol verstuurde pixels in
PSRAM, plus één geldigheidsbit per pixel. Dit geldt voor het hoofdscherm,
beide oriëntaties van de knopschermen, vrije indelingen, tekstupdates,
statusregels en paginawissels. Een identiek beeld verstuurt geen pixels.
Ook een identiek live-objectrecord wordt vóór renderen overgeslagen.

De renderer vergelijkt de beoogde pixels met deze schermkopie. Gewijzigde
blokken van 16 × 8 pixels worden horizontaal en verticaal samengevoegd tot
rechthoeken. Alleen deze rechthoeken gaan naar het display. Binnen zo’n
rechthoek kunnen ook gelijk gebleven pixels liggen; dit beperkt het aantal
schermcommando’s. De rechthoeken worden aan het aangeboden updatevak
geknipt. Een andere achtergrondkleur kan alle blokken veranderen; dat
wordt één schermvenster in plaats van honderden kleine opdrachten.

Na een vrije indeling blijft de volledige reconstructie van de demo en
footer nodig om alle oude inhoud te kunnen verwijderen. Deze reconstructie
vindt in RAM plaats; de pixelvergelijker verstuurt alleen de gewijzigde
blokken. De footer wordt bij deze overgang direct met zijn vier definitieve
regels gecomposeerd, zonder tussentijds een zwart vlak te versturen.
Vrije canvas-updates componeren vooralsnog het hele nieuwe beeld in RAM.
De verbetering beperkt dus de display-overdracht; er is nog geen cache
van alle afzonderlijke tekstmaskers of een compositor per objectvak.

De schermkopieën gebruiken ongeveer 319 KiB PSRAM voor één hoofdscherm en
zes knopschermen samen. De tijdelijke framebuffer blijft afzonderlijk.
Een venster wordt pas in de schermkopie bevestigd na een succesvolle
SPI-overdracht. Bij een fout wordt dat venster ongeldig, zodat een nieuwe
poging ook gedeeltelijk verstuurde pixels opnieuw corrigeert.

De logtag diff toont per aanbieding compared, changed, pixel_bytes en
windows. changed telt afwijkende of nog onbekende pixels; pixel_bytes en
windows tellen de werkelijk succesvol verstuurde rechthoeken. De Pxx
redraw-log telt nu ook de werkelijke overdrachten, inclusief het vrije
hoofdscherm, in plaats van alleen geschatte tekstvakken.

Testen: tests/check-display-diff.sh gebruikt AddressSanitizer en
UndefinedBehaviorSanitizer voor identieke beelden, losse verschillen,
verplaatsingen, verwijderingen, geknipte updatevakken, ongeldige geworden
vensters na een gedeeltelijke fout, 200 willekeurige deelupdates en een
gewijzigde volledige achtergrond. De bestaande hoofdscherm-, font- en
schakelknoptests blijven beschikbaar.

Hardwaremeting 0.3.57
---------------------
Geïnstalleerd via USB uitsluitend op app1, met verificatie van beschermde
leveranciersgebieden vóór en na de installatie. Via MQTT op het fysieke
paneel getest: identieke indeling 0 bytes, tekstwijziging 21,5 → 22,3 °C
4.608 bytes in drie vensters (97% minder dan een volledig hoofdscherm),
herhaalde tekst 0 bytes, verplaatsen en herkleuren 9.728 bytes in drie
vensters. P01 → P02 met gelijke zwarte achtergrond verstuurde 89.856 bytes
in 39 vensters; verschillende volledige achtergronden werden als één
venster van 153.600 bytes verwerkt. De oorspronkelijke P02-indeling,
knop- en ledconfiguratie en kleine schermindelingen zijn teruggelezen
en behouden. P02 staat open. Visuele bevestiging blijft aan de gebruiker.
Bewijs: backups/buttonplus-display-diff-0357/validation.json en de USB-logs.

Gedeelde hoofdschermobjecten in 0.3.59
--------------------------------------
Gebruik pagina 0 als gedeelde laag voor het hoofdscherm. Pagina 0 is
geen selecteerbare pagina en heeft geen achtergrond of knopinstellingen.
De knopschermen gebruiken hun eigen indelingen. Sla elk gedeeld object
één keer op en geef het expliciet de eigen lijst showOnPages mee.
[1, 2, 4] toont het object op pagina 1, 2 en 4 en verbergt het op pagina 3.
Een lege lijst verbergt het object overal. Voor 'alle pagina's' stuurt
Homey alle actieve paginanummers, met weglating van de uitzonderingen.
Stuur de lijst opnieuw als de actieve pagina's wijzigen of hun volgorde
verandert. De selectie gebruikt de huidige fysieke paginanummers.

Gedeelde objecten worden in hun opgeslagen volgorde boven de lokale
hoofdschermobjecten getekend. Er passen 64 gedeelde objecten naast de
64 lokale objecten per pagina. Lokale en gedeelde object-ID's hebben
ieder hun eigen reeks. Bij zichtbare gedeelde objecten op een pagina
zonder eigen indeling gebruikt het hoofdscherm een zwart canvas. Een
pagina zonder lokale indeling en zonder zichtbare gedeelde objecten
toont de gewone demo en statusregels.

Voorbeeld lokaal coderen:
  node native-v2/tools/apply-main-view.cjs native-v2/examples/main-view-shared.json encode

Gebruik apply om de gedeelde laag te plaatsen en verify om hem terug
te lezen. Pagina 0 vervangen laat alle afzonderlijke pagina-indelingen
staan. Een lege objects-lijst verwijdert de gedeelde laag. De tool
controleert voor apply of alle genoemde pagina's bestaan.

Voor een MQTT-client gebruikt de laag dezelfde core/main/set, /ack,
/get en /state als gewone indelingen. Stuur [0] naar core/main/get
voor de opgeslagen gedeelde laag. De payload begint met
[1, 0, 0, 0, 0, aantal]. Elk bestaand hoofdschermobjectrecord wordt
voorafgegaan door een little-endian masker van twee bytes. Bit 0
staat voor pagina 1 en bit 15 voor pagina 16. Bijvoorbeeld [5, 0]
toont een object op pagina 1 en 3. Het paneel weigert bits voor
pagina's buiten de ingestelde paginatelling. De lijst wordt blijvend
opgeslagen in bp_main onder p0. Bestaande pagina's houden hun formaat.

Een gedeeld tekstobject kan een valueId hebben. Stuur daarna alleen
de nieuwe waarde naar core/values/set. Om de positie, kleur, inhoud
of zichtbaarheid van een gedeeld object te veranderen stuur je de
hele laag opnieuw. Het paneel gebruikt de bestaande pixelvergelijking
bij het tekenen van de laag en bij paginawissels.

Kleurenschaal op knopschermen in 0.3.60
--------------------------------------
Een object in een vrije knopindeling kan een colorScale krijgen.
Geef colorScale.valueId en 2–8 oplopende stops op. Elke stop bevat
value (maximaal drie decimalen) en color (#RRGGBB). Tussen opeenvolgende
stops berekent de firmware per RGB-kanaal een lineaire tussenkleur.
Buiten de schaal geldt de dichtstbijzijnde eindkleur. Zonder bruikbare
numerieke MQTT-waarde geldt de vaste kleur van het object.

Een tekstobject met valueId toont de MQTT-tekst. Een colorScale bepaalt
alleen de kleur, dus ook een icoon met vaste inhoud kan dezelfde
waarde volgen. Zet colorScale op elk element dat moet meekleuren en
laat hem weg op elementen met een vaste kleur. Op gekoppelde
tekstobjecten mag colorScale.valueId ontbreken om hun valueId te
gebruiken. Het voorbeeld examples/button-views-color-scale.json gebruikt
ID 42 voor zowel de temperatuurtekst als de kleur van het icoon.

Homey hoeft later uitsluitend de waarde te publiceren via de bestaande
core/values/set-opdracht. Voor de schaal begint de tekst met een getal,
met een punt of komma als decimaalteken en zonder duizendtalscheiding.
Een eventuele eenheid volgt na een spatie, bijvoorbeeld "21,6 °C".
Het paneel berekent de kleur. Het scherm toont de complete tekst.

In de binaire knopconfiguratie zet de encoder bit 7 van het objecttype
voor een schaal. Na de bestaande objectinhoud volgen valueId, aantal
stops en per stop een signed int32 little-endian (waarde maal 1000)
en drie RGB-bytes. De MQTT-waardepayload blijft gelijk.

Kleurenschalen op het hoofdscherm in 0.3.61
-----------------------------------------
Hoofdschermobjecten ondersteunen hetzelfde colorScale-veld als de
knopschermen. Gebruik voor iedere meetwaarde een eigen valueId en eigen
kleurpunten. Koppel de waardetekst en het bijbehorende icoon aan datzelfde
ID. De tekst krijgt valueId voor de weergegeven inhoud. Elk object krijgt
alleen colorScale als het moet meekleuren. Vaste labels houden hun kleur.

examples/main-view-color-scales.json toont drie regels met temperatuur
(ID 42), luchtvochtigheid (ID 43) en vermogen (ID 44). Elke regel heeft een
waarde, icoon en vast label. Een MQTT-update past alleen objecten aan die
naar het betreffende ID verwijzen. Hetzelfde ID kan ook op een knopscherm
worden gebruikt.

De MQTT-waardepayload blijft gelijk. In de hoofdschermobjectconfiguratie
markeert bit 7 van het type een kleurenschaal. De schaalbytes staan na de
normale objectinhoud en hebben hetzelfde formaat als bij de knopschermen.

Statusafhankelijke beelden in 0.3.62
------------------------------------
Gebruik een mediaMap-object op het hoofdscherm of in een vrije
knopindeling. Het object heeft dezelfde positie, maat en kleur als een
icoon. Geef een valueId, een fallback en 1–16 options op. Elke optie
heeft een unieke tekstwaarde en precies één icon of image. Knopschermen
ondersteunen ook imageId voor geüploade afbeeldingen. Op het hoofdscherm
komen afbeeldingen uit de ingebouwde catalogus. Voeg eigen RGB565-beelden
aan die catalogus toe via button_images.inc en bouw de firmware opnieuw.

Homey publiceert de status als gewone tekst via core/values/set.
De vergelijking is exact en hoofdlettergevoelig. Dit werkt ook met
tekstuele ID's zoals "0" en "1". Geef dezelfde valueId aan meerdere
objecten als die dezelfde status moeten volgen. Een tekstobject kan
ondertussen de ontvangen waarde tonen. Zonder bekende status verschijnt
de fallback. Een weerbron of Flow kan bijvoorbeeld "regen" of "droog"
sturen. Het paneel haalt de voorspelling zelf niet op.

Voorbeelden staan in examples/button-views-weather.json en
examples/main-view-weather.json. Voor een eigen afbeelding op een
knopscherm kan een optie of fallback behalve imageId ook imageFile voor
de bestaande uploadtool bevatten. Per opdracht kan die tool één nieuwe
afbeelding per pagina uploaden. De firmware bewaart alle gebruikte
afbeeldingen uit de keuzelijst, ook als een andere status actief is.

De binaire objecttypes zijn 5 voor knopschermen en 4 voor het hoofdscherm.
Na de gewone objectheader staan [valueId, aantal opties, fallback-type,
fallback-asset]. Elke optie bestaat uit [UTF-8-lengte, UTF-8-waarde,
mediatype, asset]. Mediatype 2 is icoon en 3 is afbeelding. Een optionele
kleurenschaal volgt na de laatste optie. Het MQTT-formaat blijft gelijk.

Studio-ontwerpen toepassen in 0.3.64
------------------------------------
Studio 0.1.90 koppelt op de bestaande tijdelijke MQTT-koppelpoort en
beheert de eigen firmware daarna via de beheerbroker. Een Studio-ontwerp
is binaire versie 1 gevolgd door records [soort, pagina, id, lengte u32 LE,
inhoud]. Soorten zijn paneelkern (1), hoofdscherm (2), knopschermen (3) en
RGB565-beeld (4) en diminstelling (5, één byte 0 of 1). Hoofdschermbeelden staan op pagina 0. Voor beeldrecords
volgen breedte en hoogte als u16 LE, daarna de bestaande gedraaide
RGB565-pixelvolgorde. De ontwerplimiet is 512 KiB.

Onder buttonplus/<id>/core/ gebruikt Studio QoS 1 zonder retain:
- design/chunk [token u32 LE, totaal u32 LE, offset u32 LE, data].
- design/progress [token u32 LE, status, ontvangen u32 LE].
- design/commit [token u32 LE], design/ack [token u32 LE, status].
- design/get [0], design/state [actieve token u32 LE, omvang u32 LE].
- page/get [0] vraagt [actieve pagina, aantal pagina's] op via page/state.

De firmware valideert de complete bundel en slaat die als één NVS-record
op in bp_design (0x690000, 0x180000 bytes). Na een geldige commit wordt
het ontwerp in dezelfde supervisorcyclus actief. Een onvolledige of
geweigerde bundel wijzigt de actieve versie niet. De huidige pagina
blijft actief als die nog bestaat. In de Studio-ontwerpmodus vervangt een
nieuwe bundel de configuratie als geheel. De losse persistente
core/config/set, core/views/set en core/main/set-routes zijn dan niet
beschikbaar. Live waarden, klik-events en runtime bediening blijven
afzonderlijke berichten.

Lang indrukken wordt na 700 ms gemeld en herhaalt elke 150 ms. Een
lange druk eindigt zonder single actie. core/button/input bevat
[pagina, knop, event, bootsessie u32 LE, volgnummer u32 LE]. Studio
gebruikt dit om dubbele levering te herkennen. Event 5/6 vraagt uit/aan
en 7/8 meldt lange druk/herhaling. De oude button/event- en
button/action-berichten blijven beschikbaar voor andere clients.

Offline integratietest via Docker:
  node native-v2/tests/check-studio-design.cjs

De test gebruikt de echte Studio-compiler en firmwarecode met nagebootste
flash en schermen. Hij dekt geüploade SVG, MQTT-livewaarden, afgebroken
uploads, afgewezen bundels, activering met behoud van pagina en terugladen.

Bij bundelversie 2 volgt na de versiebyte het actieve basistoken als u32
LE. Dan volgen alle records van het nieuwe ontwerp in volgorde. Een record
met lengte 0 hergebruikt de inhoud uit de basis. Weggelaten records worden
verwijderd. De firmware bouwt versie 1 opnieuw op vóór validatie en commit.

core/brightness/led/set accepteert 0–100 als tekst en zet de voor- en
achterhelderheid van de actieve pagina. Het antwoord is één statusbyte
op core/brightness/led/ack. Handmatige helderheid en dimstand kunnen
per actieve ontwerprevisie worden bewaard.

Kleurregels op tekst in 0.3.66
-----------------------------
Gebruik colorScale.matches in plaats van colorScale.stops om één tot
zestien exacte tekstwaarden ieder een vaste kleur te geven. Bijvoorbeeld:

  "colorScale": {"matches":[
    {"value":"Laden","color":"#00A060"},
    {"value":"Storing","color":"#FF0000"}
  ]}

Vergelijking gebeurt op de volledige getoonde tekst, inclusief hoofdletters,
spaties en eventuele eenheid. Bij een onbekende of ontbrekende waarde geldt
de basiskleur van het object. Een tekstwaarde heeft maximaal 48 UTF-8-bytes.
Herhaal hetzelfde valueId in de kleurregels van tekst, label en icoon om
ze met één core/values/set-bericht samen bij te werken. In Button+ Studio
regelt de optie Icoon naast de waarde die koppeling automatisch.

De bestaande objecttypeflag voor een kleurenschaal blijft gelijk. Binnen
de schaal zet de encoder bit 7 van de aantalbyte voor tekstregels. Na
[valueId, 0x80 | aantal] bevat elke regel
[tekstlengte, UTF-8-tekst, R, G, B]. Numerieke kleurpunten behouden hun
bestaande formaat.

Configuratieherstel en gedeeld beheer — 0.3.117
==============================================
Ontwerprecord 8 (pagina/id 0) bewaart een zlib-gecomprimeerde, bewerkbare
paneelconfiguratie naast de uitvoerbare records, in dezelfde atomair opgeslagen
ontwerpcontainer. De 45-byte header bevat schema 1, revisie u32, vorige actieve
ontwerptoken (4 bytes), ongecomprimeerde lengte u32 en SHA-256 (32 bytes).
Maximaal 512 KiB inclusief header; maximaal 4 MiB na decompressie; de bestaande
totaalgrens van 1536 KiB blijft gelden voor ontwerp plus herstelkopie.

GET /design/source geeft het actieve record terug via de tijdelijke HTTP-server
op 8082, met dezelfde paneelidentiteit en MQTT-open/sluitprocedure als ontwerpen.
Een commit accepteert uitsluitend revisie N+1 met de nog actieve basistoken.
Een bestaande herstelkopie mag niet door een oude client worden weggelaten.
Een overdracht houdt de plaatsingspositie maximaal 120 seconden vast; een
andere token kan haar niet vervangen. Een ongeldige commit van de eigenaar
geeft de positie vrij. De actieve configuratie blijft bij fouten behouden.

Homey 0.1.182 en Desktop 0.3.1 gebruiken hetzelfde archiefformaat. Homey herstelt
het ontwerp en de opgeslagen runtime-indices bij een onbekende ontwerptoken.
Desktop kan via een eenmalige Homey-verbindingscode de bestaande Homey-editor,
apparaatgegevens en directe emulatoracties gebruiken zonder brokerwijziging.
De bridge op 49879 vereist een eigen toegangstoken; de tijdelijke code verloopt
na vijf minuten en toegang kan in Homey worden ingetrokken. De bridgecode en
per-computer toegangstokens worden niet in de paneelconfiguratie opgeslagen.

Hostintegratietests controleren herstart/herstel, conflicten en overdrachtlocks.
Deze uitbreiding is nog niet fysiek op een paneel geïnstalleerd of getest.

Slaapbediening via MQTT vanaf 0.3.118
---------------------------------
Eenmalig slapen, herhaald slapen na vijf minuten, wakker maken en wakker houden
worden via core/sleep/set aangestuurd; core/sleep/get/state meldt actuele slaap
en automatisch slapen afzonderlijk. Geen tijdparameters. Deze runtimekeuze
overrulet het ontwerpschema tot een andere opdracht of paneelherstart. Herstart
herstelt de opgeslagen ontwerpinstellingen. Zie Docs/Firmware-Developer-Reference.html
voor de binaire nonce/ACK/status-interface. Simulatietests uitgevoerd; fysieke
knop- en schermcontrole van deze uitbreiding nog niet uitgevoerd.

Knopscherm-highlight — 0.3.119
=============================
Designrecord 9 per pagina, id 0: zes entries van mode/R/G/B (24 bytes).
Mode 1 pulseert de leds, mode 3 ook de tekst, bovenlabels en vectoriconen van
knoppen 3–8. Mode 0 is uit; mode 2 en onbekende bits worden geweigerd.
Dit gebruikt de bestaande pulse-timer van 600 ms; vluchtige renderkopieën
voorkomen dat normale statuskleuren of kleurenschalen worden overschreven.
Per knop is een eigen highlightkleur mogelijk. Beelden en achtergronden blijven
behouden. De clients slaan de optionele keuze op als ledColors[side].pulseScreen.
Native tests controleren 599/600 ms, toggles en meerkleurige iconen.
Nog niet op fysieke hardware geïnstalleerd of getest.

0.3.120: lokale frontknop-authenticatie via ontwerp-record 10. Hele paneel of
knopmasker, reeks van 1-5 stappen op hoofdschermknoppen, vrij eerste gebaar,
vaste sessieduur, opnieuw invoeren vergrendelt. Lang indrukken telt na loslaten.
Optionele gekleurde vectoriconen verschijnen 1000 ms midden op het hoofdscherm.
Na herstart/ontwerpplaatsing vergrendeld. Studio/MQTT/Flows blijven beschikbaar.
Native en beide clienttests uitgevoerd; fysieke proef nog niet uitgevoerd.
Zie Docs/Firmware-Developer-Reference.html voor recordformaat en grenzen.

0.3.122: Roboto SemiBold en Roboto Condensed SemiBold per tekstobject, waarde en
bovenlabel, naast bestaande Inter-ontwerpen. Hoofdscherm-size gebruikt bits 14–15
voor font 0/1/2; vrije knopobjecten gebruiken typevlag 0x10 met een fontbyte.
Kleine letters (8–22 px) behouden 4-bit hinting; de nieuwe atlassen staan verliesloos
gecomprimeerd in flash en worden per gebruikt font eenmaal in PSRAM uitgepakt.
Homey en Desktop hebben dezelfde font- en groottevelden. Automatisch gecontroleerd;
de nieuwe fonts zijn nog niet fysiek op het paneel beoordeeld. Geen hardware geflasht.
Roboto Condensed source: https://github.com/google/fonts/tree/main/ofl/robotocondensed
Preparatie: tools/prepare-roboto-condensed.py, tools/generate-font-hints.c en
 tools/pack-font-hints.py. Licentie: assets/Roboto-OFL.txt.

0.3.123: herstel voor de herstartlus van 0.3.122 zodra Roboto wordt getekend.
De ROM mem-to-mem inflater legde zijn grote decodeertoestand op de 4 KiB-stack
van de fonttaak en kon geheugen beschadigen. De low-level ROM inflater gebruikt
nu expliciet in PSRAM toegewezen decodeergeheugen, met lengte- en statuscontrole.
De binaire fontselectie verandert niet. Homey en Desktop vereisen nu minimaal
0.3.123 voor Roboto-ontwerpen en Desktop levert het gecorrigeerde pakket mee.
Gebruik 0.3.122 niet voor ontwerpen met Roboto. Zie validation/ voor de USB-log,
herstelkopie- en behoudscontroles en de stabiliteitsmeting op het fysieke paneel.

0.3.124: nieuwe, herkenbare firmwarepublicatie van de stabiele Roboto-herstelbron.
De decoder gebruikt dezelfde begrensde taakstack en afzonderlijk PSRAM-geheugen
als 0.3.123. Protocol, instellingen en ontwerpformaat veranderen niet.
Deze release wordt ondertekend en als nieuw pakket meegeleverd in Desktop 0.3.23.
De correctie voor icoongrootte uit Homey 0.1.195 / Desktop 0.3.22 blijft aanwezig
in de clients: iconen vullen hun vak, lettergrootte beperkt uitsluitend tekst.
