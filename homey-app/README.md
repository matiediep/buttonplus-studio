# Button+ Studio voor Homey

De Homey-app voor Button+ Studio-paneelfirmware, met paneelontwerper, apparaten en Flows. Zie de [projectstartpagina](../README.md) voor Desktop, firmware en downloads. Publicatie naar GitHub staat beschreven in de [publicatiehandleiding](../Docs/GITHUB-PUBLICATION.md).

## Live waarden uit Homey Logic

De Homey-app deelt één abonnement op `variable.update` en `variable.delete` tussen alle gekoppelde panelen met Logic-bronnen. Een losse variabele die buiten de cache wordt opgehaald, geeft die wijzigingen niet door. Studio leest de actuele waarde na het abonneren en geeft een tussentijdse gebeurtenis voorrang. Na het verwijderen van de laatste koppeling stopt het abonnement. Schermen, knoppen en statuslampjes gebruiken zo dezelfde gegevens zonder periodieke opvragingen. Dit vereist geen nieuw firmwareformaat.

## Applicatieprofiel

- **Gebruik en omgeving.** De app draait doorlopend op Homey. De editor beheert ontwerpen en plaatsingen. De controller verwerkt Homey-events en paneelacties ook als de editor gesloten is.
- **JavaScript en Homey SDK.** Volg de [SDK-eisen](#homey-apps-sdk-en-validatie), het manifest en [package.json](package.json) voor ondersteunde doelen, npm-scripts en het bestaande modulesysteem. Houd callbacks kort, ruim timers en listeners op wanneer hun eigenaar stopt en voorkom grote buffers of kopieën in de live route. Gebruik de bestaande npm-tests en meet bij resourcegevoelige wijzigingen op de doel-Homey. Hergebruik in de editor semantische HTML, gedeelde CSS en bestaande componenten.
- **Prioriteiten.** Houd geheugen en CPU-gebruik in rust laag. Geef live paneelbediening voorrang boven achtergrondwerk. Gebruik het [Homey-geheugendoel en de meetmethode](#geheugendoel-voor-homey) en leg bij CPU-gevoelige wijzigingen de rustbelasting en belasting onder representatieve paneelactiviteit vast. Er is hier nog geen numerieke CPU-grens vastgelegd.
- **Gegevens en herstel.** Bewaar volledige ontwerpen in de app-opslag en gebruik voor live bediening de compacte gegevens uit het bevestigde ontwerp. Volg de [afspraken over gegevensuitwisseling](#gegevensuitwisseling-tussen-homey-en-het-paneel) voor events, herstel en actuele diagnostiek.
- **UI en verificatie.** Hergebruik de gedeelde Studio-editor, vertalingen en iconenset. Controleer wijzigingen in de Homey-editor en verifieer bij effecten op live bediening de paneelwerking. Volg de [gedeelde ontwerpafspraken](../Docs/README.md#ontwerpdocumenten-en-applicatieprofielen) en [compatibiliteitsmatrix](../Docs/MAINTAINING.md#studio-and-panel-firmware-compatibility).

Zie het [overzicht van componentverantwoordelijkheden](../Docs/Homey-Componentarchitectuur.md) voor de ingangen en eigenaars van Homey-features.
Volg bij ontwerp, refactoring en review ook de [actuele Homey Apps SDK-eisen](#homey-apps-sdk-en-validatie).

De firmware-update bevat het ondertekende paneelpakket 0.3.395. Homey zoekt in de apparaatkiezer via UDP 8081 in het hele lokale subnet en controleert de antwoorden via de bestaande HTTP-koppelroute. Druk vóór het zoeken tweemaal op CONFIG. Gebruik bij een geblokkeerde broadcast of een ouder paneel zo nodig Handmatig verbinden. De ondertekende overgangsbuilds 0.3.240 en 0.3.280 bedienen panelen met slots van 2 MiB.

## Ontwerp opslaan met iconen

Studio controleert ook iconen in ongekoppelde bibliotheekonderdelen. Bij een onbekend icoon vermeldt de melding de icooncode en het scherm of de knop. Bij hergebruik toont Studio de eerste gekoppelde pagina. De controle zoekt deze locatie pas bij een fout. Werk bij verschillende versies eerst de editie bij die het ontwerp ontvangt. Het ontwerp en de icoonverwijzing blijven bij een validatiefout ongewijzigd.

## Homey-identiteit bij opnieuw koppelen

De bestaande Desktop-koppeling geeft na een geldige code de vaste Homey-ID mee als `homeyId`. Ook een geautoriseerde GET van `/studio` of `/studio/editor` bevat dit veld in de antwoordomslag zodat bestaande koppelingen zonder extra verzoek worden bijgewerkt. De publieke begroeting bevat deze ID niet. De installatiegebonden `controllerId` blijft de eigenaar van paneel- en controllerrechten. Na herinstallatie maakt de gebruiker een nieuwe verbindingslink voor de bestaande woning. Hiervoor zijn geen extra rechten nodig.

## Een Homey-paneel verwijderen

Verwijder het apparaat in Homey. De prullenbak in Studio verwijst naar Homey. Alleen het verwijderbericht van de Homey-driver start de automatische opruiming, ook als het paneel offline is. Het stoppen van de app of wegvallen van de verbinding verwijdert niets. Studio verwijdert de paneelindeling en bijbehorende plaatsingsgegevens definitief zonder herstelkopie. Andere panelen en gedeelde bibliotheken blijven bestaan. De gewijzigde ontwerprevisie bereikt Desktop via de bestaande synchronisatie.

## Homey platform and permissions

Button+ Studio is an independently developed app for Homey Pro. Homey is an Athom B.V. product. Button+ Studio uses the platform's Apps SDK and Web API. The Homey runtime and the CLI's `homey-api` client are provided separately by Athom.

- `homey:manager:api` lets Button+ Studio read connected devices and variables, display selected live values on panels, and invoke the device actions and Flows configured by the user. Homey's App Store applies additional review to this permission.
- `homey:app:com.cyclone-software.buienalarm` lets Button+ Studio read forecasts from the optional Buienalarm app when installed. Buienalarm is distributed separately through Homey.

The manifest records the author, contributor and Button+ Studio support email. For an App Store submission, give credit in the manifest and check the requirements for third-party trademarks and listing artwork. See the [manifest reference](https://apps.developer.homey.app/the-basics/app/manifest), [permissions](https://apps.developer.homey.app/the-basics/app/permissions) and [App Store guidelines](https://apps.developer.homey.app/app-store/guidelines).

Button+ Studio beheert Button+-panelen met de eigen Button+ Studio-paneelfirmware. Je kiest per paneel welke hoofdschermen en knopmodules op elke pagina verschijnen. De ontwerpen blijven beschikbaar in de gedeelde bibliotheek.

## Paneel koppelen en ontwerpen plaatsen

1. Open in Homey **Apparaten → Toevoegen → Button+ Studio → Button+ panel**.
2. Druk twee keer kort op **CONFIG** op het paneel. Voer het IP-adres en de installatiecode van vijf tekens in Homey in. Gebruik paneelfirmware 0.3.138 of nieuwer. De code is twee minuten geldig voor één poging. Druk na een onjuiste of verlopen code twee keer kort op CONFIG voor een nieuwe code.
3. Open de Button+ Studio-instellingen. Kies een paneel en stel de pagina’s in. Klik op **Plaatsen** om het ontwerp via de beveiligde lokale HTTP-verbinding te versturen. Het paneel activeert het ontwerp als geheel, zonder herstart.

Gebruik de gegevensbron in de editor om een Homey-apparaat, systeemwaarde of MQTT-topic aan een object te koppelen. Dezelfde bron kan op meerdere pagina’s worden gebruikt. De firmware gebruikt een waarde-ID om een update op alle bijbehorende objecten toe te passen. MQTT blijft beschikbaar voor externe gegevensbronnen en acties.

De reservekopie omvat de Button+ Studio-ontwerpen en appinstellingen. Bewaar het bestand op een veilige plek, omdat het ook wachtwoorden van externe MQTT-brokers kan bevatten.

## Gegevensuitwisseling tussen Homey en het paneel

Bij het bedienen van een aan/uit-schakelaar op het paneel tonen dynamische iconen op datzelfde paneel meteen de gevraagde stand. Dit geldt ook op andere pagina’s als ze exact dezelfde bron gebruiken. De bijbehorende dynamische kleur volgt dezelfde regel. De terugmelding van Homey bepaalt de werkelijke stand. Bij een fout of na 15 seconden zonder terugmelding toont het paneel weer de laatst bekende stand. Een icoon is dus geen bevestiging dat bijvoorbeeld een poort haar eindstand heeft bereikt. De tijdelijke stand blijft buiten de meetgeschiedenis en automatiseringen.

Vraagt het paneel tijdens het plaatsen om synchronisatie van de schakelaars, dan hervat Homey dat verzoek zodra de plaatsing eindigt. Ook voor een pagina zonder schakelaars bevestigt Homey de synchronisatie. Daarna kunnen actuele waarden en dynamische iconen weer worden bijgewerkt.

**Lokale waarden komen rechtstreeks uit de firmware.** Als het paneel een waarde zelf meet of berekent, gebruikt het die waarde rechtstreeks op het scherm en overal elders in het paneel. Dit geldt onder meer voor de lokale temperatuur, de luxwaarde en de tijd uit de paneelklok. De firmware mag deze waarden aan Homey doorgeven voor Homey-apparaatwaarden en Flows. Homey stuurt een waarde van het paneel nooit terug naar datzelfde paneel voor lokaal gebruik. Voor lokale temperatuur- en luxvelden is paneelfirmware 0.3.266 of nieuwer nodig en moet het ontwerp opnieuw worden geplaatst.

**Homey stuurt eenmalig de beginsituatie en daarna alleen wijzigingen.** Bij het opstarten verzamelt Homey één keer de waarden die het actieve ontwerp nodig heeft en stuurt die naar het paneel. Vraagt het paneel om de beginsituatie, bijvoorbeeld na een herstart, dan levert Homey de benodigde waarden opnieuw. Eén wachtrij bedient beide panelen. Na plaatsing of herstart komen de waarden van de zichtbare pagina eerst. De rest volgt in maximaal tien groepen per paneel, met 250 ms pauze tussen groepen. Live wijzigingen gaan voor op wachtende beginwaarden. Bij verbindingsherstel kan Homey één keer gemiste wijzigingen ophalen. Na de synchronisatie verwerkt Homey de waarde uit elk event direct. Alleen ontbrekende informatie wordt gericht opgevraagd. Homey heeft geen periodieke ronde die alle waarden of ontwerpen opnieuw leest of controleert.

**Homey houdt per paneel alleen de actieve instellingen voor bediening en live waarden in geheugen.** Bij het opstarten maakt Homey die compacte versie uit het bevestigde ontwerp. Na een bevestigde plaatsing vervangt Homey alleen de versie voor het betrokken paneel. De volledige ontwerpen en afbeeldingen blijven beschikbaar in de opslag voor bewerken en plaatsen.

**Hardwaregegevens en diagnostiek worden op aanvraag uitgelezen.** Elke aanvraag leest de actuele hardwaregegevens, zoals de aanwezige modules en het geheugengebruik, rechtstreeks uit het gekozen paneel. Homey geeft het resultaat terug aan de aanvrager en houdt hiervoor geen buffer of cache bij. De aanvrager bepaalt de frequentie. Het venster **Paneelhardware** in Studio Desktop kan bijvoorbeeld zelf verversen zolang het zichtbaar is. Als een Flow-actie zo’n uitlezing aanbiedt, haalt die de gegevens op wanneer de Flow draait. Homey start zelf geen periodieke hardware-uitlezing. Een gewone configuratieopvraag retourneert de bekende configuratiegegevens.

## Ontwikkeling

Gedeelde functionaliteit moet in Homey en de zelfstandige Button+ Studio Desktop gelijk blijven. Verwerk bij iedere wijziging gedeelde toevoegingen, foutoplossingen en firmwareondersteuning ook in de andere omgeving, binnen dezelfde wijziging. Behoud Homey-specifieke integraties (zoals SDK, apparaten en Flows) en Desktop-specifieke integraties afzonderlijk. Controleer beide implementaties gericht; kopieer bestanden niet blind over de Desktop-aanpassingen heen. Deze afspraak geldt ook voor wijzigingen die vanuit Desktop beginnen. Zie [AGENTS.md](../AGENTS.md).

Controleer bij **iedere softwarewijziging** of de documentatie over firmwarefuncties moet worden aangepast, ook bij wijzigingen aan de Homey-integratie, bediening, protocollen of versievereisten. Werk noodzakelijke aanpassingen tegelijk bij en synchroniseer de gedeelde handleidingen. Deze controle hoort bij het afronden van iedere wijziging; vermeld ook wanneer geen aanpassing nodig bleek. Zie de projectafspraken in [AGENTS.md](../AGENTS.md) en de bronnen en werkwijze in [Docs/README.md](../Docs/README.md).

- Het [ontwerpmodel](lib/StudioDesignModel.js) normaliseert en valideert ontwerpen. [Homey-ontwerpbeheer](lib/features/designs/StudioDesigns.js) verwerkt gebruikerswijzigingen en werkt bij het opstarten oudere concepten bij, voordat de editor ze leest. De API rapporteert de revisie van het opgeslagen concept. Opslaan en importeren controleren de verwachte revisie via de bestaande Studio-ingangen.
- [Paneelbediening](lib/features/panel-control/StudioPanelControls.js) is de gedeelde ingang voor de paneelopdrachten van Homey-capabilities, Flows en Studio. De [paneelverbinding](lib/features/panel-connection/StudioPanelConnection.js) beheert beveiligde koppeling, wifi, transportopdrachten en de HTTP-levenscyclus. De Homey-adapter verwerkt apparaatstatus en bepaalt welk apparaat de opdracht mag ontvangen.
- [Plaatsing en herstel](lib/features/placement/StudioPlacement.js), [startontwerp, USB-herstel en Desktop-overdracht](lib/features/placement/PlacementSetup.js) beheert plaatsingsopdrachten, voortgang en bevestiging. De [API-routes](api.js), [paneeldriver](drivers/panel_hardware/device.js) en [Desktop-koppeling](lib/StudioDesktopBridge.js) gebruiken hun bestaande ingangen via Studio.
- [Storingspagina’s](lib/features/incidents/StudioIncidentPages.js) beheert bronbewaking, categorieën en inhoud op het paneel. De bestaande Studio-ingangen blijven de toegang voor Flows en de paneeldriver. Het [gedeelde editoronderdeel](settings/incident-pages-ui.js) beheert de voorbeeldweergave, paginabediening en meldingsbronnen.
- Bij een grote plaatsing kan de activering langer duren. Studio houdt de plaatsing open totdat het paneel het verwachte token en de pakketgrootte meldt of de bevestigingstermijn afloopt. Een herhaalde USB-aanvraag met hetzelfde aanvraag-ID gebruikt dezelfde lopende of afgeronde opdracht. Bij een herhaalde Desktop-overdracht kan Homey de eerder gestarte plaatsing afronden zodra het verwachte ontwerp op het paneel actief is. Een vertraagd schakelevent zonder pakketgrootte verandert de laatst bevestigde ontwerpstatus niet.
- `lib/native/CompileDesign.js` bouwt het ontwerp, de bijbehorende afbeeldingen en de live koppelingen.
- `lib/native/PanelClient.js` verzorgt de plaatsing, opdrachten en live waarden via de beveiligde HTTP-koppeling.
- `lib/StudioBindings.js` volgt Homey- en MQTT-bronnen en geeft wijzigingen door aan het paneel.
- `settings/` bevat de Button+ Studio-interface.

### Eigenaarschap controleren bij het koppelen

Wanneer Homey een opgeslagen Home Assistant-koppeling voor een nieuw paneel vindt, vraagt het eerst via de bestaande beveiligde controllerverbinding de actuele inventaris op. Een volledige inventaris kan een oude vermelding vervangen. Homey controleert daarna of het paneel vrij is om te koppelen en valideert de vijftekencode. Bij een bevestigde beheerder of een onvolledige controle met een oude vermelding verschijnt **Eigenaarschap opnieuw controleren**. Die knop probeert dezelfde koppeling opnieuw. De Homey-wizard krijgt alleen de gelokaliseerde melding en de status die aangeeft dat opnieuw controleren mogelijk is.

### Homey Apps SDK en validatie

De Homey-app moet voldoen aan de nieuwste stabiele [Homey Apps SDK](https://apps.developer.homey.app/) die Athom voor het ondersteunde lokale Homey-platform voorschrijft. Raadpleeg vóór ontwerp, implementatie en review van een Homey-softwarewijziging de actuele SDK-documentatie en relevante upgradegidsen. Vergelijk het vereiste SDK-niveau, de Homey- en Node.js-versies en de ondersteunde platformen met `.homeycompose/app.json` en `package.json`. Controleer bij nieuwe SDK-API’s vanaf welke Homey-versie ze beschikbaar zijn. Leg een noodzakelijke wijziging aan de minimale Homey-versie en de gevolgen voor bestaande installaties vooraf voor. Zie de [manifestreferentie](https://apps.developer.homey.app/the-basics/app/manifest) en [Node.js-runtime per Homey-versie](https://apps.developer.homey.app/the-basics/app#node.js).

Controleer bij een refactoring of Homey de SDK-ingangen op hun vaste locaties kan blijven laden. Dit geldt voor `app.js`, `api.js`, `drivers/`, `settings/index.html` en de declaraties voor routes, capabilities, Flow-kaarten en machtigingen in Homey Compose. Interne featuremodules en componenten kunnen onder `lib/` staan. Controleer hun aanroepen vanuit de bestaande SDK-ingangen en neem de betrokken bestanden op in het Homey-pakket. Zie de [SDK-appstructuur](https://apps.developer.homey.app/the-basics/app) en [Homey Compose](https://apps.developer.homey.app/advanced/homey-compose).

Voer na een Homey-softwarewijziging `npm run lint`, `npm test` en `homey app validate` uit met een actuele [Homey CLI](https://apps.developer.homey.app/the-basics/getting-started/homey-cli). Controleer bij een build het door Homey Compose gegenereerde manifest en de relevante bestanden in het pakket. Gebruik vóór indiening bij de Homey App Store het toepasselijke [validatieniveau van Athom](https://apps.developer.homey.app/app-store/publishing#requirements) en toets de [App Store-richtlijnen](https://apps.developer.homey.app/app-store/guidelines). Vermeld bij oplevering welke SDK- en pakketcontroles zijn uitgevoerd en welke bevindingen nog openstaan.

### npm-afhankelijkheden voor de Homey CLI

Installeer de Homey CLI globaal volgens de [Athom-handleiding](https://apps.developer.homey.app/the-basics/getting-started). De CLI voegt de Homey SDK zelf aan het bouwpakket toe. Installeer `homey` dus niet lokaal in de appmap.

Voer vanuit de appmap `npm ci` uit voordat je `homey app run` gebruikt. Dit vervangt de bestaande `node_modules` door de versies uit het lockbestand. De meegeleverde `.npmrc` zet `install-links=true` zodat npm de lokale `parseuri`-compatibiliteitslaag als pakket installeert.

Zie je tijdens **Pre-processing app** `ELSPROBLEMS` met `extraneous: homey@` of `invalid: parseuri@`, voer dan dit uit vanuit de map met `package.json`, `package-lock.json` en `vendor/parseuri-compat`:

```sh
(
  export npm_config_install_links=true
  npm ci &&
  npm ls --parseable --all --only=prod >/dev/null &&
  homey app run --remote
)
```

De expliciete instelling geldt ook voor de npm-controle die de Homey CLI aanroept. Dit werkt ook als een losse kopie van de appmap de verborgen `.npmrc` mist. De waarschuwing over `--only=prod` komt van de CLI en kan bij een geslaagde controle blijven staan.

### Geheugendoel voor Homey

Streef naar **circa 40 MiB PSS in rust** op de test-Homey, met de Button+ Studio-editor gesloten, zonder lopende uploads of plaatsingen en met de normale paneelverbindingen actief. Editorwerk, beeldverwerking en uploads mogen tijdelijk meer geheugen gebruiken. Na afloop moet het geheugengebruik weer richting de rustwaarde dalen. Onderzoek een blijvende verhoging of oplopend gebruik bij herhaalde acties als een regressie.

Pas de [afspraken voor geheugen, CPU en laden op aanvraag](../ontwerprichtlijnen/README-codeontwerp.md#bij-een-krap-geheugen--of-cpu-budget) toe. Voor Homey gelden daarnaast deze uitvoeringsdetails.

- Vanaf Homey 0.1.737 start de controle van albumhoezen en zenderlogo’s pas na de bevestiging van een zichtbare pagina met een lokale media-afbeelding. Bij snel bladeren wacht Studio 350 ms. Hoofdscherm en knoppen delen dezelfde bron bij gelijke instellingen. Studio controleert de speler om de vier seconden en gebruikt het lokale speleradres maximaal dertig seconden per zichtbare pagina. Bij fouten vervalt het adres. Een nieuwe pagina, slaapstand, verbindingsverlies of plaatsing beëindigt de controle. Studio vraagt het paneel het beeld te wissen. Bij verbindingsverlies vervalt een niet vernieuwde hoes binnen 45 seconden in PSRAM. De app bewaart geen beeldbestanden of pixelcache voor deze functie.
- Bij plaatsing kopieert Studio het te bewerken paneel. De compilatieworker ontvangt voor een gevalideerd ontwerp alleen de betrokken paneelconfiguratie en bijbehorende bibliotheekselectie. De volledige werkruimte blijft beschikbaar voor herstel. Een gedeelde lopende Homey-uitlezing vervalt bij succes en bij fouten. Groepen, favorieten en laadpaalkeuze kunnen dezelfde apparatenlijst gebruiken. Bij ongewijzigde livebronnen blijft het abonnement actief en start een afzonderlijke afbeeldingscontrole met het nieuwe ontwerptoken. De energiecontrole volgt de initiële waarden.
- Controleer bij een test de PSS van de volledige app tijdens plaatsing, tijdens navigatie en in rust. De diagnostiek telt met `visibleArtworkChecks` alleen de controles van de nu actieve waarnemers, zonder adressen of spelersgegevens. De teller valt terug naar nul als alle media-afbeeldingen buiten beeld zijn.
- De live paneelkoppeling houdt een ontwerpweergave zonder achtergrondafbeeldingen aan. Editor, plaatsing en herstel lezen de volledige opgeslagen gegevens op aanvraag. De Node-runtime laadt vertalingen per gebruikte taal. Automatische firmwarecontrole start pas zodra een firmwarebron is ingesteld.
- De MQTT-verbindingstest draait in een tijdelijk Node-proces of, als de omgeving dat niet kan starten, in een tijdelijke Node-worker. Brokerverbindingen sluiten als er geen abonnementen, actieve opdrachten of te bezorgen berichten meer zijn. Downloads blijven tot gebruik of verstrijken van het ticket in een tijdelijk bestand.
- Homey kan bij geheugendruk opruimen vóór het laden en compileren van het ontwerp, vóór de upload en nadat het paneel de upload heeft bevestigd. Na bevestigde ontvangst zijn de uploadbuffers vrijgegeven en wacht de activatie op de geplande controle. Een geheugenwaarschuwing of een voltooid plaatsingsresultaat plant ook een opruiming in. De runtime wacht op rust rond knopbediening en paneelverkeer en bundelt aanvragen voor opruiming.
- Houd de beveiligde HTTP-verbinding en de realtime WebSocket voor knopacties actief. Controleer bij geheugenoptimalisaties ook dat livewaarden en knoppen normaal blijven reageren.
- Na de laatste overlappende editorbewerking plant Homey opruiming normaal na 5 seconden in. Vanaf 48 MiB fysieke V8-heap plus extern geheugen plant Homey die na één seconde in als de laatste opruiming minstens tien seconden geleden is. De opruiming wacht op rust rond knopbediening en paneelverkeer.

Meet bij wijzigingen die het geheugengebruik kunnen beïnvloeden de **PSS van het Button+ Studio-proces op de test-Homey**. Vergelijk dezelfde handeling met dezelfde panelen en vergelijkbare achtergrondactiviteit. Leg de rustwaarde, de piek en meerdere nametingen na het sluiten van de editor of afronden van de bewerking vast. Herhaal de handeling om ophoping zichtbaar te maken. Gebruik `mem.pss` uit Homey-appgebruik als maatstaf en vermeld eventuele V8-heap- of buffermetingen afzonderlijk. Met het bestaande Studio-logboek actief kun je de tijdstempels ook naast de achtergrondtaken, paneelcontroles en geheugenopruiming leggen. De faseregels bevatten alleen het type taak en geheugentellingen. Studio gebruikt voor gewone configuratievragen de compacte ontwerpgegevens en werkt die bij wanneer de revisie wijzigt.

Studio leest de Homey-apparaten één minuut na het opstarten van de app. Een paneel zonder actuele lijst ontvangt dan de beginsituatie. Daarna verwerkt Studio de waarde uit het Homey-event met de bekende apparaatinformatie. Alleen als een event onvoldoende gegevens bevat wordt het betrokken apparaat of de ontbrekende zone opgehaald. Als de Homey-app herstart of de eventverbinding herstelt, leest Studio de apparaten één keer uit om gemiste wijzigingen te vinden. Een paneel dat al een lijst heeft ontvangt alleen wijzigingen. Homey onthoudt alleen de apparaatvelden en zonenamen die nodig zijn voor storingen, en per paneel de ontwerp- en opstartcode en een vingerafdruk per actieve melding. Het paneel houdt de lijst en afmeldingen bij. Eenmalige opvragingen voor lichtruimtes delen alleen een eventueel lopende inventarisaanvraag.

Studio gebruikt bij het opstarten het Homey Energy-overzicht om de geregistreerde thuisbatterijen en netmeters te selecteren. Alleen die apparaten krijgen een eerste uitlezing. Daarna geven Homey-events stroom, laadniveau en netvermogen door. Studio berekent het netvermogen uit de live meterwaarden als die aansluiten bij het totaal van Homey Energy. Bij een bron zonder verifieerbare live meterwaarde leest Studio het Homey-totaal bij het openen van de Energiepagina. Een gewijzigde Energy-configuratie of een herstelde verbinding kan de selectie opnieuw bepalen.

Verlichtingsbeheer leest de kamerindeling bij de eerste verbinding en bij herstel daarvan. Standen en wijzigingen in de kamerindeling komen via Homey-events binnen. Verwarming en andere gebonden apparaatwaarden volgen hun capability-events. Na een verbroken realtimeverbinding leest Studio de betrokken bronnen één keer opnieuw uit. Audiogroepen volgen Homey-groepsmeldingen waar die beschikbaar zijn. Bij het openen van een audiopagina leest Studio gericht de betrokken spelers uit, zodat ook groepswijzigingen zonder Homey-groepsmelding zichtbaar worden.


Bij plaatsingen bewaart Homey een begrensde schijfcache met eerder omgerekende afbeeldingen. Button+ Studio gebruikt een cache-item alleen bij exact dezelfde beeldinhoud, afmetingen en renderinstellingen. Bij een cachemisser laadt Button+ Studio resvg om de afbeelding opnieuw om te rekenen. Een kortlevende worker downloadt en verwerkt favorietafbeeldingen, zodat bronbestanden en pixelbuffers na de plaatsing vrijkomen. Nadat de worker en de plaatsing klaar zijn, ruimt Button+ Studio op een rustig moment de JavaScript-heap op. Op 64-bits Linux geeft Button+ Studio daarbij ook vrije pagina's van de native allocator terug. Homey-apparaatwaarden komen via één gedeelde lokale Web API-verbinding. Per gebruikt apparaat deelt Studio het abonnement, en per gebruikte apparaatfunctie delen de paneelkoppelingen en het incidentenoverzicht de actuele bronwaarde. Per paneel houdt Studio bij welke velden gekoppeld zijn en welke uitvoer het laatst werd bevestigd. Bij synchronisatie stuurt Homey actuele beginwaarden naar het paneel. Een echte verbindings- of leesfout kan een gerichte herstelpoging starten. Homey doorloopt geplaatste ontwerpen niet periodiek om hun waarden opnieuw te vergelijken. Na opstarten, opnieuw verbinden of plaatsen stuurt Button+ Studio de beginwaarden naar het paneel. Apparaatoverzichten werken met realtime meldingen. Button+ Studio bewaart voor statusverzoeken alleen een kleine samenvatting van het ontwerp en ververst die bij een ontwerpwijziging. Wanneer een plaatsing dezelfde live koppelingen oplevert, houdt Homey de bestaande abonnementen actief en stuurt Button+ Studio hun laatste waarden opnieuw naar het paneel. Afgeronde plaatsingen bewaren hun antwoord gecomprimeerd. Hergebruikte knopabonnementen bewaren alleen de sleutels voor tijdelijke knopstatussen. Een live lampmelding herberekent de betreffende lichtkamer. De live energiestatus bewaart alleen de geselecteerde meter- en batterijwaarden. Knopacties blijven via dezelfde realtimeverbinding binnenkomen. Actieve lichtkamers ontvangen wijzigingen via de Homey-abonnementen van hun lampen. Een paneelcontrole vraagt alleen het ontwerptoken op zolang de bestaande configuratie overeenkomt.

Bij het verbinden bevestigt Homey de aan/uit-standen op de zichtbare pagina in één keer. Ontbreekt een apparaatstand, dan leest Studio via de bestaande beveiligde verbinding één keer de knopstanden van het paneel. Alleen knoppen zonder actuele bronwaarde behouden hun eigen stand. De overige knoppen werken meteen. Homey controleert de ontbrekende bronnen elke vijf seconden en werkt de knoppen bij zodra de bron weer een aan/uit-stand geeft. Daarvoor hoef je niets in te schakelen.

**Configuratie → Beheer → Periodieke schakelaarcontrole** blijft een optionele algemene controle en staat standaard uit. Bij een mislukte bevestiging probeert Studio de synchronisatie na vijf seconden opnieuw. Per paneel wacht maximaal één nieuwe poging. Studio controleert de sessie, het geplaatste ontwerp en de knopindeling voordat het de standen bevestigt. Het bewaart ontbrekende bronnen alleen in het geheugen en gebruikt een behouden knopstand nooit als opdracht aan het apparaat.

De firmwareklok beheert de klokvelden die in het geplaatste ontwerp aan de paneelklok zijn gekoppeld. Klokvelden die expliciet Homey als bron gebruiken, krijgen de tijd rechtstreeks van Homey. De stand-byklok loopt op het paneel. Homey stuurt bij paneelinitialisatie en daarna één keer per uur de actuele Homey-tijd om de stand-byklok zo nodig te corrigeren. Bij geldige NTP-tijd gebruikt het paneel zijn eigen klok. Weer en andere bronnen zonder push krijgen een uitlezing bij het activeren van de koppelingen of openen van een paneelpagina. De prijsindicator heeft een eigen minuutgrens terwijl de bijbehorende pagina open is. Een MQTT-storing verloopt op de opgegeven eindtijd.

### Native beeldverwerking bij iedere Homey-build

Gebruik in `homey-app` eerst `npm ci` en daarna `npm run build` of `npm run install:homey`. De postinstall-stap voegt de Linux ARM- en ARM64-modules van resvg ook op macOS toe. Het bouwscript herhaalt de controle vóór Homey Compose en controleert daarna de bestanden in `.homeybuild`. Gebruik de projectopdrachten voor installatie en validatie van het pakket. De losse Homey CLI voert bij een JavaScript-app geen npm-bouwscript uit.

`scripts/native-renderer.cjs` gebruikt de vastgelegde npm-versie, verifieert de SHA-512 van ieder opgehaald pakket vóór uitpakken en controleert het ingangspunt en de SHA-256 van de Linux-binaries. Een ontbrekend of afwijkend bestand in het eindpakket stopt de build. Controleer bij een resvg-upgrade de binaries van de drie doelplatforms uit het nieuwe lockbestand en actualiseer de SHA-256-waarden. Test in een Linux ARM64-omgeving en controleer bij een echte afbeelding in de Homey-diagnostiek dat de renderer `native` is.

Na het beëindigen van een beeldworker plant Homey dezelfde geheugenopruiming als na editorwerk. Die wacht op rust en combineert overlappende aanvragen. Alleen het type renderer wordt aan de diagnostiek doorgegeven. Een ongewijzigd livebeeld wordt verlengd zonder nieuwe beeldworker. Vergelijk bij een praktijktest de PSS vóór, tijdens en na herhaald beeldwerk met dezelfde gekoppelde panelen.

De handleidingen en visuele voorbeelden leven in de browser van de editor. Button+ Studio laadt ze bij gebruik en geeft de inhoud en gebeurtenislisteners vrij als het betreffende scherm sluit of de editor op de achtergrond gaat. Voorbeelden die in een actief paneelvoorbeeld of de paginabibliotheek nodig zijn, worden daar opnieuw geladen. Meet het browsergeheugen hiervoor afzonderlijk van de PSS van de Homey-app.

### Versienummers vóór publicatie

Volg de [projectbrede versieafspraken](../AGENTS.md#versienummers-bij-codewijzigingen). Raadpleeg voor een winkelrelease de laatst gepubliceerde versie in de Homey App Store. Zet het nieuwe nummer in `.homeycompose/app.json`, `package.json` en beide versievermeldingen voor de app zelf in `package-lock.json`. Genereer `app.json` met Homey Compose en controleer ook het manifest in het gebouwde pakket.

Volg de [SDK- en pakketvalidatie](#homey-apps-sdk-en-validatie). Voor ESLint 10 gebruik je Node.js 22.13+ (22.x) of Node.js 24 of nieuwer. De firmware en de aanvullende integratietests staan in [native-v2](../native-v2).

### Favorietafbeeldingen tijdens gebruik

Na plaatsing bevat de compacte weergave voor live bediening alleen de koppelingen van speler en favoriet naar afbeeldingsnummer 1–255. Homey laat oude editorafbeeldingen en ongeldige koppelingen weg. Zie de [werking van de paneelcache](../Docs/Media-artwork.md#favourite-images-on-demand).

### Actuele spelerwaarden en groepen vanaf 0.1.800

Bij een wijziging tijdens het ophalen van BluOS-status en volume haalt Homey de spelerwaarden nogmaals op voordat de panelen ze tonen. Gelijktijdige meldingen voor dezelfde speler delen de volgende uitlezing. Na een opdracht gebruiken ook andere wachtende panelen de nieuwe meting. Alleen de uitlezing wordt herhaald. Een gewone Homey-speler, waaronder Sonos, verwerkt de ontvangen waarde rechtstreeks.

Sonos-kamers delen de lokale groepsindeling binnen één verversing. Een nieuwe verversing of een opdracht gebruikt geen nog lopende uitlezing van een eerdere verversing. Een groepsopdracht die achter een andere opdracht moest wachten leest de apparaten opnieuw en controleert het muzieksysteem voordat ze verdergaat. Dit geldt ook voor BluOS. De bestaande controles op gedeelde kamers en de identiteit van de hoofdspeler blijven van kracht.

De automatische tests in `tests/media-groups.test.js` simuleren vertraagde antwoorden, overlappende wijzigingen en een wisseling van hoofdspeler. Fysieke luidsprekers zijn hiervoor niet vereist.

### Mediagroepen in de voorvertoning

Homey bewaart voor de mediagroepvoorvertoning maximaal één minuut een index met speler-ID’s en mediasystemen. Bij ieder previewverzoek leest Studio de actuele spelers van de betrokken systemen opnieuw. Gelijktijdige indexverversingen delen één Homey-aanvraag. De index staat alleen in werkgeheugen en bewaart geen instellingen, adressen of capabilitywaarden. Bij toevoegen of verplaatsen van een speler kan het tot de volgende indexverversing duren voor deze in de voorvertoning verschijnt. Desktop gebruikt bij een Homey-voorvertoning dezelfde Homey-route.

## Kleuren in Button+ Studio

Alle kleurkeuzes voor een ontwerp verlopen via **Configuratie → Kleurenpalet**. Dat geldt voor paneelaccenten, hoofdschermiconen, knoptekst, bovenlabels, knopschermiconen, statusleds en de kleurpunten en tekstregels van een kleurenschaal. Een RGB-kiezer hoort alleen bij het aanmaken of bewerken van een paletkleur.

Sla bij een kleurkeuze het stabiele palet-ID op. Lees de actuele kleur uit het palet voor voorbeelden en bij het compileren van een ontwerp. Een paletwijziging werkt daardoor door op alle plekken die hetzelfde ID gebruiken. Plaats daarna het bijgewerkte ontwerp op de betrokken panelen.

Bestaande ontwerpbestanden kunnen nog losse RGB-waarden bevatten. Bij het bewaren van het palet koppelt Button+ Studio zulke waarden aan een paletkleur als precies één bestaande kleur overeenkomt. Andere oude waarden houden hun oorspronkelijke kleur totdat de gebruiker een paletkleur kiest. Afbeeldingen met eigen kleuren, zoals geüploade SVG's en meerkleurige weericonen, behouden hun eigen kleuren.

## Knopscherm bij indrukken laten meekleuren

Bij **Kort oplichten bij indrukken** staat een optioneel vinkje voor tekst en
iconen op het knopscherm. Dit geldt ook voor het bovenlabel en inline iconen,
gebruikt de highlightkleur van die knop en eindigt na 0,6 seconde. Standaard uit;
paneelfirmware **0.3.119** vereist. Plaats daarna het ontwerp opnieuw. Native
simulatietests dekken de tijdgrens en kleurterugkeer; fysiek nog niet beproefd.
Dezelfde instelling en compilerondersteuning staan in Button+ Studio Desktop.

## Lettertypen per tekstveld (0.1.193 / Desktop 0.3.19)

Kies Roboto SemiBold of Roboto Condensed SemiBold naast de tekstgrootte bij hoofdschermtekst, waarden en datum/tijd, knopteksten, vrije knopobjecten en bovenlabels. Bovenlabels hebben hun eigen instellingen. Bestaande ontwerpen behouden Inter tot je de keuze wijzigt. Plaats daarna het ontwerp opnieuw. Roboto vereist paneelfirmware 0.3.122; oudere panelen melden dit vóór plaatsing. Beide Button+ Studio-clients en de NL/EN/FR-handleiding zijn bijgewerkt. Automatische controles zijn uitgevoerd; de nieuwe lettertypen zijn nog niet fysiek beoordeeld.

## Roboto-herstel (firmware 0.3.123)

Gebruik voor Roboto minimaal firmware 0.3.123. Firmware 0.3.122 kan bij het uitpakken van de lettertabellen in een herstartlus raken. De herstelversie bewaart de decodeertoestand in apart geheugen. Beide clients controleren de nieuwe minimumversie; Desktop bundelt het ondertekende 0.3.123-pakket. Het draadformaat en de bestaande ontwerpen blijven gelijk. De gedeelde NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt.

## Weericoon en lettergrootte (Homey 0.1.195 / Desktop 0.3.22)

Op het hoofdscherm vullen iconen en afbeeldingen uit ‘Weergave per waarde’ weer hun ingestelde vak. De lettergrootte beperkt deze iconen niet. Tekstregels behouden hun gekozen lettergrootte en lettertype. Gemengde regels gebruiken twee overlappende, afwisselend zichtbare firmware-objecten met dezelfde gegevensbron. Beide clients hebben dezelfde correctie; firmware 0.3.123 blijft bruikbaar en wordt in Desktop meegeleverd. De NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt.

## Gekleurde custom SVG-iconen (Homey 0.1.197 / Desktop 0.3.27 / firmware 0.3.125)

Custom iconen behouden hun eigen kleuren en transparantie. Statische lineaire en radiale verlopen zijn toegestaan; animatie, scripts, externe bronnen en use-verwijzingen blijven geweigerd. Tekst en eenvoudige tspan-regels worden bij import met de meegeleverde Roboto SemiBold naar vaste vectorpaden omgezet. Het paneel is daardoor niet afhankelijk van lettertypen. Andere fonts, ontbrekende tekens en complexe tekst moeten vooraf naar contouren worden omgezet. De grens blijft 16 KiB vóór én na normalisatie, 64 iconen en 512 KiB per bibliotheek en 16 per paneelontwerp.

Bestaande witte iconen houden hun paletkleur en hun ID. Voor het herstellen van eerder weggegooide bronkleuren moet het oorspronkelijke SVG opnieuw worden geïmporteerd. Gekleurde iconen en verlopen vereisen firmware 0.3.125; oude firmware wordt vóór plaatsing afgevangen. Beide clients ondersteunen dezelfde import, voorbeelden, compiler, uitlezing en grenzen. Desktop ondersteunt ook zelfstandig importeren, verwijderen, terughalen en bewaren van de iconen in reservekopieën. De firmware gebruikt voor gekleurde iconen dezelfde begrensde RGB565+alpha-texturecache als voor ingebouwde kleuriconen. De NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt. Gerichte tests in beide clients en native render-, kleur-, verloop- en cachetests slagen; fysieke weergave is nog niet beoordeeld.

## MQTT-bronnen en topics

Kies een opgeslagen broker en vul het exacte topic zelf in bij een MQTT-bron of knopactie. Eerder ingestelde topics en brokerinstellingen blijven bruikbaar. De app ruimt oude scancatalogi bij het opstarten op. MQTT-verkeer voor gekoppelde panelen en ingestelde bronnen blijft lopen.

Na herstel van de lokale MQTT-verbinding leest Homey de gekoppelde panelen opnieuw uit zodra het paneelabonnement actief is. De koppeling en het geplaatste ontwerp blijven bewaard. Uitgebreide diagnostiek maakt onderscheid tussen Homeys lokale MQTT-client, externe brokers en binnenkomende brokerverbindingen.

## Duidelijkere SVG-import (Homey 0.1.200)

Button+ Studio accepteert SVG-iconen met een gewone titel en geeft per bestand aan dat de titel bij import is weggelaten. Het beeld blijft gelijk. Afwijzingen noemen waar mogelijk de concrete reden, zoals animatie, een externe bron of een ontbrekend verloop. Dezelfde import en meldingen zijn verwerkt in de Desktop-bron. De NL/EN/FR-handleiding en Engelse ontwikkelaarsreferentie zijn bijgewerkt. De wijziging vereist geen nieuwe paneelfirmware.

## Paneeltemperatuur (Homey 0.1.201)

Button+ Studio-firmware 0.3.127 of nieuwer geeft de ingebouwde temperatuur van het V2-paneel door aan Homey. De waarde verschijnt op het paneelapparaat en is in de editor beschikbaar als Paneeltemperatuur.

## Button+-waarden kiezen (Homey 0.1.202)

Kies bij een waardeobject **Gegevensbron → Button+**. Je vindt daar de meetwaarden en hardwaregegevens van het paneel waarvoor je ontwerpt.

## Objectselectie en verwijderen (Homey 0.1.204)

Nieuwe objecten zijn meteen geselecteerd. Met Delete of Backspace verwijder je het geselecteerde object en gaat de selectie terug naar het vorige object. Dit geldt voor hoofdschermen, datum- en tijdsjablonen en vrije knopschermen.

## Weersjablonen (Homey 0.1.205)

De hoofdschermeditor biedt Weersjablonen met bronkeuze per KNMI-app/apparaat. Weer nu, vandaag, drie dagen in kolommen of regels en vijf dagen of vandaag met vier vooruitblikken worden automatisch gekoppeld aan aanwezige velden. De objecten blijven bewerkbaar. Daglabels kunnen Vandaag/Morgen of korte weekdagen tonen; de datumtaal en tijdzone gelden ook in Desktop. Bij een bron-timestamp blijven daglabels aan die datum gekoppeld; anders volgt de kalender de huidige lokale dag. Onbekende weerbeelden tonen een streepje. De prullenbak voor het geselecteerde object staat naast Knopacties en Datum- en tijdsjablonen. Beide clients en gedeelde documentatie zijn bijgewerkt; geen firmwarewijziging of hardware-installatie.

## Open-Meteo — Homey 0.1.206 / Desktop 0.3.35

This release also includes 14 weather layouts, Roboto Condensed defaults, full or short weekday labels in Dutch/English/French, four-day columns, a five-day bottom strip and larger today blocks.

Open Weather templates in the main-screen editor, search a town or postcode, select the region/country and choose a layout. Open-Meteo provides current conditions and five forecast days without an account, API key or extra Homey weather app. Both clients use the same provider and source adapter; Desktop connected to Homey uses the Homey source. Locations survive restarts and backups. Forecasts are shared and refreshed every fifteen minutes; after two hours without successful updates, stale values are cleared. Place-local dates prevent yesterday being labelled today. Save the design, assign it to a panel page and deploy when ready. No firmware change or physical deployment is performed by this app update. The free provider is for personal/non-commercial use. Data: [Open-Meteo](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shared NL/EN/FR user guides and English developer reference are updated.


## Vandaag volledig weer (Homey 0.1.208)

Schermvullend Vandaag — volledig weerstation met groot icoon en minimum/maximumtemperatuur, plus beschikbare vochtigheid, wind, regen, UV en zonnestraling. Open-Meteo levert extra huidige en dagelijkse velden; KNMI gebruikt aanwezige velden. Eenheden en nu/dagmaximum worden onderscheiden. Zelfde model en opmaak in beide clients; NL/EN/FR-paneellabels en handleiding bijgewerkt. Geen firmware- of protocolwijziging.

## Weather source picker — Homey 0.1.208 / Desktop 0.3.37

Weather source starts empty. Select Open-Meteo to show saved places and place search. Select a supported Homey weather device to use its data without Open-Meteo fields. Homey-connected Desktop also lists the available Homey sources; standalone Desktop offers only Open-Meteo. Both editors and shared NL/EN/FR/English developer guides are updated; no firmware change is required.

## Meerdaagse regenkans (Homey 0.1.209)

Six additional editable layouts combine day, weather icon, maximum temperature and rain chance: three/four/five columns, three rows, a five-day bottom strip and three days with low/high temperatures. Source availability is checked per day; zero rain chance remains visible. Shared Homey/Desktop implementation and NL/EN/FR plus English developer guides updated. No provider, USB or firmware changes.

## Kwartscherm met UV of wind (Homey 0.1.210)

Eight new corner layouts combine today’s icon/high temperature, rain probability and UV or wind. Four automatic variants prefer a valid UV reading, including zero, and fall back to wind; four variants always use wind. Captions distinguish maximum/daily/current wind and follow the panel date language (NL/EN/FR). Source-aware availability, Roboto Condensed and editable objects are shared by both clients. Guides updated; no provider, firmware or USB changes.

## Gekleurde meeticonen (Homey 0.1.211)

Weather templates use the new UV, wind-force, humidity, rain-probability, rainfall and pressure icons. Coloured valueIcon selection, preview and native compilation retain the icon palette independently of numeric colour scales in both clients. New weather reading icons require firmware 0.3.129; no firmware installation is performed. Existing objects keep their chosen icons. Shared guides updated in NL/EN/FR plus English developer reference.

### 0.1.212 — weather request recovery

Weather search and place selection retry after 1 second, then 5 seconds. After three failures, the picker remains usable and retains search results. Explicit retries bypass failed-cache backoff; HTTPS requests have an absolute eight-second deadline. The shared behavior is included in Button+ Studio Desktop 0.3.43. No panel firmware update is required.

### 0.1.213 — Buienradar GPS en KNMI WMS

De weersjablonen bieden twee locatiespecifieke bronnen zonder API-sleutel. Kies een weergave voor het begin van regen, de intensiteit per kwartier of de neerslagsommen. KNMI-aanvragen en resultaten worden binnen de controller gedeeld per locatie.

### 0.1.214 — Buienradar GPS voor Deventer en andere plaatsen

Button+ Studio rondt de coördinaten af voor het verzoek aan Buienradar. Opgeslagen locaties en koppelingen behouden hun eigen coördinaten.

### 0.1.215 — Leesbare buienstatus

Het eerste buiensjabloon gebruikt een passend tekstvak. De preview past statusvarianten automatisch in, ook bij live wijzigingen, in NL/EN/FR. Beeldregels behouden hun vierkante afmetingen. DWD/Bright Sky en MET Norway zijn in dezelfde bron geïntegreerd. Geen firmwarewijziging; een automatisch verversende regengrafiek is nog een afzonderlijk prototype.

### 0.1.216 — KNMI quota feedback

KNMI anonymous WMS quota exhaustion (HTTP 403 with Quota exceeded, or HTTP 429) now produces specific feedback and pauses further KNMI requests across locations. Other weather sources remain selectable. Quota recovery depends on KNMI; the fallback cooldown does not promise service recovery. Shared with Desktop 0.3.47; no firmware change.

### 0.1.217 — Regengrafiek met bron en plaats

Het nieuwe buiensjabloon toont 24 blauwe balken, de gekozen bron en plaats, plaatselijke tijdstippen, mm/uur-schaal en neerslagsom over twee uur. Verversing gebruikt gewone livewaarden; geen afbeelding of ontwerp wordt periodiek herschreven. Ontbrekende data krijgt kruisjes. Vereist firmware 0.3.130; gedeeld met Desktop 0.3.48. Fysieke grafiekweergave nog niet bevestigd. Handleidingen NL/EN/FR en Engelse ontwikkelaarsreferentie bijgewerkt.

### 0.1.218 — Compacte regengrafiek

Het buiengrafieksjabloon houdt de onderste 20% vrij voor navigatie. Schaalwaarden staan op de rasterlijnen en raken de tijdas niet. Bij openen van een eerder standaardsjabloon worden alleen ongewijzigde standaardposities aangepast in het ontwerpconcept; opslaan bewaart deze wijziging. Andere objecten en zelf gewijzigde posities blijven behouden. Gedeeld met Desktop 0.3.50; firmwareminimum blijft 0.3.130. Handleidingen NL/EN/FR en Engelse referentie bijgewerkt.

### 0.1.219 — Buienalarm via Homey

De geïnstalleerde Buienalarm-app 4+ levert via de Homey SDK zijn regenreeks voor het bestaande twee-uursgrafieksjabloon en de andere buiensjablonen. Button+ Studio gebruikt de Homey-locatie uit die app, geen rechtstreekse Buienalarm-download. De gedeelde bronkeuze groepeert internetbronnen en geïnstalleerde Homey-apps. Desktop 0.3.52 toont Homey-bronnen uitsluitend met een Homey-koppeling. Firmwareminimum voor de grafiek blijft 0.3.130.

### 0.1.223 — Geheugentest

Button+ Studio gebruikt een gerichte Homey API-import en vult de SDK-cache niet bij het opvragen van de editorcatalogus. Verlopen exports worden automatisch vrijgegeven. Een firmwarepakket dat langer dan één minuut geen geldige uploaddelen ontvangt, vervalt. De gedeelde opruiming is ook in de Desktop-bron verwerkt. De firmwareversies en transporten blijven gelijk.

## Schermconcepten vanuit een lokale chat

Via Button+ Studio Desktop 0.3.54 of nieuwer kun je met Codex of Claude een lokaal
schermconcept maken voor een paneel dat Desktop via Homey beheert. Button+ Studio
Desktop toont de preview en gebruikt bij **Adopt in Button+ Studio** de bestaande
Homey-revisiecontrole. Daarna plaats je het ontwerp zoals gebruikelijk zelf.
Zie de [MCP-instructies voor Button+ Studio Desktop](../standalone-studio/README.md#0354--lokaal-schermconcept-via-mcp).

### 0.1.224 — Diagnostiek per logregel

Button+ Studio bewaart elke gebeurtenis als één nieuwe logregel en roteert het bestand zodra het zijn limiet bereikt. Homey versleutelt de regels omdat de map voor appbestanden via HTTP bereikbaar is. Desktop bewaart het logbestand in de eigen gebruikersdatamap. Button+ Studio zet de bestaande historie eenmalig om en houdt het JSON-downloadrapport beschikbaar. Deze wijziging heeft geen invloed op paneelfirmware of firmwarevereisten.

### 0.1.226 — Retentie zonder inlezen bij logrotatie

Diagnostiek gebruikt een actief bestand en één archief van maximaal 512 KiB per bestand. Bij rotatie wordt het actieve bestand het nieuwe archief en begint Button+ Studio een leeg actief bestand. De nieuwste 600 diagnostiekregels blijven beschikbaar. Button+ Studio kort uitzonderlijk lange regels in en bewaart de gebeurtenis en het tijdstip. Bij opstarten leest Button+ Studio hoogstens het einde van de log om een onverwachte vorige afsluiting te herkennen. Deze opslagwijziging heeft geen gevolgen voor de paneelfirmware.

### 0.1.227 — Geplaatst ontwerp hergebruiken en MQTT-buffers op aanvraag

Homey bewaart de bevestigde paneelontwerpen in werkgeheugen en ververst ze bij wijziging van de bijbehorende Homey-instelling. Een conceptwijziging blijft apart tot de plaatsing is bevestigd. In Homey en Desktop maakt de MQTT-encoder zijn getallenbuffers op aanvraag aan. De MQTT-berichten en vereiste paneelfirmware blijven gelijk.

### 0.1.228 — SVG-renderer tijdelijk laden

Homey en Desktop starten de WebAssembly-renderer pas als een ontwerp een SVG naar RGB565 moet rasteriseren. Button+ Studio gebruikt één tijdelijke worker per compilatie en beëindigt die na afloop, ook bij een fout. De afbeeldingsrecords en firmwarevereisten blijven gelijk.

### Afbeeldingen in Homey-opslag vanaf 0.1.745

Homey bewaart de inhoud van elke bibliotheekafbeelding één keer in de appinstellingen. SHA-256 van de oorspronkelijke afbeeldingstekst is de sleutel. Namen, indeling en volgorde blijven per ontwerp behouden. De versies, de concepten van Desktop-overdrachten en de herstelkopieën van vóór import en paneelverwijdering verwijzen naar dezelfde gecomprimeerde inhoud. De herstelkopieën en vanaf 0.1.746 ook de resterende ontwerpvelden zijn gecomprimeerd om de hoeveelheid werk bij het opslaan van instellingen te beperken. Exports blijven zelfstandig bruikbaar met de bestaande bestandsindeling. Installeer na omzetting alleen een build die deze opslag kan lezen.

StudioImageStore schrijft nieuwe inhoud vóór de verwijzing, leest de opgeslagen inhoud terug en controleert bij omzetting de volledige reconstructie. Bij onderbreking blijven oude en nieuwe documenten leesbaar. Studio hervat bij de volgende start. Een ontbrekende of onjuiste afbeelding geeft een fout. Inhoud verdwijnt pas na de laatste verwijzing, inclusief herstelpunten. Na het bijwerken van livekoppelingen, energie en storingen vraagt Studio opnieuw om opruiming omdat dit werk na de bevestiging kan doorlopen. De toegang blijft binnen de bestaande Homey-instellingen en beveiligde Studio-routes. Uitpakken is begrensd tot 1 MiB per afbeelding en 16 MiB per gecomprimeerd hersteldocument. Er is geen nieuwe poort, externe opslag of SQL-opdracht.

Live bediening leest de indeling zonder pixels. Na bevestigde ontvangst van het ontwerp vraagt de runtime ook onder de drukgrens om V8-opruiming en teruggave van vrij native geheugen. Na afronding van plaatsing, uitlezen van het resultaat, binaire beeldverzending of een geheugenwaarschuwing start de opruiming bij de eerstvolgende veilige gelegenheid. Bij paneelbediening wordt de aanvraag uitgesteld. Voor een herhaald statusverzoek blijft het exacte plaatsingsresultaat gecomprimeerd in een tijdelijk bestand beschikbaar. Het bestaande maximum is acht opdrachten. Bij een bestandsfout is er een gecomprimeerde geheugenreserve. Deze wijziging raakt de Homey-opslag en het Homey-proces. De Desktop- en Home Assistant-opslag, firmware en het paneelprotocol veranderen niet.

## Favorieten voorbereiden op Homey

De plaatsingsworker verwerkt per ontwerp maximaal 128 unieke HTTP(S)-adressen met zes gelijktijdige taken, maximaal 64 miniaturen en een deadline van 30 seconden. Uitvoer volgt de invoervolgorde. De afgeschermde rastermap bewaart per inhoud één RGB-bestand. Een vervangbare index van maximaal 384 verwijzingen bewaart uitsluitend hashes, verloopmomenten en verwijzingen naar gevalideerde rasters. Er komen geen bronadressen, sleutels, afbeeldingen of indexgegevens in het ontwerp of de herstelkopie bij. De bestaande netwerkgrenzen en groottecontroles blijven gelden. Een ontbrekend of beschadigd bestand leidt tot opnieuw ophalen. Gelijktijdige vervanging via hernoemen kan hoogstens een cachetreffer kosten. Er is geen SQL of nieuw extern contract.

Een bron zonder expliciete geldigheidsduur blijft vijf minuten geldig, met een bovengrens van vijftien minuten en respect voor kortere geldigheid. Bij no-store wordt ook geen raster geschreven. Mislukte verzoeken krijgen maximaal twee minuten rust, behalve bij afbreken van de gehele opdracht. Controleer hergebruik, fouten, volgorde en herstel automatisch en meet op Homey met dezelfde plaatsing en dezelfde rustduur.

## Geheugen na het opstarten

**Pagina bij een knopgebeurtenis.** Gebruik in je Flow de tags **Paginanummer** (getal, vanaf 1) en **Paginanaam** (tekst). Druk je op pagina 3 ‘Verlichting’ op een knop die naar ‘Home’ springt, dan krijg je 3 en ‘Verlichting’. Bij een statuswijziging krijg je de pagina van de betreffende knop.

De Flow-adapter gebruikt het paginanummer uit de gebeurtenis en leest de naam uit het geplaatste ontwerp van dat paneel. De runtime bewaart per ingeschakelde pagina alleen de naam extra. Er is geen extra paneelverzoek of opslag nodig. Als de naam ontbreekt, blijft de teksttag leeg. De bestaande tag `page` en de kaartfilters blijven behouden.

Homey gebruikt de Flow-definities uit het SDK-manifest en laadt de PIN-verwerking, het plaatsingsarchief en bestandscontroles bij gebruik. Na de eerste verbindingen vraagt de runtime eenmalig via de bestaande opruimplanning om vrijgave van tijdelijke gegevens. De normale controles op paneelactiviteit, editorwerk en lopende plaatsingen blijven van kracht. Vergelijk procesgeheugen en gebruikte JavaScript-heap afzonderlijk.

Bij een [Mac met een wisselend LAN-adres](../home-assistant-studio/macos/README.md) accepteert Homey een nieuw Studio-adres alleen via de bestaande Home Assistant-koppeling en na een beveiligde controle op poort 49880.

### Homey-pakket en geheugencontrole

De Homey-kit gebruikt PanelHttp en PanelActions. De oude WSS-server vervalt. De actieve actieverbinding gebruikt nog steeds ws. Houd bij firmwarewijzigingen de selectie in `.homeyignore` gelijk aan `lib/native/BundledFirmware.json` en de startversie van `settings/starter-design.js`. De build controleert het resultaat. Oudere testpakketten blijven buiten de installatie. Meet pakketgrootte afzonderlijk van PSS, want Studio leest een pakket pas bij een firmwarebewerking.

De gedeelde paginamodellen laden in Node de lettertabellen bij de eerste tekstmeting en de startsjablonen bij het eerste standaardontwerp. De compilerworker gebruikt dezelfde tabellen. De browser behoudt de bestaande scripts. De eerste vraag betaalt de laadkosten, volgende metingen hergebruiken de module. Er is geen afzonderlijke datacache of wijziging aan opgeslagen ontwerpen.

### Tijdelijke gegevens bij livegebruik

Tijdens het koppelen van livewaarden delen knoppen en schermen dezelfde Homey-uitlezing per apparaat. Na de laatste groep en bij afbreken wordt de tijdelijke verzameling geleegd. Actieve abonnementen blijven hun waarden ontvangen. Voor storingen en energietarieven leest `StudioAppliedDesigns.draft(settings,{layoutOnly:true})` de indeling zonder het beeldarchief uit te pakken. Opslaan, bewerken, revisiecontrole en herstel lezen standaard het volledige ontwerp. Er verandert niets aan het opslagformaat of de paneelinterface.

De uitgestelde inventarisatie van storingen deelt de opruimtimer met de editor. Na vijf seconden rust mag de bestaande opruiming starten. Paneelinvoer, uploads en gelijktijdige verzoeken gaan voor. Controleer PSS na de eerste inventarisatie en na twee identieke catalogusaanvragen, met dezelfde aangesloten panelen.

Na opruiming bewaart Homey één referentiewaarde voor de fysieke V8-heap plus extern geheugen. Elke tien seconden controleert de runtime of er minstens 4 MiB bij is gekomen. Achtergrondopruiming mag pas na dertig seconden en alleen bij rust. Editorwerk, recente invoer, paneelwachtrijen, koppelen en plaatsingen gaan voor. Een stabiel werkgeheugen leidt zo niet tot herhaalde geforceerde opruiming. Meet de PSS ook enkele minuten na de laatste editoractie.

Bij het openen van de editor en bij een statusvraag met een ontwerp leest Studio alle geplaatste versies één keer per bewerking. De tijdelijke versies vervallen na de vergelijking. Homey Pro met platformversie 2 selecteert de velden voor afzonderlijke apparaatkeuzes direct tijdens de gedeelde uitlezing. De SDK levert nog steeds de volledige inventaris. Alleen bij kamers, scènes en mediafavorieten is daarna de volledige lijst nodig. Platformversie 1 gebruikt de bestaande normalisatie van gesplitste driver-ID’s. Controleer bij herhaling ook de revisies, de gekozen apparaten en het herstel na een mislukte uitlezing.

### Geheugen bij het starten en verversen

Homey laadt de adapters voor energie, prijzen en het standaardweer bij de eerste aanvraag. De afvalkalender leest maandnamen pas bij een uitgeschreven datum. Zes tijdelijke datumformatters leveren alle lange en korte namen voor drie talen. De controle van de volgende lokale middernacht gebruikt één formatter per tijdzone, ook op dagen van 23 en 25 uur. De auto, energieprijzen en afvalkalender hergebruiken de bestaande begrensde verzameling datumformatters (maximaal 32).

Naamcontroles, de eerste configuratiecontrole en de controle op een startontwerp lezen alleen de indeling. Bij een echte naamswijziging leest Studio het volledige ontwerp voor de opslag, zodat zowel de geplaatste als de nog te bewerken afbeeldingen behouden blijven. De opslag, de maatstaf voor revisies en de paneelberichten blijven gelijk.

De achtergrondcontrole vraagt bij een stabiele JavaScript-heap hoogstens eenmaal per minuut de bestaande Linux-allocator om vrije pagina’s terug te geven. Dit gebeurt alleen bij rust. Een volledige opruiming schuift de volgende losse aanvraag op. Bij een niet-ondersteund platform of een fout vervalt deze optie. De app leest geen extra gegevens op en start hiervoor geen extra timer.

Vanaf 0.1.793 geldt na twee minuten ook een grens van 2 MiB groei. Levert een achtergrondopruiming minder dan 1 MiB fysieke V8-heap plus extern geheugen op, dan wacht de volgende vrijwillige opruiming twee minuten. Geheugenwaarschuwingen, editorwerk en plaatsingen behouden hun eigen voorrang.

Vanaf 0.1.794 delen panelen bij gelijktijdige BluOS-statusvragen binnen dezelfde app één lopende uitlezing van status en volume per speleradres. Na succes of fout vervalt de verwijzing direct. Na een opdracht begint altijd een nieuwe uitlezing. Paneelkeuze, lokale waarden en aflevering blijven per paneel gescheiden.

Vanaf 0.1.795 maakt de lokale Homey met platformVersion 2 voor gebeurtenissen een beperkte HomeyAPIV3-client. Studio gebruikt uitsluitend subscribe en destroy. Dezelfde bibliotheek verzorgt de verbinding, authenticatie met het SDK-token, abonnementen en herstel. REST blijft bij de bestaande SDK-adapter. De Devkit voor appuploads en de managerspecificatie worden hier niet geladen. Andere platforms blijven createAppAPI gebruiken. Controleer bij updates van homey-api de constructor tegen createAppAPI, de platformgegevens en de tests voor abonnementen en reconnect.

Vanaf 0.1.796 gebruikt Studio na het eerste HTTP-verzoek de geladen fetch-functie opnieuw. Elk verzoek houdt zijn eigen opties, deadline, antwoord en annuleringssignaal. De XML-lezer en beeldhulpmiddelen worden pas bij verwerking geladen. Er is geen nieuwe cache voor afbeeldingen of antwoorden. Homey en Desktop delen deze werkwijze. De aparte HTTP-client van homey-api blijft aan die bibliotheek gekoppeld.

### Eerste USB-installatie via Desktop 0.3.528

De geautoriseerde USB-opdracht controleert het paneeladres, de volledige MAC en de tijdelijke koppelcode. De driver biedt een nieuw paneel 110 seconden aan in de Homey-apparaatkiezer. Na selectie maakt de koppelpagina met Homey.createDevice het apparaat aan. De bestaande starterwachtrij plaatst de standaardconfiguratie op het lege paneel. Desktop gebruikt alleen de bestaande Studio-koppeling. Een bekende MAC volgt het herstelpad. Overdracht van een Desktop-ontwerp blijft afzonderlijk.

De bestaande apparaatinitialisatie plaatst het Homey-startontwerp op een leeg paneel. Desktop volgt de plaatsing via de bestaande status en controleert het gekoppelde apparaat en de actieve indeling. Bij een onderbreking blijven firmware en geregistreerd apparaat behouden.
