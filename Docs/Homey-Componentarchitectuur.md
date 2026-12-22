# Componentverantwoordelijkheden van Button+ Studio voor Homey

Dit overzicht legt vast **waar functionaliteit thuishoort** bij nieuwe wijzigingen en bij het geleidelijk opdelen van de Homey-app. Het is gebaseerd op de broncode rond commit `83007bc4`. De bronlinks wijzen naar huidige implementaties. Eén bestand kan nu nog werk van meerdere componenten bevatten, vooral [`Studio.js`](../homey-app/lib/Studio.js), [`StudioRuntime.js`](../homey-app/lib/StudioRuntime.js) en het [Homey-paneeldevice](../homey-app/drivers/panel_hardware/device.js).

De componenten hieronder zijn verantwoordelijkheidsgebieden. Elke component is vanuit andere componenten alleen via zijn publieke interface bereikbaar. De voorbeelden van publieke operaties beschrijven wat een aanroeper nodig heeft en leggen nog geen methodenamen of signatures vast. Voor een wijziging aan een bestaand publiek contract gelden de [afspraken in AGENTS.md](../AGENTS.md#contractgestuurde-componentarchitectuur).

## Ingangen en Homey-integratie

Wanneer de editor op de achtergrond zijn apparaten en Flows vrijgeeft, markeert hij de catalogus als onvolledig. Bij terugkeer laden alleen de zichtbare waarden. De eerstvolgende kiezer die alle apparaten nodig heeft, haalt de volledige catalogus op via de bestaande Studio-API. Zo blijven ook apparaten beschikbaar die nog nergens in het ontwerp staan.

| Component | Functionaliteit die hier thuishoort | Publieke grens en huidige bron |
|---|---|---|
| **Studio-editor** | Toont de bibliotheek, pagina-indeling, bronkeuze en previews. Beheert tijdelijke scherm- en bewerkstatus, gebruikersinteractie en vertaling van schermteksten. | Werkt via de Studio-API. Het lokale apparaatvoorbeeld toont de gekozen apparaten in de actuele volgorde en laat lege keuzeregels buiten beschouwing. Groepen verschijnen vanaf twee gekozen leden. Bij opslaan en het verlaten van het formulier controleert de editor alle regels. De regels voor een geldig ontwerp horen bij het ontwerpmodel. [Editor](../homey-app/settings/studio.js) |
| **Studio-API** | Vertaalt Homey-verzoeken naar een opdracht of vraag aan de verantwoordelijke component. Verwerkt requestvelden en vertaalt resultaten en fouten naar API-antwoorden. | Biedt de Studio-routes aan de editor en andere toegestane aanroepers. Een revisieconflict wordt hier naar de API vertaald en in de verantwoordelijke component vastgesteld. [API-routes](../homey-app/api.js) |
| **Runtime** | Start en stopt de app, maakt componenten aan, koppelt concrete implementaties aan hun interfaces, en ruimt appbrede listeners en resources op. | Biedt de levenscyclus van de app. Domeinregels voor bijvoorbeeld plaatsing, storingselectie en knopgedrag horen bij de betreffende component. [App](../homey-app/app.js), [runtime](../homey-app/lib/StudioRuntime.js) |
| **Homey-paneeladapter** | Registreert gekoppelde panelen als Homey-apparaat. Beheert de Homey-koppel- en reparatiestappen, koppelt fysieke identiteit aan het Homey-device en vertaalt paneelstatus naar beschikbaarheid en capabilities. Gebruikt detectie om adreswijzigingen te verwerken. | Geeft het geregistreerde paneel en zijn Homey-status door en vertaalt capability-wijzigingen naar paneelopdrachten. De beveiligde koppeling en het draadprotocol horen bij de paneelverbinding. [Driver](../homey-app/drivers/panel_hardware/driver.js), [device](../homey-app/drivers/panel_hardware/device.js), [detectie](../homey-app/lib/StudioPanelDiscovery.js) |
| **Homey-integratie** | Leest Homey-apparaten, capabilities, zones, logische variabelen en beschikbare Flows. Beheert SDK-abonnementen, voert Homey-opdrachten uit en registreert de Studio Flow-kaarten, hun argumenten en triggers. | Biedt bronwaarden, abonnementen, apparaatopdrachten en Flow-acties. Een Flow-kaart voor paneelbediening gebruikt dezelfde bedieningsfunctie als de editor. [Homey API](../homey-app/lib/StudioHomeyApi.js), [Flow-kaarten](../homey-app/lib/StudioFlows.js) |

### Een knopactie toevoegen

De Studio-editor gebruikt hetzelfde plusmenu onder het paneel en bij een leeg kliktype in **Acties**. De keuze geldt voor 1×, 2×, 3× of lang indrukken. Een kant-en-klare module is alleen beschikbaar op een volledig vrije knop. De koppeling gebruikt het gekozen kliktype. Het openen van het menu vraagt geen apparaatgegevens op. Een keuze bewerkt het lopende ontwerp en laat acties bij andere kliktypen staan.

### Schakelacties kiezen

De gedeelde editor toont bij inschakelen, uitschakelen en wisselen alleen schrijfbare ja/nee-functies met een uitleesbare stand. De standaardfunctie `onoff` en haar subkanalen kunnen ook zonder terugmelding expliciet aan of uit. Wisselen vereist altijd terugmelding. Een drukknop (`button` of `button.*`) geeft een eenmalige opdracht en hoort niet bij deze keuzes.

De editor past deze regel toe bij de functiekeuze, bij het veranderen van de actie en bij het maken van een knopscherm vanuit een apparaat. De naam **Aan / uit** voor `onoff` laat de richting over aan de gekozen actie. De oorspronkelijke titel blijft doorzoekbaar. De catalogus, opgeslagen koppelingen en uitvoering van bestaande ontwerpen blijven ongewijzigd.

## Ontwerp, plaatsing en opslag

| Component | Functionaliteit die hier thuishoort | Publieke grens en huidige bron |
|---|---|---|
| **Ontwerpmodel en bibliotheek** | Beheert de betekenis en geldigheid van ontwerpen, pagina’s, schermen, knopmodules, sjablonen, bronverwijzingen en instellingen die onderdeel zijn van het ontwerp. Beheert de bewerkbare bibliotheek, standaardontwerpen en de regels voor hergebruik en verwijderen van gedeelde onderdelen. | Biedt het bewerkbare ontwerp en operaties om het te valideren en op te slaan. Beslist bijvoorbeeld of een sjabloon mag worden verwijderd terwijl een geplaatst ontwerp het gebruikt. [Homey-ontwerpbeheer](../homey-app/lib/features/designs/StudioDesigns.js), [gedeeld ontwerpmodel](../homey-app/lib/StudioDesignModel.js), [pagina’s](../homey-app/settings/device-pages.js), [standaardontwerp](../homey-app/settings/starter-design.js) |
| **Ontwerpcompiler** | Zet een geldig ontwerp en de hardwarekenmerken om in binaire paneelgegevens, inclusief componentposities, afbeeldingen, lokale paginaroutes, waarde-ID’s en bindingsinformatie. Rasteriseren en het encoderen van het ontwerp horen hier. | Ontvangt expliciete invoer en levert het gecompileerde ontwerp, de bindingsinformatie en eventuele waarschuwingen op. De plaatsingscomponent regelt het opvragen van de invoer en de overdracht. [Compiler](../homey-app/lib/native/CompileDesign.js), [rasterizer](../homey-app/lib/native/SvgRasterizer.js) |
| **Plaatsing en teruglezen** | Beheert de plaatsingsoperatie van start tot bevestiging. Controleert de ontwerp- en paneelrevisies, vraagt hardware en bronvereisten op, gebruikt de compiler, bepaalt volledige of gedeeltelijke overdracht en verwerkt voortgang, herstel en eventueel teruglezen van het configuratiearchief. Bepaalt wanneer een eerste ontwerp, een overdracht tussen controllers of een herstelplaatsing kan starten. | Biedt plaatsing starten, voortgang opvragen, geplaatst ontwerp teruglezen en vorig ontwerp herstellen. Markeert een ontwerp pas als actief nadat de bevestiging met het verwachte token en de grootte overeenkomt. [Plaatsingsoperatie](../homey-app/lib/features/placement/StudioPlacement.js), [startontwerp, USB-herstel en Desktop-overdracht](../homey-app/lib/features/placement/PlacementSetup.js), [archief en herstel](../homey-app/lib/features/placement/PlacementArchive.js), [gedeeltelijke overdracht](../homey-app/lib/native/DesignDelta.js) |
| **Opslag en reservekopieën** | De opslagadapter bewaart concepten, bevestigd actieve ontwerpen, revisies en lopende plaatsingen in Homey Settings. Back-upbeheer exporteert de aangewezen gegevens en valideert, toont en importeert een reservekopie via de verantwoordelijke componenten. | Biedt gerichte lees- en schrijfoperaties en back-upfuncties. De plaatsingscomponent beslist wanneer een bevestigd ontwerp mag worden bijgewerkt. Koppelgegevens blijven eigendom van de paneelverbinding of de betreffende controllerintegratie. [Geplaatste ontwerpen](../homey-app/lib/StudioAppliedDesigns.js), [opslag en revisies](../homey-app/lib/StudioSync.js), [back-ups](../homey-app/lib/StudioBackup.js) |
| **Iconen en grafische bronnen** | Beheert import, validatie, identificatie en beschikbaarheid van aangepaste iconen, achtergronden en media-afbeeldingen. Levert de grafische bron voor editorpreview en compilatie. | Biedt grafische bronnen ophalen, toevoegen en verwijderen. Het omzetten van de bron naar een specifieke paneelweergave hoort bij de compiler. [Iconen](../homey-app/lib/StudioIcons.js), [achtergronden](../homey-app/settings/background-assets.js), [favorietafbeeldingen](../homey-app/lib/StudioFavoriteArtwork.js), [live streammedia-afbeeldingen](../homey-app/lib/MediaArtwork.js) |

## Tijdens gebruik

| Component | Functionaliteit die hier thuishoort | Publieke grens en huidige bron |
|---|---|---|
| **Paneelverbinding** | Regelt de beveiligde koppeling met de vijftekencode, transportauthenticatie, berichten en antwoorden, bulkuploads, en de transportwachtrij. Decodeert inkomende paneelberichten en geeft gebeurtenissen door. Beheert ook de protocolopdrachten voor wifi en het uitlezen van hardware. | Biedt gerichte protocoloperaties voor plaatsing, live waarden, bediening en onderhoud. Geeft bijvoorbeeld een knopgebeurtenis door aan de actiecomponent, die bepaalt wat de knop doet. [Paneelverbinding op Homey](../homey-app/lib/features/panel-connection/StudioPanelConnection.js), [Paneelclient](../homey-app/lib/native/PanelClient.js), [HTTP](../homey-app/lib/native/PanelHttp.js), [knoptransport](../homey-app/lib/native/PanelActions.js), [transportwachtrij](../homey-app/lib/native/PanelValueQueue.js) |
| **Bronnen en broncatalogus** | Biedt beschikbare bronnen en hun mogelijkheden aan de editor en de runtime. Haalt bronwaarden op uit Homey, MQTT en andere adapters. Brongebonden logica zoals weer, energie, lichtkamers en media blijft bij de bijbehorende bron of integratie. De MQTT-adapter beheert brokerverbindingen, abonnementen en publicatie voor ingestelde bronnen en acties. | Biedt broncatalogus, lezen, abonneren en, waar van toepassing, gerichte acties. Een bron hoeft alleen te weten welke waarde of actie wordt gevraagd. [Broncatalogus](../homey-app/lib/Studio.js), [MQTT](../homey-app/lib/StudioMqtt.js), [weer](../homey-app/lib/PanelWeather.js), [energieprijzen](../homey-app/lib/StudioEnergyPrices.js), [lichtkamers](../homey-app/lib/StudioLightRooms.js), [mediagroepen](../homey-app/lib/StudioMediaGroups.js), [live mediabronnen](../homey-app/lib/StudioMediaValues.js) |
| **Live waarden** | Bepaalt op basis van het bevestigde ontwerp welke bronnen per paneel gevolgd worden. Zet bronwijzigingen en systeemwaarden om naar updates per waarde-ID. Beheert abonnementen, hersturen na opnieuw verbinden en samenvoegen van updates op toepassingsniveau. | Biedt het activeren, verversen en stoppen van bindings. Laat de paneelverbinding bepalen hoe de resulterende updates over de verbinding worden verstuurd. [Bindings](../homey-app/lib/StudioBindings.js), [beginwaarden](../homey-app/lib/features/live-values/StudioInitialValues.js), [hervatten na plaatsing](../homey-app/lib/features/live-values/resume-placement.js), [systeemwaarden](../homey-app/settings/system-values.js) |
| **Paneelbediening en knopacties** | Behandelt opdrachten voor onder meer pagina, helderheid, slaapstand en verlichting. Gebruikt bij een knopgebeurtenis het bevestigde ontwerp om de actie te bepalen. Beheert het gedrag van lang indrukken en herhalen en laat de juiste adapter een Homey-, media- of MQTT-actie uitvoeren. | Biedt paneelopdrachten en een ingang voor knopgebeurtenissen. De Homey-adapter verwerkt capability-status en de Flow-adapter publiceert triggers. [Fysieke invoer](../homey-app/lib/features/panel-control/StudioPanelInput.js), [knopacties](../homey-app/lib/features/panel-control/StudioButtonActions.js), [paneelbediening](../homey-app/lib/features/panel-control/StudioPanelControls.js), [Homey-apparaat](../homey-app/drivers/panel_hardware/device.js), [Flow-kaarten](../homey-app/lib/StudioFlows.js) |
| **PIN-scherm** | De panelen valideren fysieke invoer lokaal. De Studio-instellingen beheren de per-paneelverificatie en de compiler bindt die aan beschermde verbindingen. | [PIN-protocol](../homey-app/lib/native/PinPrompt.js), [Flow-adapter](../homey-app/lib/StudioFlows.js) en [paneelcomponent](../native-v2/main/panel_pin.c) verwerken opdrachten en gelogde uitkomsten via de bestaande beveiligde paneelverbinding. |
| **Paneelnotificaties** | Flow-kaarten kiezen een paneel, ID, tekst en kleur of een kleurblokkade. | [Paneelbediening](../homey-app/lib/features/panel-control/StudioPanelControls.js) controleert de firmwareversie. De [paneelclient](../homey-app/lib/native/PanelClient.js) verstuurt de opdracht en controleert de bevestiging. De paneelfirmware beheert de lijst, blokkades en weergave. |
| **Storingspagina’s** | Beheert de Homey- en MQTT-storingsbronnen, de lijst met categorieën, de aflevering van meldingen en de bevestiging van de actieve storingspagina. | De bestaande Studio-ingangen verwerken wijzigingen in het ontwerp, paneelmeldingen en meldingen vanuit Flows. Plaatsing meldt dat het ontwerp actief is. De [storingsfeature](../homey-app/lib/features/incidents/StudioIncidentPages.js) gebruikt het gedeelde [meldingsmodel](../homey-app/lib/StudioIncidents.js) en de geauthenticeerde paneelverbinding. Layout en compilatie blijven onderdeel van het ontwerpmodel. |

## Onderhoud en samenwerking met andere controllers

| Component | Functionaliteit die hier thuishoort | Publieke grens en huidige bron |
|---|---|---|
| **Firmwarebeheer** | Zoekt firmwareversies, verwerkt firmwarebestanden, controleert geschiktheid voor het paneel en beheert de update- of upgradeoperatie inclusief voortgang en controle van de actieve firmware na afloop. | Biedt beschikbare firmware, update starten en status opvragen. Gebruikt de paneelverbinding voor overdracht. [Releases](../homey-app/lib/native/FirmwareReleases.js), [updates](../homey-app/lib/native/FirmwareUpdate.js), [upgrades](../homey-app/lib/native/FirmwareUpgrade.js) |
| **Controllerintegraties** | Beheert geautoriseerde toegang voor Studio Desktop en samenwerking met Home Assistant. Regelt toestemming, paneeleigenaarschap en welke modellen, bronnen of waarde-ID’s aan een andere controller worden vrijgegeven. | Biedt toegestane externe operaties via de publieke interfaces van ontwerpbeheer, plaatsing, live waarden en firmwarebeheer. [Desktop-bridge](../homey-app/lib/StudioDesktopBridge.js), [controllerkoppelingen](../homey-app/lib/StudioPanelPeers.js), [gedeeld paneelontwerp](../homey-app/lib/StudioSharedPanelDesign.js) |
| **Diagnostiek** | Verzamelt gebeurtenissen, prestatiemetingen en logbestanden. Beheert bewaring, rapportage, download en eventuele koppeling met Homey Insights. | Ontvangt meetgegevens en geeft rapporten terug. De component die een fout meldt, blijft verantwoordelijk voor het afhandelen en herstellen ervan. [Diagnostiek](../homey-app/lib/StudioDiagnostics.js), [logboek](../homey-app/lib/StudioDiagnosticLog.js), [Insights](../homey-app/lib/StudioInsights.js) |

## Live mediawaarden op Homey

De media-integratie verwerkt groepsmeldingen van de gekozen spelers en kamers, deelt de uitlezing per verversing en levert gewijzigde bronwaarden. Live bindings koppelt die bronwaarden aan de waarde-ID’s van het bevestigde ontwerp. Dezelfde verzendwachtrij geeft live wijzigingen voorrang tijdens het versturen van beginwaarden. Een afgeronde uitlezing van een gestopt ontwerp kan geen waarden meer publiceren.

Bij een mislukte uitlezing blijft een geplaatste speler in de volumelijst als een andere speler de groep bevestigt. De eigen koppelstatus blijft onbekend. Studio verwijdert de oude uitlezing en gebruikt het bestaande groepsnummer uit de overige meldingen. Zodra geen speler de koppeling meer bevestigt, vervalt dat nummer.

Na een ontbrekende of onvolledige groepsuitlezing volgt na twee seconden één gezamenlijke leespoging per paneel via de bestaande apparaatselectie. Studio herhaalt geen opdrachten. Bij blijvende uitval wacht Studio daarna op de volgende normale verversing. Stoppen van het ontwerp annuleert de timer.

## De grens toepassen bij een wijziging

- **Een nieuw schermobject** krijgt zijn eigenschappen en validatie in het ontwerpmodel, zijn bediening in de editor en zijn binaire weergave in de compiler. Dezelfde validatieregel hoort op één plek thuis en kan via de publieke interface worden hergebruikt.
- **Een nieuwe Flow-kaart voor verlichting** krijgt zijn Homey-registratie en argumenten in de Homey-integratie. De bediening en geldigheid van de opdracht horen bij paneelbediening. De paneelverbinding encodeert en verstuurt de opdracht.
- **Een nieuwe bron op een paneel** krijgt zijn uitlezing bij de bronadapter. Live waarden koppelt het resultaat aan de waarde-ID’s van het bevestigde ontwerp. De editor gebruikt de broncatalogus om de bron aan te bieden.
- **Een aanroeper heeft toegang nodig tot iets wat de interface nog niet biedt.** Bepaal welke component eigenaar is, stel de benodigde contractwijziging voor en vraag vooraf toestemming. Implementeer de logica bij die component zodra de wijziging is goedgekeurd.

Bij wijzigingen aan gedeelde eigenschappen van de editor, het ontwerpmodel, de compiler of het paneelprotocol gelden ook de afspraken voor [Studio Desktop en de native Home Assistant-integratie](MAINTAINING.md#maintain-and-build-all-three-studio-editions). De Homey SDK, Homey-opslag en Flow-kaarten blijven verantwoordelijkheden van de Homey-adapters.

### Mediaspeler van een bestaande afbeelding

De eigenschappen in `settings/artwork-ui.js` laden bij openen de spelers voor hoofdschermen en vrije knopschermen, onafhankelijk van de afbeelding. De compacte lijst met actuele waarden is onvoldoende voor deze keuze. Homey en Home Assistant delen het bestaande catalogusverzoek. Desktop zonder controller deelt één lokale zoekactie bij gelijktijdig tekenen. De editor bewaart de bron tijdens het laden en bij een fout. Opnieuw proberen vraagt de lijst opnieuw op. Alleen een volledig geladen lijst kan aangeven dat de speler ontbreekt. Een gesloten veld of een andere werkruimte krijgt geen verlate resultaten. Deze leesactie verandert geen apparaat, opslagformaat of paneelprotocol.

### Apparaatwaarden kiezen

De gedeelde editor bepaalt in `settings/device-picker.js` de zichtbare naam en functie voor de zoeklijst en de gekozen waarde. De weerbron of lokale Hue-koppeling staat bij de apparaatnaam. Weerfuncties vermelden waar nodig de dag of het tijdstip. De editor vertaalt de ingebouwde radarfuncties en vult ontbrekende functietitels aan. Andere aangeleverde titels blijven behouden. Zoeken werkt ook op de bron en de functie. De opgeslagen sleutel `apparaat|functie` blijft gelijk.

## Streammedia-afbeelding in de editor

De hoofdschermeditor en het vrije knopscherm vragen via `POST /studio/live/artwork` de huidige afbeelding op. De geautoriseerde Studio-client geeft de spelerbinding (`source`), voorkeur (`auto`, `cover` of `station`) en eventueel de vorige `key` mee. De controller bepaalt het adres via de geregistreerde speler. Een door de editor aangeleverde afbeeldings-URL is niet toegestaan. Homey gebruikt hiervoor [dezelfde spelerkeuze](../homey-app/lib/StudioArtworkPlayer.js) als het paneel. Desktop kan bij een oudere Homey zonder deze route ook een unieke lokale BluOS-naam herkennen.

De editor vraagt per zichtbare bron en voorkeur om de acht seconden een controle aan. Bij gelijkblijvende inhoud volstaat de sleutel. Een nieuwe afbeelding bevat daarnaast `width`, `height` en `pixels` in Base64, maximaal 160 × 160 pixels in de RGB565-kolomvolgorde van het paneel. De editor bewaart de miniatuur alleen tijdelijk. Bij pauze bepaalt de objectinstelling of deze blijft staan. Zonder beeld verschijnt het muziekicoon. Bij een bronwissel vervalt het oude antwoord. Er is geen wijziging aan het opgeslagen ontwerpformaat of aan de firmware.

### Apparaatkeuzes in de pagina-editor

De editor gebruikt bij `catalog.deviceChoices: true` de geauthenticeerde, alleen-lezen
`POST /studio/editor/devices` met één `kind` (heat, cover, lamp, list, media, artwork,
waste, car, charger, switch of numeric). POST draagt het filter, er is geen schrijfopdracht. Het antwoord
`{devices: [...]}` beschrijft alleen de keuzes voor dat formulier. Bij knopacties bevat het ook `zones`. Het is geen volledige
catalogus en verleent geen bedieningsrechten. De opslag- en bedieningscontroles blijven
ongewijzigd. De Desktop-brug controleert de bestaande autorisatie en volgt de actieve
controller. Oudere controllers zonder deze vlag gebruiken de bestaande volledige route.

Bij `car` herkent het gedeelde car-template voertuigen en koppelt de editor leesvelden en bediening aan één apparaat. Alleen de bron-ID’s en actie-ID’s gaan in het ontwerp. Het formulier vraagt Homey alleen bij kandidaten om apparaatkaarten zonder argumenten. Home Assistant groepeert entiteiten per apparaat en gebruikt schrijfbare schakelaars. StudioCar berekent nabijheid en minuten uit bestaande Homey-metingen. Alleen de resterende tijd vereist klokupdates. Dit vraagt geen extra opslag of polling bij de autofabrikant. Ontbrekende metingen blijven onbekend. Herselecteer na een wijziging van de integratie en plaats opnieuw. Paneelinvoer gebruikt het bevestigde ontwerp en controleert de bediening opnieuw. Een optioneel veld `target` bevat de bron en een geordende deelverzameling van 80, 100, 70 en 90. De kiezer gebruikt schrijfbare getallen of keuzes en levert bij een geschikte apparaatkaart alleen `carTarget` met de ondersteunde percentages en de vaste bronnaam. De kaart `configure_max_soc` vereist één numeriek argument `max_soc`. Alleen de bevestigde paneelconfiguratie kan deze knopopdracht uitvoeren. Bij elke druk controleert de controller opnieuw het apparaat, de bron en de grenzen. Home Assistant controleert de gekoppelde number-entiteit. De bestaande meetwaarde blijft leidend. Er is geen extra polling of migratie. Bij een gewijzigde bron selecteert de gebruiker de auto opnieuw en plaatst de pagina. Een aparte opdracht voor laden of klimaat kan de laatst verstuurde waarde bewaren. Gebruik voor de weergave de statussensor en verstuur een expliciete opdracht ook als het opdrachtveld al dezelfde waarde bevat.

De volledige catalogus vooraf laden kostte op Diepenveen 3,96–5,97 s en circa 326 kB.
Een gerichte lezing bij openen vermijdt die kosten bij ongebruikte formulieren. Studio
deelt een lopende lezing per werkruimte en soort, gebruikt een al complete catalogus
indien beschikbaar en bewaart geen apparaatlijst op schijf. Een lopende aanvraag voor
alle bronnen blokkeert de gerichte lezing niet. Geen SQL, nieuwe rechten
of achtergrondtaken. Bij fouten blijven opgeslagen rijen staan. Opnieuw openen probeert
opnieuw. Een laat antwoord mag een ander formulier of ontwerp niet vervangen.
De bestaande geldigheid van één minuut voor knopacties blijft gelden per actieve lijst.
Alleen numerieke acties lezen relatieve Flow-kaarten, inclusief hun grenzen. Bij lampen
is die controle alleen nodig voor schrijfbare velden zonder leesmogelijkheid.
De algemene waardekiezer blijft de volledige bronnenlijst gebruiken omdat ook logica,
systeemwaarden en virtuele bronnen beschikbaar moeten zijn.

### Mediadetail in de Studio-preview

De preview opent de gekozen speler met de opgeslagen favorieten en kamers en
de bekende live waarden. Bij een onvolledige catalogus volgt de mediakeuze
op de achtergrond via de bovenstaande route. Alleen favorieten en kamers
blijven bij de preview. De bestaande live route beheert de actuele waarden.
Een laat antwoord voor een andere selectie of werkruimte wordt genegeerd.
