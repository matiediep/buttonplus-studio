# Databaseontwerp

Gebruik deze richtlijnen bij wijzigingen aan een relationele database en aan code die gegevens leest of schrijft. Leg bij de ontwerpkeuze vast welke gegevensregels gelden, waar ze worden afgedwongen en hoe je de werking controleert. Gebruik voor modulegrenzen en ontwerppatronen de [README voor codeontwerp](README-codeontwerp.md).

Gebruik bij nieuwe of gewijzigde koppelingen ook de [ontwerpcheck voor integraties](README-integratieontwerp.md#verplichte-ontwerpcheck-voor-ai).

## Applicatieprofielen bij databasekeuzes

Gebruik het [verplichte applicatieprofiel](README-codeontwerp.md#verplicht-applicatieprofiel) uit de lokale README van het onderdeel dat gegevens leest of schrijft. Leg daarin vast welke gegevens wanneer nodig zijn, hoe actueel ze moeten zijn, welke belasting en kosten aanvaardbaar zijn en welke metingen dat toetsen. Ontbreekt het profiel, dan volgt Codex de vaste vragen uit het codeontwerp en legt de antwoorden lokaal vast vóór implementatie.

Bij een gedeelde database vergelijk je de profielen van de geraakte onderdelen. Een scherm kan snelle eerste opvragingen nodig hebben, terwijl een achtergrondworker in batches kan werken. Controleer ook het gelijktijdige gebruik als een optimalisatie voor het ene onderdeel de responstijd, het geheugengebruik of de databasebelasting van een ander onderdeel kan beïnvloeden.

## Gegevens wijzigen via de applicatie

Codex en andere AI-tools wijzigen bestaande gegevens of content via de normale applicatieroute, bijvoorbeeld een scherm, beheerfunctie of ondersteunde API die de reguliere validatie, bevoegdheden en bedrijfsregels toepast. Doe dit binnen de gegeven opdracht en toestemming voor die gegevenswijziging. Ontbreekt een geschikte ingang, stel dan een aanpassing aan de applicatie voor of vraag akkoord voor een concrete uitzondering.

**Gebruik voor lokaal werk uitsluitend de bestaande Developmentomgeving met de bijbehorende database en opslag.** Maak of gebruik alleen een aparte omgeving, eigen database of kopie als de gebruiker daar voor deze opdracht expliciet om vraagt. Ook een tijdelijke SQL-proef of automatische test valt onder [deze regel](README-teststrategie.md#live-testen-in-de-bestaande-ontwikkelomgeving). Controleer vóór uitvoering de doelverbinding. Toestemming voor een andere omgeving geeft op zichzelf geen toestemming om gegevens te kopiëren of te wijzigen.

**Voor rechtstreekse databasewijzigingen door een AI-tool is vooraf expliciet akkoord vereist.** Dit geldt ook voor herstelacties en wijzigingen aan bestaande Development-data, gedeelde Test-data en productiedata. Rechtstreeks betekent onder meer schrijven via SQL, een databaseclient, een ad-hocscript, een ORM-console of een import die het normale applicatiepad omzeilt.

Leg bij een uitzondering vóór uitvoering voor welke omgeving en database het betreft, welke gegevens of records je wilt wijzigen, wat er precies verandert en waarom de applicatieroute onvoldoende is. Als de concrete wijziging al expliciet is goedgekeurd, voer alleen die uit. Vraag opnieuw akkoord als doelomgeving, bewerking of reikwijdte verandert. Controleer en rapporteer daarna de uitgevoerde wijziging.

Het schrijven van migratiecode, de controle op een wijziging en het uitvoeren van een migratie hebben elk een eigen doel. Voer een migratie of dataconversie uit via de afgesproken procedure en met toestemming voor de concrete bewerking en de doelomgeving. Een verplichte releasecontrole geeft op zichzelf geen toestemming om gegevens te wijzigen. Voor een directe schrijfactie buiten die procedure geldt het expliciete akkoord hierboven.

## Gegevensmodel en integriteit

Controleer bij een wijziging van een gegevensregel welke schrijf- en leesroutes dezelfde regel volgen. Pas [één oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) toe op de betrokken routes en neem bestaande gegevens en relevante herstelpaden mee.

Schrijf op wat één rij voorstelt, welke tabel eigenaar is van elk gegeven en welke relaties één-op-één, één-op-veel of veel-op-veel zijn. Begin met een genormaliseerd model om dezelfde feiten op één plek te beheren. Leg bij bewuste duplicatie vast welke bron leidend is en hoe kopieën worden bijgewerkt.

Kies primaire en vreemde sleutels, verplichte velden en waar nodig `UNIQUE`- en `CHECK`-constraints. Bepaal wat er met verwijzingen gebeurt als een record wordt verwijderd. Dwing regels die voor alle schrijvers gelden in de database af waar het schema dat ondersteunt. Geef in de applicatie een begrijpelijke foutmelding.

### Toegang en gegevenslevenscyclus

Bepaal welke gebruikers en diensten de gegevens mogen lezen, wijzigen of verwijderen. Geef databaseaccounts de rechten die hun rol nodig heeft. Leg vast hoelang gegevens bewaard worden en wat er bij verwijderen of archiveren gebeurt met verwijzingen, kopieën en afgeleide gegevens, zoals zoekindexen of exports.

## Transacties en gelijktijdigheid

Leg per bedrijfsoperatie vast welke bewerkingen samen moeten slagen. Bundel die schrijfbewerkingen in een korte transactie en voer netwerkverzoeken, bestandsoverdrachten en wachten op externe verwerking daarbuiten uit. Beoordeel of meerdere leesqueries hetzelfde consistente beeld nodig hebben. Controleer bij gelijktijdige wijzigingen of twee schrijvers samen een bedrijfsregel kunnen schenden. Gebruik de [integratieafspraken over herlevering](README-integratieontwerp.md#contract-en-herstel) als een verzoek vanuit een koppeling herhaald kan worden.

### SQL-locks alleen als laatste redmiddel

De database gebruikt zelf locks voor normale transacties en schrijfbewerkingen. Houd die transacties kort. Voeg alleen expliciete locks, lock-hints of een zwaarder isolatieniveau toe als de vereiste gegevensregel zonder die maatregel aantoonbaar geschonden kan worden én de eenvoudigere oplossingen het probleem onvoldoende afdekken.

| Concurrentieprobleem | Beoordeel eerst |
| --- | --- |
| Twee verzoeken kunnen hetzelfde record aanmaken. | Leg een unieke sleutel vast, probeer de insert en handel de overtreding van die specifieke sleutel af. |
| Twee schrijvers kunnen elkaars wijziging overschrijven. | Gebruik een versieveld of ander concurrencytoken in de update. Handel nul gewijzigde rijen af als conflict of gewijzigde toestand, volgens het contract van de actie. |
| Twee verzoeken kunnen dezelfde statusovergang uitvoeren. | Voer één voorwaardelijke update uit op de verwachte oude status en controleer hoeveel rijen zijn bijgewerkt. |
| Meerdere wijzigingen moeten samen slagen. | Gebruik een korte transactie en beperk die tot de noodzakelijke databasebewerkingen. Onderzoek bij blokkering welke query en transactie de lock vasthouden. Controleer het uitvoeringsplan, de indexen en de volgorde waarin schrijvers gegevens benaderen. |

Leg vóór implementatie een noodzakelijke uitzondering vast in de issue of pull request.

1. **Welke gegevensregel bescherming nodig heeft.** Beschrijf de twee gelijktijdige operaties, hoe het misgaat en waarom een constraint, atomaire update, optimistische concurrency of een korte gewone transactie onvoldoende is.
2. **Waar en hoelang de lock geldt.** Beperk het bereik tot de benodigde gegevens, houd de transactie kort en gebruik waar mogelijk een vaste volgorde voor toegang tot meerdere records. Voer netwerkverzoeken en langlopende verwerking buiten de transactie uit.
3. **Wat er gebeurt als wachten te lang duurt.** Kies een begrensde wachttijd en zorg dat het foutpad de eigen transactie beëindigt. Herhaal alleen een tijdelijke fout en alleen als de volledige bewerking veilig opnieuw kan worden uitgevoerd. Begrens het aantal pogingen.
4. **Hoe je de keuze verifieert.** Test met gelijktijdige verzoeken die dezelfde gegevens raken en met verzoeken voor andere records. Controleer of de bedrijfsregel intact blijft, hoelang schrijvers wachten en of time-outs of deadlocks optreden. Leg vast wat je na uitrol kunt volgen.

### SQL-blokkering voorkomen en herstellen

Ontwerp voor korte transacties, begrensd wachten en een herstelroute. SQL Server kan bij `SERIALIZABLE` ook sleutelbereiken vasthouden die andere schrijvers nodig hebben. Kies het lichtste isolatieniveau dat de gegevensregel bewaart. Controleer het effectieve niveau bij gebruik van `TransactionScope` of een bovenliggende transactie. [SQL Server over locking en row versioning](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-transaction-locking-and-row-versioning-guide) · [.NET en TransactionScope](https://learn.microsoft.com/en-us/sql/connect/ado-net/system-transactions-integration-with-sql-server)

**Kies het patroon dat de gegevensregel bewaart.**

| Situatie | Aanpak |
| --- | --- |
| Een record mag maar één keer ontstaan of een status mag maar één keer overgaan. | Gebruik een unieke constraint of één voorwaardelijke update. Behandel een specifieke constraintfout of nul gewijzigde rijen volgens het contract. Lees de uitkomst opnieuw als je moet vaststellen of de opdracht al is verwerkt. |
| Gelijktijdige wijzigingen aan hetzelfde record zijn mogelijk. | Gebruik optimistische concurrency, bijvoorbeeld een EF Core-concurrencytoken op SQL Server-`rowversion`. Lees bij een conflict de actuele toestand opnieuw. Pas de wijziging alleen opnieuw toe als ze nog geldig is. Meld bij concurrerende gebruikerswijzigingen zo nodig het conflict. Bescherm regels over meerdere records met een passende constraint of transactie. |
| Lezers wachten vaak op schrijvers. | Beoordeel `READ_COMMITTED_SNAPSHOT` (RCSI) voor lezen uit vastgelegde rijversies. RCSI geeft een momentopname per statement en schrijvers kunnen elkaar nog steeds blokkeren. Beoordeel bij meerdere samenhangende reads de vereiste consistentie apart. Test de impact en neem een gewijzigde database-instelling op in het migratieplan. Gebruik voor beslissingen die betrouwbare gegevens vereisen een passend isolatieniveau met vastgelegde gegevens. Vermijd `NOLOCK` als oplossing voor blokkering. |
| Een achtergrondtaak moet wachten op andere verwerking of een druk record. | Gebruik de bestaande duurzame wachtrij of reserveer werk atomair in een korte transactie. Leg taak-ID, poging en waar nodig een vervaltijd vast. Verwerk buiten de transactie en laat een verlopen reservering veilig opnieuw oppakken. Laat andere uitvoerbare taken doorgaan voor zover de volgorde dat toestaat. Als toestand en bericht samen moeten worden vastgelegd, gebruik een [Transactional Outbox](README-integratieontwerp.md#contract-en-herstel). |

Voor een bestaande SQL-wachtrij kan `READPAST` een onderbouwde uitzondering zijn. Het slaat locks op rijniveau over, terwijl locks op paginaniveau nog kunnen blokkeren. Controleer de combinatie met het ingestelde isolatieniveau en RCSI en zorg dat overgeslagen werk later weer aan bod komt. [EF Core over concurrencyconflicten](https://learn.microsoft.com/en-us/ef/core/saving/concurrency) · [SQL Server over table hints](https://learn.microsoft.com/en-us/sql/t-sql/queries/hints-transact-sql-table) · [Competing Consumers](https://learn.microsoft.com/en-us/azure/architecture/patterns/competing-consumers)

**Leg het herstel vast vóór implementatie.**

1. Begrens het wachten en de totale duur van de operatie. SQL Server draait bij een deadlock (`1205`) de gekozen transactie terug. Een lock-time-out (`1222`) breekt het geblokkeerde statement af en kan de transactie open laten. Rol de eigen open transactie bij mislukking expliciet terug en geef haar vrij vóór wachten, terugmelden of opnieuw proberen. Controleer bij annulering hetzelfde opruimpad.
2. Herhaal alleen een herkenbare tijdelijke fout en alleen als de volledige bewerking veilig opnieuw kan worden uitgevoerd. Start de poging in een nieuwe transactie met opnieuw gelezen gegevens. Begrens het aantal pogingen en de totale wachttijd en voorkom gestapelde retries. Gebruik bij achtergrondwerk oplopende wachttijd met willekeurige spreiding. Controleer bij een onzekere commit aan de hand van een vaste opdracht-ID of de bewerking al geslaagd is voordat je haar opnieuw aanbiedt.
3. Is het budget op, geef dan een duidelijke uitkomst aan de aanroeper. Leg bij achtergrondwerk duurzaam vast of en wanneer de taak weer wordt opgepakt of welke handmatige vervolgactie nodig is. Zorg dat een late of dubbele poging geen tweede resultaat kan vastleggen.

[SQL Server over deadlocks](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-deadlocks-guide) · [SQL Server over lock-time-outs](https://learn.microsoft.com/en-us/sql/t-sql/statements/set-lock-timeout-transact-sql) · [EF Core over onzekere commits](https://learn.microsoft.com/en-us/ef/core/miscellaneous/connection-resiliency#transaction-commit-failure-and-the-idempotency-issue) · [Azure-richtlijnen voor tijdelijke fouten](https://learn.microsoft.com/en-us/azure/well-architected/reliability/handle-transient-faults)

Bij bestaande blokkering begin je met de [basiscontroles voor diagnose](AI-werkinstructies.md#van-bugmelding-naar-oorzaak-en-herstel). Zoek daarna de sessie en open transactie die de blokkering vasthouden, controleer isolatieniveau, toegangspad en indexen, en toets het [gedrag bij gelijktijdigheid](README-teststrategie.md#test-concurrentie-en-herstel). [Microsoft over blokkering onderzoeken](https://learn.microsoft.com/en-us/troubleshoot/sql/database-engine/performance/understand-resolve-blocking)

## Queries en indexen

- **Haal alleen de benodigde gegevens op.** Selecteer expliciet de kolommen, rijen en relaties die de aanroeper gebruikt. Laat de database filteren en, waar van toepassing, sorteren, aggregeren en pagineren. Gebruik bij een ORM een projectie als de leesbewerking slechts een deel van een entiteit nodig heeft. Neem grote velden en gerelateerde collecties alleen op als ze gebruikt worden.
- **Beperk het aantal databaseaanroepen.** Haal compacte gegevens die altijd samen nodig zijn in één query op als dat efficiënt kan. Haal vervolggegevens zo nodig in één batch op en voorkom een extra query per resultaatrij (N+1). Controleer bij joins over meerdere collecties of het aantal resultaatrijen sterk stijgt. Dan kunnen enkele gerichte queries minder gegevens teruggeven.
- **Vergelijk vooraf ophalen en gericht via een batch lezen.** Verwerk je 100 dossiers waarvan er 8 aanvullende instellingen nodig hebben, vergelijk dan alles vooraf ophalen, één opvraging per betrokken dossier en één begrensde batch voor die 8 dossiers. Kijk naar het aantal aanroepen, teruggegeven rijen en bytes en de doorlooptijd.
- **Controleer het werkelijke resultaat.** Bekijk bij een ORM ook de gegenereerde SQL. Controleer bij prestatiegevoelige leesroutes het aantal databaseaanroepen, de hoeveelheid teruggestuurde gegevens en het uitvoeringsplan met een representatief datavolume. Kies indexen op basis van hoe de toepassing zoekt, koppelt en sorteert.

Een dossierlijst haalt bijvoorbeeld per pagina het dossiernummer, de status en de datum op. Zijn aantallen bijlagen zichtbaar in de lijst, haal die dan op als telling in de query of in één batch voor de hele pagina. Laad de inhoud van een bijlage wanneer die wordt geopend.

Stem bij schermen de projectie, paginagrootte en maximale respons af op het [gegevensbudget van de UI](README-ui-ontwerp.md#welke-gegevens-mag-de-ui-ophalen).

### Verplichte SQL-optimalisatiecheck vóór oplevering

Doe deze check na de eerste werkende implementatie en vóór de definitieve tests. Volg de gewijzigde route via de normale ingang. Neem de geraakte hoofd-, fout- en herstelpaden mee, inclusief SQL uit gedeelde code, een ORM of vervolgverwerking.

1. **Breng het uitgevoerde SQL-werk in kaart.** Bekijk de statements die de route werkelijk uitvoert, inclusief gegenereerde SQL. Tel de lees- en schrijfaanroepen voor één taak en, waar van toepassing, voor een representatieve batch. Kijk welke aanroepen door lussen, vervolgqueries of herhaling oplopen.
2. **Begrens wat je leest.** Volg de gelezen data tot het punt waar ze nodig is voor een beslissing, uitvoer of herstel. Haal de daarvoor benodigde rijen, kolommen en relaties op. Laat SQL filteren, tellen en pagineren waar dat past. Laad grote of optionele gegevens pas op het pad dat ze nodig heeft.
3. **Begrens wat je schrijft.** Werk alleen de rijen en velden bij die moeten veranderen. Vermijd identieke herschrijvingen, onnodige tussenopslag en een databaseaanroep per rij als een gerichte batch volstaat. Behoud transacties, controles op gelijktijdige wijzigingen en gegevens die nodig zijn voor audit en herstel.
4. **Maak de SQL zelf efficiënter.** Bundel herhaalde of opeenvolgende aanroepen die veilig samen kunnen. Vergelijk bij twijfel één query met enkele gerichte queries of batches. Weeg aanroepen, teruggegeven rijen en bytes, SQL-werk en lockduur samen. Bekijk bij trage of zwaar gebruikte queries het uitvoeringsplan en controleer filters, joins en indexgebruik.
5. **Verifieer en rapporteer.** Voer de concrete verbeteringen binnen de opdracht door. Vergelijk bij een relevante wijziging vóór en na met dezelfde invoer, een representatief volume en dezelfde omstandigheden. Geef waar relevant het aantal aanroepen, de hoeveelheid gelezen en geschreven data en de doorlooptijd. Controleer dat uitkomst, bevoegdheden, consistentie en herstelgedrag kloppen. Vermeld welk bewijs nog ontbreekt als een meting niet mogelijk was.

### Databasebelasting en cache

- **Hergebruik eerst binnen een taak of batch.** Haal gedeelde instellingen of referentiegegevens één keer gericht op. Overweeg een gedeelde cache als opvragingen tussen taken terugkeren en de gegevens stabiel genoeg zijn of een betrouwbaar geldigheidskenmerk hebben.
- **Leg geldigheid, toegang en omvang vast.** De database of het bronsysteem blijft leidend. Neem in de sleutel alleen kenmerken op die nodig zijn, zoals bronversie en waar van toepassing klant- of bevoegdheidscontext. Begrens het aantal waarden of de omvang en de bewaartijd. Leg vast wat waarden ongeldig maakt, hoe dat tussen processen doorwerkt en hoe je gelijktijdige missers behandelt. Controleer actuele dossierstatus of bevoegdheden bij de handeling die ervan afhangt, als een verouderde waarde een verkeerde bewerking kan veroorzaken.
- **Meet besparing en gedrag bij een cachemisser.** Controleer databaseaanroepen, queryduur en waar relevant verbruik of kosten bij een representatieve reeks. Meet ook hoeveel aanvragen de cache bedient en of tijdelijk veel misses samen de database overbelasten. Weeg de besparing af tegen het geheugengebruik van de toepassing en de kosten van eventuele cache-infrastructuur. [Prestaties, geheugen en caching](README-codeontwerp.md#prestaties-geheugen-en-caching)

### Prestaties vóór en na uitrol

Kies bij een wijziging met merkbare risico’s voor prestaties vooraf wat je vergelijkt. Denk aan queryduur, het aantal databaseaanroepen, lockwachttijd, deadlocks of wachtrijgroei, afhankelijk van wat de wijziging kan raken. Leg een uitgangsmeting vast, vergelijk na uitrol op een vergelijkbare belasting en spreek af bij welke afwijking je ingrijpt.

## Databasecheck voor efficiënt lezen en herstelpunten

Gebruik deze check voor het SQL-, cache- en opslagdeel van de [ontwerpcheck voor prestaties en herstel](README-codeontwerp.md#ontwerpcheck-voor-prestaties-en-herstel). Leg per taak en per representatieve batch de verwachte databaseaanroepen, teruggegeven rijen en bytes, schrijfoperaties en transacties vast. Onderbouw de keuze met de afspraken voor [queries en indexen](#queries-en-indexen), [transacties](#transacties-en-gelijktijdigheid) en [cache](#databasebelasting-en-cache). Leg daarnaast de benodigde herstelpunten vast.

### Bewaar het bestand en alleen bruikbare herstelpunten

- **Beheer één duurzame versie van het origineel.** Hergebruik bestaande duurzame opslag of bewaar het bestand daar één keer. In de taakregistratie staan de bestandsreferentie, de relevante versie en de kleine hoeveelheid metadata die verwerking of herstel nodig heeft. Geef de wachtrij alleen de taak-ID en eventueel de verwijzing of metadata die de consumer nodig heeft. [Azure Architecture Center — Claim Check](https://learn.microsoft.com/en-us/azure/architecture/patterns/claim-check)
- **Leg voortgang vast op momenten die het vervolg veranderen.** Voor OCR zijn dat bijvoorbeeld duurzame acceptatie, een bekende externe opdracht, een duurzaam resultaat en een definitieve fout. Bundel gegevens die op hetzelfde moment horen. Bij een herstart moet een worker kunnen vaststellen welke stap veilig kan worden overgeslagen of opnieuw kan worden gedaan. Bewaar voortgang per pagina of tijdelijk resultaat alleen wanneer het voor de gebruiker of het herstel aantoonbaar nodig is.
- **Regel overdrachten tussen bestand, SQL en wachtrij.** Bepaal wat er gebeurt met een opgeslagen bestand waarvoor de taakregistratie faalt en met een taak die naar ontbrekende invoer verwijst. Als taakregistratie en de opdracht tot publicatie samen moeten slagen, kan een **Transactional Outbox** beide in één SQL-transactie vastleggen. De publicatie volgt daarna. Houd rekening met herlevering. Stem bewaartermijnen en opruiming af op nog uitvoerbare taken, retries en bevoegdheden. [Chris Richardson — Transactional Outbox](https://microservices.io/patterns/data/transactional-outbox.html)

## Migraties en bestaande gegevens

- **Ontwerp de overgang per release.** Bepaal welke uitgebrachte schema’s of al toegepaste migraties het vertrekpunt zijn. Bundel migraties die nog nergens zijn toegepast en alleen voor interne tussenontwerpen nodig waren tot één plan voor de overgang naar het definitieve schema. Behoud toegepaste migraties als geschiedenis en corrigeer die zo nodig met een volgende migratie.
- **Kies de stappen die de uitrol vraagt.** Eén releaseovergang kan meerdere operationele stappen bevatten, zoals kolommen toevoegen, bestaande records omzetten en oude kolommen opruimen zodra alle aanroepers zijn overgeschakeld. Leg vast welke oude en nieuwe applicatieversies tijdens die stappen tegelijk mogen draaien. [Compatibiliteit per release](README-codeontwerp.md#compatibiliteit-per-release)
- **Plan onderbreking en herstel.** Leg bij risicovolle migraties vast wat er gebeurt als een stap halverwege stopt. Maak grote conversies waar nodig hervatbaar in batches, met herkenbare voortgang en stappen die veilig opnieuw kunnen worden uitgevoerd. Bepaal vooraf hoe je na een mislukte stap hervat, vooruit herstelt of zo nodig terugkeert naar een herstelpunt.
- **Verifieer de volledige releaseovergang.** Test de migratie vanuit elke ondersteunde beginsituatie met representatieve bestaande gegevens. Controleer na afloop of alle bedoelde records zijn verwerkt en of relaties en gegevensregels kloppen. Kies controles die ontbrekende, dubbele of verkeerd gekoppelde records zichtbaar maken.

- **Neem databankrechten mee in de migratie.** Leg vast welke applicatie-identiteit welke tabel, view of procedure gebruikt en welke bewerking daarop nodig is. Neem wijzigingen in rollen en toekenningen op in de juiste volgorde ten opzichte van schemawijzigingen en applicatiestart. Controleer de effectieve rechten met de identiteit van de draaiende applicatie of worker. Zie [rechten en afhankelijkheden bij installatie en migratie](README-codeontwerp.md#rechten-en-afhankelijkheden-bij-installatie-en-migratie).

### Contentcontrole bij de releaseovergang

Gebruik deze check als de [contentcontrole vóór release](README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release) laat zien dat een databasepad geraakt wordt. Neem de relevante databasetoestand en toegepaste migraties in de doelomgeving als vertrekpunt. Toets of de geplande stappen passen bij de oude gegevens en bij wat de nieuwe versie verwacht.

- **Volg de gegevens per geraakt type content.** Leg vast waar ze vóór en na de upgrade staan, welke omzetting nodig is en hoe oude statussen, records, verwijzingen en bijlagen worden meegenomen. Controleer de volgorde van schemawijzigingen, dataconversie en opruimstappen.
- **Toets volledigheid en samenhang.** Verifieer een noodzakelijke migratie of omzetting op een representatieve testdatabase volgens de [toestemmingsregels voor databasewerk](#gegevens-wijzigen-via-de-applicatie). Als toestemming of testbewijs ontbreekt, meld dat als open punt bij de releasecontrole. Vergelijk relevante aantallen én de betrokken sleutels en relaties vóór en na de upgrade. Zoek gericht naar ontbrekende, dubbele, verkeerd gekoppelde of achtergebleven content. Bekijk ook verwijzingen naar bestanden buiten de database, waar van toepassing.
- **Toets toegang vanuit de applicatie.** Controleer met de releasekandidaat of bestaande content via de normale zoek-, lees- en verwerkingspaden bereikbaar is. Leg de gebruikte uitgangssituatie, de geteste migratiestappen en de uitkomsten vast. Pas bij een open bevinding of ontbrekend bewijs de [verplichte contentcontrole vóór elke release](README-codeontwerp.md#verplichte-contentcontrole-vóór-elke-release) toe.

## Voorbeeld met één inschrijving per deelnemer

Voor elk evenement mag een deelnemer zich één keer inschrijven. De tabel `inschrijvingen` heeft één rij per inschrijving, vreemde sleutels naar het evenement en de deelnemer, en een `UNIQUE`-constraint op `(evenement_id, deelnemer_id)`. Als de tabel al bestaat, controleer je vóór de migratie op dubbele inschrijvingen en bepaal je hoe je die behandelt.

In de code beheert de inschrijfmodule de actie en vertaalt ze een overtreding van deze specifieke constraint naar de melding ‘Je bent al ingeschreven’. Verifieer met twee gelijktijdige verzoeken voor dezelfde deelnemer dat er één inschrijving wordt opgeslagen en dat het andere verzoek de bedoelde melding krijgt.
