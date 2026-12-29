# Documentatie onderhouden

Bij **iedere softwarewijziging** moet worden gecontroleerd of de documentatie over firmwarefuncties nog overeenkomt met de implementatie. Dit geldt ook wanneer de wijziging alleen in Button+ Studio Desktop of de Homey-app plaatsvindt en de firmware anders wordt aangesproken of uitgelegd. Werk noodzakelijke documentatiewijzigingen tegelijk met de software bij, voordat het werk als afgerond wordt gemeld.

Controleer in het bijzonder bediening en schermteksten, installatie, wifi, koppelen, beschikbare functies, MQTT- en HTTP-interfaces, binaire formaten, foutcodes, limieten, voorbeelden en minimale firmwareversies. Beschrijf fysiek geteste werking en nog onbeproefde functies naar hun werkelijke status.

## Desktop bouwen en ondertekenen

Gebruik voor [lokale testbuilds](../standalone-studio/README.md#local-desktop-test-builds) op de Mac alleen een ad-hochandtekening. Laat de Windows-app, de Setup-EXE en de portable EXE ongetekend. Gebruik Developer ID, Apple-notarisatie en Authenticode uitsluitend bij [releases, inclusief gepubliceerde bèta’s](git-workflow.md#desktop-ondertekenen-voor-publicatie).

## Ontwerpdocumenten en applicatieprofielen

Zie [Studio-terminologie voor fase 1](Studio-terminologie.md) voor de afgesproken namen in de editors en de paneelbediening.

- [Codeontwerp](../ontwerprichtlijnen/README-codeontwerp.md) voor architectuur, wijzigingspaden, libraries, prestaties en releasecontrole.
- [Databaseontwerp](../ontwerprichtlijnen/README-databaseontwerp.md) voor opslag, transacties, query’s en migraties.
- [UI-ontwerp](../ontwerprichtlijnen/README-ui-ontwerp.md) voor gebruikersroutes, componenten, toegankelijkheid, laadtijden en veilige gegevensweergave.

- [Documenteren](../ontwerprichtlijnen/README-documenteren.md) voor toelichting bij code, README’s, ontwerpbesluiten en onderhoud bij wijzigingen.

- [Beveiliging](../ontwerprichtlijnen/README-beveiliging.md) voor toepassingsspecifieke beveiligingsprofielen, ontwerp- en codecontroles en geheimen in Git.

- [Integratieontwerp](../ontwerprichtlijnen/README-integratieontwerp.md) voor de ontwerpcheck bij API’s, berichten en apparaatprotocollen. Gebruik aanvullend de [compatibiliteitsafspraken](MAINTAINING.md#studio-and-panel-firmware-compatibility), [gegevensuitwisseling met Homey](../homey-app/README.md#gegevensuitwisseling-tussen-homey-en-het-paneel) en [componentverantwoordelijkheden](Homey-Componentarchitectuur.md).

Lees voor een wijziging ook het lokale applicatieprofiel: [Homey](../homey-app/README.md#applicatieprofiel), [Desktop](../standalone-studio/README.md#application-profile), [Home Assistant](../home-assistant-studio/native/README.md#applicatieprofiel) of [paneelfirmware](../native-v2/README.md#application-profile). Ga voor de verplichtingen rond gedeelde functies naar [AGENTS.md](../AGENTS.md#gedeelde-functionaliteit-in-homey-en-studio-desktop). De [afhankelijkhedencontrole](MAINTAINING.md#check-dependencies-before-publication-or-a-full-build) en [licentie-inventaris](third-party-licenses/README.md) staan bij de releaseafspraken.

De [Git-werkwijze](git-workflow.md#commits) bevat het Button+-format voor commitberichten en de procesafspraken voor branches en releases. Zie ook de [GitHub-publicatiehandleiding](GITHUB-PUBLICATION.md) voor de publicatiestappen. De [documentatierichtlijn](../ontwerprichtlijnen/README-documenteren.md#commitberichten-pull-requests-en-release-notes) beschrijft welke informatie in elk type tekst thuishoort.

## Bronnen

Open **Info → Snelstartgids** in Button+ Studio voor Homey, Button+ Studio Desktop of de Home Assistant-zijbalk voor de eerste USB-installatie en koppeling. Button+ Studio opent bij het starten meteen de **Snelstartgids** als er geen rechtstreeks gekoppeld of gedeeld paneel bekend is. Zodra er een paneel bekend is, opent Studio bij **Panelen** en blijft de gids beschikbaar onder **Info**. In Button+ Studio Desktop kies je bij **Gids voor** tussen Button+ Studio Desktop, Homey, Home Assistant en Philips Hue. Onder **Info** staan ook de gebruikershandleiding en de Engelstalige ontwikkelaarsreferentie.

- `../homey-app/settings/quick-start.js`: korte installatiegids in Nederlands, Engels, Duits en Spaans. Desktop heeft ook een Philips Hue-route. Op [Installatie](INSTALLATIE.md) staan de volledige installatie-, update- en herstelprocedures.
- `../homey-app/settings/documentation.js`: gebruikershandleiding in Nederlands, Engels, Duits, Spaans en Frans.
- `../homey-app/settings/documentation.css`: gedeelde vormgeving van de ingebouwde handleidingen en visuele voorbeelden.
- `../homey-app/settings/visual-examples.js`: interactieve voorbeeldschermen onder Info.
- [Firmware-Developer-Reference.html](Firmware-Developer-Reference.html): zelfstandige Engelstalige ontwikkelaarsreferentie en bron voor de ingebouwde ontwikkelaarsdocumentatie. Deze HTML bevat ook eigen stijlen voor zelfstandig gebruik.
- [examples/firmware-client.cjs](examples/firmware-client.cjs): uitvoerbaar integratievoorbeeld. Houd ook de opgenomen voorbeeldcode in de ontwikkelaarsreferentie actueel als dit bestand verandert.
- [firmware-api-topics.json](firmware-api-topics.json): overzicht van gedocumenteerde MQTT-commando's, gecontroleerd tegen de firmwarebroncode.

## Vertalingen controleren

Gebruik `studioT` voor vaste schermteksten en `studioError` voor bekende foutmeldingen. Geef namen, meetwaarden en andere gebruikersgegevens door als parameters zoals `⟦0⟧`. Houd de HTML-escaping op de plek waar de tekst wordt weergegeven.

Werk voor gedeelde teksten beide bestanden `settings/studio-locales.js` bij in Homey en Desktop. Elke Nederlandse sleutel heeft achtereenvolgens een Engelse, Franse, Duitse en Spaanse tekst. Voer daarna `node scripts/sync-studio-server-locales.cjs` uit. Desktop gebruikt daarnaast `desktop-locales.js` voor eigen teksten. De Home Assistant-zijbalk gebruikt de Desktop-editor en eigen uitbreidingen. Houd voor de native installatie, sensoren en acties ook de vijf JSON-bestanden in `home-assistant-studio/native/custom_components/buttonplus_studio/translations` gelijk van structuur.

Voer vanuit de projecthoofdmap na installatie van de Homey-ontwikkelafhankelijkheden de taaltest uit.

```sh
node --test homey-app/tests/studio-translations.test.js
```

Deze test draait ook met `npm test` in Homey. De [lokale commitcontrole](../.githooks/pre-commit) voert hem bij wijzigingen aan editorbronnen en taalbestanden uit op de geselecteerde Git-versies. Activeer in nieuwe checkouts de [projecthooks](../ontwerprichtlijnen/README-beveiliging.md#lokale-commitcontrole) en installeer de ontwikkelafhankelijkheden van Homey. Hij controleert vaste vertaaloproepen, keuzevarianten, herkenbare tekst in HTML, parameters, serverbestanden, koppelteksten en native Home Assistant-velden. Voor dynamische labels zijn er gerichte weergavetests. Controleer nieuwe dynamische schermen ook visueel per ondersteunde taal. De test kan de betekenis van vertalingen niet beoordelen.

## Synchronisatie en controle

Voer vanuit de projecthoofdmap na wijzigingen aan de ingebouwde handleidingen uit:

```sh
node scripts/sync-documentation.cjs
```

Dit bouwt `homey-app/settings/developer-documentation.js` vanuit de HTML-bron en synchroniseert de handleidingen naar `standalone-studio/vendor/studio/settings/`. Bewerk gegenereerde bestanden en Desktop-kopieën niet afzonderlijk. Controleer bij wijzigingen aan de gedeelde vormgeving ook de zelfstandige HTML-versie.

Bij wijzigingen aan protocollen of voorbeelden zijn de gerichte controles beschikbaar via:

```sh
node --test Docs/examples/firmware-client.test.cjs
node Docs/examples/firmware-client.cjs --self-test
```

Controleer de gewijzigde inhoud en eventuele schermvoorbeelden in de relevante omgeving. Als een app-pakket wordt geleverd, moet dat pakket de bijgewerkte documentatie bevatten.

Vermeld bij afronding kort welke documentatie is bijgewerkt. Als er geen documentatiewijziging nodig is, vermeld dan dat de controle is uitgevoerd en geen aanpassingen vereiste. De projectbrede verplichting staat in [AGENTS.md](../AGENTS.md).

### Actuele bronnen kiezen

Bij het openen van de bronkiezer voor waarden of een apparaatsjabloon vraagt Studio de actuele keuzelijst op bij de controller van het ontwerp. Het zoekveld filtert de opgehaalde lijst lokaal.

Bij apparaatknoppen begint Studio de lijst op te halen zodra je de actie kiest. Je kunt tijdens het laden al typen. Kies **Vernieuwen** voor pas toegevoegde apparaten of **Opnieuw proberen** bij een fout. Studio deelt gelijktijdige aanvragen en hergebruikt de volledige lijst maximaal één minuut binnen hetzelfde ontwerp. Na vrijgave van de lijst of een wisseling van ontwerp is een nieuwe aanvraag nodig. Studio bewaart hiervoor alleen een tijdstip en zwakke verwijzingen in het werkgeheugen. Het bijwerken van actuele waarden blijft onafhankelijk van de keuzelijst.

Desktop met directe Hue-koppeling leest hiervoor de gekoppelde Hue Bridge. Voeg een nieuwe lamp eerst toe in Philips Hue, kies haar daarna in Studio en plaats het bijgewerkte ontwerp op het paneel.

### Open en Dicht omwisselen

De apparatenlijst van een pagina voor raambekleding bewaart de volgorde van de bestaande Open- en Dicht-opdrachten per apparaat. De editor houdt die volgorde bij het opnieuw openen en in de voorvertoning aan zolang het apparaat beide opdrachten nog aanbiedt. De tooltip bij het omwisselicoon verschijnt bij aanwijzen of toetsenbordfocus. De knop gebruikt de bestaande ontwerpvalidatie en plaatsing. Er zijn geen extra apparaatopvragingen of wijzigingen aan firmware of controllerrechten nodig.

### Apparaatgroepen op sjabloonpagina’s

Sleep een apparaat aan de stippen of de vrije ruimte in het blok. Sleep een hele groep aan de stippen naast de groepsnaam. In de zijbalk verschijnen de verplaatsknoppen bij toetsenbordfocus. Een lijn toont de invoegplek. Een kader met een plusteken toont dat Studio het apparaat in een groep opneemt. De editor wijzigt de volgorde of groep pas bij loslaten en bewaart de indeling via **Opslaan**. Bij een leeg naamveld krijgt de paneeltegel de standaardnaam **Groep**.

Een paginagroep bewaart een eigen ID en naam en verwijst naar twee tot dertig bestaande apparaten van dezelfde pagina. Een apparaat kan in één groep staan. De editor, compiler en het bevestigde ontwerp gebruiken dezelfde tegelvolgorde. Bestaande apparaatkoppelingen naar een gegroepeerd lid openen de groep, en verwijzen na ontbinden weer naar het losse apparaat. De eerste lamp, speler, raambekleding of thermostaat levert de waarden en bediening die het paneel toont.

De actie wordt uitgevoerd via de beheercontroller van elk geschikt lid. Bij verlichting krijgen alle geschikte lampen dezelfde Aan- of Uit-opdracht. Een groepsschakelactie vraagt de actuele stand op en zet alle lampen uit als minstens één lamp aanstaat. Studio toont een mislukte deelactie in de voorvertoning of het controllerlogboek. Multimedia ondersteunt de gewone spelerknoppen zoals afspelen, volgende en volume. Synchronisatie en de menu’s Favorieten en Kamers koppelen horen bij individuele spelers. Bij verwarming gebruikt ieder lid zijn eigen temperatuurstap en een beschikbare gelijkwaardige stand. Voor raambekleding volgt elk lid zijn ingestelde Open- en Dicht-richting.

Het ontwerp bewaart alleen de groepsmetadata en bestaande bronverwijzingen. Er komen geen nieuwe permanente abonnementen bij voor lokale groepsleden. Op Homey beheerde panelen krijgen buitenlandse leden zo nodig een bestaande rechtstreekse statusbinding om elke actie aan het actieve ontwerp te toetsen. Een klik gebruikt de bestaande plaatsingsbevestiging, apparaatmachtigingen en beveiligde controllerkoppeling. Een nieuwe plaatsing of gewijzigde koppeling maakt een oude groepsopdracht ongeldig. Groepsacties worden na een deelstoring niet automatisch herhaald.

## Studio-verificatie over drie edities

Het [gedeelde proefontwerp](examples/studio-verification/placement.json) beschrijft
een hoofdscherm met Roboto en één paneelconfiguratie. Iedere editie gebruikt
hetzelfde ontwerp voor validatie, compilatie, voorvertoning en bevestiging
van een plaatsing. De tests controleren dat het ontwerp vanaf firmware
0.3.123 compileert, op 0.3.122 wordt geweigerd en bij dezelfde ondersteunde
paneelinventaris dezelfde binaire uitvoer geeft. De plaatsingstests
controleren dat een tijdens de overdracht gewijzigd ontwerp concept blijft.

Voer vanuit de projecthoofdmap de volgende opdrachten uit met de Node-
afhankelijkheden van Desktop geïnstalleerd en een Python-omgeving met
Home Assistant en de compiler-runtime uit het native manifest.

```sh
node home-assistant-studio/native/stage.cjs
node --test Docs/examples/studio-verification/studio-verification.test.cjs
node --test --test-name-pattern='an edit saved during deployment|saving before and during placement' \
  standalone-studio/tests/panels.test.cjs homey-app/tests/studio.test.js
(cd home-assistant-studio/native && python -m unittest discover -s tests -p test_design_compiler.py -v)
```

De voorvertoningstest gebruikt per editie het eigen editorbestand en een
gesimuleerde pagina. Desktop en Homey compileren via hun Node-worker.
Home Assistant compileert via de verpakte worker en start de plaatsing via
de eigen editorroute. De vergelijking van de compiler stopt vóór het
controllergebonden configuratiearchief. De panelen en bevestigingen in
deze tests zijn gesimuleerd. Appbediening op Windows en fysieke
plaatsing en weergave blijven afzonderlijke praktijkcontroles.

## Notificatiebalk

Vanaf paneelfirmware 0.3.328 deelt de hoofdschermbalk de meldingen uit
automatiseringen en de geselecteerde storingen. De firmware toont elke zichtbare
melding drie seconden in toevoegvolgorde. Storingen komen uit de bestaande
storingsselectie en hebben een vaste rode kleur. Automatiseringen werken ook
op een paneel zonder storingspagina. Vanaf paneelfirmware 0.3.339 staat de balk
alleen op de ingestelde startpagina, in de basisweergave. Bij terugkeer naar
het startscherm worden de actieve meldingen weer getoond.

| Homey Flow-kaart | Home Assistant-actie | Invoer naast het paneel |
| --- | --- | --- |
| Notificatie toevoegen of bijwerken | `buttonplus_studio.upsert_notification` | `notification_id`, `text`, `color`, optioneel `display_mode` en `duration_seconds` |
| Notificatie verwijderen | `buttonplus_studio.remove_notification` | `notification_id` |
| Notificatiekleur blokkeren | `buttonplus_studio.block_notification_color` | `color`, `duration_minutes` (0 voor permanent) |
| Notificatiekleur vrijgeven | `buttonplus_studio.unblock_notification_color` | `color` |

Kies **Balk** (`banner`, standaard) of **Schermvullende pop-up** (`popup`, firmware 0.3.388).
Bij **Duur in seconden** betekent 0 of een leeg veld dat de melding blijft staan.
Kies voor een tijdelijke melding 1 tot 172800 seconden. Een tijdelijke balk vereist
firmware 0.3.329 of hoger. De tijd gaat in bij verzending en loopt door als een
andere melding voorrang heeft of de balk op de huidige pagina verborgen is.
De klok op het paneel moet voor tijdelijke meldingen gelijklopen.

Een pop-up wekt het paneel en bedekt het hoofdscherm. Druk op een van beide
knoppen onder dat scherm om de melding te verwijderen. De nieuwste pop-up
heeft voorrang, gevolgd door eerdere nog actieve pop-ups en daarna de gewone
pagina. PIN-invoer en systeemschermen houden voorrang.

Voorbeeld van een Home Assistant-actie voor een deurbelmelding van 15 seconden.
Vervang `jouw_apparaat_id` door de apparaat-ID van het paneel.

```yaml
action: buttonplus_studio.upsert_notification
data:
  device_id: jouw_apparaat_id
  notification_id: deurbel
  text: Er staat iemand voor de deur
  color: blue
  display_mode: popup
  duration_seconds: 15
```

Kleur-ID’s zijn op beide platforms gelijk. Gebruik bijvoorbeeld `green` en ID
`afval-gft`. Update of verwijder die melding met hetzelfde ID. Per paneel en
controller zijn er twaalf plaatsen. Het paneel bewaart actieve meldingen en
kleurblokkades over herstarts heen. Rood blijft zichtbaar bij een blokkade van
een andere kleur. De
[ontwikkelaarsreferentie](Firmware-Developer-Reference.html#notification-bar)
beschrijft het beveiligde paneelprotocol.

## Storingsmeldingen in de ontwikkelbranch

Vanaf paneelfirmware 0.3.299 kies je in het storingsdetail **Permanent afmelden**
met het dempicoon. Vanaf firmware 0.3.302 kies je **Nooit meer** bij het belletje.
Vanaf firmware 0.3.364 kun je **Nooit meer** ook in het Studio-voorbeeld kiezen.
Bij **Recent** en **Alles** geldt de keuze voor de open bronnen op alle bladen
van die lijst. Controleer het aantal en kies **Bevestigen**. In Studio zie je
ook de namen die het gekoppelde paneel teruggeeft. Passen ze niet binnen de
32 permanente afmeldingen per paneel, dan wordt de hele selectie geweigerd.
Na bevestiging blijft de bron op dit paneel verborgen in het
overzicht, onder Recent en op de rode balk. Open in de Studio-editie die het
paneel beheert **Panelen → [jouw paneel]**. Kies boven het paneel de pagina
**Storingen → Instellingen → Permanente afmeldingen**. Studio haalt de lijst op zodra je deze sectie opent en
werkt de lijst bij zodra je een afmelding opheft.
Elke regel toont de kamer, het apparaat en de categorie. **Opheffen**
laat een eventueel nog actieve melding meteen weer zien. Een verversing van de
storingslijst tijdens het bevestigen laat de gekozen storingsbron staan.

Het sjabloon Storingsmeldingen kan in de editor worden geconfigureerd en bekeken.
De vormgeving en de optionele automatische afmeldtermijn staan in het sjabloon.
De termijn is standaard 28 dagen. De selectie van categorieën staat op de paneelpagina.
Een afmelding geldt alleen voor de huidige storing. Paneelfirmware 0.3.247 ondersteunt het categorieoverzicht, de fysieke toetsen,
afmelden vanuit het detail en de rode meldingsbalk. Studio vraagt om deze versie
voordat het de pagina plaatst. De gekoppelde controller stuurt de actuele lijst
via beveiligd lokaal HTTP. De balk is alleen-lezen en toont vanaf firmware 0.3.248 om de drie seconden het volgende
urgente bericht als er meerdere zijn. Vanaf 0.3.249 gebruikt de pagina de
standaardpijlen zonder tekst. Beide tellers staan rechts uitgelijnd. Vanaf 0.3.250
kiest Studio waar mogelijk een bijpassend paneelicoon voor het apparaat. De status
onder de titel heeft de kleur van de categorie. Een batterijpercentage staat in oranje.
Vanaf 0.3.252 krijgt de apparaatnaam twee regels op de tegel en knopmodule.
Een compact rood icoon laat ruimte vrij voor de tekst. De standaardtegels zijn donkergrijs.
Vanaf 0.3.254 staat de knoptekst over de volle breedte boven het icoon en schaalt deze automatisch naar één of twee regels. Vanaf 0.3.255 staat
in de categorietegels het grotere icoon bovenaan, het aantal rechts en de
autoschalende categorienaam over de volle breedte eronder. Firmware 0.3.256
houdt de naam op één regel als een kleine verkleining volstaat. Vanaf 0.3.257
beginnen de knoplabels op dezelfde hoogte, met een groter icoon eronder.
Vanaf 0.3.258 is de detailpagina voor onbeschikbare apparaten opgebouwd rond
het grotere, gecentreerde icoon en de apparaatnaam. Ruimte en tijd staan onderaan.
Vanaf 0.3.259 gebruiken de tegels onder Onbeschikbaar dezelfde volgorde. De
categorienaam staat één keer boven de lijst. Vanaf 0.3.260 krijgt ook het
batterijdetail deze opmaak met het batterijpercentage in oranje onder de naam. Vanaf
0.3.264 beginnen de titels van de categorietegels op dezelfde hoogte in Roboto
Condensed. Alle aantallen staan oranje in de rechterbovenhoek. Op de knopmodules
staat het icoon linksboven en begint de grotere titel in Roboto Condensed op
een vaste hoogte daaronder. Alle categorieën gebruiken dezelfde tegelindeling
en dezelfde ingestelde tegelkleur. Het apparaaticoon komt terug op de tegel,
op de knopmodule en in het detail. Lange namen worden zo nodig ingekort. De
details volgen één indeling met de naam bij het icoon en de bekende kamer of
ruimte eronder. Bij een lage batterij staat alleen het rode percentage
rechtsonder. Terug en bladeren gebruiken de standaardpijlen. De ingestelde
kleuren voor Terug, Afmelden en de kamer- en tijdregel werken ook op het paneel
nadat het ontwerp opnieuw is geplaatst.

Vanaf firmware 0.3.283 gebruikt het standaardsjabloon dezelfde donkerblauwe
tegelkleur als Verlichting. Categorieën hebben een groot gecentreerd icoon,
een gecentreerde naam eronder en een teller rechtsboven. De bladerknop verschijnt
bij meer categorieën of apparaten dan op één scherm passen. Bij één knopmodule
verschijnt de pijl op het hoofdscherm. Apparaatnamen worden maximaal twee regels
getoond en krijgen bij afkappen een beletselteken. De detailpagina toont de
bekende kamer tussen de apparaatnaam en de status. Lage batterijpercentages staan
naast het opschrift Batterijniveau. Kies bij een gewijzigd ontwerp opnieuw
**Op paneel plaatsen** om de tegelkleur en het sjabloon toe te passen.

Vanaf firmware 0.3.286 gebruiken de storingspagina’s vaste icoonmaten en
tekstregels per tegelindeling en per knopdisplay. De knoppen centreren het
icoon boven het label. Een lang label gebruikt de tweede regel en kan
eindigen op een beletselteken. De eerste regel houdt dezelfde hoogte en
lettergrootte.

Vanaf firmware 0.3.287 zijn het vinkje en het label van **Afmelden** groter,
evenals het opschrift **Batterijniveau**. Lange apparaatnamen krijgen op
het detailscherm maximaal twee regels en eindigen zo nodig op een beletselteken.
De controller markeert ook een naam die al bij de bestaande limiet van
56 UTF-8-bytes wordt ingekort.

Vanaf firmware 0.3.288 is het icoon van **Onbeschikbaar** rood. Die kleur komt
terug op de apparaattegels en bijbehorende knopdisplays, en in het detail bij
het apparaaticoon, de kop en de status.

De controller gebruikt korte categorienamen in het Nederlands, Engels, Frans,
Duits en Spaans. Eigen bronnamen blijven beschikbaar. Voor apparaaticonen
gebruiken Homey en Home Assistant de bestaande bronmetadata, waar mogelijk
omgezet naar een paneelicoon. Als het bronicoon ontbreekt of niet in de
paneelbibliotheek zit, gebruikt Studio een passend apparaat- of categorie-icoon.
De bestaande bevestigde meldingsupdates gebruiken dezelfde velden: de kamer
staat in het notitieveld en het batterijniveau in het statusveld. Dit vergt geen
extra opvraging per tegel, nieuwe opslag of netwerkroute. Bij herverbinden stuurt
de controller langs het bestaande herstelpad opnieuw de benodigde toestand.

Een paneel met firmware 0.3.263 of nieuwer ontvangt de beginsituatie zodra het
storingen voor de eerste keer nodig heeft na een paneelstart of een nieuw
ontwerp. In normaal gebruik volgt per Homey-event alleen een wijziging. Na een
appherstart of herstelde verbinding controleert Studio één keer op gemiste
wijzigingen. Vanaf Homey Studio 0.1.625 ontvangt een paneel met een bestaande
lijst alleen de verschillen. Homey bewaart een vingerafdruk per actieve
melding en alleen de apparaatvelden en zonenamen die het voor de meldingen
nodig heeft. Een event met een nieuwe waarde gaat rechtstreeks naar de
meldingsverwerking. Homey vraagt ontbrekende informatie gericht op. Het paneel houdt de lijst
en afmeldingen zelf bij. Eigen meldingen die verloren gaan bij een
paneelherstart kunnen opnieuw worden ingediend via een Flow.
Home Assistant en Desktop gebruiken het bestaande controllerprotocol.

### Recente meldingen in één keer afmelden

Open **Storingen → Recent** en druk op de afmeldknop linksboven. Vanaf firmware
0.3.340 heet die knop **Afmelden**. Met firmware 0.3.332–0.3.334 staat er
**Recent afmelden**. Eerdere versies met deze functie tonen **Alles afmelden**.
Op firmware 0.3.295 en op panelen met één knopmodule gebruik je daarvoor de linkerknop
van het hoofdscherm. De knop op de module is beschikbaar vanaf firmware 0.3.296.
Het scherm toont hoeveel meldingen je hebt geselecteerd. Gebruik
**Bevestigen** op de eerste knopmodule om ze af te melden of **Terug** om te annuleren.
De selectie omvat ook urgente meldingen over alle bladen van Recent. Oudere meldingen
en nieuwe meldingen die tijdens de bevestiging binnenkomen blijven in het overzicht
waar ze thuishoren.

Vanaf paneelfirmware 0.3.297 begint de lijst op het hoofdscherm weer linksboven.
Dubbelklik in Storingen op **Terug** om direct naar de ingestelde startpagina te
gaan. Plaats een bestaand standaardontwerp opnieuw vanuit de bijgewerkte Studio
om dezelfde dubbelklik op de terugknoppen van het menu te krijgen.

Op Homey-panelen past de firmware de bevestigde selectie lokaal in één ronde per
geraakte lijst toe met het bestaande relayformaat. Controllergebonden afmeldingen
gebruiken de bestaande geauthenticeerde gebeurtenissen per melding. Bij tijdelijk
gebrek aan ruimte in de verzendwachtrij probeert het paneel het kort opnieuw. Het
paneel bewaart de begrensde selectie alleen tijdens bevestigen en afmelden. Een
ontwerpwissel ruimt de selectie op. Home Assistant en Desktop verwerken de
binnenkomende afmeldingen samen na een kort verzamelvenster en werken de rode
balk bij zodra de bijgewerkte lijst is ontvangen.

### Alle actieve meldingen bekijken en afmelden

Vanaf paneelfirmware 0.3.333 staat **Alles** naast **Recent** in **Storingen**.
**Alles** toont de actieve storingen van alle categorieën van die pagina,
ook als ze buiten **Recent** vallen. Op het hoofdscherm passen zeven regels.
Gebruik **Meer** op de knopmodule om verder te bladeren. Met één knopmodule
gebruiken **Meer** en **Terug** dezelfde knop. Op het laatste blad staat **Terug**.

Kies **Alles afmelden** op de knopmodule. De bevestiging toont het aantal
geselecteerde storingen op alle bladen en vermeldt dat de afmelding tot
herstel geldt. Meldingen die daarna binnenkomen blijven zichtbaar.

Vanaf firmware 0.3.334 bewaren Homey-panelen afmeldingen van een storing met een bekende begintijd
op het paneel. Na een herstart blijft dezelfde storing afgemeld. Na herstel
kan een nieuwe storing van hetzelfde apparaat weer verschijnen. Bij een
opslagfout toont het paneel **Afmelden niet gelukt**, zodat je opnieuw kunt
proberen. Dit werkt ook met bestaande geplaatste storingspagina’s.

### Meldingen in de rode balk kiezen

Geef de storingspagina bij het toevoegen of later een eigen naam via **Instellingen → Algemeen → Paginanaam**. De naam van het gedeelde sjabloon blijft behouden.

Bewerk de paginaknop rechtstreeks in **Storingen → Instellingen → Paginaknop**. Bij een vrije indeling kun je daar ook de objectenlijst openen.

Onder **Storingen → Weergave → Iconen** wijzig je de iconen voor categorieën, meldingen, navigatie en afmelden. Met **Standaardicoon herstellen** krijgt een melding weer het icoon van het apparaat of de bron. Is dat niet beschikbaar, dan verschijnt het categorie-icoon. Voor aangepaste iconen heb je paneelfirmware 0.3.373 of nieuwer nodig.

Bij een nieuwe storingspagina opent **Storingscategorieën** automatisch. Kies in **Storingen → Instellingen → Storingscategorieën** welke storingen je wilt zien. Onder **Afmelden** stel je de automatische afmeldtermijn in. Open **Notificatie-instellingen** voor de duur van Recent en de rode balk. Kies daar of de rode balk alle actieve
meldingen of alleen urgente meldingen toont. Vanaf paneelfirmware
0.3.294 is **Alle actieve meldingen** de standaard bij een plaatsing vanuit
bijgewerkte Studio. Op oudere firmware wordt de bestaande urgente balk
gebruikt. Een expliciete keuze voor alle meldingen vereist de firmware-update.
De balk doorloopt meldingen uit de geselecteerde categorieën op de andere
pagina’s. Na herstel of afmelden verdwijnt de melding uit de balk.

De Studio-edities bewaren de keuze één keer per paneel in het door de controller
beheerde ontwerp. Het paneel past de keuze lokaal toe zodra het ontwerp actief is.
De compiler gebruikt één vlag in het bestaande layoutrecord. Dit voegt geen
opvragingen, meldingspakketten, opslagtransacties of herstelpunten toe. Homey
en Home Assistant blijven de oorspronkelijke urgentie van elke melding
aanleveren. Onderbroken plaatsingen gebruiken het bestaande bevestigings- en
herstelpad.

### Eigen storingsmeldingen vanuit automatiseringen

Zet de gewenste categorie aan op een storingspagina en plaats het ontwerp. Gebruik in
Homey de Flow-kaarten **Storingsmelding indienen** en **Storingsmelding intrekken**.
De Home Assistant-acties hebben dezelfde namen en de actie-ID’s
`buttonplus_studio.report_incident` en `buttonplus_studio.withdraw_incident`.
Home Assistant beperkt deze acties tot beheerders en automatiseringen.

Kies **Apparaatalarm** (`alarm`), **Batterij laag** (`battery`),
**Onbeschikbaar** (`unavailable`) of **Eigen meldingen** (`custom`, de standaard).
Gebruik voor beide acties hetzelfde meldings-ID, bijvoorbeeld `pomp-uitval`.
Indienen met hetzelfde ID werkt de melding bij. Bij een categoriewijziging verschijnt
ze in de nieuwe categorie. Gebruik **Afmelden** in het detail op het paneel om de
melding te verbergen. Opnieuw indienen in dezelfde categorie laat de melding
afgemeld. Na intrekken en opnieuw indienen kan ze weer verschijnen.
Laat in Home Assistant het veld **Homey-paneel** leeg voor meldingen op de eigen
Home Assistant-panelen. Kies een via Homey gedeeld Button+-paneel om de melding
alleen op dat paneel in te dienen. Gebruik hetzelfde paneel en meldings-ID bij
intrekken. Het paneel blijft bij Homey gekoppeld. Homey stuurt de melding door
naar het geplaatste ontwerp en wacht op de ontvangstbevestiging. Als de gekozen
categorie niet aanstaat op het geplaatste ontwerp of het paneel niet bereikbaar is,
krijgt de actie een fout. Gebruik hetzelfde ID bij een nieuwe poging. Dien de
melding bij een herstart van het paneel zo nodig opnieuw in.

Voor plaatsing vanuit Homey is paneelfirmware 0.3.263 of nieuwer nodig.
Home Assistant ondersteunt storingspagina’s vanaf 0.3.247. De urgente
meldingsbalk toont de melding als de balk aanstaat.
In Homey kun je bij **Ingebouwd icoon** op naam of ID zoeken. In Home Assistant
vul je optioneel een bestaand Button+ Studio-ID in, bijvoorbeeld `alarm`.
Firmware 0.3.250 of nieuwer toont het gekozen icoon. Laat je het veld leeg,
dan gebruikt de melding het standaardicoon van de categorie.

```yaml
action: buttonplus_studio.report_incident
data:
  incident_id: pomp-uitval
  title: Pomp onbeschikbaar
  detail: Technische ruimte
  category: alarm
  severity: urgent
  icon: alarm
```

Roep bij herstel `buttonplus_studio.withdraw_incident` aan met alleen
`incident_id: pomp-uitval`. Voeg voor beide acties hetzelfde `device_id` toe als
je **Homey-paneel** selecteert in Home Assistant.

Open bovenaan **Instellingen → MQTT → Storingsmeldingen**
om een bron toe te voegen. Selecteer de naam van de bewaarde bron bij de
categorieën van je storingssjabloon en plaats je ontwerp. In Homey en
Desktop voeg je zo nodig eerst een extra server toe via **Configuratie → MQTT**.

### MQTT-storingsgroepen

Open **Configuratie → MQTT → Storingsmeldingen** en kies **Groep toevoegen**.
Maak bijvoorbeeld *Storingsmeldingen beneden* en voeg de pompen en sensoren als
afzonderlijke MQTT-topics toe. Kies per topic de broker, berichtvorm en de exacte waarden
voor storing en herstel. Bij JSON kun je een veldpad zoals \`sensor.status\` opgeven.
Gebruik **Waarde controleren** voor een actuele indruk en **Bronstatus vernieuwen**
voor de status van alle opgeslagen topics. Kies de groepsnaam bij **Storingspagina instellen**
en plaats je ontwerp. In Home Assistant gebruikt Studio de broker van de MQTT-integratie.

Bij een losse waarde of JSON-veld kan Studio een naam, toelichting, ingebouwd
icoon en urgentie tonen. Een JSON-veld met een begintijd kan een UTC-tijd zoals
\`2026-12-09T08:00:00Z\` leveren. Zonder geldige begintijd gebruikt Studio zijn
eerste waarneming. Herhaling opent geen nieuwe melding. Een expliciete
herstelwaarde sluit de actuele melding. Bij verbindingsverlies, een onbekende
waarde of overschrijding van de optionele geldigheidsduur is alleen dat topic
onbekend. Een geldigheidsduur is geschikt voor topics die periodiek publiceren.
Bewaar de actuele toestand bij de broker als retained bericht voor herstarts.
Op een Homey-paneel met meerdere categorieën blijven de categorienamen tijdens
bronuitval stabiel. Raadpleeg de MQTT-instellingen voor de afzonderlijke
topicstatussen.

Bestaande meldingsbronnen blijven gekoppeld en verschijnen als groep met één
topic. Kies **Volledige JSON-lijst** voor de bestaande berichten hieronder.
Een groep bevat maximaal zestien topics en één configuratie maximaal 32 topics.

Een MQTT-meldingsbron abonneert zich op een exact topic op een geconfigureerde broker.
Publiceer een volledige actuele lijst als bewaard JSON-bericht. Gebruik UTC-tijden
voor `timestamp` en `validUntil`, en geef iedere melding een vaste ID binnen die bron.

```json
{
  "timestamp": "2026-12-06T09:00:00Z",
  "validUntil": "2026-12-06T09:10:00Z",
  "incidents": [
    {"id": "pomp-uitval", "name": "Pomp onbeschikbaar", "detail": "Technische ruimte", "severity": "urgent"}
  ]
}
```

Herstel blijkt uit een nieuw geldig bericht waarin de betreffende ID ontbreekt.
Een verlopen bericht of een verbindingsfout geldt als onbekende bronstatus.
Urgentie moet per bron expliciet zijn toegestaan. Native Home Assistant gebruikt
daarvoor de broker die op zijn MQTT-integratie is ingesteld.

De directe controller beheert de topics via de bestaande beveiligde
Studio-instellingen en gebruikt uitsluitend leesabonnementen op geconfigureerde
exacte topics. De editor bewaart groeps-ID’s met het ontwerp, en alleen de
benodigde meldingsvelden en herstelinformatie blijven in de controlleropslag.
Dezelfde brokerverbinding en hetzelfde abonnement worden gedeeld wanneer
meerdere regels hetzelfde topic lezen. De paneelberichten hergebruiken het
bestaande storingsformaat. De onderliggende firmware-eisen veranderen daarmee
niet.

Draai de optionele Desktop-integratietest met een lokale MQTT-testbroker.
Stel \`BUTTONPLUS_TEST_MQTT_URL\`, \`BUTTONPLUS_TEST_MQTT_USER\` en
\`BUTTONPLUS_TEST_MQTT_PASSWORD\` in en voer vanuit de projectmap
\`node --test standalone-studio/tests/mqtt-incidents.test.cjs\` uit.
De proef publiceert op unieke topics onder \`studio/test/incident-groups/\`
en ruimt de bewaarde testberichten na afloop op.


### Recent op storingspagina’s

Vanaf paneelfirmware 0.3.289 staat **Recent** als eerste tegel. Die toont de actieve meldingen uit de gekozen categorieën die minder dan 72 uur geleden zijn begonnen, met de nieuwste bovenaan. Afmelden en herstel werken op dezelfde melding in beide overzichten. De detailpagina toont **Sinds** met de oorspronkelijke begintijd. Als de bron bij de eerste waarneming geen begintijd levert, telt het tijdstip waarop de controller de melding voor het eerst zag. Bestaande ontwerpen en gewone categorieën behouden hun configuratie.


Vanaf paneelfirmware 0.3.290 kun je per geplaatste storingspagina onder **Bewerken** de duur van **Recent** en de **rode balk** in uren instellen. Recent staat standaard op 72 uur. Een lege duur voor de rode balk laat urgente meldingen zichtbaar tot herstel of afmelden. Een ingestelde duur loopt vanaf de begintijd en verbergt de melding alleen in de balk. Klik op **Bewaren** en plaats het ontwerp om de instelling op het paneel toe te passen. Oudere opgeslagen ontwerpen gebruiken de standaardwaarden.


### Storingen in de standaardconfiguratie

Op een paneel met een knopmodule en geschikte firmware krijgt het standaardontwerp een pagina **Storingen**. Druk op de linkerknop van de onderste knopmodule voor **Meer…**. Met **Terug** op de rechterknop van die module keer je naar het vorige menuscherm terug. Op een paneel met drie knopmodules staan daar **Raambekleding**, als er geschikte apparaten zijn, en **Storingen**. Bij minder knoppen kan het menu over meer schermen lopen. Homey en Home Assistant kiezen hun ingebouwde meldingscategorieën. Studio Desktop gebruikt de ingestelde MQTT-meldingsbronnen.


### Typografie van Storingen

De normale storingskaart gebruikt voor de naam dezelfde Roboto SemiBold van 17 beeldpunten als Verlichting. Compacte kaarten en de knoplabels gebruiken Roboto Condensed SemiBold. De paneelkop en de teller gebruiken de Condensed-stijl van het verlichtingsoverzicht. Het batterijdetail heeft een grotere waarde en lange apparaatnamen behouden hun twee regels met zo nodig een ellips.

## Een pagina kopiëren

Kies **Pagina toevoegen → Bestaande pagina kopiëren**. Kies een bronpagina op
dit of een ander paneel. Controleer de lijst met onderliggende pagina’s en
geef de kopie een naam. Eén keer toevoegen maakt het hele ontwerp zelfstandig,
met eigen schermen, knopmodules, instellingen en onderlinge koppelingen.
Gedeelde subpagina’s komen één keer mee. Terug verwijst naar de nieuwe
herkomst. Dezelfde apparaten blijven gekoppeld. De grens van 64 pagina’s
geldt voor het hele paneel, inclusief uitgeschakelde pagina’s en knopbladen.
Voor plaatsing boven 15 pagina’s moeten de editor en de installatie waar het ontwerp staat
`pages64` ondersteunen en is firmware 0.3.384 of nieuwer nodig. De grens
van 1,5 MiB inclusief herstelconfiguratie blijft gelden. Bij onvoldoende ruimte wordt niets toegevoegd.

Klik onder **Kant-en-klare module toevoegen** op de gewenste module. Het
icoon komt overeen met dat van de standaardpaginaknop. Bestaande
ontwerpen blijven bewaard. Studio gebruikt hun gegevens intern en biedt
geen afzonderlijke bibliotheek meer aan. Homey en Desktop bewerken schermen
direct in het paneel. Home Assistant gebruikt dezelfde editor als Desktop.
Bestaande groepsgegevens blijven onderdeel van opgeslagen ontwerpen en
back-ups. De editor laadt hiervoor geen apart beheerscherm.

Bij **Paneelinstellingen → Reset** kies je een lege configuratie of de
fabrieksconfiguratie. De lege configuratie begint met één pagina die net als
in het standaardontwerp **Thuis** heet in het Nederlands en **Home** in het Engels.
De naam volgt bij het aanmaken de taal van de editor en blijft daarna bewerkbaar.
Gebruik **Bestaande pagina kopiëren** om een pagina
van een ander paneel over te nemen.

### Overstappen vanuit de oude Bibliotheek

Bij de eerste start na de update maakt de eigenaar van de ontwerpen een
reservekopie. Deze vervangt de vorige reservekopie, ook als die van vóór
een eerdere import was. Kies **Instellingen → Beheer → Vorige reservekopie
downloaden** om haar te bewaren. Een volgende import gebruikt dezelfde plek.

Onder **Pagina toevoegen → Bestaande pagina kopiëren → Eerdere ontwerpen**
staan niet-geplaatste hoofdschermen, knoppenbalken en sjablonen. Kies een
ontwerp om er een pagina mee te maken. Voor apparaatpagina’s vul je daarna
de bron of apparaten in. Een eerder PIN-scherm kies je bij **Pincode vragen**.

De migratie volgt bestaande pagina’s, inclusief uitgeschakelde pagina’s,
tijdelijk niet gemonteerde knoppenbalken en via knoppen bereikbare schermen.
Gedeelde onderdelen krijgen per pagina een eigen exemplaar. Het paneel,
de pagina-ID’s, navigatie, apparaten, kleurpalet, algemene objecten en
paneelbrede PIN-instellingen blijven behouden. De omzetting plaatst niets.

De opslag van Homey, Desktop of Home Assistant bewaart de eenmalige
migratiestatus bij de lokale configuratie. De ontwerpversie op het paneel
blijft apart. Bij een mislukte omzetting, bijvoorbeeld als er meer dan
100 schermen, knoppenbalken of sjablonen nodig zijn, blijft het oorspronkelijke
ontwerp beschikbaar. Studio waarschuwt bij gedeelde onderdelen en probeert
de omzetting bij een volgende start opnieuw. Een bewust teruggezette
reservekopie behoudt de oorspronkelijke koppelingen.

## PIN-scherm

Selecteer een knop met een paginakoppeling en vink bij **Acties** de optie
**Pincode vragen** aan. Studio koppelt meteen het standaard PIN-scherm
van dit paneel. Kies **PIN-scherm instellen** om de harmonica
**Paneelinstellingen → PIN-scherm** te openen. Onder **Vormgeving**
kies je het icoon, de achtergrond en de tekstkleur. Het voorbeeld toont
de instructie en het aantal cijfers met fictieve invoer. De vormgeving
geldt voor alle koppelingen met het standaardscherm van dit paneel.
Bestaande eigen PIN-sjablonen blijven gekoppeld.

Open **Paneelinstellingen → PIN-scherm**
en kies eerst **Aantal cijfers per pincode**. **3, 4, 5 of 6** geldt voor
iedereen op dit paneel. Voeg daarna per persoon een naam en een unieke
pincode toe en geef eventueel eigen schermtekst op. Een lege schermtekst
gebruikt de tekst van het sjabloon. Bij een nieuw paneel staan vier
cijfers geselecteerd. Laat het PIN-veld van een bestaande rij leeg om
de code bij gelijke lengte te behouden. Bij het bewaren van een andere
lengte vraagt Studio bevestiging om afwijkende codes te wissen. Voer
eventuele vervangende codes in en plaats daarna het ontwerp.

Het paneel toont de naam van de
bestemmingspagina boven de instructie en opent de pagina na een geldige
PIN. Controleer ook de overige routes naar die pagina. Een beveiligde
verbinding zonder geldige PIN moet eerst een nieuwe code krijgen voordat
Studio het ontwerp kan plaatsen. Het paneel gebruikt de eerder geplaatste
codes tot de nieuwe plaatsing is bevestigd.

Bij drie knopmodules zijn alle cijfers beschikbaar. Bij twee en één
knopmodule bladert de rechter schermknop door de cijfers. Op één module
staat **Wissen** rechts naast **9 / 0**. Eén klik kiest het eerste cijfer
van een paar, twee klikken kiezen het tweede. Vanaf firmware 0.3.304 staan
de grotere oranje cijfers met een verticale scheidingslijn op de knop. Ingevoerde cijfers worden
als stippen getoond. Bij een beveiligde schermovergang toont het paneel het
gekozen aantal vakjes. Een automatiseringsaanvraag met verschillende
PIN-lengtes kan tijdens het typen extra vakjes tonen.

Kies in Homey bij **Dan → Kaart toevoegen** het direct gekoppelde paneel
en daarna **PIN-scherm openen**. Kies in Home Assistant bij
**Doe dan → Actie toevoegen → Op doel** het rechtstreeks gekoppelde
paneel en daarna **PIN-scherm openen**. Bij **Icoon** kun je in beide
editors een ingebouwd Button+-icoon op naam kiezen, bijvoorbeeld **Op slot**.
Geef een verse aanvraag-ID, koptekst, schermtekst, duur en één of meer
pincodes mee. Je kunt annuleren optioneel uitschakelen. Homey accepteert
een kommagescheiden lijst of JSON-objecten met `name` en `code`. Home
Assistant accepteert een lijst met tekenreeksen of objecten met die
velden. Gebruik tekenreeksen om voorloopnullen te behouden.

Stel in het PIN-sjabloon of bij **PIN-scherm openen** het aantal **Foute
pogingen vóór blokkade** en de **Blokkadetijd (minuten)** in. Standaard zijn
dat **5 pogingen** en **1 minuut**. Het paneel toont alle zichtbare
invoervakjes rood en telt de wachttijd af. Alle PIN-toetsen zijn tijdelijk
uitgeschakeld, inclusief **Annuleren**. Daarna hervat hetzelfde scherm de
invoer met een nieuwe reeks pogingen. De normale time-out staat tijdens de
blokkade stil. Deze instellingen vereisen paneelfirmware **0.3.305** of
nieuwer. Plaats een aangepast sjabloon opnieuw op het paneel.

Kies voor een vervolgflow in Homey bij **Als → Kaart toevoegen** hetzelfde
paneel en **PIN-scherm afgerond**. Kies in Home Assistant bij
**Wanneer → Trigger toevoegen → Op doel** hetzelfde paneel en
**PIN-scherm afgerond**. In een sjabloon lees je de uitkomst via
`trigger.outcome` en de aanvraag-ID via `trigger.request_id`.
De terugmelding bevat de aanvraag-ID, uitkomst, koptekst en bij succes de
bijbehorende naam. Bij weigering of uitval blijft de automatisering uit
en kan een eigen deadline het wachten beëindigen. Studio logt geslaagde
toegang met paneel, naam en bestemming. Home Assistant toont de toegang
in **Activiteit** en publiceert die als `buttonplus_studio_pin_access`.
De toegangsmelding bevat geen pincode.

Vereist paneelfirmware **0.3.299** of nieuwer, een hoofdscherm en minstens
één knopmodule. Het paneel valideert de PIN lokaal. Nieuwe paneelpincodes
worden als gezouten verificatiewaarden met het ontwerp opgeslagen. Houd
ontwerpen en reservekopieën met PIN-instellingen vertrouwelijk. Zie de
[ontwikkelaarsreferentie](Firmware-Developer-Reference.html#pin-test-prompts)
voor het binaire contract en de foutpaden.

### Volumestap in Multimediabeheer

De sjablooninstelling levert de beginwaarde voor nieuwe apparaten. De
paneelpagina bewaart de gekozen stap in de bestaande relatieve volumeknopacties.
Daardoor blijven eerder opgeslagen stappen, ook de oude 5%, bij heropenen,
kopiëren en herstel behouden. Homey, Desktop en de native Home Assistant-editor
gebruiken hetzelfde model. Studio voegt geen bronopvraging toe. Een wijziging
per apparaat gaat via de bestaande ontwerp- en plaatsingsroutes, met dezelfde
revisiecontrole en paneelbevestiging.

## Afvalbeheer

In de iconenbibliotheek staan onder **Deuren en ramen** de iconen **Inrijpoort open** en **Inrijpoort dicht**. Kies groen voor open en koraalrood voor dicht, of gebruik de witte varianten met een eigen paletkleur. Elke gebruikte variant neemt één SVG-plaats in vanaf paneelfirmware 0.3.125.

De standaardiconen van de kant-en-klare modules kun je opnieuw kiezen in de iconenbibliotheek. In de categorie **Afvalbeheer** staan het titelicoon en de zeven afvalsymbolen. Bij gebruik in de afvalregels kosten die zeven symbolen geen extra SVG-plaatsen op het paneel.

Kies bij **Pagina toevoegen → Kant-en-klare module toevoegen** de optie **Afvalbeheer**, selecteer één actieve
afvalapp en locatie en plaats de pagina op een paneel met firmware 0.3.329 of
nieuwer. De controller verwerkt alleen geselecteerde bronnen van geplaatste
ontwerpen. De pagina toont bekende ophaalmomenten voor morgen tot zeven dagen
vooruit. Elke getoonde ophaling krijgt een eigen balk met de weekdag
en het afvaltype. Bewerk de paginaknop via **Instellingen → Paginaknop**. Lege rijen zijn verborgen. Standaard staan er maximaal zeven
ophalingen per scherm. Vink onder **Weergave → Tekst- en icoongrootte** de optie **Dubbele tekstgrootte en grotere iconen** aan
voor vier hogere regels per scherm met tweemaal zo grote tekst en afvaliconen.
**Meer** toont nog één scherm met de volgende ophalingen, tot acht in de grote
weergave en veertien in de standaardweergave. Pas de achtergrond, balken en
tekstkleuren aan via **Weergave → Kleuren** en de pictogrammen via **Weergave → Iconen**. Studio bewaart deze instellingen
bij het paginasjabloon. Plaats het bijgewerkte ontwerp opnieuw op het paneel.
Vaste pagina’s en wisselpagina’s gebruiken de kleuren uit hun gekoppelde
hoofdschermen en knopmodules.
Op paneelfirmware met ondersteuning voor
verborgen navigatieknoppen opent drukken op een lege knop geen tweede pagina.
In **Afvalbeheer → Instellingen → Notificaties** kies je bij
**Toon notificatie** voor alleen de dag ervoor, alleen op de ophaaldag of beide
dagen. Bestaande sjablonen gebruiken de dag ervoor. Plaats het bijgewerkte
ontwerp opnieuw op elk paneel dat het sjabloon gebruikt. De planning op de
afvalpagina blijft de komende zeven dagen tonen, vanaf morgen.

Kliko Kalender levert alleen de planning voor morgen. Homey bewaart per
gekozen Kliko-bron de bevestigde, eerstvolgende ophaaldatum en afvaltypen.
Op de ophaaldag gebruikt Homey deze gegevens voor de melding, ook na een
herstart. Als Homey de datum eerder niet heeft kunnen ophalen, kan het op
die dag geen melding geven.

Kies boven het paneel de pagina **AFVALBEHEER** en wijzig de bron via **Instellingen → Afvalapp**.

De bestaande broncatalogus brengt apparaten en entiteiten naar de editor.
De Homey-adapter leest de geselecteerde apparaatwaarden. Voor Afval
Herinnering 2.0 zet de adapter aanduidingen zoals Vandaag, Morgen en
Overmorgen om naar kalenderdatums in de ingestelde tijdzone. De Home Assistant-
adapter haalt de geselecteerde kalender op met de agenda-actie en leest RAD
via de eigen sensoren. Een concrete datum heeft voorrang. Voor RAD kan de
adapter de datum ook afleiden uit de gerapporteerde dagafstand en het moment
van uitlezen door RAD. Anders zet de adapter aanduidingen zoals Vandaag,
Morgen en Overmorgen om tegen de lokale kalenderdag. De gedeelde compiler
gebruikt dezelfde indeling en kleuren in de drie Studio-edities. Studio Desktop
gebruikt de bron van de gekoppelde controller.

Studio bewaart de meldingskeuze als optioneel veld `notificationDays` op het
afvalsjabloon. De waarden zijn `tomorrow`, `today` en `both`. De controller
leest de keuze uit het bevestigde ontwerp. Home Assistant deelt voor beide
meldingsdagen één agenda-opvraging per bron met de paginaweergave.

Kies in **Weergave → Notificaties** per afvalsoort een van de twintig vaste
paneelkleuren. GFT, kerstbomen en overige soorten zijn standaard groen,
PMD en plastic oranje, papier blauw, glas geel, textiel paars, restafval
antraciet en chemisch afval rood. Het paneel kiest zelf zwarte of witte
letters. Rood kan niet worden geblokkeerd.

Het optionele sjabloonveld `notificationColors` bevat alleen gekozen
kleur-ID’s per categorie. Beide controllers lezen het geplaatste ontwerp.
Per dag en afvalnaam komt er één melding, ook als verschillende soorten
dezelfde kleur hebben. Bij gedeelde bronnen bepaalt het eerste actieve
sjabloon voor die dag de kleuren. De controller verwerkt vandaag vóór
morgen en deelt de twaalf beschikbare plaatsen met andere meldingen.
De bestaande beveiligde paneelopdracht laat de meldingen op lokale
middernacht vervallen. Vanaf firmware 0.3.335 wisselen alle zichtbare
kleuren elkaar elke drie seconden af. Bij 0.3.329 t/m 0.3.334 hebben
rode meldingen voorrang.

Bij tijdelijk ontbrekende brondata verschijnt een bronstatus. Het paneel bewaart
een bestaande herinnering tot de ingestelde vervaltijd of tot de bron bevestigt
dat de ophaling vervalt. Na herstart gebruikt het paneel een geldige klok om
de bewaarde melding te tonen en op tijd te laten verdwijnen. De gekoppelde
controller bepaalt welke bron leesbaar is.

Ondersteunde Homey-apps zijn Afval Herinnering 2.0, Kliko Kalender en Recycle
België. Ondersteunde Home Assistant-integraties zijn Waste Collection Schedule,
RecycleApp, Afvalbeheer, Afvalwijzer, Afvalkalender NL, Afvalhulp, RD4, RWM,
Spaarnelanden en RAD Hoeksche Waard.

### Dynamische opmaak van vrije waarden

Bij zelf samengestelde pagina’s staat onder **Instellingen → Meerdere subschermen** de keuze voor extra hoofdschermen naast die voor extra knopbladen. Hoofdscherm 1 blijft het beginscherm. Kies boven het paneel een hoofdscherm om het te bewerken, toe te voegen of na bevestiging te verwijderen. De extra schermen kun je in de instellingen van volgorde veranderen. Met **Knoptesten → 1×** test je de geselecteerde zijknop. Het paneel bladert lokaal vanaf firmware 0.3.404. Uitzetten bewaart de ontwerpen en herstelt de bestaande knopacties. De oude acties voor losse hoofdschermen en wisselpagina’s blijven bewerkbaar waar ze al waren ingesteld.

Onder **Weergave → Schermindeling** staan de negen knopindelingen in een raster van drie bij drie. De actieve keuze is groen gemarkeerd. Ga met de pijltjestoetsen naar een ander voorbeeld en bevestig met Enter of de spatiebalk.

**+ → Icoon** plaatst direct een vast icoon op het hoofdscherm of een vrije knop. Kies rechts onder **Eigenschappen → Icoon** voor een vast of waardeafhankelijk icoon. De keuze met label staat bij de volledige knop onder **Weergave → Schermindeling**, naast de indeling zonder label. Vul **Vast label** één keer in, bijvoorbeeld POORT. Kies de gegevensbron en klik bij **Uit** en **Aan** op **Kies een icoon**. Bij een eenkleurig icoon kies je per waarde de **Icoonkleur**. Bij getallen en vrije tekst voeg je zelf exacte waarden toe met **Waarde toevoegen**.

Het icoon gebruikt 160 × 80 pixels zonder label en 160 × 57 pixels met label. Een afzonderlijk tekstveld van 160 × 23 pixels houdt het label zichtbaar, ook als geen waarde overeenkomt. Oudere indelingen met wisselende teksten of bereiken blijven bewerkbaar als vrije indeling. De editor herkent deze combinatie bij heropenen. De bestaande regelverwerking en plaatsing blijven gelijk. De editor bewaart de vorige vrije indeling tijdens het wisselen alleen in de bewerksessie.

Het ontwerpmodel valideert `dynamicStyle` voor een waarde op het hoofdscherm of een vrije knop. De editor en compiler delen de regels uit `settings/value-color-scale.js`. Het ontwerp bevat `show` (both, text of icon), `mode` (exact, ranges of comparisons) en maximaal 16 regels met een bronwaarde of inclusieve ondergrens, optioneel icoon, paletkleur en vervangende tekst. De vergelijking gebruikt de bronwaarde vóór afronding en eenheid. Booleans gebruiken on en off. Een onbekende waarde houdt de basisopmaak. Testinvoer leeft alleen in de editor. Bestaande weergaveformaten blijven leesbaar.

De controller berekent de regelindex voor de bestaande media- en kleurkeuzes van de firmware. Een los tekstveld gebruikt geen extra selector als er geen kleur- of icoonkeuze is. De livekoppeling verstuurt alleen wijzigingen. Eén tekst of exacte sleutel mag maximaal 48 UTF-8-bytes gebruiken. De paneelgrenzen voor waarde-ID’s, objecten en SVG-iconen blijven gelden.

De lokale eigenaar van livewaarden bewaart alleen de laatste 16 verschillende waarden per dynamische bron, voor maximaal 64 bronnen per installatie. De controller bundelt schrijfbewerkingen gedurende vijf seconden. Bij plotselinge uitval kan de laatste batch ontbreken. Er is geen extra abonnement, database of wijziging aan het paneelprotocol. De bestaande geautoriseerde Studio-route POST /studio/live/recent accepteert source en optioneel clear=true. Zij levert alleen values van die bron terug. Een gedeelde paneelsessie krijgt geen toegang tot de historie van een andere installatie. Er gaan geen historische lijsten mee in een ontwerp. Bij een onbereikbare controller blijven handmatige tests beschikbaar.
