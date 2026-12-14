# Integratieontwerp

Gebruik deze richtlijn wanneer modules, applicaties, apparaten of externe partijen gegevens uitwisselen. Leg eerst vast wie eigenaar is van de gegevens, wat de ontvanger mag verwachten en hoe de overdracht na uitval verdergaat. Kies daarna het transport dat die afspraken met zo min mogelijk verkeer, opslag en beheer kan waarmaken.

Gebruik samen met [codeontwerp](README-codeontwerp.md#ontwerpcheck-voor-prestaties-en-herstel), [databaseontwerp](README-databaseontwerp.md#databasecheck-voor-efficiënt-lezen-en-herstelpunten) en [beveiliging](README-beveiliging.md#verplicht-beveiligingsprofiel-per-applicatie). Leg langdurige of ingrijpende keuzes vast volgens de [afspraken over ontwerpbesluiten](README-documenteren.md#ontwerpbesluiten-vastleggen).

Bij vervanging van een koppeling of procesroute omvat de [volledige overname](AI-werkinstructies.md#vervang-een-functie-volledig) alle betrokken aanroepers, berichtenstromen, bevestigingen en herstelroutes. Leg vast hoe lopende berichten worden afgehandeld en controleer na omschakeling dat de oude route uitstaat.

## Verplichte ontwerpcheck voor AI

Vergelijk aanroepers en overdrachten die hetzelfde contract volgen. Pas [één oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) toe op gelijkwaardige gevallen en leg eventuele verschillen in het contract of herstelpad vast.

Codex gebruikt deze check vóór implementatie of review van een nieuwe of gewijzigde koppeling. Maak bij een kleine aanpassing zichtbaar welke afspraken geraakt worden. Leg voor een nieuwe koppeling het antwoord per vraag vast bij het ontwerp, met een verwijzing naar het contract en de relevante projectdocumentatie.

| Ontwerpvraag | Wat je vastlegt |
| --- | --- |
| **1. Eigenaarschap en grens** | Welke component bezit de gegevens en bewaakt de bedrijfsregel? Wie vraagt iets aan en wie past de wijziging toe? Gaat het om onderdelen binnen hetzelfde proces, zelfstandig draaiende interne diensten, een apparaat of een externe partij? Houd transportvertaling bij de integratiegrens en bedrijfsregels bij hun eigenaar. |
| **2. Soort uitwisseling en contract** | Gaat het om een opvraging, een opdracht voor één verantwoordelijke uitvoerder of een gebeurtenis die meerdere ontvangers zelfstandig kunnen gebruiken? Leg invoer, resultaat, fouten, berichtversie, relevante eenheden en de betekenis van bevestigingen vast. Gebruik de [betekenis van bevestigingen](#betekenis-van-bevestigingen) om vast te leggen wat deze route belooft. |
| **3. Toegang en inhoud** | Wie of wat mag verzenden, lezen en uitvoeren? Leg identiteit, rechten per handeling en object, klant- of apparaatgrens, transportbeveiliging en bewaartermijn vast. Kies expliciet de velden die nodig zijn. Gebruik voor grote of gevoelige inhoud zo nodig een verwijzing naar een geautoriseerde bron. |
| **4. Uitval en versieovergang** | Leg per overdracht vast wat gebeurt bij time-out, verbreking, vertraagde of dubbele aflevering en incompatibele versies. Benoem de duurzame bron, taakidentiteit, volgorde die echt nodig is, grenzen aan retries en de zichtbare afloop als herstel faalt. |
| **5. Efficiëntie en verificatie** | Vergelijk relevante alternatieven op doorlooptijd, wachttijd, netwerkbytes, SQL-aanroepen en beheer. Meet waar nodig bij normaal gebruik, pieken of herverbinding. Verifieer de gewone route, relevante uitval, toegang en de ondersteunde versiecombinaties. Leg de uitkomst en open punten vast. |

Kies het testniveau en bewijs aan de hand van de [teststrategie voor contracten en integraties](README-teststrategie.md#welk-bewijs-past-bij-de-wijziging).

## Kies het transport bij het doel

| Doel | Eerste keuze om te beoordelen |
| --- | --- |
| Een ander onderdeel in hetzelfde proces moet de uitkomst direct leveren. | Gebruik een functie of publieke module-ingang. Houd de verantwoordelijkheid bij het component dat de gegevens of regel beheert. |
| Een aparte applicatie heeft meteen een antwoord nodig. | Gebruik een geauthenticeerde HTTP-API of het bestaande platformprotocol. Geef time-outs en fouten een afgesproken betekenis. Gebruik voor achtergrondwerk de [betekenis van bevestigingen](#betekenis-van-bevestigingen) om acceptatie en resultaat van elkaar te onderscheiden. [Azure Architecture Center — Asynchronous Request-Reply](https://learn.microsoft.com/en-us/azure/architecture/patterns/asynchronous-request-reply) |
| Eén taak moet ook tijdens pieken en uitval uitvoerbaar blijven. | Gebruik een duurzame werkqueue als ontkoppeling en herlevering nodig zijn. Voorzie een stabiele taakidentiteit en maak verwerking herhaalbaar waar dat nodig is. [Azure Architecture Center — Queue-Based Load Leveling](https://learn.microsoft.com/en-us/azure/architecture/patterns/queue-based-load-leveling) |
| Verschillende afnemers willen onafhankelijk op hetzelfde feit reageren. | Gebruik publish/subscribe als afnemers apart moeten kunnen aansluiten of herstellen. Kies per afnemer welke gebeurtenissen nodig zijn. [Azure Architecture Center — Publisher–Subscriber](https://learn.microsoft.com/en-us/azure/architecture/patterns/publisher-subscriber) |
| Een paneel of scherm heeft snel zichtbare feedback of livewaarden nodig. | Gebruik het bestaande directe of realtime kanaal. Leg de bron van waarheid, opnieuw verbinden, beginsynchronisatie en de omgang met verouderde waarden vast. |
| Een partner wil gegevens ophalen of een melding ontvangen. | Bied een afgebakende partner-API of een beheerde webhook aan. Leg bij een webhook vast hoe afzender en bericht worden geverifieerd, hoe herlevering werkt en hoe de partner gemiste wijzigingen kan inhalen. |

Binnen Azure zijn **Storage Queues** een optie voor eenvoudige werkqueues. Beoordeel **Service Bus** als de route concrete behoefte heeft aan bijvoorbeeld topics met abonnementen, geordende verwerking per sleutel via sessies of ingebouwde afhandeling van mislukte berichten. Meet de huidige route vóór een overstap op wachttijd, foutafhandeling, doorvoer en kosten. Gebruik voor gebeurtenissen en eventstreams de servicekeuze die past bij het gewenste leverings- en consumptiemodel. [Microsoft — Storage Queues en Service Bus vergelijken](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-azure-and-service-bus-queues-compared-contrasted) · [Microsoft — Asynchronous messaging options](https://learn.microsoft.com/en-us/azure/architecture/guide/technology-choices/messaging)

## Betekenis van bevestigingen

- **Ontvangen.** De UI of het ontvangende onderdeel kan direct aangeven dat het invoer of een bericht heeft ontvangen. Gebruik de bewoording die past bij wat op dat moment vaststaat.
- **Duurzaam aangenomen.** Bevestig bij opdrachten die na uitval zelfstandig moeten doorgaan pas acceptatie als de benodigde invoer en de taak duurzaam beschikbaar zijn. Geef de aanroeper een taak-ID en een manier om de status of einduitkomst te krijgen.
- **Uitgevoerd of opgeslagen.** Meld alleen de uitkomst die daadwerkelijk is bevestigd. Onderscheid waar het contract dat vereist een uitgevoerde handeling van een resultaat dat ook door de afnemer duurzaam is opgeslagen.
- **Tijdelijke gebeurtenissen en livewaarden.** Leg vast wat bij verlies, opnieuw verbinden of verouderde informatie gebeurt. Een beginsynchronisatie of een latere actuele waarde kan voldoende zijn als het contract dat toestaat.

## Contract en herstel

Vergelijk aanroepers en overdrachten die hetzelfde contract volgen. Pas [één oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) toe op gelijkwaardige gevallen en leg eventuele verschillen in het contract of herstelpad vast.

- **Documenteer de publieke vorm.** Gebruik OpenAPI voor gedeelde HTTP-API’s en overweeg AsyncAPI bij gedeelde berichtenkanalen met onafhankelijk uitgerolde afnemers. CloudEvents kan de gebeurtenismetadata standaardiseren als meerdere systemen dat nodig hebben. Leg bij bestaande apparaatprotocollen de berichtvorm, eenheden, grenzen en firmwareversies vast in de eigen protocolspecificatie. [OpenAPI](https://spec.openapis.org/oas/latest.html) · [AsyncAPI](https://www.asyncapi.com/docs/reference/specification/latest) · [CloudEvents](https://cloudevents.io/)
- **Pas het beveiligingsprofiel toe op de koppeling.** Volg de [basismaatregelen voor bevoegdheden en diagnostiek](README-beveiliging.md#basismaatregelen-bij-ontwerp-en-code). Gebruik binnen Azure waar ondersteund een eigen managed identity met de benodigde RBAC-rechten per dienst. Beperk apparaat- en brokertoegang tot de beoogde verbinding en handeling. [Microsoft — Toegang tot Azure Storage Queues via Entra](https://learn.microsoft.com/en-us/azure/storage/queues/authorize-access-azure-active-directory) · [OWASP API Security](https://owasp.org/API-Security/)
- **Maak de bedoelde uitkomst herhaalbaar.** Gebruik een stabiele taak-, bericht- of leveringsidentiteit waar herlevering mogelijk is. Bepaal hoe je een dubbele opdracht herkent en wat je doet als een externe actie bij een time-out mogelijk al uitgevoerd is. Houd bij volgorde rekening met vertraagde berichten en het gelijktijdig draaien van oude en nieuwe versies.
- **Houd berichten en opnieuw laden gericht.** Geef een grote PDF of ontwerpversie door als verwijzing als die op een geschikte, geautoriseerde plek beschikbaar blijft. Gebruik voor Transactional Outbox, duurzame herstelpunten en opruiming de [databaseafspraken voor bestanden en herstelpunten](README-databaseontwerp.md#bewaar-het-bestand-en-alleen-bruikbare-herstelpunten). [Azure Architecture Center — Claim Check](https://learn.microsoft.com/en-us/azure/architecture/patterns/claim-check)
- **Maak de route diagnoseerbaar.** Leg vast wie problemen bewaakt, wanneer werk zichtbaar vastloopt en hoe iemand gecontroleerd hervat. Gebruik de [beveiligingsafspraken over diagnostiek](README-beveiliging.md#basismaatregelen-bij-ontwerp-en-code) voor identificatie, gevoelige inhoud en geheimen.

## Drie voorbeelden

### FineManagementSystem — interne overdracht tussen workers

OCR verwerkt een upload per PDF. Herkenning werkt daarna per dossier. Het bestand staat in bestandsopslag en de applicatie bewaakt de duurzame voortgang. De Azure Storage Queue draagt een klein werksignaal met de nodige identiteit. De ontvangende worker leest de actuele taakstatus en bepaalt of het werk gestart, hervat of overgeslagen moet worden. Een herstelproces kan onafgerond werk opnieuw aanbieden als een signaal uitblijft.

**Ontwerpcheck:** test verlies van het signaal na duurzame taakregistratie, herlevering en uitval tijdens verwerking. Controleer of een dubbele melding geen dubbel zakelijk resultaat oplevert. Meet wachttijd per fase en hoeveel SQL- en bestandsopvragingen één taak en een batch nodig hebben.

### FineManagementSystem — FoxPro als externe afnemer

FoxPro levert een PDF aan via de versiegebonden integratie-API. Het haalt status en gereedstaande leveringen op. Per levering worden de afgesproken JSON en PDF lokaal duurzaam opgeslagen voordat FoxPro die levering afmeldt. De integratie controleert de bevoegdheid voor de handeling en de betreffende klant of levering. Paginering, bestandsintegriteit en veilige herhaling zijn onderdeel van het contract.

**Ontwerpcheck:** test de toegestane route, toegang vanuit een andere klantcontext, een onderbroken download, herhaald ophalen en herhaalde afmelding. Controleer ook een uitval tussen de lokale opslag en de afmelding. Gebruik de projectspecifieke API-documentatie voor de precieze betekenis van statussen, velden en versies.

### Button+ — lokale overdracht tussen controller en paneel

De directe controller verstuurt een ontwerp of opdracht via het bestaande beveiligde lokale HTTP-protocol. De realtime route voor knopbediening ondersteunt snelle feedback. Een ontvangstbevestiging voor een ontwerp en de bevestiging dat die versie actief is hebben elk een eigen betekenis. Tijdens normaal gebruik stuurt de controller benodigde wijzigingen. Na herverbinding wordt de benodigde toestand hersteld. Waarden die het paneel zelf bezit, zoals lokale metingen, komen uit het paneel.

**Ontwerpcheck:** test vertraagde feedback, herverbinding, een onderbroken plaatsing en een te late update. Controleer waar van toepassing de afgesproken Studio- en firmwarecombinaties en of bij een mislukte overgang het actieve ontwerp bruikbaar blijft. Beoordeel externe MQTT-bronnen en acties als een eigen grens met eigen topicrechten, geldigheid en afspraken over herlevering.
