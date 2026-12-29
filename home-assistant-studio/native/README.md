# Native Button+ Studio-integratie voor Home Assistant

Button+ Studio is een aangepaste integratie (*custom integration*). Ze draait in Home Assistant Core en biedt een Button+ Studio-editor in de zijbalk. De Home Assistant Companion-app en browser gebruiken hun bestaande sessie en Home Assistant-rechten. De integratie opent in hetzelfde Home Assistant-proces twee lokale netwerkpoorten voor het fysieke paneel.

## Applicatieprofiel

- **Gebruik en omgeving.** De integratie draait in Home Assistant Core. Gebruikers openen de gedeelde Studio-editor in de zijbalk of Companion-app. De controller verwerkt ook paneelopdrachten en automatiseringen met gesloten editor.
- **Python, Home Assistant en JavaScript.** Volg [manifest.json](custom_components/buttonplus_studio/manifest.json) voor integratiedependencies en de meegeleverde Node-runtime van de compiler. Gebruik de Home Assistant-leefcyclus voor taken en listeners en verplaats blokkerende I/O uit de eventloop. Volg voor Python de [docstringafspraken](../../ontwerprichtlijnen/README-documenteren.md#voorbeelden-per-taal). Hergebruik voor de browsereditor de bestaande JavaScript-, HTML- en CSS-componenten. Verifieer na een wijziging aan laden of stoppen ook het opnieuw laden van de integratie.
- **Prioriteiten.** Houd de zijbalk en paneelbediening responsief en voorkom dat lange bewerkingen de Home Assistant-eventloop blokkeren. Gebruik de bestaande Home Assistant-sessie, rechten en integraties. Numerieke doelen voor geheugen en responstijd zijn hier nog niet vastgelegd.
- **Gegevens en herstel.** De installatie waarop je het ontwerp opslaat, beheert het ontwerp en de revisie. Het [gedeelde ontwerpmodel](../../standalone-studio/vendor/studio/lib/StudioDesignModel.js) valideert ontwerpwijzigingen via de bestaande editor- en compilerworker. Behoud opgeslagen ontwerpen, lopende plaatsingen en gedeelde koppelingen bij conflicten en upgrades overeenkomstig de [compatibiliteitsafspraken](../../Docs/MAINTAINING.md#studio-and-panel-firmware-compatibility).
- **UI en verificatie.** Hergebruik de gedeelde editor, vertalingen en iconen. Controleer de gewijzigde route in de Home Assistant-zijbalk en test paneelacties of automatiseringen als die geraakt worden. Volg de [gedeelde ontwerpafspraken](../../Docs/README.md#ontwerpdocumenten-en-applicatieprofielen).

### Componenten en ingangen

| Feature | Ingang in Home Assistant | Eigenaar |
| --- | --- | --- |
| Integratie laden en stoppen | Config entry en de sensorplatforms | [Integratie](custom_components/buttonplus_studio/__init__.py) en [Studio-runtime](custom_components/buttonplus_studio/runtime.py) |
| Panelen en pagina’s | Studio-zijbalk en de bestaande Studio WebSocket-routes | [Ontwerpbeheer](custom_components/buttonplus_studio/designs.py), [gedeeld ontwerpmodel](../../standalone-studio/vendor/studio/lib/StudioDesignModel.js) en [compilerworker](custom_components/buttonplus_studio/design_compiler.py) |
| Plaatsing, bevestiging en herstel | Studio-zijbalk, de actie **Ontwerp plaatsen** en beveiligde paneelstatus | [Plaatsing](custom_components/buttonplus_studio/placement.py) regelt lokale plaatsingen. [Gedeelde paneelbediening](custom_components/buttonplus_studio/shared_panel_control.py) draagt een plaatsing met de bijbehorende machtiging over aan de eigenaar. |
| Opslag en reservekopieën | Ontwerpen opslaan en reservekopieën maken of terugzetten in de zijbalk | [Studio-opslag](custom_components/buttonplus_studio/studio_storage.py) bewaart de index en gebruikt de bestaande [ontwerpversies](custom_components/buttonplus_studio/design_versions.py). [Back-upbeheer](custom_components/buttonplus_studio/configuration_backup.py) valideert en herstelt de configuratie. [Ontwerpsnapshots](custom_components/buttonplus_studio/design_snapshot.py) bepalen de projectie voor een paneel en het herstelarchief. |
| Eigen iconen | Uploaden, verwijderen en ophalen in de Studio-zijbalk en validatie van configuratieback-ups | [Eigen iconen](custom_components/buttonplus_studio/custom_icons.py) beheert de bibliotheek en gebruikt het beveiligde paneeltransport of de bestaande Homey-controllerverbinding. |
| Broncatalogus en livevoorvertoning | Studio-bronkiezer, startindeling en selectieve editorwaarden | [Editorbronnen](custom_components/buttonplus_studio/editor_sources.py) stelt de bestaande antwoorden samen met de [apparaatcatalogus](custom_components/buttonplus_studio/catalogue.py), [energiebronnen](custom_components/buttonplus_studio/energy_sources.py) en [mediagroepen](custom_components/buttonplus_studio/media_groups.py). |
| Live waarden | Entiteitsupdates, paneelstatus en bronabonnementen | [Lokale paneelwaarden](custom_components/buttonplus_studio/live_values.py) en [rechtstreekse waarden voor gedeelde panelen](custom_components/buttonplus_studio/direct_live_values.py) beheren hun eigen wachtrijen en laatst bevestigde waarden. |
| Knopbediening | Beveiligde paneelgebeurtenissen, Home Assistant-acties en Studio-voorbeeldbediening | [Knopacties](custom_components/buttonplus_studio/button_actions.py) vertalen fysieke invoer aan de hand van het bevestigde ontwerp. [Bronacties](custom_components/buttonplus_studio/source_actions.py) voeren entiteits- en MQTT-opdrachten uit. [Paneelautomatisering](custom_components/buttonplus_studio/panel_automation.py) beheert de paneelstatus en HA-events. |
| Storingen | Entiteitsupdates, MQTT, acties voor eigen meldingen en afmelding op het paneel | [Storingen](custom_components/buttonplus_studio/incidents.py) beheert observaties, afmeldingen en aflevering. Het [meldingsmodel](custom_components/buttonplus_studio/incident_model.py) normaliseert bronnen en encodeert het bestaande paneelformaat. |
| Controllerkoppelingen | Desktop-koppelroutes, gedeelde werkruimtes en beveiligde Homey-verzoeken | [Controllerkoppelingen](custom_components/buttonplus_studio/controller_links.py) beheert de overdracht en de gedeelde entiteitsrechten. [Homey-controllerverbinding](custom_components/buttonplus_studio/studio_peers.py) beheert de installatie-identiteit, koppelsleutels en geauthenticeerde verzoeken. |
| Paneelregistratie en verbinding | Paneel toevoegen, opnieuw verbinden, wifi en paneel verwijderen in de zijbalk, USB-installatie via Desktop en beveiligde paneelstatus | [Paneelregistratie](custom_components/buttonplus_studio/panel_registration.py) beheert de lokale registratie en adreswijzigingen. [Paneeltransport](custom_components/buttonplus_studio/transport.py) verzorgt de beveiligde protocoluitwisseling. |
| Firmware | Firmware beheren in de zijbalk en ingestelde automatische updates | [Firmwarebeheer](custom_components/buttonplus_studio/firmware.py) stuurt de bestaande routes en automatische planning aan. [Firmwarepakketten](custom_components/buttonplus_studio/firmware_packages.py) zoekt en controleert pakketten. [Firmware-update](custom_components/buttonplus_studio/firmware_update.py) beheert de bewerking, voortgang en paneelverificatie. |

De editor levert een gecompileerd ontwerp aan via `/studio/deploy/start` en leest de voortgang via `/studio/deploy/status/<operationId>`. De actie `buttonplus_studio.deploy_design` compileert het opgeslagen ontwerp met dezelfde compiler op de controller. Beide lokale ingangen gebruiken dezelfde plaatsingsoperatie. Die bewaart het kandidaatontwerp vóór activering. Een bevestiging promoveert het ontwerp pas als token en grootte overeenkomen. Herhaald ontvangen bevestigingen verwerken dezelfde plaatsing één keer. Bij een onderbreking kan een volgende passende paneelstatus de bewaarde plaatsing alsnog bevestigen.

### Ontwerpen opslaan en back-ups herstellen

Ontwerpbeheer deelt dezelfde validatie tussen de editor en gedeelde paneelwerkruimtes. Het gebruikt de bestaande revisiecontrole voor een volledig ontwerp en de eigenaars- en revisiecontrole voor een werkruimte. Opslag schrijft de bestaande ontwerpverwijzingen en de Home Assistant-opslagindex in dezelfde volgorde. Eerst worden ontbrekende ontwerpbestanden geschreven. Na het bewaren van de index kunnen overbodige oude ontwerpbestanden worden opgeruimd.

Back-upbeheer verwerkt het bestaande Home Assistant-bestandsformaat 1. De controle vóór import toont de panelen, compatibele firmware en instellingen. Bij import gelden dezelfde controles opnieuw. De vorige configuratie blijft downloadbaar en later toegevoegde panelen blijven bereikbaar. Nadat instellingen succesvol zijn opgeslagen, vraagt Studio via de bestaande wachtrij opnieuw livewaarden op voor lokaal gekoppelde panelen. Ontwerpen blijven als concept beschikbaar en worden via de gewone plaatsingsroute geactiveerd.

### Eigen iconen

De icooncomponent beheert upload, verwijderen en herstel naar de bestaande Home Assistant-bibliotheek. De lokale route leest het binaire icoonarchief via het paneeltransport. Voor een Homey-paneel gebruikt Studio de bestaande route die de iconen alleen uitleest. Beide routes controleren de inhoud en de bijbehorende SHA-256-ID voordat Studio iconen toevoegt. Back-upbeheer gebruikt dezelfde SVG-validatie en bewaart de herstelde iconen samen met het ontwerp. Herhaald uploaden of ophalen voegt een bekend icoon geen tweede keer toe.

### Levenscyclus en live paneelwaarden

De actieve controller hoort bij de Home Assistant-configuratie-entry. Het laden start de lokale listeners, herstelbewerkingen en entiteiten. Uitschakelen stopt luisteraars en achtergrondtaken en maakt de paneelpoorten vrij. Bij opnieuw laden leest een nieuwe runtime de opgeslagen configuratie. De acties en zijbalk zoeken de geladen entry op.

De index bevat de bronverwijzingen van bevestigde en lopende ontwerpen en blijft in het geheugen. Een vervangen snapshot krijgt een nieuwe index. Een statuswijziging selecteert de betrokken bindings en behoudt de bestaande verwerking voor ruimtes, groepen, accu’s en herstel. Bij het starten of herverbinden ontvangt het paneel eerst de waarden voor de zichtbare pagina. De laatst bevestigde waarden beperken dubbele verzending. Periodieke verwerking blijft beschikbaar voor tijd, externe bronnen en herstel.

De reproduceerbare [meting met twee paneelverbindingen](tests/test_live_values.py) gebruikt de state machine van Home Assistant, één eigen bron per paneel en een gesimuleerd paneelantwoord. De telling geldt voor de waarde-pipeline.

| Scenario | Bronlezingen oud → nieuw | Waarde-updates oud → nieuw | Resoluties van bindingafhankelijkheden oud → nieuw |
| --- | ---: | ---: | ---: |
| Eerste synchronisatie van beide panelen | 2 → 2 | 2 → 2 | 4 → 2 |
| Eén gekoppelde en één ongerelateerde entiteitswijziging | 1 → 1 | 1 → 1 | 7 → 0 |
| Herverbinding van het tweede paneel | 1 → 1 | 1 → 1 | 2 → 0 |

De normale meetroute gaat daarbij van twee opvragingen van de energieconfiguratie naar nul. Verificatie van de actieve paneelstatus gebruikt in dezelfde scenario’s respectievelijk twee, één en één opvragingen.

### Paneelregistratie en verbinding

De bestaande Studio-routes, USB-installatie en Desktop-overdracht komen voor registratie bij dezelfde component uit. Die bewaart de paneelregistratie en het concept samen en meldt het paneel na opslaan bij het Home Assistant-apparatenregister. De transportlaag bewaakt de vijftekencode, de beveiligde terugmeldingen en de vergrendeling per paneel. De bestaande eigendomscontrole loopt via controllerkoppelingen.

Wifi behoudt de bestaande status voor lopende opdrachten. Een beveiligde terugmelding vanaf een nieuw adres leidt tot een verificatie met de bestaande paneelsleutel. Pas na die verificatie bewaart de registratie het nieuwe adres en geeft ze de gewone herverbindingsmelding door. Bij een mislukte verificatie of schrijfbewerking blijft het vorige adres beschikbaar voor een volgende poging.

### Knopacties, storingen en controllerkoppelingen

Bij het bedienen van een aan/uit-schakelaar op het paneel tonen dynamische iconen op datzelfde paneel meteen de gevraagde stand. Dit geldt ook op andere pagina’s als ze exact dezelfde bron gebruiken. De bijbehorende dynamische kleur volgt dezelfde regel. De terugmelding van Home Assistant bepaalt de werkelijke stand. Bij een fout of na 15 seconden zonder terugmelding toont het paneel weer de laatst bekende stand. Een icoon is dus geen bevestiging dat bijvoorbeeld een poort haar eindstand heeft bereikt. De tijdelijke stand blijft buiten de meetgeschiedenis en automatiseringen.

Knopinvoer gebruikt de bevestigde ontwerpversie en dezelfde bronacties als de voorbeeldbediening. De invoercomponent onthoudt welke gebeurtenissen al zijn verwerkt. De bronacties bewaren de nog niet teruggemelde doelwaarden voor volume, licht, verwarming en raambekleding.

De storingscomponent verwerkt entiteitswijzigingen, MQTT en eigen meldingen en bewaart de afmeldstatus in het bestaande Studio-opslagformaat. Bij herverbinden stuurt de component de meldingentoestand opnieuw. Bij een verversing leest hij apparaaticonen en ruimten alleen voor actieve meldingen en bepaalt hij de afmeldtermijn één keer per gebruikte categorie.

Controllerkoppelingen controleren de paneeleigenaar, ontwerpversie en de toegestane HA-bronnen. De Homey-controllerverbinding leidt de tijdelijke paneelbedieningssleutel af. De bedieningscomponent ontvangt die afgeleide sleutel. Plaatsing blijft een afzonderlijke machtiging. Studio bewaart bestaande koppelingen en overdrachten onder dezelfde sleutels en gebruikt de bestaande API-routes, gebeurtenissen en paneelberichten.

### Editor-ID's op lokaal HTTP

De gedeelde browsereditor gebruikt `studio-uuid.js` voor de UUID's van
afbeeldingen, bibliotheekgroepen, paginasjablonen, pagina's, MQTT-apparaatregels,
MQTT-storingsgroepen en hun topics, en de tooltip bij de richting van
raambekleding. `crypto.getRandomValues()` levert de willekeurige bytes ook op
lokaal HTTP. De UUID's behouden hun formaat en bestaande objecten behouden hun
ID. Bestandsvalidatie en revisiecontrole blijven onderdeel van de bestaande
opslagroute. Home Assistant verpakt dezelfde editor als Desktop. Homey voert
dezelfde browsercode uit in zijn eigen editorbundel.

De plaatsingsadapter van Home Assistant behoudt zijn bestaande
hexadecimale taak-ID's. De Node.js-code van Homey en Desktop gebruikt de
UUID-functie van Node.js. Die werkt onafhankelijk van het adres van de editor.

### Opslaggrens voor achtergronden

De editor houdt maximaal 100 afbeeldingen per bibliotheek aan. De bestaande
opslagroute valideert het volledige ontwerp op maximaal 4 MiB aan JSON in
UTF-8. De browser verstuurt het ontwerp één keer via de gewone opslagroute.
Als die route de upload weigert, herstelt de editor de vorige bibliotheek
zolang die intussen niet is gewijzigd en toont hij de opslagfout.

### Keuze van Home Assistant-waarden

De bronkiezer en startindeling gebruiken de bestaande apparaatcatalogus en de geladen Home Assistant-energieconfiguratie. De livevoorvertoning vraagt alleen de opgegeven bronwaarden op. Energievoorvertoning en paneelwaarden gebruiken dezelfde berekeningen voor zon, accu en energiestromen. Mediagroepen leveren de gekoppelde spelers aan de editor en de bestaande paneelstatus aan de bevestigde indeling. Een bronopvraging berekent geen paneelstatus of startindeling als het antwoord die gegevens niet bevat.

De gedeelde apparaatkiezer combineert zoektekst, ruimte, categorie, functie en apparaat. **Meer filters** biedt waar beschikbaar verdieping, integratie, labels, beschikbaarheid en het verbergen van diagnostiek, configuratie en extra attributen. De aantallen tellen kiesbare waarden of acties. De editor onthoudt de filters per geopend ontwerp en soort keuze.

De editorroutes voor de volledige catalogus en schrijfbare acties voegen per apparaat optionele `entityFilters` toe, met per toegestane entiteit het integratiedomein, de namen van apparaat- en entiteitslabels, de eventuele entiteitscategorie, binaire sensorklasse en onbeschikbaarheid. De bestaande ruimte verwijst naar de verdieping. De kiezer gebruikt de beschikbare velden ook bij oudere controllers. De filterkeuze blijft lokaal in het editorgeheugen. Filteren vraagt geen nieuwe gegevens op en verandert de bronverwijzing, toegangsrechten, opslag en paneelberichten niet.

De editor gebruikt de gedeelde apparaatkiezer. De Home Assistant-catalogus groepeert entiteiten per apparaat en biedt per entiteit de status, bekende functies en aanvullende attributen aan. Het ruimtefilter volgt de ruimte van de entiteit of het apparaat. De catalogus publiceert voor aanvullende attributen alleen hun naam en type. Die attributen zijn alleen-lezen en gebruiken de bestaande bronverwijzing van Studio, zonder omzetting van opgeslagen ontwerpen. De livewaarderoute leest het gekozen attribuut bij de eerste synchronisatie en bij entiteitsupdates. Tekstlijsten verschijnen als één door komma’s gescheiden waarde. Configuratiemetadata, als geheim herkenbare attributen en gestructureerde objecten blijven buiten de kiezer.

### Firmwarebeheer

De firmwarepakkettencomponent beheert de GitHub-catalogus, verifieert het opgehaalde bestand en bereidt de bestaande flashmigratie voor. Na de bestaande controles op versie, paneelidentiteit en actieve slotgrootte gebruikt de bewerking hetzelfde beveiligde transport voor verzending, proefstart en bevestiging. Een gedelegeerde firmware-update gebruikt de bestaande machtiging van Homey en dezelfde overdrachtsprocedure. Firmwarebeheer houdt de automatische planning en de Home Assistant-opslagsleutels bij.

De Home Assistant-beheerderssessie beveiligt de firmware-routes. De installatie behoudt de pakketlimieten, controles op toegestane downloadlocaties, integriteits- en handtekeningcontroles en de verificatie van de definitief opgestarte firmware. Een ontbrekende bevestiging gebruikt dezelfde herstelroute met statuscontrole. Toegangstokens en tijdelijke paneelsleutels blijven aan de serverkant.

### Beveiligingsprofiel voor plaatsing

- De beheerderssessie beveiligt de zijbalk en de plaatsingsroutes. De Home Assistant-actie gebruikt de bestaande Home Assistant-context en autorisatie. Voor een plaatsing op een door Homey beheerd paneel geldt de afzonderlijke plaatsingsmachtiging van de eigenaar.
- Bescherm de opgeslagen ontwerpen, koppelsleutels en bevestigde paneelconfiguratie. Paneelverkeer gaat via de bestaande beveiligde lokale verbinding. De headless compiler krijgt een ontwerpsnapshot en kan alleen de toegestane bronroutes aanroepen. Koppelsleutels, codes en toegangstokens horen buiten antwoorden, plaatsingsresultaten en logboeken.
- Gebruik voor deze lokale feature de toepasselijke eisen uit [het beveiligingsontwerp](../../ontwerprichtlijnen/README-beveiliging.md) voor de authenticatiegrens, autorisatie van de plaatsing, formaat en grootte van invoer, en veilige foutafhandeling. Toets de editor- en automatiseringsingang, geweigerde toegang, een verouderde revisie, verkeerde bevestiging en herstel. Leg een uitgebreider profiel en het toepasselijke ASVS-bereik vast bij een wijziging aan de web- of autorisatiegrens.

## Installeren

Vanaf Home Assistant 2026.11 kun je Button+ Studio installeren en op bèta-updates abonneren [via de Marktplaats](../../Docs/INSTALLATIE.md#via-de-marktplaats).

### Handmatige installatie

1. Pak de [openbare release-ZIP](https://github.com/matiediep/buttonplus-studio-home-assistant/releases) uit in `custom_components/buttonplus_studio` van je bestaande Home Assistant-configuratie. Bij Container is dat meestal `/config/custom_components/buttonplus_studio`. Plaats `manifest.json` en de map `www` direct in die map. Als een ouder pakket al een map `custom_components/buttonplus_studio` bevat, gebruik dan de inhoud van die map.
2. Zorg dat fysieke panelen het LAN-adres van deze Home Assistant-installatie op TCP **49880** (beveiligd HTTP) en **49881** (versleutelde knopmeldingen) kunnen bereiken. Gebruik bij Docker-portmapping deze poorten op het LAN-adres van de bestaande containerhost en behoud het configuratievolume en de bestaande webpoort. Home Assistant bereikt het paneel op TCP **8081** (koppelen) en **8082** (opdrachten en ontwerp).
3. Herstart Home Assistant. Kies **Instellingen → Apparaten en diensten → Integratie toevoegen → Button+ Studio**. Studio kiest automatisch het enige geschikte IPv4-adres. Kies bij meerdere netwerken het netwerk van het paneel. De aanbeveling volgt de voorkeur van Home Assistant. Kies ✎ voor een vast adres of portforwarding. Zonder eenduidige keuze verschijnt het handmatige formulier.
4. Open **Button+ Studio** in de zijbalk. Druk tweemaal kort op CONFIG en open **Paneel toevoegen**. Home Assistant zoekt met firmware 0.3.395 via UDP 8081 op het volledige lokale IPv4-subnet van de gekozen adapter. De integratie controleert het antwoord via HTTP. Een containerbridge kan broadcasts blokkeren. Gebruik dan het IP-adres van het paneel. Kies het gevonden paneel en voer de vijftekencode in. Je kunt opnieuw zoeken of het IP-adres handmatig invoeren. Dit vereist Button+ Studio-firmware **0.3.152 of nieuwer**.

Wijzig het adres zo nodig via **Instellingen → Apparaten en diensten → Button+ Studio → ⋮ → Herconfigureer**. Gebruik bij Docker met doorgestuurde poorten het LAN-adres van de host en vink de poortdoorschakeling aan. De Mac-voorziening `BUTTONPLUS_HOST_ADDRESS=file` leest het hostadres uit `/run/buttonplus-host/address`. Een ontbrekend of ongeldig bestand leidt niet tot gebruik van het containeradres. Handmatige instellingen blijven vast. Een bestaande configuratie zonder netwerkkeuze behoudt het oude gedrag van de Mac-voorziening als die is ingeschakeld.

Bij verschillende adressen toont het koppelvenster het ingestelde adres van Home Assistant en het bronadres voor verkeer naar het paneel. Open **Netwerkinstellingen van Button+ Studio** en kies bij de integratie **⋮ → Herconfigureer**. Controleer welk adres het paneel kan bereiken. Open na een wijziging het koppelvenster opnieuw. Vul bij een ander subnet zo nodig het IP-adres van het paneel handmatig in. De editor gebruikt de gekozen interfacetaal. De netwerkwaarschuwing na een herstart gebruikt de systeemtaal van Home Assistant.

Studio controleert bij opstarten en daarna elke minuut de netwerkkeuze (elke 15 seconden voor de Mac-voorziening). Een gekozen adapter volgt een eenduidige adreswijziging. Bij koppelen controleert Studio vóór het verzenden van de code het bronadres van de route naar het paneel. Bij portforwarding en de Mac-voorziening mag dit afwijken van het geadverteerde adres. Alleen de twee beveiligde terugverbindingen bevestigen bereikbaarheid. Na een adreswijziging kan het paneel nog het oude adres gebruiken. Herstel dan het oorspronkelijke adres of kies **Opnieuw verbinden** met een nieuwe CONFIG-code. Koppelherstel hoort bij het oorspronkelijke adres.

De controllerwissel vereist een expliciete bevestiging. Het paneel bewaart één directe controller. Gebruik na een eerdere Button+ Studio-koppeling **Opnieuw verbinden** bij het bestaande paneel en voer een nieuwe vijftekencode in. Een nieuwe rechtstreekse koppeling met Home Assistant vervangt een eerder opgeslagen Homey-controller op dat paneel. Meerdere ondersteunde fysieke panelen kunnen aan dezelfde integratie koppelen. Meerdere Home Assistant-clients openen dezelfde Button+ Studio-configuratie. Bij opslaan vanaf een verouderde versie wordt de wijziging afgewezen. Een tweede directe controllerverbinding vanuit Homey of Desktop voor hetzelfde fysieke paneel vergt een andere opzet en veranderingen buiten deze editie.

Bij een time-out na de bevestigde installatiecode kan de beheerder binnen tien minuten **Opnieuw verbinden** kiezen. Na een Docker-herstart staat het paneel opnieuw in de zoekresultaten bij **Paneel toevoegen** als het configuratievolume en de LAN-adressen gelijk zijn gebleven. Alleen een bevestigde mislukte verbinding krijgt een tijdelijk herstelrecord in de privéopslag van de integratie. De installatiecode wordt niet bewaard. Een geslaagde koppeling, verwijdering of het verstrijken van de termijn verwijdert het herstelrecord. Tijdens stilstand verlopen records worden bij de volgende start opgeruimd.

Vanaf firmware 0.3.390 test het paneel de twee Studio-poorten en de ingestelde webpoort van Home Assistant Core via TCP. Een poort die antwoordt bewijst alleen bereikbaarheid. Bij een externe proxy of aangepaste Docker-poort kan de webpoort aan de LAN-kant afwijken. De diagnose gebruikt het beveiligde antwoord op 8082, ook wanneer beide terugverbindingen uitvallen. De normale gebruikersroute test geen willekeurige adressen of poorten.

Voor paneel en Home Assistant in verschillende VLAN’s is paneelfirmware 0.3.231 of nieuwer nodig. Sta via de router of firewall TCP 8081 en 8082 toe van Home Assistant naar het paneel en TCP 49880 en 49881 van het paneel naar het LAN-adres van Home Assistant. Vul het paneeladres handmatig in. De vijftekencode en de authenticatie van opdrachten en knopacties blijven vereist.

## Verbinden via Button+ Studio Desktop

Open in Desktop **Configuratie → Koppelingen → Home Assistant** en kies **Verbinden met Home Assistant**. Klik op **Zoek Home Assistant** om een lokale installatie te vinden. Als er meerdere worden gevonden, kies je er één. Je kunt het basisadres ook zelf invullen. Klik daarna op **Open Profiel → Beveiliging in Home Assistant**. Kies in je beheerdersprofiel **Toegangstokens met lange levensduur → Maak token aan**. Plak het token in Desktop en klik op **Verbinden**. Links van de knop verschijnt of de verbinding is gelukt. Gebruik op de Docker-host bijvoorbeeld `127.0.0.1:8123` als de webpoort daar op localhost is gepubliceerd. Studio vult `http://` aan als je het protocol weglaat. Voor een externe installatie gebruik je HTTPS of een bereikbaar lokaal IP-adres.

Bij een geadverteerd HTTPS-adres via een proxy kies je het volledige adres uit de zoekresultaten. Desktop controleert het certificaat en de Home Assistant-verbinding zodra je het adres kiest. Als de zoekfunctie via mDNS geen werkend adres vindt, probeert Desktop ook het lokale netwerk via HTTP op poort 8123. Vul het adres zelf in als je installatie alleen via een proxy of een afwijkende poort bereikbaar is en het adres niet verschijnt.

Desktop bewaart het token versleuteld op deze computer, controleert de verbinding opnieuw als je Studio opent en ververst het paneeloverzicht terwijl Studio zichtbaar is. In het Home Assistant-blok kun je **Openen in Home Assistant** kiezen om in de Home Assistant-zijbalk te ontwerpen en te testen. Onder **Home Assistant-verbinding** kun je de panelen handmatig vernieuwen, de toegang bijwerken of de verbinding loskoppelen.

Homey en Home Assistant kunnen tegelijk gekoppeld zijn aan Desktop. Onder **Panelen** in Home Assistant vind je gedeelde ontwerpen als gewone paneelkaarten. Als Homey verbonden is, ontvangt Homey ook de paneel-ID’s van Home Assistant. Dat helpt Studio bij het herkennen van de paneeleigenaar. Bronwaarden en knopacties blijven lopen via de eigen controller van het paneel.

### Een paneel delen tussen Homey en Home Assistant

Geeft Desktop **Home Assistant via Homey · Niet verbonden** aan, open dan dat venster en kies **Verbinden met Home Assistant…**. Vul het adres en toegangstoken van je Home Assistant-installatie in om de gedeelde toegang opnieuw in te stellen. Homey blijft de controller van panelen die daar zijn gekoppeld.

Koppel beide installaties eenmaal aan dezelfde Studio Desktop. Desktop wisselt twee Studio-sleutels uit en controleert of Homey en Home Assistant elkaar kunnen bereiken. Iedere installatie bewaart de eigen koppeling. **Home Assistant loskoppelen** in Desktop trekt de gedeelde toegang op beide controllers in. Beide moeten hun Studio-versie ondersteunen. Homey gebruikt de bestaande lokale Button+-poort **49880** van Home Assistant met een versleutelde Studio-aanvraag. De Home Assistant-webpoort mag op localhost blijven. Op een tweede laptop maak je in Homey een nieuwe verbindingscode. Studio Desktop gebruikt daarna de bestaande verbinding via Homey en toont de Home Assistant-panelen onder **Panelen**. De sleutel geeft toegang tot de paneelontwerproutes en is gescheiden van het Home Assistant-beheerderstoken.

Open **Panelen** om ook de bereikbare gedeelde panelen te zien. Op de gedeelde kaart zie je een voorbeeld van de opgeslagen startpagina en welke installatie het ontwerp bewaart. **Open** gebruikt de gewone paneeleditor. **Opslaan** verstuurt het ontwerp met de eerder geopende paneelversie. Bij een versieconflict bewaart Studio het lokale concept. Koppel het paneel en plaats het ontwerp via de installatie waar het ontwerp staat.

Als je een tweede controller toevoegt, open je het bestaande ontwerp als gedeeld paneel. Koppelen van de apps start geen plaatsing. Voor de fysieke koppeling vragen Homey en Home Assistant de actuele paneelregistraties op, inclusief gekoppelde panelen die offline zijn. Beheert de andere installatie het paneel, open dan het gedeelde ontwerp. Als een gekoppelde installatie haar inventaris niet kan bevestigen, wacht Studio met koppelen tot de installatie weer bereikbaar is. Een verwijderde paneelregistratie blokkeert na een geslaagde controle de koppeling niet meer. Desktop bewaart per controller of loskoppelen is bevestigd en probeert de nog ontbrekende bevestiging bij de volgende verbindingscontrole opnieuw.

## Ontwerpen en bediening

Als Studio Desktop al rechtstreeks met Home Assistant verbonden is, kies je in Desktop **Panelen → Paneel toevoegen → Installeren via USB**. De wizard koppelt via USB en wacht tot Home Assistant de startindeling heeft geplaatst. Als Homey ook gekoppeld is, kies je eerst Home Assistant. Ook bij een schone USB-herinstallatie van een bekend, leeg paneel plaatst de gekoppelde Desktop de startindeling zonder dat de zijbalk open hoeft te staan. Het opgeslagen concept in Home Assistant blijft behouden.

Open **Info → Snelstartgids** in de Button+ Studio-zijbalk voor de eerste USB-installatie en koppeling. Laat de zijbalk na de koppeling open om de startindeling automatisch te plaatsen.

Als een aan Home Assistant gekoppeld paneel een nieuw lokaal IPv4-adres krijgt, verifieert de integratie het nieuwe adres zodra het paneel zich via de bestaande beveiligde verbinding meldt. De koppeling en het ontwerp blijven behouden. Voor rechtstreekse livewaarden op een gedeeld paneel gebruikt de integratie de DHCP-informatie die Home Assistant op het lokale netwerk ziet. Ze neemt een nieuw adres over zodra de bestaande beveiligde live-update daar wordt geaccepteerd.

De integratie vergelijkt de geïnstalleerde paneelfirmware met de meegeleverde, ondertekende versie **0.3.386**. Een nieuw, leeg paneel krijgt deze firmware automatisch. De bestaande eenmalige overstap naar de startindeling op beheerde panelen met firmware **0.3.194 of lager** gebruikt ook deze versie. Na bevestiging vervangt Button+ Studio de paneelindeling eenmalig zodra de Button+ Studio-zijbalk open is. Het volledige ontwerp wordt in één plaatsing geactiveerd. Eigen schermen en knopmodules blijven in de bibliotheek. Een paneel met een eerder bevestigd ontwerp en een afgeronde overstap behoudt die indeling bij een volgende integratie-update. Bij een nieuw leeg paneel bouwt Button+ Studio eveneens de startindeling. Het bevestigde ontwerptoken beschermt indelingen van andere controllers en nieuwere, tussentijds geplaatste ontwerpen.

De startindeling voegt Multimedia, Verlichting, Verwarming, Weer, Raambekleding en Energie toe als Button+ Studio een bruikbare bron vindt. Daar horen ook de bijbehorende snelknoppen bij. Voor audiospelers, lichtkamers, thermostaten en raambekleding is minstens één knopmodule nodig. De beschikbare opslag van het paneel bepaalt hoe groot het ontwerp kan zijn. Open-Meteo en, waar beschikbaar, Buienradar GPS gebruiken de thuislocatie van Home Assistant. Energie toont netvermogen als er een geschikte bron in het Home Assistant-energiedashboard is ingesteld. Kwartierprijzen zijn optioneel. Voor live prijzen gebruikt Button+ Studio de prijsservice van één al geconfigureerde, actieve EnergyZero-integratie. Home Assistant beheert die integratie afzonderlijk. Bij 0 W tonen accu en net een grijze lijn met twee pijlpunten en tonen zonnepanelen een grijze lijn. Tijdens het laden wijst een rode pijl naar de laadpaal. In rust is dezelfde pijl grijs. Plaats een bestaand ontwerp opnieuw om de pijlen op het paneel te zien. De mogelijkheden hangen ook af van de paneelfirmware en de aangesloten knopmodules.

Vanaf 0.1.184 wacht een knopactie voor een apparatensjabloon op een lopende paneelopdracht voordat Studio de actieve indeling controleert. Bij multimedia blijft het teruggekoppelde afspeelsignaal bepalen of de knop Afspelen of Pauze toont. Vanaf 0.1.185 telt Studio volumestappen op vanaf de laatst geaccepteerde doelstand zolang de speler de wijziging nog niet heeft teruggemeld.

Open een gekoppeld paneel en kies **Paneelinstellingen → Temperatuurcorrectie** om de ingebouwde temperatuursensor te corrigeren. Button+ Studio telt de ingestelde waarde op bij de meting, bijvoorbeeld −2,0 °C als het paneel 2,0 °C te hoog meet. Nieuwe panelen beginnen met een correctie van −1,0 °C. De bron **Paneeltemperatuur** gebruikt de correctie direct.

Onder **Info → Visuele voorbeelden** kun je de knoppen op een interactief voorbeeldpaneel uitproberen. Het oranje ledrandje rechtsonder hoort bij **Hoofdmenu**. Klik ergens op die knop om terug te keren.

Kies in de hoofdschermeditor **Weersjablonen → Open-Meteo** voor **Vandaag aan de horizon**, **Vijf dagen in bereik** en **Vandaag per dagdeel**. Onder **Buienradar GPS** staat **Volgende bui**. Zoek een plaats om de live voorbeeldwaarden te zien. Home Assistant bewaart je gekozen locaties en stuurt updates naar geplaatste ontwerpen. Voor de bereikbalken vereist het paneel firmware **0.3.159**. Buiengrafieken werken vanaf **0.3.130**.

De zijbalk hergebruikt de Button+ Studio-editor, preview, knop- en schermbibliotheek, SVG-iconen en ontwerpcompiler. Onder **Library** bewerk je een ontwerp. Open **Gegevensbron** bij een scherm- of knopwaarde. Zoek op apparaat, entiteit of waarde en filter op de Home Assistant-ruimte. De popup toont de status van entiteiten en uitleesbare attributen, zoals de ophaaldatum en afvalsoort van een Afvalbeheer-sensor. Kies per paneelveld één waarde. Kies bij knopacties **Home Assistant** en selecteer de entiteit en actie. Deze editie ondersteunt aan/uit, omschakelen, scènes, scripts en Home Assistant-knoppen. Enkelklik, dubbelklik, driedubbelklik en lang indrukken volgen de bestaande firmwaregebeurtenissen. Snelle temperatuurstappen tellen op terwijl de thermostaat zijn nieuwe doeltemperatuur nog terugmeldt.

### Button+-paneel automatiseren

Koppel het paneel met de vijftekencode aan deze Home Assistant-installatie. Gebruik paneelfirmware **0.3.152 of nieuwer**. Open **Automatiseringen en scènes** en kies bij **Actie toevoegen** een actie van **Button+ Studio**. Selecteer daarna het paneel.

| Actie | Functie |
| --- | --- |
| **Slaapstand wijzigen** | Eenmalig slapen, wakker maken met behoud van de automatische modus, wakker houden of automatisch slapen na vijf minuten zonder bediening inschakelen. |
| **Pagina wijzigen** | Naar een paginanummer of naar de eerste, volgende of vorige bestemmingspagina. |
| **Helderheid instellen** | Stel één of meer percentages in voor hoofdscherm, knopschermen en leds op de actieve pagina. |
| **Helderheidsmodus schermen instellen** | Kies **Vast** of **Automatisch**. Bij automatisch zijn de ingestelde schermpercentages de bovengrenzen. |
| **Achterverlichting instellen** | Laat de achterleds de knoppen volgen, kies een vaste helderheid of dim op basis van omgevingslicht. Kleur en percentage kun je afzonderlijk opgeven. |
| **Knopstand instellen** | Wijzig de zichtbare aan/uit-stand op een aansluiting. Laat de pagina leeg voor alle pagina’s met die aan/uit-knop. Deze actie stuurt alleen de paneelweergave. Gebruik de Home Assistant-actie van de gekoppelde entiteit om bijvoorbeeld de lamp zelf te schakelen. |
| **Paneelinformatie instellen** | Schrijf tekst naar het attribuut `info` van de paginasensor. |
| **PIN-scherm openen** | Kies bij **Actie toevoegen → Op doel** een rechtstreeks gekoppeld paneel en daarna de PIN-actie. Het gekozen paneel wordt het doel van de actie. De paneelfirmware moet 0.3.299 of nieuwer zijn. |
| **Ontwerp plaatsen** | Plaats het laatst opgeslagen ontwerp op het gekozen paneel. De actie werkt ook als de Studio-editor gesloten is en wacht op bevestiging door het paneel. |
| **Paneelstatus uitlezen** | Bewaar het antwoord in een variabele voor een conditie of vervolgstap. Het antwoord bevat onder meer `asleep`, `automatic_sleep`, `page`, `buttons` en de bekende geplaatste indeling in `pages`. |

De PIN-actie gebruikt de standaard doelkeuze van Home Assistant. De
integratie zoekt bij uitvoering één Button+-paneel in het apparatenregister
en gebruikt de bestaande beveiligde paneelverbinding en beheerderscontrole.
Bij een ontbrekend, gedeeld of dubbelzinnig doel stopt de actie vóór
verzending. Kies bij **Icoon** optioneel een naam uit de ingebouwde
Button+-collectie. Bestaande YAML-aanroepen met `panel_id` en bestaande
icoon-ID’s zoals `lock` blijven werken. Met paneelfirmware **0.3.305** of
nieuwer stel je het maximum aantal foute pogingen en de blokkadetijd in.
Standaard toont het paneel na vijf fouten één minuut rode PIN-vakjes met
een aftelling en hervat het daarna dezelfde aanvraag.

Kies voor een vervolgautomatisering bij **Wanneer → Trigger toevoegen → Op doel**
hetzelfde paneel en **PIN-scherm afgerond**. Gebruik in een sjabloon
`trigger.outcome` voor de uitkomst (`accepted`, `cancelled` of `expired`
bij de huidige paneelfirmware) en `trigger.request_id` om de aanvraag te
herkennen. `trigger.name` en `trigger.title` bevatten de naam en koptekst
wanneer het paneel die teruggeeft. De trigger volgt de geselecteerde
panelen via de bestaande gebeurtenis `buttonplus_studio_pin_prompt_result`.

Kies als trigger **Apparaat** en selecteer het paneel. Je kunt starten op indrukken, loslaten, klikken, lang indrukken, aan/uit of een wijziging van pagina of slaapstatus. Filter knoptriggers desgewenst op pagina, aansluiting, zijde en de naam of ID van het geplaatste knop- of hoofdschermontwerp. Gebruik de entiteiten **Slaapt**, **Automatisch slapen** en **Pagina** ook als statusconditie. Op het paneelapparaat staan eveneens de temperatuur, verlichtingssterkte, ingestelde en werkelijke schermhelderheid, automatische schermmodus en achterledmodus. **Paneelstatus uitlezen** bevat onder `lighting` ook de ingestelde ledpercentages en actuele achterledstatus.

De automatische modi gebruiken de lichtsensor in het paneel. Gebruik de luxentiteit als trigger als je eigen luxdrempels of tijdschema’s wilt instellen. Laat zo’n automatisering de schermmodus op **Vast** zetten als zij de percentages zelf bepaalt. De paneelcurve is vastgelegd in de firmware. Een nieuw geplaatst ontwerp kan de schermpercentages en automatische schermmodus opnieuw toepassen.

Voor een knop met aparte aan- en uitweergaven kies je bij de knopmodule **Apparaat aan/uit**, selecteer je een schakelbare Home Assistant-entiteit en plaats je het ontwerp. De paneelstand volgt de entiteit. Een tijdelijke wijziging via **Knopstand instellen** geldt totdat de entiteit van toestand verandert of een nieuw ontwerp wordt geplaatst.

Bestaande automatiseringen kunnen het event `buttonplus_studio_click` blijven gebruiken. Daarnaast bestaan de events `buttonplus_studio_button`, `buttonplus_studio_button_state_changed`, `buttonplus_studio_page_changed` en `buttonplus_studio_sleep_changed`. Een directe Studio-knopactie en een automatisering voor dezelfde klik worden beide uitgevoerd. Voor **Ontwerp plaatsen** kies je het Button+-paneel. Bij een gedeeld paneel voert Homey de plaatsing uit met de afzonderlijke plaatsingsmachtiging. De actie gebruikt het laatst opgeslagen ontwerp inclusief bibliotheekonderdelen. Sla wijzigingen eerst op in Studio. Home Assistant controleert de firmware, modules en actieve ontwerpversie en meldt een fout als het ontwerp intussen is gewijzigd of het paneel de plaatsing niet bevestigt. De actie gebruikt dezelfde paneelfirmware als plaatsing vanuit de editor.

Kies onder **Paneelinstellingen → Startpagina** de gewenste pagina en plaats het ontwerp opnieuw op het paneel. Een andere pagina dan de eerste actieve pagina vereist paneelfirmware 0.3.170 of nieuwer. Het paneel gebruikt die keuze bij opstarten en bij ontwaken uit slaapstand. Vanaf paneelfirmware 0.3.173 opent die pagina ook na het succesvol plaatsen van een ontwerp.

### Apparaatsjablonen uitproberen

Open in **Library** een hoofdschermontwerp en kies **Toevoegen → Apparaten**. Zoek een Home Assistant-apparaat of meetwaarde en filter eventueel op ruimte. Entiteiten die zelfstandig bestaan, zoals helpers, zijn ook vindbaar. Button+ Studio gebruikt de apparaatklasse, eenheid en beschikbare attributen om geschikte waarden voor een indeling te vinden. Zo kan een klimaatentiteit zowel de gemeten temperatuur als de doeltemperatuur leveren. Het sjabloon **Energiestroom** vraagt minstens twee verschillende vermogensmetingen. Voor **Gordijnpositie**, **Luchtkwaliteit** en **Nu speelt** zijn respectievelijk een positie, CO₂-meting en tracktitel nodig.

Bekijk het sjabloon met actuele Home Assistant-waarden, voeg de objecten toe en bewaar het ontwerp. Kies het ontwerp op een actieve pagina van het gekoppelde paneel en klik op **Place on panel → Deploy**. Na bevestiging van de actieve ontwerpversie stuurt Home Assistant de waarden voor metingen, grafieken, meters en statusiconen naar het paneel. Ook een gewijzigde referentiewaarde, zoals trackduur, werkt door in het betreffende sjabloon. Eerder opgeslagen directe Home Assistant-waarden blijven leesbaar. Knopacties gebruiken hun eigen entiteitskeuze.

### Aan/uit-standen bij opnieuw verbinden

Home Assistant bevestigt alle bekende standen op de zichtbare pagina tegelijk. Bij een ontbrekende of onbekende waarde houdt alleen die knop de stand die het paneel toont. Zodra de entiteit weer een geldige stand meldt, werkt Home Assistant de knop automatisch bij. Bij een volledige bevestiging met alleen zichtbare knoppen is geen extra uitlezing nodig. Voor ontbrekende standen en de vergelijking met andere pagina’s gebruikt de integratie de bestaande beveiligde uitlezing van de knopstanden.

### Rechtstreekse bediening van gedeelde Homey-panelen

Voor panelen die aan Homey gekoppeld blijven, gebruikt Home Assistant de bestaande Studio-koppeling om ze als apparaten toe te voegen. Dit vereist Homey Studio 0.1.609, Home Assistant Studio 0.1.205 en paneelfirmware 0.3.251 of nieuwere versies die de gebruikte ontwerpfuncties ondersteunen. Er is geen tweede koppeling met de vijftekencode nodig. Via de lokale netwerkverbinding stelt Home Assistant de slaapstand, pagina, knopstand, schermhelderheid en ledverlichting in. Stel schermen in op vast of automatisch op basis van de ingebouwde lichtsensor. De achterverlichting heeft eigen standen. Gebruik de luxentiteit voor een automatisering met eigen drempels.

Homey geeft Home Assistant automatisch een op het paneel opgeslagen tijdelijke machtiging voor bediening. De machtiging verloopt na 15 minuten of bij paneelherstart en wordt automatisch vernieuwd. Zolang de machtiging geldig is, kunnen commando’s doorgaan als Homey tijdelijk onbereikbaar is. Home Assistant leest statuswijzigingen op het paneel periodiek uit, normaal binnen 30 seconden. De fysieke knopgebaren blijven bij Homey. **Ontwerp plaatsen** vraagt Homey om zijn opgeslagen ontwerp te plaatsen en gebruikt de afzonderlijke plaatsingsmachtiging voor dat paneel. Dit kan vanuit een Homey Flow of vanuit een Home Assistant-automatisering met gesloten Studio-editor. Home Assistant blijft bij tijdelijke onbereikbaarheid controleren op bevestiging door Homey. De actie kan de plaatsingsuitkomst teruggeven als antwoordgegevens. Zet **Opnieuw plaatsen** aan om hetzelfde ontwerp opnieuw door Homey op het paneel te laten zetten.

De actie **RGB-achterverlichting instellen** toont alleen panelen waarop RGB-leds zijn gedetecteerd. Voor rechtstreekse bediening van een gedeeld Homey-paneel geldt ook de ondergrens van paneelfirmware 0.3.251. Eerder opgeslagen scripts en acties blijven dezelfde actie-ID gebruiken en krijgen een foutmelding bij een paneel zonder RGB-leds. Het veld `rgb_connectors` in **Paneelstatus uitlezen** geeft de aansluitnummers met RGB-leds terug. Een lege lijst betekent dat er geen RGB-leds zijn gedetecteerd. Een onbekende inventaris wordt aangeduid met `null`.

## Back-up, herstel en Studio-logboek

Gebruik **Configuratie → Beheer → Reservekopie en herstellen** om ontwerpen, kleuren, eigen iconen, weerlocaties, datum- en tijdinstellingen, temperatuurcorrecties en de logboekinstelling als JSON te bewaren. Oudere Home Assistant-ontwerpback-ups zijn nog importeerbaar. Koppel de panelen uit de back-up eerst opnieuw als je op een andere Home Assistant-installatie herstelt. Later toegevoegde panelen blijven behouden. Studio controleert de firmware bij het voorbereiden en bevestigen van de import en bewaart de vorige inrichting automatisch. Geïmporteerde ontwerpen staan klaar als concept. Gebruik daarna **Plaatsen** om ze te activeren. De back-up bevat geen paneelsleutels of MQTT-inloggegevens.

Zet onder **Configuratie → Beheer → Diagnostiek** uitgebreide logging aan. Je kunt recente Studio-gebeurtenissen bekijken, als JSON downloaden en wissen. Het logboek bewaart maximaal 200 gebeurtenissen en blijft beschikbaar na een herstart. MQTT-berichten, wachtwoorden en toegangstokens worden niet opgenomen. De chipknop naast de paneelnaam geeft toegang tot de afzonderlijke hardwarediagnose.

## Externe MQTT

Verbind de **MQTT-integratie van Home Assistant** eerst met je broker. Onder **Button+ Studio → Configuratie → MQTT** staat de verbindingsstatus. Kies bij een scherm- of knopwaarde **MQTT** en vul een exact topic in. Gebruik een losse waarde of kies een veld uit een JSON-bericht. Kies bij een knopactie **Home Assistant / MQTT → MQTT**, vul topic en bericht in en test de actie desgewenst vóór plaatsing. Studio gebruikt de door Home Assistant beheerde broker en diens inloggegevens. Homey en Desktop beheren hun eigen brokerverbindingen. De verbinding tussen Studio en het paneel gebruikt beveiligd lokaal HTTP.

## Eigen iconen terughalen

Open **Configuratie → Eigen iconen → Iconen terughalen vanaf een paneel** en kies een bereikbaar paneel met firmware **0.3.111** of nieuwer. Bij een paneel dat via de Studio-koppeling met Homey wordt gedeeld, leest Homey de iconen uit. Home Assistant voegt alleen de ontbrekende iconen aan zijn eigen bibliotheek toe. Het paneel blijft bij de bestaande controller gekoppeld.

## Firmware en verificatie

Open **Configuratie → Firmware → Bijwerken via netwerk** op een gekoppeld paneel met firmware 0.3.152 of nieuwer. Gebruik de meegeleverde firmware of kies een eigen ondertekend `.bpf`-bestand en klik op **Bijwerken**. Studio voert een benodigde flashmigratie automatisch uit zonder een leveranciersback-up te vragen. Het paneel controleert de handtekening en Studio bevestigt de nieuwe versie na de proefstart.

Voor een gedeeld Homey-paneel is firmware **0.3.242** of nieuwer nodig. Kies op hetzelfde scherm het paneel met het label **Homey** en selecteer een nieuwer ondertekend pakket. Homey geeft het paneel tijdelijke toestemming voor dat pakket. Home Assistant verstuurt het bestand en bevestigt de proefstart rechtstreeks via lokaal HTTP. De koppeling, ontwerpen en instellingen blijven behouden. Breng een ouder paneel eerst via USB op firmware 0.3.242 of nieuwer, met behoud van de bestaande koppeling.

Open **Configuratie → Firmware → GitHub** en voer een leestoken in voor de vaste repository `matiediep/buttonplus-firmware-test`. Gebruik **Zoek naar nieuwe firmware** voor een directe controle. Schakel automatische installatie per paneel in om firmware na een verhoging van de integratieversie te installeren. Dit gebruikt de beveiligde paneelverbinding en vereist firmware 0.3.152 of nieuwer. Voor USB-installatie of herstel gebruik je **Button+ Studio Desktop → Configuratie → Firmware → Firmware herstellen**.

De integratie gebruikt SPAKE2 voor de code, geauthenticeerde en versleutelde berichten over lokaal HTTP voor ontwerpen en waarden, en het aparte versleutelde kanaal voor knopacties. Firmware 0.3.152 levert de opstartmelding waarmee Button+ Studio na een herstart de actuele bronnen opnieuw stuurt. De lokale Home Assistant-installatie is getest met een gesimuleerd paneel, inclusief vijf apparaatsjablonen, verandering van waarden en bevestiging van plaatsing. Een fysieke koppeling en weergave zijn nog niet beproefd.

## Datum en tijd op het paneel

Vanaf integratie 0.1.183 levert Home Assistant ook de dag, maand en weekdag als losse
schermwaarden, bijvoorbeeld voor de startpagina. De datum en tijd volgen standaard de
tijdzone van Home Assistant. Een tijdzone ingesteld in Studio heeft voorrang. Home Assistant
ververst datum- en tijdvelden die de controller levert aan het begin van de minuut.
De uurlijkse correctie van de stand-byklok gebruikt dezelfde tijdzone.

## Temperatuur en omgevingslicht

Vanaf firmware **0.3.266** kan het paneel gewone temperatuur- en luxvelden zelf
bijwerken. Plaats het ontwerp opnieuw om dit te activeren of om een nieuwe
temperatuurcorrectie toe te passen. Voor velden die Home Assistant levert,
stuurt de integratie wijzigingsupdates voor de betrokken bindings. De
temperatuur- en luxentiteiten in Home Assistant blijven de paneelmetingen tonen.

## Storingsmeldingen

Wie een storing afmeldt op een rechtstreeks aan Home Assistant gekoppeld
paneel, meldt die gebeurtenis ook af in Studio en op de andere panelen die
dezelfde melding tonen. Handmatige afmeldingen gaan direct na opslag naar de
panelen. **Alles afmelden** gebruikt een kort verzamelvenster voor de bestaande
paneelgebeurtenissen. De controller schrijft de batch in één keer weg en stuurt
de wijzigingen samen per storingspagina. Een volgende synchronisatie herstelt
een aflevering waarvan het paneel de ontvangst niet kon bevestigen.

### Storingsacties voor een gedeeld Homey-paneel

`report_incident` en `withdraw_incident` ondersteunen optioneel het
Home Assistant-apparaat-ID `device_id`. Het apparaat moet via de bestaande
Studio-koppeling door Homey worden gedeeld. Zonder dit veld gebruiken beide
acties het bestaande lokale meldingspad. Beide ingangen vereisen beheerdersrechten
of uitvoering vanuit een automatisering.

De integratie vraagt alleen de bekende eigenaar om een wijziging via
`POST /studio/controller/panel-incident` op de bestaande Studio-bridge. De
aanvraag bevat `panelId`, `incidentId` en een `report` met titel, toelichting,
categorie, urgentie en icoon, of `report: null` om de melding in te trekken.
Homey valideert de koppeling, de velden en het actieve paneelontwerp. Meldings-ID’s
zijn afgeschermd per koppeling en paneel. Herhalen met hetzelfde ID wijzigt dezelfde
melding. Een succesvolle respons bevat `panelId` en `acknowledgedFrames`.
Home Assistant geeft deze bevestiging op verzoek terug als
`{controller, panel_id, acknowledged_frames}`. Bij een time-out kan hetzelfde
ID opnieuw worden aangeboden. De paneelberichten en firmware blijven hetzelfde.

## Onderhoud en builds

Het pakket bevat ondertekende paneelfirmware 0.3.386 voor de bestaande Studio-updateprocedure. De ondertekende overgangsbuilds 0.3.240 en 0.3.280 bedienen panelen met slots van 2 MiB. Gebruik voor flashmigratie de Studio-editie die het paneel beheert.

De integratie volgt dezelfde ontwikkel- en releasecyclus als Button+ Studio voor Homey en Button+ Studio Desktop. Neem gedeelde wijzigingen in dezelfde wijziging mee en behoud de Home Assistant-adapter voor entiteiten, acties, authenticatie en koppeling. Button+ Studio Desktop verzorgt firmware-installatie, back-ups en herstel via USB. Zie de [projectbrede afspraken](../../Docs/MAINTAINING.md#maintain-and-build-all-three-studio-editions).

Bouw bij een Button+ Studio-release het installatiepakket van de native integratie vanuit dezelfde bronversie. Gebruik vanuit de projecthoofdmap `node home-assistant-studio/native/stage.cjs` met de geïnstalleerde Desktop-bouwafhankelijkheden. Maak daarna de release-ZIP met `python3 home-assistant-studio/native/package_marketplace.py <uitvoermap>`. Marketplace pakt het archief direct in `custom_components/buttonplus_studio` uit. Het archief bevat daarom `manifest.json` op het hoogste niveau en de gegenereerde editor en compiler in `www`. De verpakking gebruikt de gevolgde integratiebestanden en de gegenereerde browserbestanden. Het script vervangt de bestaande ZIP pas nadat de nieuwe ZIP is gevalideerd. Home Assistant installeert de vastgelegde Node.js-runtime om diezelfde compiler te kunnen uitvoeren voor **Ontwerp plaatsen** terwijl de editor gesloten is. De Linux-wheels ondersteunen amd64 en arm64, inclusief de musl-omgeving van Home Assistant OS en Container. Controleer voor uitgifte de zijbalk, de gewijzigde gedeelde functies en de toepasselijke Home Assistant-workflows. Vermeld welke bediening met een simulator of met fysieke hardware is gecontroleerd.

## Configuratienummer op de paneelkaart

Vanaf integratie 0.1.276 ontvangt Studio Desktop bij een rechtstreeks gekoppeld Home Assistant-paneel ook het nummer van de bevestigde paneelconfiguratie. De paneelstatus en de ontwerpweergave gebruiken hiervoor hetzelfde optionele veld `configurationRevision`. Dit nummer komt uit het herstelarchief dat Home Assistant bij plaatsing naar het paneel stuurt. Opslaan van een concept verandert het nummer niet.

Het nummer blijft bij de lopende plaatsing totdat het paneel de verwachte ontwerpcode en grootte bevestigt. Na een onderbreking gebruikt herstel dezelfde controle. De status leest alleen de opgeslagen bevestiging, zonder extra netwerkverzoek. Bij een onbekend of vreemd ontwerp en bij plaatsingen van oudere integraties blijft het nummer leeg tot een nieuwe bevestigde plaatsing. Er is geen firmwarewijziging nodig.

## Versies van een gekoppeld Homey-paneel bekijken

Bij het paneel staan **Opgeslagen** en **Op paneel**. De eerste code identificeert het opgeslagen ontwerp. De tweede identificeert het bevestigde actieve ontwerp. Een streepje bij **Op paneel** betekent dat de actieve versie op dat moment niet bevestigd kan worden. Live waarde-updates veranderen deze codes niet. De grafische koppeling via Desktop kan deze versies meesturen met het overzicht.

Voor de lokale proef kan Home Assistant de status ook zelfstandig ophalen. Reserveer in Homey-appinstellingen onder `studioPanelStatusClients` een willekeurig token van 64 hextekens per paneel-ID. Zet het lokale IPv4-adres, dezelfde ID en het token in `buttonplus_studio_homey_status.json` in de Home Assistant-configuratiemap met de velden `address`, `panelId` en `token`. De integratie controleert het Homey-certificaat en leest de status iedere tien seconden. Onder **Configuratie → Koppelingen → Homey** en naast het Homey-icoon in de zijbalk staat de laatst gecontroleerde verbindingsstatus. Het token geeft toegang tot de naam, firmwareversie en ontwerpcodes van dit ene paneel. Verwijder de vermelding in Homey om de toegang in te trekken.

De koppeling tussen Homey en Home Assistant deelt het bewerkbare paneelontwerp, inclusief de bronverwijzingen. Per paneel bewaart één controller het ontwerp. Met paneelfirmware 0.3.222, Homey Studio 0.1.539 en Home Assistant Studio 0.1.171 kan Home Assistant gewone waardeobjecten op een Homey-paneel rechtstreeks bijwerken. Kies de Home Assistant-entiteit in de Home Assistant-editor en plaats het ontwerp via Homey. Bij het waardeobject staat de bron vermeld. Home Assistant leest de entiteit lokaal en verstuurt de livewaarde via zijn eigen beveiligde verbinding met het paneel. De omgekeerde plaatsingsroute, met Home Assistant als opslaglocatie voor het ontwerp en Homey als extra bron, is nog in ontwikkeling.


## Een gedeeld Homey-ontwerp aanpassen

In het voorbeeld van een gedeeld Homey-paneel kun je lokaal door pagina’s bladeren. Studio vraagt waarden uit het bevestigde paneelontwerp bij Homey op en laat Homey de daar ingestelde knopacties uitvoeren. Het voorbeeld verwerkt de teruggegeven apparaatstatus direct. Homey blijft het ontwerp en de paneelkoppeling beheren.

Kies **Open** op de gewone paneelkaart. **Opslaan** werkt het ontwerp op Homey bij. Homey en gekoppelde Desktop tonen de nieuwe opgeslagen versie. Het fysieke paneel behoudt de bevestigde versie tot je het ontwerp plaatst.

### Apparaten van twee controllers op één pagina

Bij apparaatpagina’s vermeldt de keuzelijst de controller naast de apparaatnaam. Een bestaande keuze van de andere controller toont zijn icoon, staat grijs en laat zien waar je haar kunt bewerken. Met **Verwijderen** haal je alleen de keuze uit de pagina. Elke editor biedt zijn eigen apparaten aan.

In **Bibliotheek → Hoofdschermen** en in de knopmodule-editor blijft de bronkeuze van een waarde van de andere controller vaststaan. Je kunt de weergave aanpassen en het object verwijderen. De bewerkbaarheid van een knopactie hangt per kliktype af van de actiebron. Weer- en Energiepagina’s behouden hun bestaande bronnen totdat je een bron expliciet wist. Studio toont de broniconen als beide installaties gekoppeld zijn.

Verlichting, thermostaten, multimedia en raambekleding gebruiken voor reguliere apparaatbediening de gekoppelde Studio-installatie die het apparaat beheert. Plaatsings- en actierechten blijven per gekoppeld paneel en gekozen apparaat beperkt. Bij een door Homey beheerd paneel vereisen Home Assistant-livewaarden firmware 0.3.222 of nieuwer. Gemengde mediafavorieten en kamergroepen zijn niet onderdeel van deze route. Testbediening op een fysiek gemengd paneel blijft nog te bevestigen.

## Een gedeeld Homey-ontwerp plaatsen

Met plaatsingstoegang kun je vanuit de paneeleditor **Ontwerp plaatsen** kiezen. Controleer bij een gewijzigd ontwerp de codes in het bevestigingsvenster en klik op **Plaatsen**. Homey schrijft de opgeslagen versie naar het fysieke paneel en controleert de actieve versie. Als het opgeslagen ontwerp tijdens de plaatsing verandert, vraagt Studio om de nieuwste versie te openen.

Reserveer voor plaatsing een apart token van 64 willekeurige hextekens per paneel-ID in de Homey-appinstelling `studioPanelPlacementClients`. Voeg het als `placementToken` toe aan de lokale Home Assistant-configuratie voor het gedeelde paneel. Dit token geeft toegang tot de plaatsing en plaatsingsstatus van het opgeslagen ontwerp van dat paneel. Verwijder de vermelding in Homey om de toegang in te trekken.

Voor een Sonos-speaker die Home Assistant niet automatisch vindt, kun je het lokale IP-adres in de Sonos-integratie opgeven met `sonos.media_player.hosts`. Button+ Studio gebruikt de spelers uit die integratie voor favorieten en bediening. Zie de [Sonos-configuratie van Home Assistant](https://www.home-assistant.io/integrations/sonos/#advanced-use).

Voor Home Assistant Container op een Mac met een wisselend LAN-adres is er een [optionele lokale netwerkconfiguratie](../macos/README.md).

### Auto bedienen in het voorbeeld

Voorverwarmen en laden in het interactieve voorbeeld bedienen de gekoppelde Home Assistant-schakelaars direct. Met één knoppenbalk wisselt dezelfde laadschakelaar tussen aan en uit. Met drie balken zijn starten en stoppen afzonderlijke knoppen. Bij afzonderlijke bediening en terugmelding op een smalle indeling stop je door lang in te drukken. De eigenaar van de bron controleert de opdracht.

### Camerafoto’s op het paneel

Kies op een hoofdscherm of vrije knop **Toevoegen → Camera**. Selecteer een zichtbare
camera-entiteit van deze Home Assistant-installatie en plaats het ontwerp op een paneel
met firmware 0.3.398 of nieuwer. De integratie gebruikt de bestaande camerakoppeling.
Alleen een zichtbare pagina op een wakker paneel vraagt foto’s op. De camera bepaalt
hoe vaak de foto wijzigt. Bij uitval verdwijnt het beeld na vijf seconden zonder
verversing. Een doorlopende videostream wordt niet gestart. De lokale tests gebruiken
een beeldbron uit de testsuite. Een fysieke camera op Home Assistant moet nog worden
gecontroleerd.
