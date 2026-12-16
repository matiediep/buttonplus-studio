# Software-ontwerprichtlijnen

Projectkopie van de [centrale software-ontwerprichtlijnen](https://github.com/matiediep/software-ontwerprichtlijnen), broncommit `6c6b0c9d5d75c37ec28f6b72eecb5ae4f8b0c83d`.

Dit is de centrale plek om de gedeelde ontwerpafspraken bij te houden.

- [Codeontwerp](README-codeontwerp.md) behandelt onder meer applicatieprofielen, features en componenten, dependencies, procespaden, prestaties en releasecontrole.
- [Databaseontwerp](README-databaseontwerp.md) behandelt opslag, transacties, SQL-locks, queries, caching en migraties.
- [UI-ontwerp](README-ui-ontwerp.md) behandelt gebruikersroutes, componenten, iconen, toegankelijkheid, laadtijden, gegevensgebruik en geheimen.

- [Documenteren](README-documenteren.md) behandelt uitleg bij de code, lokale README’s, ontwerpbesluiten en actualiseren bij wijzigingen.

- [Beveiliging](README-beveiliging.md) behandelt beveiligingsprofielen, maatregelen bij ontwerp en code, verificatie en geheimen in Git.

- [Integratieontwerp](README-integratieontwerp.md) behandelt contracten, transportkeuze, toegangsgrenzen, herstel en verificatie van koppelingen.

- [Teststrategie](README-teststrategie.md) beschrijft welke automatische tests en welk bewijs bij een wijziging passen, inclusief de [grenzen voor hostinstellingen en testen in Parallels](README-teststrategie.md#windows-releasecontrole-in-parallels).

De [AI-werkinstructies](AI-werkinstructies.md) leggen vast hoe je het doel verduidelijkt, de wijziging begrenst en het resultaat controleert. Volg vóór verzending de [afspraak over heldere antwoorden](AI-werkinstructies.md#heldere-antwoorden).

Gebruik het [stappenplan voor diagnose en herstel](AI-werkinstructies.md#van-bugmelding-naar-oorzaak-en-herstel) bij een bugmelding of een vraag naar de oorzaak van onverwacht gedrag.

Bepaal vóór implementatie de reikwijdte en pas [één oplossing toe voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen).

Een [vervanging is pas klaar](AI-werkinstructies.md#vervang-een-functie-volledig) als alle afgesproken ingangen en herstelpaden zijn overgenomen en de oude route uitstaat.

## Gebruiken in een project

Plaats het overzicht, de AI-werkinstructies en de zeven onderwerp-README’s samen in `ontwerprichtlijnen/` direct onder de projectroot. Verwijs vanuit het lokale `AGENTS.md` naar `ontwerprichtlijnen/README.md` en leg in dat overzicht de herkomst en gebruikte bronversie vast. Leg projectspecifieke keuzes en applicatieprofielen vast in de lokale README van het betreffende onderdeel.

Gebruik [AGENTS.md](../AGENTS.md) als uitgangspunt voor AI-instructies. In deze repository verwijzen Claude Code, Gemini CLI en GitHub Copilot naar dezelfde centrale afspraken. Een project past dit toe vanuit zijn eigen repo-instructies, zodat lokale profielen, projectregels en de benodigde toegang tot de documenten beschikbaar zijn.

Stel je in een projectchat een vraag die buiten het project valt, dan vraagt de assistent eerst waar je die wilt oppakken. Zie de [afspraak over vragen buiten het project](AI-werkinstructies.md#vragen-buiten-het-project).

## Onderhouden

Neem [rechten en afhankelijkheden op in het installatie- of migratieplan](README-codeontwerp.md#rechten-en-afhankelijkheden-bij-installatie-en-migratie) en verifieer ze in de doelomgeving.

Werk gedeelde richtlijnen hier bij. Controleer bij een wijziging ook eventuele verwijzingen tussen de ontwerpdocumenten en werkinstructies en geef bij overname in een project aan welke versie is gebruikt.

Controleer per project [minstens één keer per week op updates van gebruikte libraries](README-codeontwerp.md#wekelijkse-librarycontrole). Houd per controle bij wat bijgewerkt is en welke updates nog openstaan.
