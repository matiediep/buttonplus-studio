# Codeontwerp

Loop bij een technische ontwerpkeuze de relevante ontwerppatronen na vóór je gaat bouwen. Begin bij wat de code moet kunnen en wat er waarschijnlijk gaat veranderen. Kies de eenvoudigste aanpak die aan die eisen voldoet. Dat kan een gewone functie, een directe aanroep of een bestaand mechanisme in het framework zijn.

De klassieke Gang of Four-catalogus bevat **23 objectgeoriënteerde patronen**, waarvan **7 structuurpatronen**. Voor een bredere ontwerpcheck bevat deze README daarnaast 17 geselecteerde patronen voor architectuur, gegevens en integratie. Samen vormen ze een praktische lijst van 40. [Gang of Four, *Design Patterns*](https://www.informit.com/store/design-patterns-elements-of-reusable-object-oriented-9780321700698)

Gebruik bij schemawijzigingen, queries en gelijktijdige schrijfbewerkingen ook de [README voor databaseontwerp](README-databaseontwerp.md). Gebruik bij een gebruikersinterface de [README voor UI-ontwerp](README-ui-ontwerp.md).

Gebruik bij nieuwe of gewijzigde koppelingen ook de [ontwerpcheck voor integraties](README-integratieontwerp.md#verplichte-ontwerpcheck-voor-ai).

## Verplicht applicatieprofiel

Elke applicatie en elk zelfstandig draaiend onderdeel met eigen gebruik of runtimegrenzen heeft een applicatieprofiel. Denk aan een webapp, API, achtergrondworker, desktopapp of app op een apparaat. Binnen één project kunnen hun prioriteiten verschillen. Gedeelde uitgangspunten kunnen in de project-README staan. Houd per onderdeel één profiel aan. Neem zo nodig een [beveiligingssectie](README-beveiliging.md#verplicht-beveiligingsprofiel-per-applicatie) en een [UI-sectie](README-ui-ontwerp.md#begin-bij-het-lokale-ui-profiel) op in datzelfde profiel, of verwijs vanuit het profiel naar de bijbehorende lokale afspraken.

Codex zoekt vóór het eerste ontwerp of de eerste inhoudelijke wijziging aan een onderdeel naar het profiel in de lokale projectdocumentatie. Als het profiel ontbreekt of de nieuwe situatie niet dekt, verzamelt Codex eerst wat al bekend is uit de code, configuratie en documentatie. Bundel de open vragen uit het applicatie-, beveiligings- en UI-deel die de huidige keuze raken. Volg voor overleg en voortgang de [AI-werkinstructies](AI-werkinstructies.md#doel-scope-en-verificatie). Leg de uitgangspunten die voor de wijziging nodig zijn vast in de lokale `README.md` vóór implementatie van het deel dat ervan afhangt. Als onderdelen één README delen, geef elk profiel een eigen sectie. Werk een bestaand profiel bij wanneer een wijziging de afspraken verandert.

### Vaste vragen

1. **Doel en gebruik.** Wie of wat gebruikt dit onderdeel, voor welke hoofdtaak en welke handelingen moeten het snelst reageren?
2. **Runtime en grenzen.** Waar draait het onderdeel, welke [taal, runtime, frameworks en tooling](#taal-runtime-framework-en-tooling) ondersteunt het en welke beperkingen gelden voor geheugen, CPU, netwerk, opslag en kosten?
3. **Belasting.** Welke volumes, pieken en gelijktijdigheid verwachten we? Draait het continu, op aanvraag of in batches?
4. **Prioriteiten en grenzen.** Welke twee of drie eigenschappen wegen het zwaarst als keuzes botsen? Welke harde grenzen of gewenste meetwaarden gelden, bijvoorbeeld voor geheugengebruik, wachttijd of tijd tot een bruikbaar scherm?
5. **Gegevens en opslag.** Wat is de bron van waarheid, welke gegevens zijn wanneer nodig en wat mag tijdelijk in een cache? Hoe actueel moeten gegevens zijn en welk database- of netwerkgebruik is aanvaardbaar?
6. **Uitval en compatibiliteit.** Wat moet gebeuren bij vertraging, uitval of herstart? Welke bestaande versies, gegevens en aanroepers moeten tijdens en na een release blijven werken?
7. **Verificatie.** Met welke praktijkscenario’s, meetomgeving en signalen toetsen we of dit profiel gehaald wordt?

Noteer in het profiel welke keuzes gelden, hoe je ze meet en welke waarden nog onbekend zijn. Als er nog geen onderbouwde grens is, leg dan vast welke meting nodig is om die te bepalen.

## Taal, runtime, framework en tooling

Leg per onderdeel de specifieke afspraken vast in het lokale applicatieprofiel. Noteer de gebruikte taal, runtime, frameworks en relevante tooling met een verwijzing naar de configuratie die de ondersteunde versies, bouwdoelen en commando’s bepaalt. Leg ook het bestaande modulesysteem, de dependency- en buildaanpak en de controle op het doelplatform vast waar die van belang zijn.

- **Controleer de doelomgeving vóór implementatie.** Lees de configuratie en de lokale afspraken. Gebruik taal- en frameworkfuncties die alle ondersteunde doelen aankunnen. Volg bestaande formatters, linters, analyzers en testcommando’s.
- **Hergebruik wat het project ondersteunt.** Zoek eerst naar een bestaande component, library of tool. Leg een nieuwe runtime, package manager, UI-library of buildstap met gevolgen voor onderhoud, installatie of uitrol eerst voor volgens de regels voor scope en dependencies.
- **Maak herbruikbare scripts reproduceerbaar.** Leg runtime, dependencies, aanroep, invoer, uitvoer en foutgedrag vast. Maak herhaling na een onderbreking veilig waar een script toestand wijzigt en bied een proefmodus waar die helpt om de gevolgen vooraf te beoordelen. Volg de geldende toestemmingsregels voor gegevenswijzigingen en uitrol.
- **Verifieer op het relevante doel.** Gebruik de bestaande projectmiddelen. Controleer browsergedrag in de browser, apparaatgebruik en resourcegrenzen op het relevante platform en scripts via de gewone uitvoering. Leg vast wat is gecontroleerd en welk bewijs nog ontbreekt.

## Ontwerpcheck vóór implementatie

Bepaal welke aanroepers en procesvarianten dezelfde regel horen te volgen. Pas de oplossing bij de eigenaar van die regel toe op alle vergelijkbare gevallen volgens de afspraak over [één oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen).

1. **Omschrijf het probleem en raadpleeg het applicatieprofiel.** Welk gedrag moet de oplossing leveren? Wat varieert vandaag of bij een concrete volgende uitbreiding? Welke eisen liggen voor dit onderdeel vast, zoals compatibiliteit, transacties, geheugengebruik of responstijd? Gebruik ook het [beveiligingsprofiel](README-beveiliging.md#verplicht-beveiligingsprofiel-per-applicatie) en controleer de beveiligingseisen die de wijziging raakt. Gebruik bij wijzigingen aan gegevenspaden ook de [ontwerpcheck voor prestaties en herstel](#ontwerpcheck-voor-prestaties-en-herstel).
2. **Bekijk de bestaande code en dependencies.** Volg het normale aanroeppad. Zoek bij andere aanroepers en ingangspunten naar dezelfde bedrijfsregel, controle of filter. Bepaal via de [feature- en componentindeling](#indeling-in-features-en-componenten) waar de wijziging thuishoort. Bekijk welke implementatie, modulegrenzen en libraries al beschikbaar zijn. Gebruik bij een aanpassing de [werkwijze voor wijzigingen aan bestaande code](#wijzigingen-aan-bestaande-code) en volg voor dependencies de [afspraken over libraries](#libraries-en-dependencies).
3. **Zoek op het soort probleem.** Gebruik de tabel hieronder om de relevante patronen te vinden. Neem de directe oplossing als uitgangspunt en vergelijk die met de patronen die een concreet voordeel bieden.
4. **Weeg de gevolgen.** Vergelijk leesbaarheid, testbaarheid, de impact van een volgende wijziging en de extra code of infrastructuur. Controleer bij opslag en integratie ook hoe de oplossing omgaat met de relevante foutgevallen, zoals een gedeeltelijke mislukking, een dubbele aflevering of gelijktijdige wijzigingen.
5. **Loop het proces van aanvraag tot uitkomst door.** Bekijk het hele proces vanuit de aanroeper, inclusief de overdrachten tussen onderdelen. Werk het succespad, de foutpaden en de hervatting na uitval uit. Gebruik de [AI-werkinstructies](AI-werkinstructies.md#doel-scope-en-verificatie) bij een onbesliste uitkomst. Gebruik de [controle op procespaden](#controle-op-procespaden).
6. **Leg de keuze kort vast.** Gebruik de [afspraken over documentatie en ontwerpbesluiten](README-documenteren.md#ontwerpbesluiten-vastleggen) om te bepalen waar je de keuze, afweging en verificatie vastlegt. Verifieer de aanname die de doorslag gaf via het normale aanroeppad of, bij grotere onzekerheid, met een kleine proef.

| Ontwerpvraag | Begin bij |
| --- | --- |
| Waar hoort de afhankelijkheid van een API, database of leverancier? | Adapter, Facade, Ports and Adapters |
| Hoe houden we de code in één applicatie begrijpelijk en afgebakend? | Layered Architecture, Modular Monolith, MVC |
| Hoe maken we objecten waarvan de concrete typen of opties variëren? | Factory Method, Abstract Factory, Builder |
| Hoe voegen we gedrag rond een bestaande aanroep toe? | Decorator voor extra gedrag, Proxy om toegang te regelen |
| Hoe laten we meerdere regels of algoritmen naast elkaar bestaan? | Strategy voor varianten, State voor toestandsgedrag, Chain of Responsibility voor een reeks handlers |
| Hoe modelleren we onderdelen en groepen met dezelfde bewerkingen? | Composite |
| Hoe scheiden we domeinlogica en opslag of schrijven we wijzigingen samen weg? | Data Mapper, Repository, Unit of Work |
| Hoe reageren meerdere onderdelen op dezelfde gebeurtenis? | Observer voor objecten, Publish/Subscribe voor berichten |
| Hoe houden we gegevens en berichten consistent bij uitval? | Transactional Outbox met Idempotent Receiver, of Saga bij stappen over meerdere diensten |
| Hoe verwerken we een invoer in zelfstandige stappen? | Pipes and Filters |

## Uitgangspunten voor codestructuur

- **Geef elke bedrijfsregel een eigenaar.** Maak duidelijk welke module de regel beheert. Laat andere onderdelen via haar publieke ingang werken en houd interne opslag en toestand achter die grens. Kies namen die aansluiten bij het domein.
- **Leg het contract van gedeelde ingangen vast.** Beschrijf toegestane invoer, uitkomsten, fouten en wijzigingen die de actie aanbrengt. Controleer welke aanroepers, opgeslagen gegevens, berichten en taken uit ondersteunde versies geraakt worden. Gebruik de [afspraken voor compatibiliteit per release](#compatibiliteit-per-release).
- **Volg het normale aanroeppad.** Een lezer moet kunnen volgen waar invoer binnenkomt, waar de bedrijfsbeslissing valt en waar opslag of een externe aanroep plaatsvindt. Houd leverancierspecifieke details aan de integratiegrens.
- **Stem gegevensopvragingen af op de aanroeper.** Gebruik voor een leesbewerking een projectie met de benodigde velden en relaties. Hergebruik een bestaande leesmethode als die een passend resultaat en dezelfde regels biedt. Volg de [richtlijn voor gerichte query’s](README-databaseontwerp.md#queries-en-indexen) bij het kiezen tussen één query en meerdere aanroepen.
- **Voeg grenzen toe waar ze iets opleveren.** Hergebruik bestaande patronen en frameworkfuncties. Voeg een interface, klasse of laag toe als die een concrete variatie, verantwoordelijkheid of afhankelijkheid begrijpelijker maakt. Een gewone functie kan voldoende zijn.

## Indeling in features en componenten

De indeling in features en componenten is verplicht voor iedere applicatie en geldt bij elke softwarewijziging. Deel de applicatie in op herkenbare features en verantwoordelijkheden. Een **feature** is een taak of afgebakende functionaliteit, zoals een ontwerp plaatsen of de status van een paneel bekijken. Een **component** beheert een afgebakend deel van het gedrag, zoals ontwerpen opslaan of verbindingen beheren. Een feature kan meerdere componenten gebruiken via hun publieke ingangen.

- **Maak de ingang per feature vindbaar.** Gebruik herkenbare domeinnamen in de structuur en plaats featuregebonden code zo veel mogelijk bij elkaar binnen de indeling die het framework ondersteunt. Als UI, API en worker over verschillende onderdelen lopen, maak in de lokale README duidelijk waar de ingang en de verantwoordelijke component te vinden zijn.
- **Wijs vóór implementatie een eigenaar aan.** Bepaal welke feature geraakt wordt en welke bestaande component de wijziging beheert. Als geen bestaande component past, kies en documenteer eerst de verantwoordelijkheid en publieke ingang van de nieuwe component. Plaats pas daarna de code.
- **Geef elk gedrag één eigenaar.** Iedere nieuwe of gewijzigde implementatie hoort bij een featurecomponent of een expliciet benoemde gedeelde component. Plaats regels, statusovergangen en wijzigingen aan gegevens bij de component die ze beheert. Laat andere onderdelen de afgesproken publieke ingang gebruiken. Bij een plaatsingsfunctie kunnen bijvoorbeeld een scherm, een achtergrondtaak en een automatisering dezelfde plaatsingsactie aanroepen. Het plaatsingscomponent bepaalt welke terugkoppeling de uitkomst bevestigt.
- **Houd afhankelijkheden gericht.** Laat een feature alleen de publieke ingangen gebruiken die ze nodig heeft. Los cyclische afhankelijkheden op door te bepalen wie het gedrag hoort te beheren en met welk contract de onderdelen samenwerken. Deel code over features heen als die aantoonbaar dezelfde regel of technische verantwoordelijkheid dient en een duidelijke eigenaar heeft.
- **Leg de indeling vast op het juiste niveau.** Zet bij het lokale applicatieprofiel een kort overzicht van de belangrijkste features, hun ingang en het verantwoordelijke component, of verwijs naar een bestaand overzicht. Werk dit bij als verantwoordelijkheden verplaatsen. Gebruik bij een wijziging eerst dit overzicht en de bestaande code om te bepalen waar de aanpassing thuishoort.
- **Verbeter de structuur bij het werk dat je doet.** Breng versnipperde logica bij de juiste eigenaar als dit nodig is voor de gevraagde uitkomst of een geraakte projectafspraak. Gebruik hiervoor de [scopeafspraken](AI-werkinstructies.md#doel-scope-en-verificatie). Behoud de bestaande contracten en verifieer de betrokken aanroepers. Behandel een bredere herindeling als een afzonderlijke ontwerpkeuze met een plan voor de overgang.
- **Controleer de indeling vóór afronding.** Verifieer waar de gewijzigde logica staat, welke publieke ingang aanroepers gebruiken en of er losse of parallelle implementaties zijn bijgekomen. Herstel een afwijking voordat je de wijziging als afgerond meldt.

## Libraries en dependencies

1. **Controleer eerst wat er al is.** Bekijk de dependencies van de applicatie en de gedeelde libraries in het project. Zoek in de bestaande code hoe ze worden gebruikt en controleer of ze via een ondersteunde API de nieuwe functie kunnen leveren. Bekijk ook de standaardbibliotheek en het framework. Gebruik hun mogelijkheden als die bij de eisen en het applicatieprofiel passen.
2. **Voeg alleen een dependency toe als die een concreet probleem oplost.** Leg in de review kort vast wat ontbreekt in de bestaande opties en waarom de nieuwe library de extra afhankelijkheid waard is. Als de library een bestaande vervangt, leg vast welke aanroepers overgaan en wanneer het oude pakket kan worden verwijderd.
3. **Kies een aantoonbaar onderhouden library.** Bekijk de actuele documentatie, ondersteunde runtimeversies, onderhouds- en releasegeschiedenis, de afhandeling van beveiligingsmeldingen en de licentie. Beoordeel daarnaast de meegeleverde dependencies en de impact op pakketgrootte, laadtijd, CPU of geheugen waar die voor deze applicatie tellen.
4. **Maak de keuze reproduceerbaar en toets haar.** Volg de bestaande afspraken voor versiebeheer en lockfiles. Controleer via de normale ingang dat de integratie werkt en toets waar relevant de gevolgen voor prestaties, packaging en bestaande aanroepers.

### Wekelijkse librarycontrole

Controleer per project minstens één keer per week op nieuwe versies en beveiligingsupdates van gebruikte libraries. Lees de werkelijk vastgelegde versies uit de packagebestanden, lockfiles, buildconfiguratie en meegeleverde broncode of binaries. Neem ook native libraries zoals Leptonica en OpenCV mee waar het project die gebruikt. Vergelijk met de officiële releases en beveiligingsadviezen en bepaal welke ondersteunde versie bij het project past.

Geef beveiligingsupdates voorrang. Werk compatibele updates bij via de bestaande beheer- en testroute. Controleer waar relevant ook de native build en verpakking voor de ondersteunde platforms. Leg bij een ingrijpende upgrade eerst de gevolgen, migratiestappen en benodigde tests voor volgens de [scopeafspraken](AI-werkinstructies.md#doel-scope-en-verificatie). Volg de projectafspraken voor integratie, publicatie en uitrol.

Houd per controle de datum, gecontroleerde projecten en eventuele beperkingen bij. Noteer voor gevonden updates de huidige en voorgestelde versie, prioriteit, testuitkomst en status. Vermeld bij uitstel de reden en eerstvolgende stap. Neem openstaande updates mee naar de volgende controle.

## Wijzigingen aan bestaande code

Geef bij een buganalyse in hetzelfde antwoord een concreet [plan voor de duurzame oplossing](AI-werkinstructies.md#van-bugmelding-naar-oorzaak-en-herstel), ook als alleen naar de oorzaak is gevraagd. Bij een bug met vastgelopen werk geldt [eerst de duurzame oplossing, daarna herstel van de bestaande gevallen](AI-werkinstructies.md#van-bugmelding-naar-oorzaak-en-herstel). Zorg dat de getoetste route zowel nieuwe gevallen kan afhandelen als eerder vastgelopen werk veilig kan hervatten, waar dat binnen dezelfde oplossing past.

Codex doorloopt deze stappen bij een wijziging. Stem de diepgang af op het bereik van de wijziging en de gevolgen voor bestaande aanroepers en gegevens.

1. **Bepaal de impact vóór de wijziging.** Volg het normale aanroeppad door de code. Zoek welke andere ingangen dezelfde regel of gegevens lezen of wijzigen, zoals schermen, API’s, achtergrondtaken en beheeracties. Controleer welke opgeslagen toestanden, berichten en foutpaden de wijziging raakt.
2. **Pas het gedrag aan bij de eigenaar.** Wijzig een gedeelde regel in de module die haar beheert en laat aanroepers via de bestaande publieke ingang werken. Plaats gedrag dat alleen voor één aanroeper geldt op de plek waar die specifieke keuze thuishoort.
3. **Leg vast wat verandert en welk gedrag behouden moet blijven.** Vergelijk de betrokken ingangen op randgevallen en bestaande contracten. Ga na of verschillen bewust zijn voordat je paden samenvoegt. Leg een beslissing voor als een open punt gevolgen heeft voor bestaande aanroepers, gegevens of de afgesproken reikwijdte.
4. **Rond de vervanging af.** Controleer dat de bedoelde aanroepers de nieuwe route gebruiken. Ruim vervangen code, dubbele filters en tijdelijke omwegen op zodra vaststaat dat ondersteunde versies, bestaande gegevens en lopende taken die route kunnen missen. Leg bij tijdelijke compatibiliteit de voorwaarde voor verwijdering vast.
5. **Voer de optimalisatiecheck uit.** Loop na de eerste werkende versie de [optimalisatiecheck](#optimalisatiecheck-na-implementatie) door en verwerk concrete verbeteringen.
6. **Verifieer de volledige route.** Gebruik de ingang waarmee gebruikers of processen de wijziging bereiken. Controleer het gewijzigde gedrag, de relevante fout- en herstelpaden en het afgesproken bestaande gedrag. Noteer in de review welke ingangen zijn gecontroleerd en benoem open punten expliciet.

Bij een wijziging aan OCR kan dit betekenen dat je de aanvraag volgt tot en met de wachtrij, de worker, de statusmelding en het openen van het resultaat. Raakt de wijziging ook handmatig opnieuw proberen, controleer dan die ingang en de afhandeling van een taak die al in de wachtrij stond.

Bij een [volledige vervanging](AI-werkinstructies.md#vervang-een-functie-volledig) horen de overname van alle ingangen en herstelpaden, de afhandeling van lopend werk en het uitschakelen van de oude route bij de wijziging. Controleer na de omschakeling wat daadwerkelijk draait.

## Optimalisatiecheck na implementatie

Loop na de eerste werkende implementatie en vóór de eindverificatie de gewijzigde route nog een keer door. Deze stap geldt ook voor nieuwe features. Gebruik het applicatieprofiel om te bepalen of vooral wachttijd, geheugengebruik, CPU, netwerk of databasebelasting telt. Toets ook de afgesproken [keuzes voor prestaties en herstel](#ontwerpcheck-voor-prestaties-en-herstel) als het gegevenspad die raakt. Stem de diepgang af op het bereik en de belasting van de wijziging. Voer voor iedere gewijzigde route die SQL gebruikt ook de [verplichte SQL-optimalisatiecheck vóór oplevering](README-databaseontwerp.md#verplichte-sql-optimalisatiecheck-vóór-oplevering) uit, ook wanneer de querycode zelf buiten de diff staat.

1. **Volg gegevens en werk tot hun eerste gebruik.** Noteer bij de relevante paden wat wordt opgehaald, berekend of in geheugen gehouden en waar dat voor het eerst nodig is. Kijk ook naar paden die vroeg klaar zijn of een voorwaarde niet halen.
2. **Stel voorwaardelijk werk uit.** Laad alleen de gegevens die een route nodig heeft en haal optionele gegevens op wanneer de voorwaarde of stap die ze gebruikt daadwerkelijk bereikt wordt. Kies een gerichte opvraging met de nodige velden en rijen. Behoud vooraf laden als metingen of het proces aantonen dat dit de hoofdroute versnelt.
3. **Haal dubbel werk weg.** Hergebruik binnen dezelfde bewerking gegevens of tussenresultaten zolang die nog geldig zijn. Bundel opvragingen die samen nodig zijn. Controleer bij het uitstellen van een opvraging ook of deze daardoor vaker gebeurt, bijvoorbeeld één keer per rij in een lus. Gebruik daarvoor de [databaseafspraken over query’s en indexen](README-databaseontwerp.md#queries-en-indexen).
4. **Toets het effect en het gedrag.** Vergelijk waar het verschil relevant is de eerste werkende versie met de geoptimaliseerde versie onder dezelfde belasting. Meet bijvoorbeeld het aantal opvragingen, de hoeveelheid data, de doorlooptijd of het piekgeheugen. Controleer dat uitkomst, bevoegdheden, foutafhandeling en gegevensconsistentie kloppen. Noteer in de review welke verbetering is doorgevoerd of waarom de oorspronkelijke aanpak het beste past.

Voorbeeld: een taak leest altijd de dossierstatus, maar heeft het document zelf alleen nodig na een positieve controle. Haal eerst de status en noodzakelijke metadata op. Laad het document pas op het pad dat het verwerkt. Controleer dat het andere pad het document nooit ophaalt en dat het verwerkingspad het document één keer ophaalt.

## Ontwerpcheck voor prestaties en herstel

Bij een nieuw of gewijzigd gegevenspad waarbij bestanden, cache, SQL of achtergrondverwerking een rol spelen, legt Codex vóór implementatie de antwoorden hieronder kort vast. Gebruik het applicatieprofiel voor de grenzen aan wachttijd en middelen. Spreek ook af vanaf welk moment het systeem het werk na uitval zelfstandig moet kunnen hervatten. Toets na de eerste werkende implementatie de gekozen aanpak bij de [optimalisatiecheck](#optimalisatiecheck-na-implementatie).

| Onderwerp | Wat Codex vastlegt |
| --- | --- |
| **Bytes en geheugen** | Welke velden en delen van een bestand zijn per pad nodig en wanneer? Waar gaan bytes over het netwerk, waar ontstaan kopieën of gedecodeerde beelden en hoeveel taken, buffers en kopieën mogen tegelijk bestaan? Kies streaming of begrensde buffers passend bij het profiel. Regel dat een trage ontvanger de aanvoer kan afremmen. [Node.js — Backpressure in streams](https://nodejs.org/learn/modules/backpressuring-in-streams) |
| **SQL** | Schat het aantal databaseaanroepen, lees- en schrijfstatements en transacties per taak en per batch. Benoem wat samen moet slagen en waar gerichte projectie of uitgesteld laden een extra aanroep oplevert. Gebruik de [databasecheck voor efficiënt lezen en herstelpunten](README-databaseontwerp.md#databasecheck-voor-efficiënt-lezen-en-herstelpunten). |
| **Cache** | Wat wordt binnen één taak of batch hergebruikt? Wat loont tussen taken? Leg de bron, sleutel, omvang, geldigheid en het gedrag bij een cachemisser vast. Controleer waar actuele gegevens of bevoegdheden nodig zijn om een beslissing af te dwingen. |
| **Herstel** | Wat mag verloren gaan of opnieuw uitgevoerd worden? Welke bronversie en voortgang moeten vóór acceptatie of na een externe handeling duurzaam zijn? Beschrijf per overdracht hoe een opvolgende worker verdergaat en hoe je dubbele verwerking voorkomt of zichtbaar afhandelt. |
| **Vergelijking en verificatie** | Beschrijf bij een merkbare afweging twee uitvoerbare varianten en het criterium dat de keuze bepaalt. Meet met een typisch en groot bestand, representatieve gelijktijdigheid en waar relevant een lege en gevulde cache. Noteer tijd tot acceptatie en resultaat, gelezen en geschreven bytes, SQL-aanroepen en piekgeheugen. Test uitval op de betekenisvolle overdrachten. |

Hergebruik gegevens binnen de taak zolang ze geldig zijn. Gebruik voor een groot origineel een duurzame bestandsreferentie wanneer de volgende taak of worker het bestand misschien later nodig heeft. Leg een tussenresultaat duurzaam vast als het nodig is voor veilig herstel, lastig te reconstrueren is of veel kost om opnieuw te maken. Een herstelpunt heeft waarde als het bepaalt wat er na uitval gebeurt.

### Voorbeeld met OCR

Een PDF komt binnen via USB of een upload. Lees eerst alleen de gegevens waarmee je besluit of OCR nodig is, voor zover die beslissing zonder het document kan worden genomen. Als de bron kan verdwijnen, stream je het origineel één keer naar duurzame opslag of hergebruik je een al opgeslagen, vaste versie. Bevestig acceptatie van de herstelbare OCR-taak volgens de [afspraken over bevestigingen](README-integratieontwerp.md#betekenis-van-bevestigingen). Gebruik in de wachtrij een taak-ID en zo nodig een bestandsreferentie. [Azure Architecture Center — Claim Check](https://learn.microsoft.com/en-us/azure/architecture/patterns/claim-check) · [Azure Architecture Center — Asynchronous Request-Reply](https://learn.microsoft.com/en-us/azure/architecture/patterns/asynchronous-request-reply)

Vergelijk bij de eerste verwerking twee routes. Als de huidige worker de bytes na bevestigde opslag al binnen het geheugenbudget beschikbaar heeft, kan hij die rechtstreeks aan de OCR-dienst doorgeven. Voor grote bestanden of meer gelijktijdige taken kan streamen vanuit de duurzame opslag het geheugen beter begrenzen. Bij herstart gebruikt de opvolgende worker dezelfde opgeslagen versie. Overweeg dezelfde inkomende stream tegelijk naar opslag en OCR te sturen als metingen daar aanleiding toe geven. Leg dan ook vast wat gebeurt als één overdracht slaagt en de andere faalt.

| Uitvalmoment | Herstel en zichtbare uitkomst |
| --- | --- |
| Bestand en taak zijn nog niet allebei duurzaam beschikbaar. | Laat een onvolledige upload of registratie herstellen of opruimen volgens de afgesproken procedure. Bevestig de taak pas wanneer ze hervatbaar is. |
| De taak is aangenomen en OCR is nog niet gestart. | Laat een worker dezelfde bestandsversie ophalen en verdergaan. |
| OCR heeft mogelijk al werk aangenomen. | Volg de opdracht via het vastgelegde externe ID of zoek de opdracht op als de dienst dat ondersteunt. Gebruik bij veilige herhaling dezelfde ondersteunde idempotentiesleutel. Als de uitkomst niet vast te stellen is en veilig herhalen niet kan, krijgt de taak een zichtbare status met reden en vervolgactie. [AWS — Making retries safe with idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/) |
| De worker valt uit vóór afronding. | Bewaak hoelang de taak in dezelfde toestand blijft. Hervat na de afgesproken termijn waar dat veilig kan, of leg een zichtbare fout of handmatige vervolgactie vast. |
| OCR is afgerond of de invoer is definitief afgewezen. | Maak het opgeslagen resultaat bereikbaar voordat je voltooiing meldt. Leg bij afwijzing een eindstatus en begrijpelijke reden vast, bijvoorbeeld dat het bestand geen geldige PDF is. Verwerk gecorrigeerde invoer als een nieuwe aanvraag. |

## Compatibiliteit per release

- **Bepaal welke compatibiliteit nodig is.** Leg vast vanuit welke versies gebruikers of diensten daadwerkelijk upgraden, welke aanroepers nog ondersteund worden en of oude en nieuwe versies tijdens de uitrol tegelijk actief zijn. Neem ook berichten en taken mee die vanuit de oude versie nog kunnen binnenkomen.
- **Maak één samenhangende overgang naar het definitieve ontwerp.** Bundel benodigde omzetting en tijdelijke ondersteuning op de daarvoor bedoelde grens, bijvoorbeeld in een adapter, berichtomzetting of databasemigratie. Ruim vóór de release terugvalpaden op die alleen voor tussenontwerpen uit de ontwikkeling nodig waren. Als meerdere uitgebrachte versies ondersteuning nodig hebben, verwerk hun verschillen binnen dezelfde releaseovergang.
- **Verifieer de overgang als geheel.** Test de upgrade vanuit elke ondersteunde beginsituatie naar de uiteindelijke release, met representatieve bestaande gegevens, berichten en aanroepers. Test bij overlappende versies ook het afgesproken gebruik tijdens de uitrol. Leg vast wanneer een tijdelijke adapter of terugval mag worden verwijderd.

Als een queuebericht tijdens de ontwikkeling meerdere vormen heeft gehad, ondersteunt de release de berichtversies die nog daadwerkelijk kunnen binnenkomen. De benodigde omzetting gebeurt bij het inlezen van het bericht. Daarna werkt de verwerking met het definitieve formaat. Voor schemawijzigingen gelden ook de [afspraken over databasemigraties](README-databaseontwerp.md#migraties-en-bestaande-gegevens).

### Rechten en afhankelijkheden bij installatie en migratie

Leg bij ontwikkeling en tijdens Test vast welke rechten, runtimes, libraries en overige installatievoorwaarden de release toevoegt of wijzigt. Neem iedere vereiste wijziging op in het versiebeheerde installatie- of migratieplan, ook bij een release zonder schemawijziging. Werk een ontbrekende voorwaarde die je in Test ontdekt direct bij in hetzelfde plan.

- **Rechten.** Leg per applicatie, worker of taak de uitvoeringsidentiteit of rol vast, welke bron of databaseobjecten ze gebruikt en welke handelingen daarvoor zijn toegestaan. Leg per omgeving vast aan welke identiteit en bron de toekenning wordt gekoppeld. Gebruik de minimaal benodigde rechten en leg zo nodig ook intrekking van tijdelijke rechten vast.
- **Afhankelijkheden.** Leg vast welke versie en welk platform nodig zijn, waar het pakket vandaan komt en of het wordt meegeleverd of geïnstalleerd. Beschrijf hoe je controleert welke versie de applicatie daadwerkelijk laadt.
- **Controleer de doelconfiguratie per uitvoerend proces.** Bepaal welke applicaties en workers de geraakte route werkelijk uitvoeren. Leg per doel en proces de verwachte versie, omgevingsbinding, service-identiteit, rollen en toepasselijke gegevensscope vast. Controleer deze vóór publicatie. Onderzoek ontbrekende en onverwachte toekenningen voordat je de verwachte configuratie aanpast.
- **Uitvoering.** Leg de stappen, volgorde en controles vóór start vast. Neem de toekenning van rechten en installatie van afhankelijkheden op als uitvoerbare stappen in de bestaande migratie- of uitrolprocedure. Volg voor uitvoering de projectafspraken en de [toestemmingsregels voor migraties](README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie).

Test de stappen met het releasepakket en de werkelijke uitvoeringsidentiteit in Test. Neem de daar bevestigde stappen mee naar productie met de bijbehorende instellingen en identiteiten van productie. Controleer vóór ingebruikname of de benodigde rechten en afhankelijkheden in de doelomgeving aanwezig zijn en verifieer daarna de geraakte applicatieroute. Een ontbrekende vereiste of onduidelijke migratiestap houdt ingebruikname tegen.

### Verplichte contentcontrole vóór elke release

Codex beoordeelt bij iedere release welke bestaande inhoud, instellingen, ontwerpen, koppelingen of lopende taken door de release geraakt worden. Leg die eerste beoordeling bij de release vast. Als de release geen contentpad raakt, motiveer dat kort. Volg voor Azure ook de [upgradetest vóór productie](README-teststrategie.md#azure-upgradetest-vóór-productie). Voor geraakte content zijn de volgende controles verplicht.

1. **Vergelijk de werkelijke versies.** Neem de versie in de doelomgeving en de relevante opslagtoestand als vertrekpunt. Vergelijk met de volledige releasekandidaat. Bekijk wijzigingen aan lees- en schrijfpaden, filters, statuswaarden, rechten, verwijzingen en manieren waarop content wordt opgeslagen of opgehaald.
2. **Volg bestaande content door de overgang.** Bepaal per geraakt type wat de nieuwe versie nodig heeft. Neem oudere varianten en onafgeronde processen mee. Gebruik bij veranderingen in databasegegevens of hun interpretatie de [databasecheck voor de releaseovergang](README-databaseontwerp.md#contentcontrole-bij-de-releaseovergang), inclusief de toestemming voor eventueel databasewerk.
3. **Verifieer bereikbaarheid met de releasekandidaat.** Controleer via de normale ingangen met representatieve bestaande of gemigreerde content dat bevoegde gebruikers en processen deze nog kunnen vinden, openen en waar van toepassing verder verwerken. Leg de toegepaste controle en het resultaat vast.
4. **Blokkeer de release bij een gat.** Rapporteer concreet welke geraakte inhoud ontbreekt, onbereikbaar is, in een achtergelaten structuur blijft staan of waarvoor vereiste verificatie ontbreekt. Rond de bevinding of verificatie af voordat de release verdergaat. Een beoogde wijziging in toegankelijkheid of bewaring moet overeenkomen met het expliciet goedgekeurde releasegedrag.

### Ruim oude lokale release-images op

Controleer bij iedere release de lokale imagecache van het project zodra de release is aangemaakt en de bijbehorende broncommit op GitHub is bevestigd. Voor projecten die release-images lokaal cachen, hoort de opruiming bij het afronden van de release.

1. Bepaal per image welke versie bij de nieuwste release hoort. Controleer met tags en image-ID's of het om een oudere versie gaat, ook als die geen tag meer heeft.
2. Verwijder gericht de oudere, herbouwbare release-images van dit project uit de lokale cache. Bewaar de nieuwste release-image, images die een container nog gebruikt en lokaal benodigde rollback-images. Beperk de opruiming tot de projectcache. Laat containers, volumes, data, images van andere projecten en gepubliceerde images ongemoeid.
3. Controleer daarna of de nieuwste image nog lokaal aanwezig is. Meld welke oudere images zijn verwijderd, hoeveel ruimte dat aantoonbaar heeft opgeleverd en welke oude images eventueel nog in gebruik zijn.

## Houd bronbestanden en modules klein

Houd handgeschreven bronbestanden en zelfstandige scripts in de regel op maximaal **500 regels**. Geef een module een afgebakende verantwoordelijkheid. Een grotere module kan uit meerdere kleine bestanden bestaan als die samen één herkenbare verantwoordelijkheid vervullen.

Loopt een bestand richting die grens, kijk dan welke verantwoordelijkheden je kunt losmaken. Deel bijvoorbeeld invoerafhandeling, bedrijfsregels en opslag op als ze elk een eigen taak hebben. Houd de ingang van de module herkenbaar en laat aanroepers gedeelde regels via die ingang gebruiken. Controleer bij review ook kortere bestanden die al meerdere verantwoordelijkheden hebben.

Ga alleen in specifieke gevallen boven de richtgrens. Gegenereerde code en bestanden die een framework of bestandsformaat als één geheel vereist, zijn voorbeelden. Voor handgeschreven code boven de grens leg je in de review kort uit wat in het bestand bij elkaar hoort en waarom splitsen het moeilijker maakt om het gedrag te volgen.

## Eén implementatie voor dezelfde regel

- **Hergebruik via de module die de regel beheert.** Laat API’s, schermen, achtergrondtaken en beheeracties dezelfde implementatie aanroepen als voor hen dezelfde regel geldt. Dit geldt onder meer voor controles, filters, berekeningen en statusovergangen.
- **Breng bestaande kopieën bij elkaar als je de regel wijzigt.** Vergelijk eerst de aanroepers, voorwaarden en randgevallen. Hergebruik de bestaande implementatie als die de volledige gedeelde regel bevat. Breng anders de gedeelde regel onder bij de verantwoordelijke module en laat de betrokken aanroepers die gebruiken. Behoud functionele verschillen die onderdeel zijn van hun contract.
- **Houd verschillende regels herkenbaar.** Vergelijk de betekenis van de regels. Twee filters kunnen vandaag dezelfde voorwaarden hebben en toch verschillende doelen dienen, zoals zichtbaarheid voor een gebruiker en geschiktheid voor automatische verwerking.
- **Controleer het gedeelde gedrag via de betrokken ingangen.** Verifieer dat de regel overal dezelfde uitkomst geeft voor gelijkwaardige invoer en dat aanvullende voorwaarden per ingang blijven werken.

Als een dashboard en een export allebei dezelfde definitie van ‘actieve dossiers’ gebruiken, halen ze die selectie uit dezelfde query of uit een gedeeld filter dat de dossiermodule beheert. De export kan daarop een periodefilter toepassen. Een wijziging in de definitie van ‘actief’ werkt dan voor beide door.

## Foutafhandeling, bevoegdheden en diagnose

- **Ontwerp het foutpad.** Bepaal bij externe aanroepen en achtergrondtaken wat er gebeurt bij een time-out, gedeeltelijke mislukking of herstart. Leg vast welk onderdeel opnieuw probeert, welke fouten tijdelijk zijn en wat er gebeurt als het maximum is bereikt. Herhaal een bewerking alleen als eerdere effecten veilig kunnen worden herkend of herhaling anderszins veilig is.
- **Pas bevoegdheden toe waar de handeling wordt uitgevoerd.** Gebruik bij gelijkwaardige ingangen dezelfde autorisatieregel en volg de [beveiligingsafspraken over bevoegdheden en diagnostiek](README-beveiliging.md#basismaatregelen-bij-ontwerp-en-code).

### Voorbeeld met een queue

De queuemodule biedt acties aan om taken toe te voegen, op te pakken, af te ronden of opnieuw te proberen. De worker voert het inhoudelijke werk uit en meldt de uitkomst via die module. Een beheeractie om opnieuw te proberen loopt via dezelfde ingang. De module past de overgang alleen toe als de taak nog in de verwachte toestand staat. Leg bij de afhandeling vast wat er gebeurt als de worker na het werk uitvalt maar vóór hij de uitkomst heeft gemeld. Bij herverwerking moet een al uitgevoerd effect waar nodig herkenbaar zijn.

## Controle op procespaden

Bekijk bij elk ontwerp het hele proces vanaf de eerste aanvraag tot de uitkomst voor de aanroeper. Voor een korte, synchrone actie kan dat in een paar regels. Teken voor een proces met een wachtrij, meerdere onderdelen of opgeslagen tussenstappen de toestanden en overgangen, of zet ze in een tabel.

1. **Bepaal welke uitkomst de aanroeper krijgt.** Een synchrone actie geeft een resultaat of een verklaarbare fout. Onderscheid bij achtergrondwerk en liveverkeer de [betekenis van bevestigingen](README-integratieontwerp.md#betekenis-van-bevestigingen).
2. **Loop elke relevante overdracht en beslissing na.** Bekijk geldige en ongeldige invoer, een geweigerde overdracht, een ontbrekend antwoord, uitval vóór of na een extern effect, dubbele aflevering en gelijktijdige acties waar die mogelijk zijn. Noteer per pad wie handelt, wat wordt opgeslagen en wat de aanroeper ziet.
3. **Geef elke wachttoestand een vervolg.** Benoem wie verantwoordelijk is, wat de volgende stap triggert en wanneer wachten overgaat in herstel, een begrensde nieuwe poging, een zichtbare handmatige actie of een afgehandelde fout. Bij handmatige afhandeling moeten de verantwoordelijke, de reden en de vervolgactie zichtbaar zijn. Ook een verlopen taak of een herstart moet een beschreven vervolg hebben.
4. **Bepaal de uitkomst voor open paden.** Beschrijf hoe een bereikbaar open pad ontstaat en wat de gevolgen zijn. Volg de [AI-werkinstructies voor overleg en scope](AI-werkinstructies.md#doel-scope-en-verificatie) bij de keuze.

### Voorbeeld met een OCR-aanvraag

Het [OCR-voorbeeld bij prestaties en herstel](#voorbeeld-met-ocr) laat zien welke uitkomst de aanroeper krijgt en hoe een worker de taak na uitval kan hervatten.

## Prestaties, geheugen en caching

- **Meet de route die ertoe doet.** Kies metingen die passen bij de toepassing, zoals tijd tot een bruikbaar scherm, geheugengebruik tijdens langdurig gebruik, verwerkingstijd of databaseaanroepen per dossier. Meet vóór en na een wijziging onder vergelijkbare omstandigheden. Test waar relevant met een lege én een gevulde cache, met normaal gebruik en met een piek in de belasting.
- **Laad optionele functies op aanvraag.** Houd het opstartpad beperkt tot de actieve configuratie. Laad optionele code en grote gegevens wanneer hun functie ze voor het eerst nodig heeft. Geef tijdelijke workers en buffers een duidelijke levensduur.
- **Begrens hoeveel werk tegelijk in geheugen staat.** Gebruik waar passend paginering, batches of streaming voor grote resultaten en bestanden. Begrens het aantal gelijktijdige taken en bepaal wat er met nieuw werk gebeurt als die grens is bereikt. Houd alleen gegevens vast zolang de verwerking of de gebruiker ze nodig heeft.
- **Begrens de kosten van caching.** Neem de cache mee in het geheugenbudget van de applicatie. Volg voor hergebruik, sleutels, geldigheid en cachemissers de [afspraken over databasebelasting en cache](README-databaseontwerp.md#databasebelasting-en-cache).

### Bij een krap geheugen- of CPU-budget

- **Meet op de doelomgeving.** Volg het piekgeheugen, het niveau nadat het werk is afgerond en het CPU-gebruik bij normaal gebruik en pieken. Controleer bij langlopende onderdelen ook het verbruik in rust. Gebruik waar beschikbaar zowel het totale procesgeheugen als gegevens over de heap. Buffers kunnen ook buiten de heap geheugen gebruiken.
- **Ruim resources op bij het einde van hun levensduur.** Geef tijdelijke buffers, streams en verwijzingen vrij zodra het werk klaar is. Beëindig timers en abonnementen en verwijder listeners wanneer een apparaat of onderdeel stopt, wordt verwijderd of opnieuw wordt aangemeld. Controleer bij herhaald verbinden of het aantal actieve listeners en timers stabiel blijft.
- **Beperk geheugenpieken en onnodig achtergrondwerk.** Verwerk grote invoer waar mogelijk als stream of in kleine delen, beperk parallelle bewerkingen en vermijd onnodige kopieën. Stem polling en achtergrondwerk af op hoe actueel de uitkomst moet zijn. Bewaar in een cache alleen de actieve set die hergebruik oplevert en begrens die op omvang én bewaartijd.

### Bij interactieve schermen

Gebruik de [UI-afspraken voor responstijden en laden](README-ui-ontwerp.md#responstijden-en-laden) om te bepalen wanneer een scherm bruikbaar is en welke gegevens als eerste nodig zijn.

### Bij achtergrondverwerking

- **Beperk de belasting per taak.** Laad alleen de gegevens en documentdelen voor de huidige stap. Gebruik de [afspraken over databasebelasting en cache](README-databaseontwerp.md#databasebelasting-en-cache) voor gedeelde instellingen of referentiegegevens.
- **Meet verwerking en belasting samen.** Vergelijk bij een representatieve reeks taken de verwerkingstijd en het aantal databaseaanroepen met lege en gevulde cache. Kijk ook naar het geheugengebruik, de wachtrij en de belasting bij gelijktijdige verwerking.

## Verificatie en regressies

Gebruik de [teststrategie](README-teststrategie.md#welk-bewijs-past-bij-de-wijziging) om de juiste unit-, regressie-, contract- of integratietest en het bewijs voor oplevering te kiezen. Controleer het gewijzigde gedrag, de relevante fout- en herstelpaden en bestaande contracten via de normale ingang waar dat nodig is. Gebruik bij terugkerende overtredingen van een componentgrens een gerichte architectuurtest.

## Voorbeeld met twee externe leveranciers

Een toepassing haalt dezelfde soort gegevens op bij twee leveranciers. De velden en foutcodes van hun API’s verschillen. De rest van de toepassing heeft één intern gegevensmodel nodig.

| Optie | Afweging |
| --- | --- |
| Directe aanroepen met een voorwaardelijke vertakking | Weinig opzet. Leverancierspecifieke omzetting kan zich verspreiden zodra meerdere onderdelen dezelfde gegevens nodig hebben. |
| Adapter per leverancier | Houdt veld- en foutvertaling aan de integratiegrens. Kost een kleine extra laag en vraagt om een duidelijk contract. |

Kies hier de **Adapter per leverancier** als meerdere onderdelen het interne contract gebruiken. Verifieer via de normale ingang dat beide leveranciers dezelfde interne uitkomst opleveren voor gelijkwaardige invoer en dat ontbrekende velden en API-fouten volgens het contract worden afgehandeld.

## De 23 klassieke ontwerppatronen

### Structuurpatronen (7)

| Patroon | Overweeg wanneer |
| --- | --- |
| Adapter | Bestaande code of een externe API een ander contract heeft dan de aanroeper verwacht. |
| Bridge | Twee dimensies onafhankelijk moeten variëren, bijvoorbeeld berichttype en weergavetechniek. |
| Composite | Individuele objecten en groepen in een boom dezelfde bewerkingen moeten ondersteunen. |
| Decorator | Je extra gedrag rond een object wilt toevoegen, eventueel in meerdere lagen, met hetzelfde contract. |
| Facade | Een complex subsysteem voor zijn meest voorkomende gebruik een eenvoudiger ingang nodig heeft. |
| Flyweight | Veel objecten hetzelfde intrinsieke deel van hun toestand delen en geheugenverbruik aantoonbaar telt. |
| Proxy | Een tussenobject met hetzelfde contract toegang moet regelen, bijvoorbeeld voor uitgesteld laden of een externe aanroep. |

### Creatiepatronen (5)

| Patroon | Overweeg wanneer |
| --- | --- |
| Abstract Factory | Je complete families van samenwerkende objecten wilt kunnen omwisselen. |
| Builder | Een complex object stapsgewijs wordt opgebouwd, met meerdere opties of mogelijke uitvoervormen. |
| Factory Method | Een basisklasse bepaalt wanneer een object nodig is en subklassen bepalen welk concreet type wordt gemaakt. |
| Prototype | Nieuwe objecten vertrekken van een bestaand voorbeeld dat volgens afgesproken kopieerregels wordt gekloond. |
| Singleton | De klasse zelf moet afdwingen dat er binnen de beoogde runtime één instantie is en daar toegang toe moet bieden. Weeg de impact van gedeelde toestand en globale toegang mee. |

### Gedragspatronen (11)

| Patroon | Overweeg wanneer |
| --- | --- |
| Chain of Responsibility | Een verzoek langs opeenvolgende handlers gaat die het kunnen afhandelen of doorgeven. |
| Command | Je een uit te voeren actie als object wilt doorgeven, bijvoorbeeld voor planning, wachtrijen of ongedaan maken. |
| Interpreter | Een kleine taal of expressies met een eenvoudige grammatica moeten worden geëvalueerd. |
| Iterator | Aanroepers elementen moeten doorlopen zonder de interne structuur van de verzameling te kennen. |
| Mediator | Samenwerking tussen meerdere objecten centraal kan worden gecoördineerd om onderlinge afhankelijkheden te beperken. |
| Memento | Een object zijn eerdere toestand moet kunnen herstellen zonder zijn interne representatie bloot te leggen. |
| Observer | Meerdere objecten zich kunnen abonneren op wijzigingen van een object. |
| State | Toegestane acties en overgangen wezenlijk afhangen van de huidige toestand. |
| Strategy | De aanroeper of configuratie uit meerdere algoritmen of beleidsregels voor dezelfde taak moet kunnen kiezen. |
| Template Method | Een basisklasse de volgorde van een algoritme vastlegt en subklassen specifieke stappen invullen. |
| Visitor | Nieuwe bewerkingen vaak worden toegevoegd aan een objectstructuur waarvan de elementtypen stabiel zijn. |

## Aanvullende patronen voor applicaties en systemen

### Applicatiestructuur (4)

| Patroon | Overweeg wanneer |
| --- | --- |
| Layered Architecture (gelaagde architectuur) | Presentatie, applicatielogica, domein en infrastructuur duidelijke verantwoordelijkheden en regels voor afhankelijkheden nodig hebben. |
| Modular Monolith (modulaire monoliet) | Functionele onderdelen eigen grenzen en expliciete interfaces nodig hebben binnen één uitrolbare applicatie. |
| Ports and Adapters (hexagonale architectuur) | Je applicatiegedrag onafhankelijk van bijvoorbeeld HTTP, opslag en externe diensten wilt aanroepen en testen. |
| Model–View–Controller (MVC) | Een gebruikersinterface baat heeft bij een scheiding tussen gegevens en gedrag, weergave en invoerafhandeling. |

### Gegevens en transacties (5)

| Patroon | Overweeg wanneer |
| --- | --- |
| Data Mapper | Het domeinmodel en het opslagschema onafhankelijk moeten kunnen veranderen. |
| Repository | Domeincode toegang tot domeinobjecten nodig heeft via een verzamelingachtig contract dat opslagdetails afschermt. |
| Unit of Work | Wijzigingen aan meerdere objecten binnen één bedrijfsoperatie moeten worden bijgehouden en gecoördineerd bij het wegschrijven. |
| CQRS | Lees- en schrijfoperaties verschillende modellen nodig hebben, bijvoorbeeld door uiteenlopende validatie- en queryvereisten. |
| Event Sourcing | De geschiedenis van gebeurtenissen zelf de bron van waarheid moet zijn en toestand uit die gebeurtenissen moet kunnen worden opgebouwd. |

### Integratie en betrouwbaarheid (8)

| Patroon | Overweeg wanneer |
| --- | --- |
| Pipes and Filters | Een verwerking bestaat uit zelfstandige stappen die via een afgesproken invoer en uitvoer te combineren zijn. |
| Publish/Subscribe | Meerdere onafhankelijke ontvangers hetzelfde bericht moeten kunnen ontvangen zonder dat de uitgever ze kent. |
| Transactional Outbox | Een databasewijziging en het klaarzetten van een uitgaand bericht atomair moeten gebeuren. Publicatie volgt vanuit de outbox. |
| Idempotent Receiver | Herhaalde aflevering van hetzelfde bericht hetzelfde waarneembare resultaat moet hebben als één aflevering. |
| Retry | Een tijdelijke fout opnieuw geprobeerd mag worden binnen een limiet en herhaling veilig is voor deze operatie. |
| Circuit Breaker | Herhaalde fouten bij een afhankelijkheid een tijdelijke stop op nieuwe aanroepen rechtvaardigen, met een gecontroleerde poging tot herstel. |
| Saga | Een bedrijfsproces meerdere lokale transacties over diensten omvat en eerdere stappen waar nodig met compensatie moeten worden afgehandeld. |
| Cache-Aside | Veelgevraagde gegevens sneller beschikbaar moeten zijn via een cache en de toepassing het laden bij een cachemiss en de geldigheid kan beheren. |

## Bronnen

- Gang of Four. [Design Patterns: Elements of Reusable Object-Oriented Software](https://www.informit.com/store/design-patterns-elements-of-reusable-object-oriented-9780321700698)
- Martin Fowler. [Catalog of Patterns of Enterprise Application Architecture](https://martinfowler.com/eaaCatalog/index.html)
- Alistair Cockburn. [Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture)
- Gregor Hohpe en Bobby Woolf. [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com/patterns/messaging/PipesAndFilters.html)
- Microsoft. [Cloud Design Patterns](https://learn.microsoft.com/en-us/azure/architecture/patterns/)
- Chris Richardson. [Transactional Outbox](https://microservices.io/patterns/data/transactional-outbox.html)
