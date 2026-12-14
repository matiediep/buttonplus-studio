# UI-ontwerp

Ontwerp vanuit de taak van de gebruiker. Dezelfde handeling krijgt binnen een applicatie een herkenbare naam, bediening, plaats en terugkoppeling. Hergebruik het designsysteem van de applicatie en controleer de werking op een representatief scherm, met toetsenbord of de invoermethode van het platform.

## Begin bij het lokale UI-profiel

Leg in het UI-deel van het lokale applicatieprofiel per gebruikersinterface vast welke gebruikers en hoofdtaken ze bedient, welke apparaten en schermformaten worden ondersteund, en welk designsysteem, welke componenten en welk iconenpakket gelden. Noteer ook de belangrijkste schermpatronen, de regels voor acties, het toegankelijkheidsdoel en de afspraken over responstijd en hoeveelheid data. Gebruik de [werkwijze voor het applicatieprofiel](README-codeontwerp.md#verplicht-applicatieprofiel) voor vastlegging en open vragen. Twee interfaces binnen één project kunnen verschillende afspraken hebben.

Codex zoekt vóór een UI-wijziging het profiel en bekijkt het bestaande scherm plus vergelijkbare schermen. Controleer in de applicatie welk patroon de gebruiker daar aantreft. Hergebruik de afgesproken variant. Gebruik bij een ontbrekende afspraak of tegenstrijdige voorbeelden de [AI-werkinstructies voor overleg en scope](AI-werkinstructies.md#doel-scope-en-verificatie). Leg een gekozen nieuw patroon vast bij het UI-profiel. Bij een nieuw ontwerp volstaat een schets of prototype om de schermindeling en hoofdtaak te toetsen.

## Gebruikersroute en werkcontext

Vergelijk bij wijzigingen schermen en ingangen die dezelfde gebruikerstaak ondersteunen. Pas [één oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) toe op de gevallen met dezelfde bedoeling en voorwaarden. Gebruik het lokale UI-profiel voor relevante verschillen.

- **Ontwerp de volledige taak.** Leg vast waar de gebruiker begint, welke keuzes en overdrachten onderweg nodig zijn en waaraan die ziet dat de taak klaar is. Neem overgangen tussen schermen, rollen en achtergrondprocessen mee. Een gebruiker die bijvoorbeeld OCR aanvraagt, moet later in de applicatie de taak, de uitkomst en een eventuele vervolgactie kunnen terugvinden.
- **Behoud de werkcontext.** Bepaal wat behouden blijft bij teruggaan, verversen of tijdelijk weggaan. Laat iemand die vanuit een gefilterde lijst een detail opent terugkeren met dezelfde filters, sortering en relevante positie. Bepaal voor onafgeronde invoer of je die als concept bewaart of de gebruiker waarschuwt voordat die verloren gaat.
- **Maak het bereik en de uitkomst van acties zichtbaar.** Toon bij een actie welk object of welke selectie wordt geraakt. Maak bij bulkacties duidelijk of de actie geldt voor aangevinkte rijen, de huidige pagina of alle zoekresultaten. Geef bij beslissingen aan hoe actueel gegevens zijn als dat de keuze kan beïnvloeden. Laat zien of een wijziging nog een concept is, bezig is met opslaan, is opgeslagen of is mislukt.

## Layout en componenten

- **Maak de volgende stap herkenbaar.** Gebruik een duidelijke paginatitel, groepeer informatie per taak en geef de belangrijkste actie een vaste, opvallende plek. Gebruik een ondergeschikte variant voor secundaire acties. Stem informatiedichtheid af op de taak en het schermformaat.
- **Hergebruik dezelfde bouwstenen.** Gebruik gedeelde componenten en ontwerpwaarden voor raster, uitlijning, afstand, typografie, kleuren en iconen. Leg terugkerende indelingen vast voor overzichten, details, formulieren en dialoogvensters. Bouw een nieuwe variant alleen voor een concrete behoefte en documenteer die keuze.
- **Controleer bestaande UI-libraries vóór je iets toevoegt.** Bekijk het designsysteem, het afgesproken iconenpakket en bestaande componentlibraries voor bijvoorbeeld tabellen, formulieren, dialogen en datumvelden. Voeg een tweede pakket voor dezelfde functie alleen toe bij een aantoonbaar ontbrekende functie en leg vast hoe de oplossing aansluit op styling, toetsenbordbediening en toegankelijkheid. Weeg ook laadtijd en bundelgrootte mee. [Afspraken over libraries en dependencies](README-codeontwerp.md#libraries-en-dependencies)
- **Houd teksten functioneel.** Gebruik duidelijke labels, noodzakelijke instructies en statusinformatie die een volgende stap mogelijk maken. Laat tekst weg die een kop, knop of andere zichtbare informatie herhaalt.
- **Houd bediening en taal voorspelbaar.** Plaats navigatie, filters, paginering en vergelijkbare acties op een herkenbare plek. Gebruik dezelfde termen voor hetzelfde resultaat. Test op smalle en brede schermen en met langere vertaalde labels.

Bronnen voor layout en herkenbaarheid. [GOV.UK Design System — Layout](https://design-system.service.gov.uk/styles/layout/) · [W3C — Consistent Identification](https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification)

### Knoppen, iconen en verwijderen

Maak het volledige zichtbare vlak van een actieve knop bedienbaar, inclusief de achtergrond en de ruimte om het label of icoon. Controleer bij een wijziging ook een tik of klik buiten het label.

| Context | Standaardafspraak |
| --- | --- |
| Hoofdactie op een scherm, in een formulier of in een dialoog | Gebruik een knop met zichtbare actietekst, bijvoorbeeld **Opslaan** of **Document verwijderen**. Een icoon mag de tekst ondersteunen. |
| Dezelfde rijactie in een compacte tabel | Gebruik overal dezelfde afgesproken variant. Een knop met alleen een icoon kan hier als het icoon herkenbaar is, de knop een toegankelijke naam heeft zoals **Document X verwijderen**, en de betekenis ook zichtbaar wordt bij aanwijzen of toetsenbordfocus. Houd het bedieningsoppervlak groot genoeg. |
| Naar een andere pagina of bestemming gaan | Gebruik een link. Een knop voert een handeling uit of opent bijvoorbeeld een dialoogvenster. |
| Definitief verwijderen of een andere moeilijk omkeerbare actie | Benoem het object en de gevolgen. Geef een duidelijke bevestiging met de concrete actie en een uitweg. Bied bij gemakkelijk omkeerbare acties waar passend **Ongedaan maken** aan. Toon de ernst ook in woorden. |

Als **Verwijderen** de afgesproken zichtbare knop is op een detailscherm, krijgt die actie op vergelijkbare detailschermen dezelfde variant. Een prullenbakje in een compacte tabel is een aparte, vooraf afgesproken context. Een keuze voor een nieuw icoon, label of bevestigingspatroon wordt besproken als wijziging aan het gedeelde patroon.

Bronnen voor knoppen en foutpreventie. [W3C — Button Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/) · [GOV.UK Design System — Button](https://design-system.service.gov.uk/components/button/) · [W3C — Error Prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)

### Nieuwe iconen ontwerpen

1. **Begin bij de bestaande set.** Zoek eerst een passend icoon in de afgesproken set. Als een nieuw icoon nodig is, neem enkele bestaande iconen uit dezelfde werkbalk, lijst of navigatie als referentie. Gebruik voor dezelfde handeling hetzelfde symbool.
2. **Ontwerp in dezelfde beeldtaal.** Volg het afgesproken raster, de maat, lijndikte, hoekafronding, vulling en kleurregels. Stem ook de witruimte en het visuele gewicht af op de iconen ernaast. Controleer of het symbool herkenbaar blijft op de kleinste maat waarop het wordt gebruikt.
3. **Beoordeel het icoon in de echte layout.** Bekijk het naast de bestaande iconen op de uiteindelijke grootte en in de relevante thema’s en toestanden. Controleer uitlijning, contrast en herkenbaarheid. Gebruik voor een interactieve knop ook dezelfde regels voor labels en toegankelijke namen als bij de andere knoppen.
4. **Voeg het toe aan de gedeelde set.** Leg de naam, betekenis en beoogde toepassing vast. Laat vergelijkbare schermen hetzelfde icoon uit die set gebruiken.

## Toegankelijkheid en schermgedrag

Gebruik voor webinterfaces **WCAG 2.2 niveau AA** als ontwerpdoel. Controleer onder meer toetsenbordbediening, zichtbare focus, logische focusvolgorde, tekstcontrast, labels, foutmeldingen en statusmeldingen. Gebruik semantische HTML. Gebruik een knop voor een actie, een link voor navigatie en een gekoppeld label voor elk formulierveld. Geef status en betekenis ook in tekst of met andere waarneembare signalen. Voor aanwijzerbediening geldt bij WCAG 2.2 AA in beginsel minimaal **24 × 24 CSS-pixels**, met omschreven uitzonderingen. Volg op andere platforms de toepasselijke toegankelijkheids- en invoerconventies. [W3C — WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [W3C — Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)

- Hergebruik de bestaande UI-componenten en ontwerpvariabelen voor onder meer kleur en witruimte. Controleer de daadwerkelijk gerenderde bediening, toetsenbordfocus en lay-out op de relevante schermbreedtes. [MDN — Formulieren en knoppen in HTML](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content/HTML_forms)
- Geef bij invoerfouten aan welk veld aandacht nodig heeft en wat de gebruiker kan herstellen. Behoud geldige invoer waar mogelijk.
- Werk per scherm de relevante toestanden uit, zoals laden, leeg resultaat, gedeeltelijk geladen, geslaagd, geen toegang en mislukt. Geef bij een fout de passende vervolgactie. Maak belangrijke statuswijzigingen waar nodig beschikbaar aan hulptechnologie zonder onnodige focusverplaatsing.
- Geef meteen lokale feedback op invoer. Toon bij achtergrondwerk de toestand die het systeem heeft bevestigd, waar de gebruiker de status terugvindt en wat de einduitkomst of fout is. Gebruik de [betekenis van bevestigingen](README-integratieontwerp.md#betekenis-van-bevestigingen) voor ontvangst, acceptatie en resultaat.

## Responstijden en laden

Leg in het UI-profiel meetbare doelen vast voor feedback na invoer, tijd tot een bruikbaar scherm en afronding van de belangrijkste handelingen. Meet op representatieve apparaten, verbindingen en gegevensvolumes, met lege én gevulde cache waar relevant. Meet ook bij navigatie binnen de applicatie wanneer dat de hoofdroute is.

| Moment | Richtwaarde of gedrag |
| --- | --- |
| Een klik, toets of selectie krijgt zichtbare feedback | Streef naar circa **100 ms** voor directe lokale feedback. |
| Het resultaat duurt naar verwachting langer dan ongeveer **1 seconde** | Toon een betekenisvolle laad- of werkstatus. Laat beschikbare bediening bruikbaar en voorkom dubbele verzending van dezelfde actie. |
| Het werk duurt richting **10 seconden** of langer | Maak duidelijk wat er gebeurt, toon voortgang als die betrouwbaar meetbaar is en laat de gebruiker waar passend doorgaan of later terugkomen. |
| Webpagina’s in werkelijk gebruik | Gebruik de grenswaarden voor goede Core Web Vitals als referentie. **LCP ≤ 2,5 s**, **INP ≤ 200 ms** en **CLS ≤ 0,1** op het 75e percentiel, afzonderlijk bekeken voor mobiel en desktop. Meet daarnaast wanneer de hoofdtaak echt uitvoerbaar is. |

De eerste drie waarden zijn richtlijnen voor hoe gebruikers wachttijd ervaren. Leg projectspecifieke doelen vast voor de handelingen die ertoe doen. [Nielsen Norman Group — Response Time Limits](https://www.nngroup.com/articles/response-times-3-important-limits/) · [web.dev — Core Web Vitals](https://web.dev/articles/vitals)

### Eerste weergave en lazy loading

Toon eerst de schermstructuur en haal de gegevens op die nodig zijn om met de hoofdtaak te beginnen. Voor een overzicht is dat bijvoorbeeld de eerste pagina met de noodzakelijke kolommen. Laad details, bijlagen, voorbeeldafbeeldingen en andere secundaire inhoud als de gebruiker die opent of wanneer ze op het punt staan in beeld te komen. Geef zulke onderdelen een eigen laadstatus en reserveer waar mogelijk ruimte om verschuivingen te beperken. Laad het hoofdelement dat direct zichtbaar moet zijn meteen. [web.dev — Browser-level image lazy loading](https://web.dev/articles/browser-level-image-lazy-loading)

Annuleer achterhaalde verzoeken waar mogelijk en zorg dat een laat antwoord van een vorig scherm of filter de actuele weergave niet overschrijft. Beperk gelijktijdige opvragingen en bundel gegevens die samen nodig zijn. Controleer met de netwerkanalyse of uitgestelde gegevens ook daadwerkelijk pas later worden opgehaald.

## Afbeeldingen, media en documentvoorbeelden

- **Gebruik beelden met een doel.** Een beeld kan helpen om iets te herkennen, te beoordelen of een actie te begrijpen. Gebruik voor interface-iconen de afgesproken iconenset. Geef informatieve beelden een tekstalternatief dat past bij hun functie. Geef puur decoratieve webafbeeldingen een leeg tekstalternatief. [W3C — Images Tutorial](https://www.w3.org/WAI/tutorials/images/)
- **Lever het juiste formaat en de juiste afmetingen.** Gebruik voor foto’s en rasterbeelden een goed gecomprimeerd formaat dat de doelplatforms ondersteunen, bijvoorbeeld WebP of AVIF waar passend. Lever voor een miniatuur een kleine beeldvariant. Gebruik op het web waar nodig `srcset` en `sizes` zodat de browser een passende resolutie kan kiezen. Een klein weergavevak met een groot bronbestand bespaart geen download en het gedecodeerde beeld kan veel geheugen innemen. [web.dev — Responsive images](https://web.dev/learn/images/responsive-images) · [web.dev — Key performance issues](https://web.dev/learn/images/performance-issues)
- **Geef alleen beeld dat direct nodig is voorrang.** Laad de belangrijkste direct zichtbare afbeelding meteen. Gebruik lazy loading voor beelden die pas later in beeld komen. Geef vooraf afmetingen of een beeldverhouding op zodat de layout stabiel blijft. Geef op het web alleen een afbeelding met aantoonbare invloed op de eerste weergave extra laadprioriteit. [web.dev — Optimize Largest Contentful Paint](https://web.dev/articles/optimize-lcp/)
- **Gebruik een klein voorbeeld en open het origineel op verzoek.** Toon in een documentenlijst een bestandstype-icoon of een kleine thumbnail als die helpt bij herkenning. Haal de volledige scan of PDF pas op bij openen of downloaden. Render in een viewer eerst de zichtbare pagina’s, begrens parallel renderen en ruim ongebruikte beeldbuffers op. Geef video waar passend een posterafbeelding en start afspelen op verzoek.
- **Houd rechten en caching ook voor afgeleide beelden intact.** Een thumbnail of preview krijgt passende toegangscontrole voor hetzelfde document. Behandel interne beelden en scans als beschermde inhoud bij het kiezen van cachebeleid. Hergebruik vaste, openbare interfacebeelden waar mogelijk uit de cache met een versienummer of inhoudshash.
- **Leg een mediabudget vast en meet het.** Kies per belangrijk scherm grenzen voor het aantal beelden en de bytes die bij de eerste weergave worden opgehaald. Controleer met een lege cache welke bestanden en resoluties werkelijk worden geleverd. Test ook bij een trage verbinding en op apparaten met weinig geheugen als die in het profiel staan. Bekijk de tijd tot het scherm bruikbaar is, zichtbare verschuivingen en het geheugen bij achtereenvolgens openen en sluiten van previews.

## Welke gegevens mag de UI ophalen?

- **Bepaal per scherm welke velden nodig zijn en op welk moment.** Laat de API alleen de toegestane velden en records teruggeven die de taak nodig heeft. Controleer de bevoegdheid op de server, zowel voor het object als voor gevoelige velden. Houd interne gegevens al uit de API-respons als de gebruiker ze niet nodig heeft of niet mag zien. [OWASP — Object Property Level Authorization](https://api-security.owasp.org/editions/2023/en/0xa3-broken-object-property-level-authorization/)
- **Maak een gegevensbudget.** Leg per relevante leesroute de velden, de standaard en maximale paginagrootte en waar nodig een grens aan responsomvang of gelijktijdige verzoeken vast. Als startpunt kan een gewone lijst bijvoorbeeld **25 rijen per pagina** ophalen met een **servermaximum van 100**. Kies bij zware records een lagere limiet en stel de getallen bij op basis van het profiel en metingen. Voer zoeken, sorteren en filteren bij grotere verzamelingen op de server uit. Behandel volledige exports als een eigen, geautoriseerde actie. [GOV.UK Design System — Pagination](https://design-system.service.gov.uk/components/pagination/)
- **Haal grote inhoud apart op.** Toon bestandsnaam, type of formaat in een overzicht als dat helpt. Haal het eigenlijke bestand op wanneer de gebruiker het opent of downloadt en controleer daarbij opnieuw de toegang. Volg voor het databasepad de [afspraken over query’s en indexen](README-databaseontwerp.md#queries-en-indexen).

### Wachtwoorden en andere geheimen

**Een opgeslagen wachtwoord, API-sleutel of vergelijkbaar geheim komt nooit terug in de GUI of in de API-respons die de GUI gebruikt.** Een beheerformulier toont bijvoorbeeld alleen **Ingesteld** of **Niet ingesteld**, met waar van toepassing de acties **Instellen**, **Vervangen** en **Verwijderen**. Laat het invoerveld leeg bij openen. Behandel leeg laten als ongewijzigd en gebruik een expliciete verwijderactie. Na het opslaan of verwijderen krijgt de gebruiker de uitkomst te zien zonder de waarde. Trek een extern geheim bij verwijdering in waar dat nodig en mogelijk is.

Definieer voor geheimen afzonderlijke invoer- en uitvoervelden. Houd waarden uit URL’s en browseropslag. Volg voor diagnostiek de [beveiligingsafspraken](README-beveiliging.md#basismaatregelen-bij-ontwerp-en-code). Voor inlogwachtwoorden bewaart de server een geschikte wachtwoordhash. Geheimen die een integratie moet gebruiken blijven in beveiligde opslag aan de server- of platformkant. Controleer ook netwerkresponsen en schermgegevens op onbedoelde teruglevering. [OWASP — Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [OWASP — Secrets Management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)

## Verificatie vóór oplevering

Codex controleert de gewijzigde interface in de werkende applicatie op representatieve schermformaten en met de invoermethoden uit het profiel.

1. Vergelijk met een bestaand scherm met dezelfde taak. Controleer plaatsing, labels, iconen, componentvarianten en terugkoppeling. Beoordeel een nieuw icoon op de uiteindelijke grootte naast de bestaande set in het scherm.
2. Doorloop de volledige hoofdtaak, inclusief teruggaan, wisselen van scherm en hervatten waar dat van toepassing is. Controleer de toetsenbordbediening en relevante laad-, lege, fout- en hersteltoestanden. Controleer bij bulkacties het bereik en bij verwijderen de gevolgen en bevestiging of herstelmogelijkheid.
3. Meet de eerste bruikbare weergave en de relevante handelingen. Controleer in de netwerkanalyse hoeveel verzoeken, rijen en bytes worden opgehaald, op welk moment en of het budget wordt gehaald. Controleer bij media ook of de juiste beeldvariant wordt geladen en het origineel pas wordt opgehaald wanneer het nodig is.
4. Controleer bij gevoelige gegevens de daadwerkelijke API-respons en de toegang voor rollen die de gegevens niet mogen ontvangen. Controleer bij geheimen ook instellen, vervangen, verwijderen en opnieuw openen.
5. Leg de bevindingen en open punten vast bij de wijziging. Gebruik bij een release ook de [verplichte contentcontrole](README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release).

### Gebruikerstoets bij een nieuwe of ingrijpend gewijzigde route

Spreek vooraf enkele praktijkscenario’s af en laat iemand uit de doelgroep of een vertegenwoordiger ze uitvoeren met realistische gegevens. Geef het doel van de taak zonder aanwijzingen over waar te klikken. Let op waar de gebruiker aarzelt, een andere route verwacht, werkcontext verliest of niet weet of de taak klaar is. Leg vast wat is waargenomen, welke ontwerpkeuzes je bijstelt en of een gebruikerstoets nog openstaat.
