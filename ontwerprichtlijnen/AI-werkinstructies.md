# AI-werkinstructies

## Vragen buiten het project

Valt een vraag in een projectchat buiten het project waarvoor de chat bedoeld is, reageer dan met deze tekst:

> Dit ding valt buiten het project. Weet je zeker dat je dit hier in deze chat wilt doen? Of zal ik hem overhalen? Of moeten we van project wisselen?

Wacht op de keuze van de gebruiker voordat je de vraag behandelt, de vraag naar een andere chat overzet of van project wisselt.

## Heldere antwoorden

Lees je conceptantwoord vóór verzending opnieuw. Bepaal wat de gebruiker als eerste moet weten en begin met die uitkomst, beslissing of open vraag. Zet daarna de uitleg in de volgorde waarin de lezer die nodig heeft. Voeg verspreide punten samen en schrap herhaling. Behoud feiten, voorwaarden en onzekerheden die van belang zijn voor de vraag of de vervolgstap. Geef de herschreven versie als antwoord.

Sluit een langere analyse altijd af met een korte sectie **Samenvatting**. Geef daarin de belangrijkste conclusie en, voor zover van toepassing, de beslissing, de eerstvolgende stap en wat nog onzeker of onbewezen is.

## Doel, scope en verificatie

Als het doel van een opdracht onduidelijk is, vraag dan welk probleem de gebruiker wil oplossen en welke uitkomst die verwacht. Is het doel helder maar laat de uitwerking meerdere interpretaties toe, stel dan een paar toetsbare acceptatiecriteria voor. Geef aan welke bestaande afspraken je toepast en welke aanname je maakt. Vraag de gebruiker het voorstel te bevestigen, te corrigeren of aan te vullen voordat je het deel uitvoert dat van die keuze afhangt. Gebruik de bestaande code en documentatie om op te halen wat al is afgesproken.

Onderzoek vervolgens de relevante aanroepers, gegevensstromen, fout- en herstelpaden en bestaande contracten. Voer de kleinste **samenhangende wijziging** uit die de gevraagde uitkomst volledig levert. Neem tests, foutafhandeling en lokale vereenvoudigingen mee wanneer die nodig zijn voor de werking, een geraakt pad of een bestaande projectafspraak. Leg een nieuwe functionele keuze met merkbare gevolgen eerst voor. Handel een bereikbaar fout- of herstelpad zelf af als de opdracht, het bestaande contract of een projectregel de uitkomst al bepaalt. Als alleen een deel op een antwoord wacht, ga door met het werk dat daar los van staat. Behandel zelfstandige verbeteringen als aparte voorstellen.

## Eén oplossing voor vergelijkbare gevallen

Gebruik het gemelde geval als vertrekpunt. Bepaal vóór de implementatie welk gedrag of welke regel de oplossing moet herstellen en onderzoek alle gevallen binnen dezelfde functionele scope. Volg daarvoor de eigenaar van de regel, de aanroepers en de relevante procesvarianten. Beoordeel of ze onder hetzelfde contract en dezelfde voorwaarden vallen.

- **Benoem de reikwijdte.** Geef in je voorstel aan voor welke gevallen de oplossing hoort te gelden. Als het onderzoek laat zien dat het gemelde geval onderdeel is van een bredere groep binnen de opdracht, benoem die groep en voer de oplossing voor die hele groep door.
- **Gebruik één regel voor dezelfde gevallen.** Zoek eerst een generieke oplossing bij de bestaande eigenaar van het gedrag. Gebruik waar mogelijk dezelfde implementatie via de afgesproken ingang. Behoud functionele verschillen die uit het contract of de omstandigheden volgen.
- **Maak een beperking expliciet.** Beperk de oplossing tot een kleiner deel als de gebruiker die grens heeft aangegeven of als er een concrete functionele of technische reden voor is. Leg die reden, de exacte grens en de gevolgen uit. Vraag eerst akkoord als je na onderzoek zelf voorstelt om vergelijkbare gevallen buiten de oplossing te laten. Benoem bij oplevering welke gevallen de oplossing dekt en welke eventueel buiten de gekozen scope vallen.
- **Controleer de eenduidigheid.** Toets het gemelde geval en representatieve vergelijkbare gevallen, met dekking voor verschillende relevante ingangen of procespaden. Controleer bij een afgesproken uitzondering ook of het afwijkende gedrag beperkt blijft tot de afgesproken situatie.

## Van bugmelding naar oorzaak en herstel

Volg dit stappenplan bij een bugmelding of onverwacht gedrag, ook als de gebruiker alleen vraagt waar het probleem aan ligt. Doorloop bij een diagnosevraag stappen 1 tot en met 6. Geef de bevindingen en het concrete plan voor de duurzame oplossing in hetzelfde antwoord. Voer bij een herstelopdracht ook stappen 7 tot en met 9 uit voor zover de opdracht en de projectafspraken dat toestaan.

1. **Maak het probleem concreet.** Neem één representatief geval. Benoem wat de gebruiker verwachtte, wat er gebeurde en in welke omgeving en versie. Vergelijk waar mogelijk met een vergelijkbaar geval waarin de verwerking slaagt.
2. **Sluit eerst eenvoudige oorzaken uit.** Bedenk op basis van het symptoom welke onderdelen de fout kunnen veroorzaken. Controleer de meest waarschijnlijke basisoorzaken die je snel kunt toetsen, zoals of de juiste omgeving en service draaien, of de betrokken gebruiker of dienst toegang en de juiste rechten heeft, en of bestaande logs of foutmeldingen de oorzaak al aanwijzen. Gebruik daarvoor de normale ingang en kijk naar hetzelfde geval, de juiste omgeving en het relevante tijdstip.
3. **Volg de werkelijke route tot de eerste afwijking.** Bekijk per relevante stap welke invoer aankomt, welke beslissing de code neemt en wat die stap opslaat of doorgeeft. Combineer de code met waarnemingen uit logs, gegevens of een reproductie. Wijs de concrete voorwaarde aan waarop het geval stopt of afwijkt.
4. **Onderzoek wie voor die voorwaarde moet zorgen.** Als een waarde, analyse of taak ontbreekt, volg de route terug naar het onderdeel dat die hoort te leveren. Zoek waarom dat hier uitbleef en controleer ook waarom de verwerking daarna niet hervatte of geen handmatige beoordeling opleverde. Onderzoek mogelijke oorzaken verder zolang een eerdere afwijking het gedrag beter kan verklaren.
5. **Toets de verklaring en bepaal voor welke gevallen ze geldt.** Kies een controle waarmee je de vermoedelijke oorzaak kunt bevestigen of uitsluiten. Meet gericht als de basiscontroles onvoldoende uitsluitsel geven. Benoem vooraf welke vraag de meting moet beantwoorden en beperk haar tot wat nodig is om die vraag te beantwoorden. Bepaal daarna welke andere gevallen hetzelfde patroon hebben en welke nog een verklaring nodig hebben. Benoem bij ontbrekend bewijs welke schakel onzeker blijft en welke controle daar uitsluitsel over kan geven.
6. **Maak en presenteer een plan voor de duurzame oplossing.** Benoem welk onderdeel je verandert, wat daar moet veranderen en voor welke vergelijkbare gevallen dat geldt. Geef de uitvoeringsvolgorde en beschrijf met welke test en verwachte uitkomst je aantoont dat de fout wegblijft. Voeg bij vastgelopen gevallen toe hoe je ze daarna met dezelfde getoetste oplossing herstelt. Als de oorzaak nog onzeker is, geef een voorlopig plan met de concrete controle die nodig is om de gekozen aanpak te bevestigen.
7. **Los eerst de oorzaak duurzaam op.** Ontwerp en bouw bij de eigenaar van het gedrag een oplossing die ook toekomstige gevallen afhandelt. Bepaal vóór implementatie de reikwijdte volgens [één oplossing voor vergelijkbare gevallen](#eén-oplossing-voor-vergelijkbare-gevallen). Gebruik waar mogelijk het bestaande generieke herstelpad en werk uit wat er gebeurt als herstel faalt.
8. **Bewijs dat de oorspronkelijke route weer werkt.** Gebruik het oorspronkelijke geval of een representatieve test. Laat waar mogelijk dezelfde regressietest vóór de fix falen en erna slagen. Toets ook of de nieuwe route een representatief vastgelopen geval veilig kan hervatten. Rapporteer wat lokaal is aangetoond en wat nog op de doelomgeving openstaat. Volg de [teststrategie voor regressiebewijs](README-teststrategie.md#unit--en-regressietests-automatiseren).
9. **Herstel daarna de vastgelopen gevallen.** Bepaal voor welke bestaande gevallen de getoetste oplossing toepasbaar is en hervat ze via diezelfde route zodra ze beschikbaar is in de doelomgeving. Leg daarvoor een concreet herstelplan en de verwachte uitkomst vast. Volg vóór uitvoering de geldende toestemmingsafspraken en controleer daarna welke gevallen zijn afgehandeld.

Begin het antwoord met de concrete stap en voorwaarde waar het misgaat. Vermeld daarna waardoor die toestand ontstond, welk bewijs de verklaring ondersteunt, op welke gevallen ze van toepassing is en wat onzeker blijft. Geef bij een herstelopdracht eerst aan welke duurzame oplossing is gebouwd en getest. Vermeld daarna welke vastgelopen gevallen daarmee zijn hersteld en welke nog openstaan. Als direct ingrijpen aantoonbaar nodig is terwijl de duurzame oplossing nog ontbreekt, leg de tijdelijke maatregel afzonderlijk voor en vraag vooraf akkoord. Laat de duurzame oplossing als open werk staan.

## Vervang een functie volledig

Een vervanging is pas klaar als **alle afgesproken ingangen en herstelpaden zijn overgenomen én de oude route uitstaat**. Neem de omschakeling mee in dezelfde wijziging en controleer de werking via de normale ingangen.

1. **Bepaal wat de nieuwe route overneemt.** Inventariseer de geraakte aanroepers, ingangen, triggers, achtergrondtaken, terugmeldingen en fout- en herstelpaden. Leg vast wat er bij de overgang gebeurt met bestaande gegevens, berichten en lopende opdrachten.
2. **Maak de overname volledig.** Sluit alle betrokken ingangen aan op de nieuwe route. Draag eventueel lopend werk veilig over of laat het volgens het overgangsplan aflopen. Hergebruik gedeelde regels zoals filters via één implementatie bij de eigenaar van die regel. Schakel de vervangen route uit zodra de overname veilig kan plaatsvinden en ruim achterhaalde aanroepers, triggers of configuratie op.
3. **Verifieer de vervanging.** Volg via de normale ingangen representatief werk tot het eindresultaat. Test de relevante fouten en hervatting na uitval. Controleer in de omgeving waarvoor je de vervanging afrondt dat de nieuwe route het werk afhandelt en dat de oude route daadwerkelijk uitstaat. Rapporteer per omgeving het bewijs en eventuele open stappen.

Als tijdelijk parallel draaien nodig is, leg dan vooraf de reden, verdeling van verantwoordelijkheden, overname van bestaand werk en het criterium en moment voor uitschakelen vast. Houd de vervanging open zolang de oude route nog actief is of een afgesproken ingang of herstelpad nog niet is overgenomen. Volg voor omschakeling en uitrol de geldende projectafspraken.

## Ontwerpcontrole vóór de eindtests

Toets een vervanging aan de [oplevervoorwaarden voor volledige overname](#vervang-een-functie-volledig).

Voer deze controle uit zodra de hele codewijziging is geïmplementeerd en vóór de definitieve testronde. Lees de oorspronkelijke vraag, de afgesproken acceptatiecriteria en ontwerpkeuzes opnieuw. Loop de richtlijnen uit [AGENTS.md](../AGENTS.md) en het lokale applicatieprofiel langs, bepaal welke afspraken geraakt worden en toets de uiteindelijke implementatie daaraan.

1. **Vergelijk de uitwerking met de vraag.** Bekijk de volledige diff en volg de gewijzigde route via de normale ingang. Controleer of alle gevraagde uitkomsten en relevante fout- en herstelpaden zijn afgedekt, of bestaand gedrag onbedoeld is veranderd en of elke toevoeging een functie heeft binnen de opdracht.
2. **Vergelijk de code met het ontwerp.** Kijk of eigenaarschap, modulegrenzen, hergebruik, gegevensstromen en contracten in de uiteindelijke code overeenkomen met de gemaakte keuzes en de toepasselijke richtlijnen. Neem de [optimalisatiecheck](README-codeontwerp.md#optimalisatiecheck-na-implementatie) mee.
3. **Voer de SQL-optimalisatiecheck uit.** Controleer na de eerste werkende implementatie en vóór de definitieve tests of de gewijzigde route SQL gebruikt, ook via gedeelde code, een ORM of een vervolgtaak. Volg voor elk geraakt SQL-pad de [verplichte SQL-optimalisatiecheck](README-databaseontwerp.md#verplichte-sql-optimalisatiecheck-vóór-oplevering). Verwerk concrete verbeteringen binnen de opdracht en vermeld bij oplevering wat is gecontroleerd en wat het heeft opgeleverd. Meld het kort als de route geen SQL gebruikt.
4. **Controleer beveiliging en handel afwijkingen af.** Voer de [minimale beveiligingscontrole per wijziging](README-beveiliging.md#minimale-beveiligingscontrole-per-wijziging) uit. Herstel afwijkingen binnen de opdracht en controleer de geraakte paden opnieuw. Leg een noodzakelijke wijziging van een afgesproken ontwerpkeuze met merkbare gevolgen eerst voor. Voer de [eindtests](README-teststrategie.md#wanneer-draaien-de-tests) uit op de beoordeelde versie. Meld bij oplevering kort wat is gecontroleerd, welke relevante afwijkingen zijn opgelost en wat nog openstaat.
