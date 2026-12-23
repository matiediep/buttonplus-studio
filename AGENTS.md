# Projectafspraken

Gebruik de [gedeelde software-ontwerprichtlijnen](ontwerprichtlijnen/README.md) bij werk in dit project. Volg bij vragen buiten dit project de [afspraak over projectgrenzen](ontwerprichtlijnen/AI-werkinstructies.md#vragen-buiten-het-project). Volg vóór verzending van een antwoord de [afspraak over heldere antwoorden](ontwerprichtlijnen/AI-werkinstructies.md#heldere-antwoorden).

Volg bij een bugmelding, onverwacht gedrag of een vraag naar de oorzaak het [stappenplan voor diagnose en herstel](ontwerprichtlijnen/AI-werkinstructies.md#van-bugmelding-naar-oorzaak-en-herstel).

Bepaal vóór implementatie voor welke gevallen de oplossing geldt. Volg de afspraak over [één oplossing voor vergelijkbare gevallen](ontwerprichtlijnen/AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen).

Laat tijdens tests alle instellingen van het hostbesturingssysteem ongemoeid. Gebruik de Windows-VM van Mathijs in Parallels uitsluitend voor de [controle van definitieve Windows-releasepakketten](ontwerprichtlijnen/README-teststrategie.md#windows-releasecontrole-in-parallels).

Volg bij wijzigingen, commits, builds en releases de [Git-werkwijze](Docs/git-workflow.md). Gebruik de openbare repository [matiediep/buttonplus-studio](https://github.com/matiediep/buttonplus-studio) als standaard GitHub-bestemming.

Volg de [AI-werkinstructies](ontwerprichtlijnen/AI-werkinstructies.md#doel-scope-en-verificatie) voor het verduidelijken van het doel en het begrenzen van de wijziging. Voer na implementatie de verplichte [ontwerpcontrole vóór de eindtests](ontwerprichtlijnen/AI-werkinstructies.md#ontwerpcontrole-vóór-de-eindtests) uit.

## Verplicht vóór ontwerp, implementatie en review

Gebruik de ontwerp-README’s als projectinstructies. Open de toepasselijke documenten voordat je code, configuratie of UI wijzigt of reviewt:

- [Codeontwerp](ontwerprichtlijnen/README-codeontwerp.md) bij iedere softwarewijziging. Gebruik het lokale applicatieprofiel, loop de relevante ontwerppatronen en procespaden na en controleer bestaande code en dependencies.
- Lees vóór elke softwarewijziging de lokale afspraken over [taal, runtime, framework en tooling](ontwerprichtlijnen/README-codeontwerp.md#taal-runtime-framework-en-tooling) in het profiel van elk geraakt onderdeel en volg ze tijdens implementatie en verificatie.
- Voer na de eerste werkende implementatie en vóór afronding de [optimalisatiecheck](ontwerprichtlijnen/README-codeontwerp.md#optimalisatiecheck-na-implementatie) uit. Controleer wanneer gegevens en bewerkingen nodig zijn en haal overbodig of dubbel werk weg.
- [Databaseontwerp](ontwerprichtlijnen/README-databaseontwerp.md) bij wijzigingen aan persistente opslag, queries, migraties, caching of gelijktijdige schrijfbewerkingen. Pas de afspraken ook toe op de relevante opslagvorm van de editie.
- [Integratieontwerp](ontwerprichtlijnen/README-integratieontwerp.md#verplichte-ontwerpcheck-voor-ai) bij nieuwe of gewijzigde API’s, berichtenstromen, apparaatprotocollen en partnerkoppelingen. Leg eigenaarschap, contract, toegang, herstel en verificatie vast.
- Leg bij nieuwe of gewijzigde gegevenspaden de [ontwerpcheck voor prestaties en herstel](ontwerprichtlijnen/README-codeontwerp.md#ontwerpcheck-voor-prestaties-en-herstel) vast en verifieer de gekozen aanpak na implementatie. Weeg bytes, geheugen, cache, SQL-aanroepen en herstelpunten samen af.
- [Gegevens wijzigen](ontwerprichtlijnen/README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie): gebruik de normale applicatieroute. Gebruik voor lokaal SQL-werk de [bestaande Development-database](ontwerprichtlijnen/README-teststrategie.md#live-testen-in-de-bestaande-ontwikkelomgeving). Een aparte database of gegevenskopie vereist expliciete toestemming voor deze opdracht. Vraag voor rechtstreekse databasewijzigingen vooraf expliciet akkoord voor de concrete wijziging en doelomgeving.
- [UI-ontwerp](ontwerprichtlijnen/README-ui-ontwerp.md) bij wijzigingen aan schermen, bediening, iconen, media of de gegevens die een interface ophaalt. Vergelijk met de bestaande interface en verifieer de herkenbare werking in de relevante editie.

- Volg bij iedere codewijziging verplicht de [teststrategie](ontwerprichtlijnen/README-teststrategie.md). Schrijf en draai zelf de benodigde automatische tests en voer live controles uit in de bestaande lokale ontwikkelomgeving voor de geraakte editie.

- [Documenteren](ontwerprichtlijnen/README-documenteren.md) bij iedere inhoudelijke wijziging. Geef elke nieuwe of gewijzigde klasse, methode en functie een korte samenvatting en een herkenbare naam volgens de taalconventies. Leg relevante ontwerpkeuzes vast en werk de geraakte documentatie in dezelfde wijziging bij. Volg voor firmware ook de specifieke documentatieafspraken hieronder.

- [Beveiliging](ontwerprichtlijnen/README-beveiliging.md) geldt bij ontwerp, implementatie en review. Gebruik het lokale beveiligingsprofiel. Voer de [verplichte beveiligingscheck vóór implementatie](ontwerprichtlijnen/README-beveiliging.md#verplichte-beveiligingscheck-vóór-implementatie) uit. Volg na implementatie de [15 beveiligingscontroles](ontwerprichtlijnen/README-beveiliging.md#minimale-beveiligingscontrole-per-wijziging) en meld open bevindingen. Controleer vóór iedere commit de selectie op geheimen en laat de lokale Git-hooks slagen.

Lees ook het lokale applicatieprofiel van elk geraakt onderdeel ([Homey](homey-app/README.md#applicatieprofiel), [Desktop](standalone-studio/README.md#application-profile), [Home Assistant](home-assistant-studio/native/README.md#applicatieprofiel) en [paneelfirmware](native-v2/README.md#application-profile)). Volg bij een ontbrekend profiel de vaste vragen uit het codeontwerp en leg de antwoorden in de lokale README vast. Rapporteer bij oplevering de uitgevoerde controles en open bevindingen. Voer vóór elke release de verplichte contentcontrole uit. Zie de [releaseprocedure](Docs/git-workflow.md#voorbereiden-bouwen-en-publiceren).

De Button+-afspraken hieronder en de lokale profielen vullen de ontwerp-README’s aan. Specifieke projectafspraken over publieke interfaces, ondersteunde versies, firmware, releases en plaatsing blijven leidend voor Button+.

## Contractgestuurde componentarchitectuur

- De [indeling in features en componenten](ontwerprichtlijnen/README-codeontwerp.md#indeling-in-features-en-componenten) is verplicht. Bepaal vóór implementatie welke feature wordt geraakt, welk component eigenaar is en welke publieke ingang geldt. Plaats de logica bij die eigenaar en controleer bij oplevering dat er geen losse of parallelle implementatie is toegevoegd.
- Volg het [codeontwerp voor modulegrenzen en publieke contracten](ontwerprichtlijnen/README-codeontwerp.md#uitgangspunten-voor-codestructuur), ook voor publieke functies, delegates, callbacks en gebeurtenissen. Behoud bij interne wijzigingen het bestaande publieke contract.
- Wijzig een publieke interface of het bijbehorende contract uitsluitend met expliciete toestemming van de gebruiker. Leg vooraf voor welke wijziging nodig is, waarom en welke aanroepers of Studio-edities worden geraakt. Wacht op toestemming voordat je de wijziging doorvoert.
- Plaats of dupliceer geen logica in een ander component om een wijziging aan de publieke interface te omzeilen. Als de bestaande interface van het verantwoordelijke component tekortschiet, stel de benodigde wijziging voor en vraag toestemming.

Gebruik voor de Homey-app het [overzicht van componentverantwoordelijkheden](Docs/Homey-Componentarchitectuur.md) om te bepalen waar een wijziging thuishoort.

- Plaats Homey Flow-kaarten die één paneel bedienen of reageren op een gebeurtenis van één paneel onder het paneelapparaat. Het apparaat dat de gebruiker in de kaartkiezer kiest, bepaalt het paneel voor de kaart. Gebruik voor dezelfde kaart geen extra paneelkeuze. Reserveer kaarten op appniveau voor handelingen en gebeurtenissen die over de hele installatie gaan.

## Generieke oplossing als uitgangspunt

Zoek bij iedere wijzigingsvraag eerst naar een generieke oplossing voor het onderliggende probleem. Laat de oplossing gelden voor vergelijkbare gevallen binnen de ondersteunde configuraties en gebruik waar mogelijk bestaande gedeelde logica. Als een generieke oplossing echt niet mogelijk is, leg dan de beperking aan de gebruiker uit en vraag expliciet toestemming voordat je een specifieke oplossing uitwerkt. Gebruik de [gedeelde afspraak over vergelijkbare gevallen](Docs/ontwerp/AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen).

## Paneelverbinding vóór de eerste liveversie

Ga uit van de actuele koppeling met de vijftekencode en beveiligd lokaal HTTP. Voeg vóór de eerste liveversie geen oude paneelverbindingen, fallbacktransports of automatische migratie van verbindingsgegevens toe. Installeer de actuele firmware en koppel opnieuw indien nodig. MQTT blijft beschikbaar voor expliciete externe bronnen en acties.

## Afhankelijkheden bij publicatie en volledige builds

Voer vóór elke publicatie en bij een verzoek om alles te bouwen de volledige [afhankelijkhedencontrole uit de Git-werkwijze](Docs/git-workflow.md#check-dependencies-before-publication-or-a-full-build) uit.

## Versienummers bij codewijzigingen

- Controleer vóór een nieuwe build met codewijzigingen de laatst gepubliceerde versie per gewijzigd onderdeel. Homey Studio, Studio Desktop en de paneelfirmware hebben elk een eigen versiereeks. Voor een Homey-testrelease telt de laatst op de test-Homey geïnstalleerde release als publicatie.
- Verhoog het laatste deel van het versienummer met precies één. Als Homey Studio op `0.1.179` staat, krijgt de volgende Homey-build met gewijzigde code `0.1.180`. Houd manifest, pakketmetadata en de getoonde versie gelijk.
- Controleer vlak vóór publicatie opnieuw of het nummer nog vrij is. Controleer na installatie het versienummer op het doel en vermeld dat nummer bij oplevering. Zie [de Homey README](homey-app/README.md#versienummers-vóór-publicatie).

## Mac-releases ook lokaal installeren

- Werk bij iedere nieuwe Mac-release van Studio Desktop ook `/Applications/Button+ Studio Desktop.app` (Programma’s) bij met de definitieve gepubliceerde app. Alleen een download of een app in `dist`/`/tmp` opleveren is niet voldoende.
- Behoud de bestaande gebruikersgegevens, ontwerpen, instellingen en Homey-koppeling. Onderbreek geen actieve USB-, firmware- of paneelbewerking; stem een herstart af met andere actieve Button+-chats.
- Behoud relatieve frameworklinks en uitvoerrechten bij het kopiëren van de app, bijvoorbeeld met `fs.cpSync(..., {recursive:true, verbatimSymlinks:true})`.
- Het vaste Dock-item moet verwijzen naar `/Applications/Button+ Studio Desktop.app`, niet naar een testbuild of een download. Controleer na de update de geïnstalleerde versie, start de app vanuit Programma’s zodra dit veilig kan en bevestig de werking. Vermeld bij oplevering welke versie daar is geïnstalleerd.

## Gedeelde functionaliteit in Homey en Studio Desktop

Neem ook de native Home Assistant-integratie onder `home-assistant-studio/native/` mee bij wijzigingen en releases. De [Git-werkwijze](Docs/git-workflow.md#maintain-and-build-all-three-studio-editions) beschrijft welke onderdelen de drie edities delen, de platformspecifieke grenzen en de build van het Home Assistant-pakket.

Houd de gedeelde functionaliteit van `homey-app/` en `standalone-studio/` gelijk. Controleer bij **iedere softwarewijziging** welke onderdelen ook in de andere omgeving moeten worden verwerkt en voer die aanpassingen binnen dezelfde wijziging uit, voordat je het werk als afgerond meldt. Dit geldt in beide richtingen, ook voor verbeteringen en foutoplossingen die in Desktop beginnen.

- Neem gedeelde functies, vormgeving en bediening van de editor, ontwerpmodellen, bibliotheken, encoders, firmwareondersteuning, MQTT-/HTTP-protocollen en relevante documentatie in beide omgevingen mee.
- Houd omgevingsspecifieke code gescheiden. Homey SDK, apparaten, Flows, machtigingen en Homey-opslag horen bij Homey; Electron, desktop-IPC, lokale bestandsdialogen, desktopopslag en desktop-USB-integratie horen bij Desktop. Kopieer deze onderdelen niet naar de andere omgeving. Een gedeelde functie krijgt waar nodig een passende integratie per omgeving.
- Kopieer geen complete mappen of bestanden blind over elkaar. Vergelijk de betrokken implementaties en behoud de bestaande omgevingsaanpassingen. Desktop heeft een eigen editor- en bibliotheekkopie onder `standalone-studio/vendor/studio/`; een wijziging in `homey-app/` komt daar niet automatisch terecht. Het documentatiescript synchroniseert alleen documentatie, geen algemene softwarefunctionaliteit.
- Controleer bij firmwarewijzigingen beide clients: ondersteuning voor nieuwe functies, protocol- en payloadwijzigingen, compilatie, uitlezen en terugkoppeling, grenzen en vereiste firmwareversies. Werk de betreffende implementaties en eventuele meegeleverde bestanden bij waar die wijziging dat vereist; voer geen firmware-installatie op hardware uit alleen om deze afspraak na te komen.
- Controleer de gewijzigde gedeelde werking in beide omgevingen met passende gerichte controles. Gelijke functionaliteit vereist geen identieke omgevingsspecifieke broncode.
- Vermeld bij afronding wat in beide omgevingen is verwerkt, of waarom een onderdeel uitsluitend voor één omgeving geldt. Meld resterende verschillen of niet-uitgevoerde controles expliciet; presenteer een eenzijdig bijgewerkte gedeelde functie niet als afgerond.

## Firmwaredocumentatie bij iedere softwarewijziging

Controleer bij **iedere softwarewijziging**, voordat je het werk als afgerond meldt, of de documentatie over firmwarefuncties moet worden aangepast. Dit geldt voor wijzigingen aan de firmware, Studio Desktop, de Homey-app en de bijbehorende protocollen, encoders, installatie- en koppelprocedures.

- Controleer of functies, bediening, stappen, schermteksten, MQTT-topics, HTTP-endpoints, payloads, limieten, foutcodes of versievereisten zijn veranderd.
- Werk de relevante documentatie in dezelfde wijziging bij. De gebruikershandleiding blijft beschikbaar in Nederlands, Engels en Frans; de ontwikkelaarsreferentie blijft Engelstalig.
- Gebruik de werkelijke implementatie als bron en onderscheid beschikbare functies van nog niet fysiek geteste werking. Vermeld minimale firmwareversies wanneer functies niet in oudere firmware beschikbaar zijn.
- Bewerk de gedeelde bronnen en voer daarna `node scripts/sync-documentation.cjs` uit wanneer de ingebouwde documentatie is gewijzigd. Controleer dat Desktop en Homey dezelfde actuele inhoud ontvangen; bewerk de gegenereerde Desktop-kopieën niet afzonderlijk.
- Meld bij afronding kort dat de documentatie is bijgewerkt, of dat de controle geen noodzakelijke aanpassingen opleverde. Een softwarewijziging is pas afgerond nadat deze controle is gedaan.

Zie [scripts/sync-documentation.cjs](scripts/sync-documentation.cjs) voor de documentatiebronnen en synchronisatie.
