# Studio · uitvoeringsplan fase 1

Dit is een voorstel voor de uitvoering van de [afgesproken terminologie](Studio-terminologie.md). Het doel is dat een nieuwe gebruiker zelf een eerste pagina kan maken en terugvinden, terwijl een terugkerende gebruiker direct zijn paneel kan openen.

## 1. Eerst de volledige route beoordelen

Maak een klikbaar voorbeeld met fictieve gegevens. Begin bij **Panelen**. Bekijk de route voor Verlichting en de route voor een eigen pagina Thuis. Laat beide eindigen bij hetzelfde paneel. Beoordeel eerst of het verschil tussen een ontwerp in de bibliotheek en een pagina op een paneel vanzelf spreekt.

## 2. Bibliotheek en eerste gebruik

- Behoud drie lijsten. Zet **Pagina’s** vooraan en groepeer **Hoofdschermen** en **Knopschermen** onder **Losse onderdelen**. Toon bestaande ontwerpen direct. Houd bij terugkeer uit de editor het gekozen onderdeel en de positie vast.
- Onder **Pagina’s** staan de twee ingangen **Zelf samenstellen** en **Kant-en-klare modules**. De eerste opent de bestaande editor voor een eigen pagina. De tweede begint met de beschikbare functies, bijvoorbeeld Verlichting. Behoud alle ondersteunde varianten en toon alleen mogelijkheden van de betreffende editie.
- Verplaats de introductie van Panelen naar de Bibliotheek. Hergebruik de illustratie in de snelstartgids. Laat op een nieuw paneel **Hoe maak ik mijn eerste pagina?** diezelfde uitleg openen. Gebruik de bestaande voorkeur voor gesloten tips zodat gebruikers die de oude uitleg sloten geen nieuw verplicht scherm krijgen. **Hoe werkt het?** blijft beschikbaar.
- Geef het lege overzicht een bruikbare eerste actie. Toon bij een ontbrekend hoofdscherm of knopscherm waar het gemaakt kan worden. Voorkom verlies van invoer bij teruggaan.

**Controle** — Open de bibliotheek voor het eerst, sluit de introductie, open opnieuw en roep de uitleg zelf op. Doorloop beide routes met een lege en een gevulde bibliotheek. Controleer dat beide ontwerpen in dezelfde paginalijst staan.

## 3. Panelen en plaatsing

- Zet naam, verbinding, voorbeeld en **Paneel bewerken** voorop. Houd één zichtbare ingang voor **Paneel toevoegen**. Zet verwijderen en standaardconfiguratie herstellen in het menu **Meer** van het juiste paneel. Behoud de bevestigingen.
- Maak **Pagina toevoegen** zichtbaar bij de paginalijst. De kiezer toont opgeslagen pagina’s. Bied bij een lege bibliotheek een ingang naar de bibliotheek. Beheer paginakoppelingen via de geselecteerde knop onder Acties.
- Gebruik voor een lege plek in een passief voorbeeld een neutraal teken. Reserveer opdrachten als **Knopscherm kiezen** voor een bedienbare plek.
- Toon de status van opslaan in Studio apart van de status op het paneel. Bij **Op paneel plaatsen** blijven de bestaande opslagcontrole, paneelnaam en bevestiging behouden. Toon succes pas als de betreffende versie is bevestigd. Toon bij een fout of een offline paneel de feitelijke status en behoud het ontwerp.

**Controle** — Opslaan verandert de plaatsingsstatus niet in succes. Test ook annuleren, offline, mislukte opslag, mislukte plaatsing en een nieuwere wijziging tijdens plaatsing. Controleer bij een gedeeld ontwerp de afzonderlijke status van twee panelen.

## 4. Editors, iconen en kleine schermen

- Gebruik één woordenlijst voor schermen, keuzelijsten, dialoogvensters, fouten, toegankelijke namen en ingebouwde hulp. Laat door gebruikers gekozen namen en technische hardwaretermen intact.
- Zet in **Knopscherm ontwerpen** de gekozen linker- of rechterknop en de toegewezen acties direct in beeld. Groepeer **Acties**, **Weergave** en **Statuslampje**. Gebruik 1×, 2×, 3× indrukken en Lang indrukken. Behoud alle bestaande acties en platformspecifieke mogelijkheden.
- Onderscheid een volledig paneel, één hoofdscherm en twee kleine schermen met iconen uit de Studio-stijl. Gebruik herkenbare, verschillende symbolen voor MQTT en koppelingen. Behoud tekst bij belangrijke acties.
- Gebruik **Instellingen** voor de algemene configuratie. Laat de indeling op smalle schermen terugvallen naar twee kolommen of één lijst zodat woorden heel blijven. Laat de paneelkaart vóór aanvullende uitleg zien.

**Controle** — Test op 390 en 1280 pixels breed, bij grotere tekst, met toetsenbord en aanraking. Controleer de ondersteunde talen op afbrekingen, focus en bereikbaarheid van de knoppen.

## 5. Technische uitvoering en besluit over uitrol

Werk in samenhangende commits op de featurebranch. Begin bij de bestaande schermen in studio.js, de paginakeuze in panel-design-ui.js en device-pages-ui.js, de plaatsingsstatus in configuration.js en de bestaande knopeditor. Gebruik het bestaande vertaalmechanisme en de gedeelde introductie. Vergelijk de Homey-editor met de Desktop-kopie per wijziging. Controleer ook het native Home Assistant-pakket dat de Desktop-editor als bron gebruikt.

Voer vóór de eindtests de ontwerp-, optimalisatie- en beveiligingscontrole uit. Voeg regressietests toe voor beide routes, de introductie, de bediening en de statusovergangen. Werk de gedeelde handleidingen bij, synchroniseer ze en controleer de firmwaredocumentatie. Test daarna in de echte Homey-, Desktop- en Home Assistant-omgeving. Leg per editie dezelfde schermen vast voor vergelijking. Gebruik voor plaatsing op hardware alleen een afgesproken testpaneel en testontwerp.

Laat een nieuwe gebruiker zonder aanwijzingen een verlichtingspagina maken, die aan Woonkamer toevoegen en aanwijzen wanneer de wijziging op het paneel staat. Laat vervolgens een eigen pagina maken met een hoofdscherm en knopscherm. Noteer de eerste verkeerde klik en waar hulp nodig was. Beoordeel daarna de definitieve schermen vóór integratie of publicatie.

## Afbakening

Fase 1 verandert de presentatie en vindbaarheid binnen de bestaande routes. Rechtstreeks ontwerpen door op de paneelafbeelding te klikken, een aparte testmodus, een nieuwe navigatie-editor en wijzigingen aan opslag, protocollen of firmware vallen buiten dit plan. Als een publiek contract toch moet veranderen, leg dan eerst de concrete wijziging en de betrokken edities voor.
