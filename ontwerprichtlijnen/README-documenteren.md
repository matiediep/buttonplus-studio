# Documenteren

Leg bij code en ontwerpkeuzes vast wat een volgende ontwikkelaar nodig heeft om het gedrag te begrijpen, te controleren en veilig te wijzigen. Schrijf over de reden, het contract en de gevolgen. Houd documentatie op de plek waar iemand die vanuit de code of de taak verwacht te vinden.

## Kies de plek die past

| Wat moet iemand weten? | Waar leg je het vast? |
| --- | --- |
| Wat een klasse, methode of functie doet en waar haar verantwoordelijkheid ophoudt | Schrijf een korte samenvatting direct bij de definitie volgens de conventies van de taal. |
| Waarom een lokaal detail technisch noodzakelijk is en makkelijk verkeerd kan worden gewijzigd | Voeg alleen waar nodig één korte opmerking bij dat detail toe, eventueel met een verwijzing naar de test, het protocol of het ontwerpbesluit. |
| Wat aanroepers mogen verwachten van een publieke functie, interface, endpoint of event | Beschrijf het contract bij de publieke ingang of in de bijbehorende API-specificatie. Noem relevante invoer, uitkomst, fouten, gevolgen en voorwaarden voor veilig herhalen. |
| Waar een feature begint, wie eigenaar is en hoe je haar lokaal draait of test | Gebruik de README van het onderdeel. Verwijs naar de relevante code en naar het lokale applicatieprofiel. Leg repo-brede afspraken vast in de project-README of in een daar gekoppeld document. |
| Waarom bij een wijziging voor een bepaalde aanpak is gekozen | Noteer de keuze, reden, belangrijkste afweging en verificatie in de issue of pull request. Zet kennis die na die wijziging nodig blijft ook bij de code of in de projectdocumentatie. |
| Waarom een belangrijke, langdurige grens of aanpak voor het systeem is gekozen | Leg een ontwerpbesluit vast in een Architecture Decision Record (ADR) en link ernaar vanuit de relevante README of code. Volg de bestaande plek in het project. Ontbreekt die, gebruik dan bijvoorbeeld `docs/decisions/`. |
| Hoe gebruikers of beheerders een wijziging moeten toepassen | Werk de gebruikershandleiding, beheerinstructie of release notes bij. Beschrijf waar nodig de overgang, de gevolgen voor bestaande gegevens en wat iemand moet doen bij een fout. |

## Documentatie bij code

- **Vat klassen, methodes en functies kort samen.** Geef nieuwe en gewijzigde definities, ook interne en private, een samenvatting van hun verantwoordelijkheid, doel en reikwijdte. Eén heldere zin is meestal voldoende. Bestaande code mag ook korte comments krijgen als ze kennis toevoegen die helpt bij lezen, gebruiken of onderhouden. Neem dat mee als het bij de opdracht past. Volg voor zelfstandige opschoning de [AI-werkinstructies over scope](AI-werkinstructies.md#doel-scope-en-verificatie).
- **Volg de conventies van de taal en het project.** Gebruik de gebruikelijke documentatiecomments en beschrijf parameters, het resultaat en relevante fouten volgens de conventies voor die taal. Beschrijf vooral de betekenis voor de aanroeper, zoals eenheden, toegestane waarden of relevante gevolgen.
- **Houd de toelichting kort.** Gebruik namen en tests om het normale gedrag leesbaar te maken. Zet een inline opmerking alleen bij een lokale voorwaarde of volgorde die anders moeilijk te begrijpen is. Beschrijf grotere ontwerpkeuzes in de README of een ontwerpbesluit en verwijs ernaar waar dat helpt.

### Voorbeelden per taal

- **C#/.NET.** Gebruik XML-documentatie met `<summary>` voor de klasse, methode of functie en een `<param name="…">` voor elke parameter. Gebruik waar van toepassing `<typeparam>` voor generieke typeparameters, `<returns>` voor de uitkomst en `<exception>` voor uitzonderingen die onderdeel zijn van het contract. Gebruik `<inheritdoc />` waar de documentatie op een publieke interface of basisklasse al doel en reikwijdte afdekt. Controleer of de namen overeenkomen met de signatuur. [Microsoft Learn — Aanbevolen XML-tags voor C#-documentatie](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/xmldoc/recommended-tags)

- **Python.** Gebruik korte docstrings voor nieuwe en gewijzigde klassen, methodes en functies. Begin met één zin over doel en reikwijdte. Beschrijf invoer, resultaat en relevante fouten of neveneffecten waar de betekenis uitleg nodig heeft. Volg de bestaande docstringstijl van het project. [PEP 257 — Docstring Conventions](https://peps.python.org/pep-0257/)

### JavaScript compact documenteren

- **Intern volstaat meestal één regel.** Gebruik bij een interne klasse, methode of functie een korte comment in de stijl van het project. Benoem het doel en de afbakening. Voorbeeld: `// Vergelijkt de verwachte revisie met de door het paneel gemelde revisie.` bij `isPlacementConfirmed`.
- **Gebruik compacte JSDoc voor gedeelde contracten.** Zet bij geëxporteerde functies en andere gedeelde ingangen een samenvatting. Voeg `@param`, `@returns` en zo nodig `@throws` toe als die betekenis, eenheden, toegestane waarden, gevolgen of fouten verduidelijken of als de projecttooling die verwacht. Houd bestaande type-informatie en documentatie in overeenstemming. [JSDoc — @param](https://jsdoc.app/tags-param)
- **Houd broncode en distributie uit elkaar.** Comments voeren zelf geen werk uit. Als een pakket de JavaScript-bron meelevert, kunnen ze wel bijdragen aan de bestandsgrootte en aan het bronmateriaal dat de runtime beschikbaar houdt. Het effect op procesgeheugen hangt af van de build en runtime. Meet bij een krap geheugenbudget de pakketgrootte en, als geheugen de aanleiding is, het procesgeheugen op het doelplatform. Gebruik waar zinvol de bestaande buildstap om gewone ontwikkelcomments uit de distributieversie te halen. Behoud verplichte licentievermeldingen en controleer de werking van het gebouwde pakket. [MDN — Function.prototype.toString()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/toString) · [Terser — Output options](https://terser.org/docs/options/)

## Namen voor klassen, methodes en functies

- **Gebruik herkenbare woorden uit het domein.** Een klassenaam beschrijft wat het component is of beheert. Gebruik bijvoorbeeld `PanelPlacement` voor een plaatsing en `PanelPlacementQueue` voor de wachtrij die plaatsingen beheert. Vermijd vage namen als `Manager` of `Helper` zonder een duidelijke verantwoordelijkheid.
- **Benoem bij functies en methodes de handeling en het object.** Kies bijvoorbeeld `findPanelById`, `enqueuePanelPlacement` of `cancelPanelPlacement`. Als de klasse het object al duidelijk maakt, kan de methode korter. Een naam moet een lezer laten herkennen of de functie leest, iets wijzigt of werk voor later inplant.
- **Laat onderscheid in gedrag terugkomen in de werkwoorden.** Spreek in het project af wat bijvoorbeeld `get`, `find` en `list` betekenen, met name bij afwezigheid en bij enkelvoudige of meervoudige resultaten. Gebruik voor booleans een leesbare vraag zoals `isPlacementConfirmed` of `canCancelPlacement`. Geef parameters en variabelen namen die hun rol aangeven, bijvoorbeeld `expectedRevision` en `reportedRevision`.
- **Volg de conventies van taal en project.** Gebruik bijvoorbeeld `lowerCamelCase` voor JavaScript-functies en -methodes en `PascalCase` voor klassen. In C# krijgen klassen en methodes doorgaans `PascalCase` en krijgen parameters `camelCase`. Gebruik één term per domeinbegrip, gangbare afkortingen en de voertaal die het project voor identifiers gebruikt. [Google JavaScript Style Guide — Naming](https://google.github.io/styleguide/jsguide.html#naming) · [Microsoft Learn — C#-naamconventies](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/identifier-names)

## Ontwerpbesluiten vastleggen

Gebruik een kort besluit in de issue of pull request wanneer de gevolgen vooral de betreffende wijziging raken. Maak een afzonderlijk ADR voor keuzes die meerdere onderdelen langdurig raken of later lastig terug te draaien zijn, zoals een nieuwe opslagstructuur, een publiek protocol of de keuze waar gedeeld gedrag wordt beheerd. Schrijf genoeg context op zodat iemand het besluit later kan begrijpen zonder de hele discussie terug te lezen.

Een ADR kan deze indeling gebruiken.

```markdown
# Besluit — <korte titel>

- Datum en status
- Aanleiding en eisen
- Overwogen opties en relevante afwegingen
- Gekozen aanpak en reden
- Gevolgen, waaronder compatibiliteit en uitrol waar van toepassing
- Verificatie en eventuele open vragen
- Verwijzingen naar betrokken code, tests en wijzigingen
```

Als een later besluit de keuze vervangt, markeer het oude besluit als vervangen en link naar het nieuwe. Zo blijft de reden voor de oorspronkelijke implementatie terug te vinden.

## Commitberichten, pull requests en release notes

Volg voor het exacte commitformat en de regels voor branches, merges, tags en publicatie de lokale Git-werkwijze waar de projectinstructies naar verwijzen. Gebruik het doel en publiek van elke tekst om de inhoud te bepalen.

| Tekst | Wat erin hoort |
| --- | --- |
| Commitbericht | Geef een korte titel die de wijziging benoemt. Leg in de toelichting uit waarom die nodig was en benoem concrete wijzigingen volgens het projectformat. |
| Pull request | Beschrijf het probleem, de belangrijkste keuze en het effect op gebruikers of aanroepers. Vermeld welke controles zijn uitgevoerd, welke nog openstaan en of er migratie- of uitrolstappen zijn. Link waar mogelijk naar de issue of het ontwerpbesluit. |
| Release notes | Beschrijf wat gebruikers of beheerders merken en wat zij eventueel moeten doen. Vermeld relevante compatibiliteitseisen, migraties en bekende beperkingen. |

## Onderhoud en oplevering

Noteer bij een [oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) voor welke gevallen ze geldt, welke representatieve gevallen je hebt getoetst en welke afgesproken uitzonderingen er zijn. Leg bij een beperking de reden en gevolgen vast.

1. **Controleer documentatie bij iedere inhoudelijke wijziging.** Kijk welke opmerkingen, contracten, README’s, voorbeelden of handleidingen geraakt worden. Codex werkt noodzakelijke aanpassingen in dezelfde wijziging bij en vermeldt bij oplevering wat is bijgewerkt of waarom de controle geen wijziging opleverde.
2. **Houd één beheerde plek per afspraak aan.** Link vanuit andere documenten naar de plek waar de afspraak wordt onderhouden. Houd de lokale README bruikbaar als ingang voor het onderdeel.
3. **Controleer de inhoud tegen de werkende versie.** Verifieer links, relevante voorbeelden en commando’s. Maak duidelijk voor welke versie of omgeving gedrag is getest en welke onzekerheid nog openstaat.
4. **Gebruik veilige voorbeelden.** Laat echte wachtwoorden, sleutels, persoonsgegevens en vertrouwelijke gegevens uit documentatie, voorbeelden en screenshots. Gebruik testgegevens of beschrijf de vorm van de invoer.

Zie ook [codeontwerp](README-codeontwerp.md), [databaseontwerp](README-databaseontwerp.md) en [UI-ontwerp](README-ui-ontwerp.md) voor de inhoudelijke ontwerpafspraken.
