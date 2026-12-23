# Studio · terminologie voor fase 1

Zie ook het [uitvoeringsplan voor fase 1](Studio-fase-1.md).

Dit ontwerpbesluit geldt voor de Nederlandstalige interface van Homey, Studio Desktop en Home Assistant. Het beschrijft de afgesproken namen voor fase 1. De huidige schermen kunnen nog afwijken.

## Bibliotheek

Begin bij **Panelen → Paneel bewerken**. Het bewerkbare hoofdscherm van de startpagina opent direct. Kies boven het ontwerp een andere pagina of klik op een knop om die te bewerken. De objectlijst en eigenschappen staan naast het paneel. De bibliotheek gebruikt dezelfde objectbediening in haar eigen editor. **Pagina-instellingen → Algemeen → Paginanaam** verandert de naam op dit paneel. **Naam in de bibliotheek** hoort bij het gedeelde ontwerp. Met **Knoptesten** test je één kliktype op de geselecteerde knop. **Terug** sluit een detail en laat de pagina bewerkbaar. Selecteer een knop en een kliktype om de bestemming en het PIN-scherm te bekijken.

Bij **Verlichting** en **Raambekleding** staan de paginanaam en **Pagina verwijderen** onder **Instellingen → Algemeen**. Open **Instellingen → Paginaknop** om het voorbeeld, de indeling en bij een vrije indeling de objectenlijst in dezelfde uitklapgroep te gebruiken. Het paneel blijft in beeld. Studio maakt de knopeditor pas bij het uitklappen aan en controleert de wijzigingen bij het inklappen. **Terugkeerpagina** blijft een eigen groep. Bij beide modules ontbreekt het tandwiel naast de paginakeuze.

Bij **Verlichting** kies en orden je de lampen onder **Lampen**. Onder **Instellingen → Knopacties** kies je per pagina één actie voor elk van de vier bedieningen. De keuzes gelden ook voor groepen. Elke lamp voert alleen ondersteunde acties uit. Onder **Instellingen → Verlichtingswaarde op de tegel** kies je welke waarde de tegel toont. Onder **Weergave** bewerk je de tegels, kleuren en iconen.

Bij **Raambekleding** is **Instellingen → Knopacties** altijd zichtbaar. De keuze geldt voor alle huidige en toekomstige apparaatknoppen en groepen op deze pagina. Alleen acties die alle apparaten ondersteunen zijn beschikbaar. Onder **Weergave** staan **Weergave op tegels** en **Kleuren** direct tegen elkaar. Bij **Weergave op tegels** kies je Percentage of Stand. De overige kant-en-klare modules hebben ook **Pagina-instellingen → Sjablooninstellingen**. Een nieuwe module begint met de standaardwaarden. Bij kopiëren krijgt de nieuwe pagina een onafhankelijke kopie van de instellingen en de paginaknop. Alleen de gekozen paletverwijzingen blijven gedeeld.

Studio gebruikt het bestaande ontwerpformaat. Elke modulepagina verwijst naar een eigen configuratie in `pageTemplates`. Nieuwe module-ID’s beginnen met `page-module-`. Bij de eerste wijziging splitst Studio een oudere gedeelde configuratie af. Een werkruimte die één paneel inleest, splitst oudere modules uit voorzorg ook af. De bestaande validatie, het concept en plaatsing blijven leidend.

**Pagina toevoegen** biedt **Lege pagina**, **Bestaande pagina kopiëren** en de keuzelijst **Kant-en-klare module toevoegen**. De keuzelijst toont alleen standaardmodules. De bronkeuze opent naast het paneel. Studio valideert de nieuwe pagina en het bijbehorende ontwerp samen voordat ze aan het paneelconcept worden toegevoegd. **Bestaande pagina kopiëren** toont de pagina’s per paneel, op Desktop met een voorbeeld en op Homey en Home Assistant alleen met hun naam. Zoek op paneel of pagina, kies de bronpagina, controleer de naam en kies **Pagina toevoegen**. Dit wijzigt alleen het open concept. Van een ander paneel krijgen schermen, knoppenbalken en sjablonen een eigen kopie. Paginakoppelingen gaan mee bij één actieve bestemming met dezelfde naam en hetzelfde type. De kiezer meldt ontbrekende bestemmingen vóór het toevoegen. Binnen hetzelfde paneel blijven de koppelingen behouden. Bij een vaste indeling kun je de onderdelen van de kopie daarna vervangen. Gedeelde schermen blijven gekoppeld. Een apparaatpagina behoudt haar modulesjabloon.

**Paneelinstellingen** toont de gedetecteerde opbouw van het paneel. Een ander aantal knoppenbalken wijzigt alleen het voorbeeld. Bij een demopaneel wijzigt de keuze de indeling en bewaart Studio de tijdelijk verborgen knopschermen.

De **Bibliotheek** opent bij de sjablonen. Via **Onderdelen beheren** kun je ook ongebruikte onderdelen terugvinden, groeperen en opruimen.

| Groep | Ingang | Betekenis |
| --- | --- | --- |
| Sjablonen | Zelf samenstellen | Combineer een hoofdscherm met knopschermen en bewaar de combinatie als zelf samengestelde pagina. |
| Pagina toevoegen | Kant-en-klare module toevoegen | Kies een module en stel de apparaten en voorkeuren in. |
| Losse onderdelen | Hoofdschermen | Ontwerpen voor het grote scherm van het paneel. |
| Losse onderdelen | Knopschermen | Ontwerpen voor de twee kleine schermen en hun knoppen samen. |

De drie soorten ontwerpen zijn pagina’s, hoofdschermen en knopschermen. **Zelf samenstellen** en **PIN-scherm** blijven in de bibliotheek. Een kant-en-klare module stel je in op de pagina zelf.

## Woorden en acties

| Context | Gebruik |
| --- | --- |
| Ontwerp voor het grote scherm | Hoofdscherm toevoegen · Hoofdscherm ontwerpen · Hoofdscherm vervangen |
| Ontwerp voor één paar knoppen | Knopscherm toevoegen · Knopscherm ontwerpen · Knopscherm vervangen |
| Binnen dat knopscherm | Linkerknop · Rechterknop |
| Eigen ontwerp | Zelf samenstellen · Pagina samenstellen · Zelf samengestelde pagina |
| Vooraf ontwikkelde functionaliteit | Kant-en-klare module toevoegen |
| Modulenamen | Verlichting · Media · Verwarming · Energie · Raambekleding · Weer · Storingsmeldingen |
| Ontwerp bewaren in Studio | Opslaan |
| Een opgeslagen pagina aan een paneel toewijzen | Pagina toevoegen |
| De indeling naar het fysieke paneel sturen | Op paneel plaatsen |

Gebruik **knopmodule** voor de fysieke hardware, bijvoorbeeld bij detectie, aansluitingen en firmwarediagnostiek. Een paneel met twee fysieke knopmodules heeft per pagina ruimte voor twee knopschermen. Elk ontwerp bevat een linkerknop en een rechterknop.

## Eerste kennismaking

Houd het panelenoverzicht rustig. Toon bij de eerste kennismaking in de bibliotheek dezelfde korte illustratie als in de snelstartgids. Maak die na **Begrepen** opnieuw bereikbaar via **Hoe werkt het?**. Bij een nieuw paneel kan **Hoe maak ik mijn eerste pagina?** naar deze uitleg verwijzen.

- **Zelf samenstellen** → hoofdscherm en knopschermen combineren → pagina opslaan.
- **Pagina toevoegen → Kant-en-klare module toevoegen** → bijvoorbeeld Verlichting kiezen → lampen kiezen → pagina opslaan.
- Beide routes eindigen bij **Panelen** → **Pagina toevoegen** → **Op paneel plaatsen**.

## Controle bij doorvoering

Volg beide routes in alle drie de edities. Controleer ook venstertitels, lege toestanden, vervang- en verwijderacties, bevestigingen, foutmeldingen, toegankelijke namen, de snelstartgids en de ingebouwde handleiding. Controleer enkelvoud, meervoud en lidwoorden, zoals *dit knopscherm* en *deze knopmodule*.

Behoud door gebruikers gekozen namen, opgeslagen ontwerpen, technische identifiers en publieke contracten. Beoordeel elk gebruik van *module* in zijn context. Houd in andere talen hetzelfde onderscheid aan tussen ontwerp, functionaliteit en hardware.

### Paneel ontwerpen

- **Panelen** boven het ontwerp gaat terug naar het overzicht. Kies binnen het ontwerp alleen de pagina.
- **Paneel ontwerpen** houdt bewerkingen aan pagina’s, sjablonen en knoppen bij tot je **Opslaan** kiest. De teller telt verwerkte wijzigingen en het open bewerkingsformulier, geen afzonderlijke toetsaanslagen. Met **Opslaan + plaatsen op [paneelnaam]** bewaar je eerst het ontwerp en bevestig je daarna de plaatsing. Alleen bij het verlaten van het paneel vraagt Studio of je wilt opslaan, verwerpen of verder bewerken.
- **Bewerken** toont na een klik op een knop de bijbehorende instellingen per kliktype. Bij een vaste module staat **Sjabloon** boven de tabbladen. Het actieve tabblad heeft in alle detailpanelen een groene achtergrond met witte tekst. Bij een kant-en-klare module opent elke klik op een moduleknop het middelste tabblad. De vaste terugknop gaat terug. Het eerste tabblad heet **Instellingen** en groepeert de opties voor de hele pagina in groene uitklapbalken. Media toont de standaardvolumestap onder **Volume** en Storingsmeldingen de termijn onder **Afmelden**. Zonder aparte bedieningsopties kun je de paginanaam wijzigen onder **Algemeen**. Het middelste tabblad bevat de keuzes voor die module, zoals **Lampen**, **Spelers** of **Afvalapp**. **Weergave** bevat de vormgeving. Bij modules behalve Raambekleding groepeert **Sjablooninstellingen** de opties voor deze pagina in groene uitklapblokken. Het eerste blok bevat de bronkeuze van de module. Onder **Weerbron** kies je de indeling voor vandaag, een weerapp of weerstation en eventueel een radarbron. De bronkeuze en het middelste tabblad gebruiken hetzelfde formulier.
- **Achtergrond** is een eigen regel in **Objecten op dit scherm**. Alleen die selectie toont de achtergrondinstellingen. De vaste achtergrond kan niet samen met losse objecten worden uitgelijnd of verplaatst. De prullenbak verwijdert alleen de verwijzing op het gekozen scherm.
- **Ongedaan maken** staat als gebogen pijl naast de objectenlijst van het hoofdscherm en de vrije knopschermen. Eén sleepbeweging telt als één stap. De laatste 100 objectwijzigingen blijven alleen in het geheugen totdat je het scherm of de pagina verlaat of het venster de focus verliest.
- Op het hoofdscherm begint **Toevoegen** met **Datum- en tijdsjablonen** en **Weersjablonen**. Daarna volgen de losse objecten. In het paneelontwerp opent de plus naast de prullenbak het objectmenu. Dit werkt op het hoofdscherm en bij **Weergave → Vrije indeling** op een knopscherm, ook zonder selectie. In de bibliotheek staat **Toevoegen** boven het voorbeeld.
- Het pagina-icoon met een plus naast de paginakeuze opent **Pagina toevoegen**. Klik op het paneelvoorbeeld om verder te bewerken zonder een pagina toe te voegen. Behalve bij Raambekleding opent het tandwiel ernaast **Pagina-instellingen** met **Algemeen** voor de paginanaam. Onder **Paginaknop** kies je eerst **Indeling paginaknop** en bewerk je de bijbehorende onderdelen. Nieuwe koppelingen naar deze pagina krijgen een eigen kopie van de paginaknop. Bij een vrije indeling gebruikt het geselecteerde object dezelfde eigenschappen als op het hoofdscherm, met de beschikbare tabbladen **Eigenschappen**, **Opmaak** en **Positie**. Bij een vrije indeling toont **Objectenlijst** uitsluitend de onderdelen van die knop. De lichtgroene kop toont de paginanaam boven **Pagina-instellingen**. Met **← Terug** in die kop of een tweede klik op hetzelfde tandwiel keer je terug naar de pagina. Wijzigingen blijven in het ontwerp staan. Het tandwiel naast **Paneel ontwerpen** opent **Paneelinstellingen**. Onder **Startpagina** kies je de startpagina uit een lijst. Standaard is dit de eerste actieve pagina die zelfstandig kan worden geopend. De pagina in de editor blijft geselecteerd. De groene groepen zijn bij het openen ingeklapt. **Pagina verwijderen** staat onderaan bij **Pagina-instellingen → Algemeen** en vraagt om bevestiging. Bij een gedeeld paneel beheert de eigenaar de hardware.
- **Uit bibliotheek** toont eerst een voorbeeld. **Toepassen** koppelt het bestaande onderdeel. Bij een gedeeld sjabloon blijven gedeelde onderdelen gedeeld.
- **Ander hoofdscherm tonen** wisselt de weergave binnen de pagina. De knoppenbalken blijven staan. De zijknoppen kunnen de acties van het gekozen hoofdscherm overnemen. De actie heeft geen eigen terugkeertimer.
- Bij apparaatpagina’s staat **Terugkeerpagina zonder herkomst** bij kant-en-klare modules onder **Instellingen → Terugkeerpagina** en anders onder **Acties**. Die keuze geldt alleen voor deze pagina. Onder **Weergave** toont het paneelvoorbeeld de gekozen verlichtingswaarde al vóór het opslaan van het sjabloon.
- Bij een bestaande apparaatlijst toont Studio de opgeslagen apparaten en groepen direct. Het kleine laadteken geeft aan dat Studio de beschikbare keuzes bij de controller ophaalt. De keuzelijsten worden in het bestaande formulier aangevuld zodat namen, volgorde en focus behouden blijven. De editor deelt een lopende aanvraag binnen dezelfde werkruimte en gebruikt de al geladen catalogus zolang die beschikbaar is. Bij een verbindingsfout blijft het overzicht staan. Open het tabblad opnieuw om de lijst nogmaals op te halen.
- **Lampen** opent de bestaande apparaatkeuze naast het paneel. De lampnamen en tegels zijn in Bewerken alleen een voorbeeld. Lokale keuzes zoals een LED-kleur gebruiken het ontwerp en palet zonder een nieuwe apparatenlijst op te vragen.
- Klik op het overlappende deel van objecten om ze op volgorde te selecteren. Na het onderste object volgt de vaste achtergrond als die aanwezig is. De volgende klik selecteert weer het bovenste object. Geen enkel object kan achter de achtergrond worden geplaatst. Dit geldt ook op vrije knopschermen. Slepen, de hoekgrepen en meervoudige selectie behouden hun eigen bediening.
- **Horizontaal verdelen** en **Verticaal verdelen** gebruiken vanaf drie geselecteerde objecten het hele hoofdscherm of knopscherm. Bij ruimtegebrek blijft de grootte behouden en kunnen de objecten overlappen.
- Op het hoofdscherm en bij vrije knopindelingen staan bron en eenheid onder **Eigenschappen → Waarde-instellingen**. **Opmaak → Waardeopmaak** bevat de beschikbare opties voor **Afronding** en **Waardeweergave**.
- In de waardekiezer blijft de naam van elke gegevensbron volledig leesbaar. De knoppen volgen de breedte van hun tekst en mogen over meerdere rijen lopen.
- De groene rand in het paneelvoorbeeld geeft aan welk scherm of welke knop je bewerkt. Bij het openen van een vrij in te delen pagina staat de rand meteen rond het hoofdscherm.
- Na selectie van een object staan **Eigenschappen**, **Opmaak** en **Positie** direct onder de kop. Alleen beschikbare tabbladen verschijnen. De objectbalk begint links met de prullenbak en de plus. Het lijsticoon daarnaast opent **Alle objecten** voor het actieve hoofdscherm of de vrije knop. De drie overlappende vierkanten schakelen **Meerdere selecteren** in en uit. Grijs staat voor enkel selecteren, groen met een vinkje voor meervoudig selecteren. Bij uitschakelen blijft het laatst gekozen object geselecteerd. De twee documenten met een pijl dupliceren één of meer geselecteerde objecten. Zonder selectie is dit pictogram grijs en uitgeschakeld. Op een hoofdscherm kies je het doelscherm, op een vrije knop blijft de kopie op dezelfde knop. De groene selectierand en sleephoeken blijven boven de inhoud zichtbaar. De selectie zelf verandert de tekenvolgorde niet. Het lagenicoon met de pijl omlaag (**Object naar achteren**) verplaatst één of meer objecten één stap naar achteren binnen hun laag. Het is uitgeschakeld zonder selectie of als geen enkel geselecteerd object verder naar achteren kan. De prullenbak onder het paneel verwijdert alleen de geselecteerde objecten.
- De balk onder het paneel voert het gekozen kliktype direct uit op de geselecteerde knop. De pagina-instellingen blijven beschikbaar tijdens de test. Alleen beschikbare acties lichten op. Beweeg de aanwijzer over een kliktype of ga er met Tab naartoe om direct de actie te zien. Escape sluit de uitleg. De kliktypen onder **Acties** rechts bepalen welke actie je bewerkt.
- **Actie kiezen** toont de beschikbare acties per kliktype naast het paneel. **Weergave** en **Statuslampje** gebruiken hetzelfde kader. Maak en bewerk losse sjablonen in de bibliotheek.
- **Open pagina** toont bij een gekoppeld paginasjabloon het label **Sjabloon**. Een vaste terugpijl in het voorbeeld volgt de herkomst, vervolgens de ingestelde terugkeerpagina en ten slotte de startpagina.
- Op een lege knop opent **Naar pagina** de paginakeuze. Via **Acties** keer je zonder wijziging terug naar de actielijst.
- Selecteer een bewerkbare knop op een eigen pagina. De prullenbak **Knop leegmaken** verwijdert de opmaak, acties en eventuele paginakoppeling van die knop. De buurknop blijft staan. Onder **Weergave** werkt de prullenbak op het geselecteerde object of de achtergrond.
- **Terug naar herkomstpagina** geeft de gekozen knop bij eenmaal indrukken het terugpictogram. Bij een extra drukgebaar blijft de bestaande weergave behouden. Bij teruggaan toont het voorbeeld weer de eigen knoppen van de herkomstpagina.
- **Bestemming wijzigen** wijzigt de paginakoppeling. **Pincode vragen** gebruikt een PIN-scherm uit de bibliotheek en de pincodes van het paneel. **Koppeling verwijderen** wist de lokale paginaknop inclusief opmaak en acties. De buurknop en de bestemmingspagina blijven behouden. Een vaste sjabloonbalk komt terug zodra de laatste lokale paginaknop verdwijnt. Een paginakoppeling blijft op de pagina bij het kopiëren van een knop.
- Selecteer de bladerknop van een apparaatoverzicht en klik onder **Knoptesten** op **1×**. Het volgende blad blijft zichtbaar terwijl je een knop selecteert. Na het laatste blad verschijnt het eerste weer.
- Met **Knoptesten** kun je echte acties uitvoeren. De PIN-tussenstap gebruikt een zichtbare testcode.
