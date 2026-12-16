# Teststrategie

Codex schrijft of actualiseert zelf de automatische tests die voor de wijziging nodig zijn en voert ze zelf uit. Kies het kleinste testniveau dat het relevante risico aantoont. Gebruik de bestaande teststraat en voeg een gerichte unit- of regressietest toe als de aanwezige tests het gewijzigde gedrag of het relevante foutpad nog niet bewijzen. Gebruik waar nodig een integratie-, contract- of end-to-endtest om gedrag te toetsen waarvoor meerdere onderdelen moeten samenwerken. Leg vooraf vast welke uitkomst de test moet bewijzen.

## Welk bewijs past bij de wijziging?

| Soort wijziging | Test die het risico toetst | Wat je aantoont |
| --- | --- | --- |
| Een berekening, validatie of beslisregel | **Unit-test** met voldoende normale en grensgevallen. | De regel geeft voor de gekozen invoer de juiste uitkomst en houdt zich aan het afgesproken contract. |
| Een fout in bestaand gedrag | **Automatische regressietest** op het niveau waarop de fout ontstaat. | De test detecteert de oude fout en slaagt met de oplossing. Een regressietest kan dus een unit-, integratie-, contract- of end-to-endtest zijn. |
| Een query, constraint of transactiegrens | **Integratietest** met de relevante database-engine wanneer SQL-gedrag doorslaggevend is. | De query levert de bedoelde selectie op. Een dubbele of gelijktijdige actie houdt de gegevens consistent. |
| Een API, wachtrijbericht, bestandsformaat of integratie | **Contracttest** met representatieve invoer en relevante versies, aangevuld met een integratietest voor de overdracht waar nodig. | Producent en afnemer begrijpen dezelfde invoer, uitkomst en fouten. Oude ondersteunde gegevens of berichten blijven verwerkbaar. |
| Een gebruikersroute, herstart of achtergrondtaak | **Gerichte end-to-end- of integratietest** via de normale ingang. | De gebruiker of aanroeper ziet de juiste uitkomst en een relevante fout of herstart krijgt een verklaarbaar vervolg. |
| Een migratie of wijziging aan bestaande gegevens | **Upgradetest** vanuit de geraakte ondersteunde beginsituatie met representatieve gegevens. | Bestaande gegevens en referenties blijven bruikbaar na de overgang. Volg de [toestemmingsregels voor databasewerk](README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie). |
| Wachttijd, geheugengebruik, hardware of platformspecifiek gedrag | **Gerichte meting** of test op een representatieve omgeving of het doelapparaat. | Het afgesproken doel wordt gehaald onder de geteste omstandigheden. Vermeld afzonderlijk welk gedrag alleen met een simulatie of testdubbel is getoetst. |

Kies de niveaus die het risico afdekken. Een kleine correctie aan een zuivere functie kan genoeg hebben aan één regressietest. Een taak die data uit SQL haalt, werk inplant en een externe dienst aanroept kan daarnaast een overdrachts- of hersteltest nodig hebben.

## Unit- en regressietests automatiseren

Toets bij een [gedeelde oplossing](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) het gemelde geval en representatieve vergelijkbare gevallen via hun normale ingangen. Dek relevante procesvarianten af. Toets bij een afgesproken uitzondering ook de grens waar de gedeelde regel weer geldt.

1. **Bepaal de verwachte uitkomst onafhankelijk van de implementatie.** Leg voor het schrijven van de test vast welke bron de uitkomst bepaalt, bijvoorbeeld een acceptatiecriterium, bestaand contract, gecontroleerd praktijkvoorbeeld of onafhankelijk nagerekende uitkomst. Gebruik een concrete invoer of toestand, de handeling en het waarneembare resultaat of effect. Bij een gewijzigde beslisregel werk je waar relevant een grensgeval zelfstandig uit. Gebruik de uitvoer van de te testen code nooit als enige bron voor de verwachte uitkomst. Volg bij onduidelijk gedrag de [AI-werkinstructies over doel en scope](AI-werkinstructies.md#doel-scope-en-verificatie).
2. **Toon aan dat de test de bedoelde fout vangt.** Laat bij een bugfix waar haalbaar dezelfde regressietest via de relevante ingang draaien op de versie met de fout en op de oplossing. Controleer dat op de oude versie de bedoelde testcontrole faalt door het gemelde gedrag, en dat die op de oplossing slaagt. Bij een belangrijke nieuwe regel kun je waar haalbaar in een lokale proef die ene regel tijdelijk weglaten of verkeerd toepassen. Controleer dat de bedoelde testcontrole faalt, herstel de wijziging en draai de test opnieuw op de uiteindelijke versie. Leg vast welke fout de test ving of welk bewijs niet haalbaar was. Toets het waarneembare contract. Leg interne aanroepen of volgorde alleen vast als ze zelf onderdeel van dat contract zijn. Gebruik dekking om gaten te vinden en voeg alleen tests toe die een eigen geval of risico afdekken.
3. **Gebruik de bestaande testmiddelen.** Voeg de test toe aan de passende suite en laat hem meelopen in de bestaande automatische controles. Hergebruik bestaande dekking en kies de invoer volgens de [afspraken voor testgegevens](#test-zoveel-mogelijk-met-echte-gegevens). Voeg een gerichte test toe als het gewijzigde gedrag of het relevante foutpad nog niet wordt afgedekt.
4. **Maak tests herhaalbaar en geïsoleerd.** Geef elke test zijn eigen uitgangssituatie. Beheers tijd, toeval en antwoorden van externe diensten waar die de uitkomst beïnvloeden. Gebruik bewuste foutinjectie om een time-out of afgebroken overdracht na te bootsen. Gebruik veilige testgegevens en het bestaande testharnas. Voor echte integratieproeven gelden de [afspraken voor live testen](#live-testen-in-de-bestaande-ontwikkelomgeving).

### Voorbeeld met OCR

Een worker laat taken met een ongeldige PDF in behandeling staan. De afgesproken uitkomst is een zichtbare eindstatus met een melding dat de invoer geen geldige PDF is. De regressietest biedt ongeldige invoer aan via de gebruikelijke taakroute. Op de oude versie faalt de controle op de eindstatus doordat de taak in behandeling blijft. Op de aangepaste versie slaagt die controle. De test verifieert ook dat ongeldige invoer niet naar de externe OCR-dienst gaat. Een unit-test kan daarnaast de herkenningsregel toetsen als die zelfstandig wordt gebruikt. Als de wijziging ook het hervatten van taken raakt, voeg je een gerichte hersteltest toe die de relevante onderbreking simuleert. De gewone route met geldige invoer blijft onderdeel van de controle.

### Test concurrentie en herstel

Gebruik voor een wijziging in gelijktijdigheid een test met afzonderlijke verbindingen of workers op het gebruikte databaseplatform. Laat twee pogingen dezelfde gegevens raken en controleer ook of onafhankelijk werk kan doorgaan. Toets de afgesproken wachttijd, een afgebroken poging, tijdig vrijgeven van de transactie en de uiteindelijke uitkomst zonder dubbele verwerking. Bij achtergrondwerk toets je ook het opnieuw oppakken van de taak en de zichtbare uitkomst als het herhaalbudget op is. Zie de [databaseafspraken over blokkering en herstel](README-databaseontwerp.md#sql-blokkering-voorkomen-en-herstellen).

## Test zoveel mogelijk met echte gegevens

Gebruik voor lokale live tests en de Azure-upgradetest zoveel mogelijk echte, toepasselijke bestanden, records of berichten uit de bestaande testvoorraad of uit een voor de testomgeving goedgekeurde kopie. Neem de eigenschappen mee die het gedrag bepalen, zoals bestandsvarianten, ouder gegevensformaat, relaties tussen records en volume als dat relevant is. Test een OCR-wijziging bijvoorbeeld met echte documenten van de geraakte typen en een migratie met bestaande records uit de geraakte versie.

Gebruik ook voor automatische regressietests waar mogelijk een kleine, vaste fixture uit een echt geval. Anonimiseer of beperk de kopie waar nodig en behoud de eigenschappen die de fout veroorzaken. Gebruik gerichte synthetische invoer voor unit-tests, moeilijk reproduceerbare foutpaden of situaties waarin geschikte echte gegevens ontbreken of niet mogen worden gebruikt. Volg de [beveiligingsafspraken](README-beveiliging.md) voor toegang en verwerking. Leg bij oplevering vast welke gegevensset is gebruikt en welke relevante praktijksituatie zo nodig nog openstaat.

## Wanneer draaien de tests?

| Moment | Wat Codex uitvoert |
| --- | --- |
| **Vóór een bugfix, waar haalbaar** | Reproduceer de fout en draai de gerichte regressietest tegen de versie met de fout. Gebruik de bestaande ontwikkelomgeving en testmiddelen. |
| **Tijdens implementatie** | Draai de gerichte unit- of regressietest zodra het gewijzigde gedrag toetsbaar is. Herhaal deze na wijzigingen die de uitkomst kunnen beïnvloeden. |
| **Vóór oplevering** | Draai na de [ontwerpcontrole](AI-werkinstructies.md#ontwerpcontrole-vóór-de-eindtests) de gerichte tests opnieuw op de uiteindelijke versie. Draai de relevante gedeelde suite als een contract, gedeelde regel of gegevenspad verandert. Doorloop de gewijzigde route ook live als het relevante gedrag pas in de draaiende applicatie zichtbaar is. |
| **Bij een pull request of release** | Laat nieuwe tests meelopen in de bestaande automatische controles op de momenten die het project al gebruikt. Controleer en rapporteer waar van toepassing de resultaten voor de versie die wordt beoordeeld of uitgebracht. |

Leg een vereiste controle die niet uitvoerbaar blijkt als openstaand vast.

## Falende tests beoordelen

Onderzoek elke falende test voordat je de test of de implementatie wijzigt. Lees wat de test hoort te bewaken, reproduceer de fout en vergelijk waar haalbaar dezelfde test op de versie van vóór de wijziging. Controleer of de oorzaak in de invoer, de testopzet, de omgeving of het applicatiegedrag ligt. Beoordeel daarna of het geteste gedrag volgens de opdracht mag veranderen.

| Bevinding | Wat Codex doet |
| --- | --- |
| De opdracht verandert het geteste gedrag. | Pas de test aan op de afgesproken uitkomst. Behoud dekking voor de paden die blijven gelden. |
| De opdracht verwijdert het geteste gedrag. | Verwijder de test als die uitsluitend verdwenen gedrag controleert. Behoud de controles voor gedrag dat nog bestaat. Leg vast wat is verwijderd en waarom. |
| Het gedrag moet blijven werken en het herstel valt binnen de opdracht. | Herstel de implementatie als de test een geldige regressie aantoont. Als de testopzet aantoonbaar fout is en de correctie binnen de opdracht valt, herstel dan de testopzet en behoud de afgesproken uitkomst. Draai de betrokken tests opnieuw. |
| De test had moeten slagen en het herstel valt buiten de opdracht, of de juiste uitkomst is onduidelijk. | Leg de fout aan de gebruiker voor en vraag wat ermee moet gebeuren. Laat de test, verwachte uitkomst en betrokken functionaliteit staan tot er akkoord is. Houd de controle zichtbaar als gefaald of openstaand. |

Geef per voorgelegde test de testnaam, het commando of de run, de geteste versie en omgeving, de relevante invoer en uitgangstoestand, de verwachte uitvoer en de werkelijke uitvoer of foutmelding. Vermeld of de fout al op de eerdere versie optrad, voor zover vastgesteld, en waarom de test had moeten slagen of waarom het gewenste gedrag onduidelijk is. Deel het bewijs volgens de [beveiligingsafspraken](README-beveiliging.md).

### Wisselende testuitslagen

Markeer een test die onder vergelijkbare omstandigheden op dezelfde versie afwisselend slaagt en faalt als **instabiel**. Bewaar de geslaagde en gefaalde runs en gebruik herhalingen gericht om de oorzaak te vinden, bijvoorbeeld in timing, testvolgorde, gedeelde toestand of een externe afhankelijkheid. Een geslaagde herhaling sluit de bevinding niet. Laat een instabiele vereiste controle open totdat de oorzaak is aangepakt en de verificatie slaagt. Volg voor herstel buiten de opdracht de afspraken hierboven.

## Live testen in de bestaande ontwikkelomgeving

Gebruik voor lokaal werk met de applicatie en SQL altijd de bestaande Developmentomgeving van het project, met de bestaande database en bijbehorende opslag. Gebruik de normale applicatie-ingang en de beschikbare services, testaccounts en hulpmiddelen. Controleer vóór uitvoering de effectieve doelverbinding en of een testharnas zelf een database of opslag aanmaakt. Controleer het resultaat in Development en vermeld bij oplevering waar het zichtbaar is.

### Tijdelijke database of kopie alleen met expliciete toestemming

Maak of gebruik alleen een aparte omgeving, database, SQL-instantie, opslag, back-up, dump, snapshot of volledige of gedeeltelijke gegevenskopie als de gebruiker die specifieke uitzondering voor deze opdracht expliciet heeft toegestaan. Dit geldt ook voor geïsoleerde SQL-proeven, bestaande kopieën en testhulpmiddelen die zelf een tijdelijke database aanmaken en opruimen.

Als een proef alleen in een aparte omgeving kan draaien, leg zonder die toestemming vast welke controle openstaat. Richt een test die zijn database wist of opnieuw opbouwt nooit om naar de bestaande Development-database. Volg voor gegevenswijzigingen de [toestemmingsregels voor databasewerk](README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie).

### Windows-releasecontrole in Parallels

Gebruik de Windows-VM van Mathijs in Parallels uitsluitend bij een release om de definitieve Windows-pakketten te controleren. Rond de installatie met het release-installatieprogramma af en start de geïnstalleerde applicatie. Start een meegeleverde portable executable afzonderlijk. Houd de controle bij installatie en basisstart. Gebruik de VM nooit voor reguliere ontwikkeling, feature- of bugfixtests, tussentijdse builds of andere algemene testwerkzaamheden.

Laat bij elke test alle instellingen van het hostbesturingssysteem ongemoeid. Dit geldt ook voor wijzigingen via Parallels of vanuit Windows, zoals de standaardbrowser, standaardapps en bestand- en linkkoppelingen op macOS. Gebruik alleen een bestaande testmogelijkheid die deze instellingen ongemoeid laat. Als de VM of een hulpmiddel toch een hostinstelling wijzigt of als de controle een hostwijziging zou vereisen, stop de controle en meld wat er is gebeurd of wat er nodig zou zijn.

## Azure-upgradetest vóór productie

Voor een applicatie die op Azure draait, doorloopt Codex deze volgorde zodra de applicatie live of in bedrijf is.

1. **Verifieer lokaal.** Schrijf en draai de nodige automatische tests en controleer het gewijzigde gedrag in de bestaande lokale ontwikkelomgeving.
2. **Upgrade en test de bestaande Azure-testomgeving.** Voer de geplande upgrade uit via de projectprocedure. Gebruik dezelfde releasekandidaat en dezelfde toepasselijke upgradestappen als voor productie, met de configuratie voor Test en [zoveel mogelijk echte bestaande gegevens](#test-zoveel-mogelijk-met-echte-gegevens). Voer de [controle na de upgrade](#controle-na-een-upgrade) uit. Leg de geteste versie, uitgangssituatie en uitkomsten vast.
3. **Upgrade productie na geslaagde verificatie.** Beoordeel de uitkomst van Azure Test en de bestaande releasecontroles voordat je doorgaat. Een mislukte of ontbrekende vereiste Azure-upgradetest blokkeert de productie-upgrade. Volg voor beide omgevingen de geldende [toestemmingsregels voor migraties](README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie) en de uitrolafspraken van het project.

Zolang de applicatie **nog niet live én nog niet in bedrijf** is, mag de Azure-tussenstap worden overgeslagen. Leg dit bij de wijziging of release vast. De lokale controles en de projectafspraken over toestemming blijven gelden.

Gebruik in Test en productie hetzelfde [installatie- of migratieplan](README-codeontwerp.md#rechten-en-afhankelijkheden-bij-installatie-en-migratie) voor de vereiste rechten en afhankelijkheden. Als de test pas slaagt na een extra toekenning, pakketinstallatie of andere handmatige stap, voeg die stap toe aan het plan en verifieer haar vanuit de relevante beginsituatie. Leg per omgeving vast welke identiteit en pakketversie daadwerkelijk zijn gebruikt.

Verifieer een gewijzigde runtime of afhankelijkheid per app of worker die haar gebruikt. Controleer met het eigen pakket en de werkelijke configuratie of het proces de afhankelijkheid kan laden en via een representatieve proef kan gebruiken. Toets daarna de volledige geraakte route in de doelomgeving. Rapporteer welke pakket-, configuratie- en ketenproeven zijn uitgevoerd en welke uitkomsten nog openstaan.

## Controle na een upgrade

Spreek vóór een risicovolle upgrade af welke kritieke route en operationele signalen je controleert, wat je verwacht te zien, en bij welke uitkomst de uitrol stopt. Leg bij een ingrijpende migratie vooraf vast welk uitvoerbaar herstelpad beschikbaar is volgens de [databaseafspraken over migraties](README-databaseontwerp.md#migraties-en-bestaande-gegevens).

- **In de bestaande Azure-testomgeving.** Bevestig welke versie daadwerkelijk draait. Controleer daarna de hoofdroute, de geraakte integraties en, bij geraakte content, de bereikbaarheid en verwerking via de normale ingang volgens de [contentcontrole vóór release](README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release).
- **Na een risicovolle productie-upgrade.** Bevestig de draaiende versie en controleer een kritieke route en de afgesproken signalen in de bestaande doelomgeving, via toegestane handelingen en gegevens. Kijk bij een OCR-upgrade bijvoorbeeld of geautoriseerd werk de verwachte eindstatus bereikt en of wachtrij en foutmeldingen zich gedragen zoals afgesproken.
- **Bij een afwijking.** Leg de werkelijke uitkomst en de betrokken versie vast. Stop verdere uitrol bij een afgesproken stopcriterium en leg het herstel voor volgens de uitrolprocedure en geldende toestemmingsafspraken.

## Bewijs bij oplevering

Toon bij een [volledige vervanging](AI-werkinstructies.md#vervang-een-functie-volledig) via representatieve normale ingangen aan dat de nieuwe route de verwachte uitkomst levert. Toets ook foutafhandeling, hervatting en overname van lopend werk waar die van toepassing zijn. Leg per omgeving vast welke route werkelijk draait en bevestig dat de oude route uitstaat voordat je die vervanging als afgerond meldt.

Leg bij de wijziging kort vast wat is getoetst, met welk commando of welke run, op welke versie en in welke omgeving. Noem de uitkomst en eventuele open verificatie. Gebruik bijvoorbeeld:

| Onderdeel | Wat je rapporteert |
| --- | --- |
| Gedrag | De getoetste afspraak en de bron van de verwachte uitkomst. Vermeld bij regressiebewijs welke controle op de oude versie of in de lokale proef faalde. |
| Test en omgeving | Testnaam of suite, commando of link naar de run, en waar relevant gegevensset, platform, simulator of hardware. |
| Uitkomst | Geslaagd, gefaald, instabiel of open. Benoem bij een open controle wat ontbreekt en waarom het bewijs relevant is. |

Een geslaagde build toont aan dat de code kan worden gebouwd. Een geslaagde test toont aan wat die test daadwerkelijk observeert. Gebruik bij releases aanvullend de [contentcontrole](README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release), en bij wijzigingen aan meerdere systemen het [integratiecontract](README-integratieontwerp.md#verplichte-ontwerpcheck-voor-ai).
