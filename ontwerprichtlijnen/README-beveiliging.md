# Beveiliging

Beveiliging hoort op de plek waar een handeling wordt uitgevoerd. Controleer invoer en bevoegdheden aan de serverkant, ook voor het specifieke document, record of account. Laat de interface alleen de gegevens ontvangen die voor de taak nodig zijn en die de gebruiker mag zien. Houd wachtwoorden, sleutels en tokens buiten UI-responsen, logbestanden, foutmeldingen en telemetrie. [UI-ontwerp: wachtwoorden en andere geheimen](README-ui-ontwerp.md#wachtwoorden-en-andere-geheimen)

Gebruik bij nieuwe of gewijzigde koppelingen ook de [ontwerpcheck voor integraties](README-integratieontwerp.md#verplichte-ontwerpcheck-voor-ai).

## Verplicht beveiligingsprofiel per applicatie

Leg in het beveiligingsdeel van het lokale [applicatieprofiel](README-codeontwerp.md#verplicht-applicatieprofiel) vast welk beveiligingsniveau en welke eisen gelden. Maak deze keuze per applicatie of zelfstandig draaiend onderdeel. Een webapp, API, achtergrondworker, desktopapp en apparaat binnen dezelfde oplossing kunnen verschillende bevoegdheden en risico’s hebben. Benoem ook de gezamenlijke grenzen, bijvoorbeeld de overdracht van gegevens van een webapp naar een worker.

Gebruik bij een ontbrekende afspraak of gewijzigd risico de [werkwijze voor het lokale applicatieprofiel](README-codeontwerp.md#verplicht-applicatieprofiel). Gebruik de vragen hieronder om vast te stellen welk beveiligingsdoel, welke eisen en welke toetsing nodig zijn. Als details over de beveiliging gevoelig zijn, verwijs dan naar de daarvoor bedoelde beveiligde documentatie.

### Vaste vragen

1. **Wat beschermen we?** Welke gegevens, geheimen, functies en apparaten zijn betrokken en wat is de impact van inzage, wijziging, verlies of uitval?
2. **Wie krijgt toegang?** Welke gebruikers, beheerders, diensten en AI-processen gebruiken het onderdeel? Waar zijn grenzen tussen accounts, klanten, apparaten en omgevingen?
3. **Waar draait en communiceert het?** Welke ingangen zijn bereikbaar via internet, lokaal netwerk, browser, bestanden of integraties? Waar passeren gegevens en bevoegdheden een grens tussen onderdelen?
4. **Welke eisen gelden?** Welke standaard en versie gebruiken we, welk niveau of welke concrete eisen spreken we af, en welke aanvullende contractuele of interne eisen zijn bevestigd?
5. **Welke maatregelen zijn nodig?** Leg de afspraken vast over authenticatie, rechten, opslag en transport, logging, updates en herstel. Benoem de risico’s die boven op de basismaatregelen aandacht nodig hebben.
6. **Hoe toetsen we dit?** Bepaal welke tests, reviews of externe toetsing nodig zijn, wie open bevindingen beoordeelt en welk bewijs bij een wijziging of release wordt vastgelegd.

### Standaarden en toepassing

| Onderdeel | Referentie en toepassing |
| --- | --- |
| Webapplicatie of web-API | Gebruik **OWASP ASVS** als referentie voor toetsbare technische beveiligingseisen. Leg de versie, het gekozen verificatieniveau of de toepasselijke eisen, en de scope vast. Een verwijzing naar een standaard geeft het ontwerpdoel aan. Onderbouw eventuele nalevingsclaims met de uitgevoerde verificatie. |
| Apparaat of embedded onderdeel | Gebruik **NISTIR 8259A** als referentie voor apparaatbeveiliging. Beoordeel onder meer identificatie, configuratie, toegangsbeperking, gegevensbescherming en software-updates. Beoordeel een bijbehorende webinterface of API ook op haar eigen risico’s. |
| Ontwikkeling, wijzigingen en releases | Gebruik **NIST SSDF** als referentie om beveiliging in ontwerp, implementatie, verificatie en onderhoud op te nemen. |

Een lokale apparaatapp kan de verificatie bijvoorbeeld concentreren op koppelen, beheertoegang, geheimen en veilige updates. Een dossierapp met gevoelige documenten en verschillende gebruikersorganisaties vraagt doorgaans meer bewijs rond gegevensscheiding, toegang per dossier, exports en auditlogging. Stel het doel voor beide vast op basis van hun blootstelling en mogelijke gevolgen.

Bronnen voor de keuze en toetsing. [OWASP ASVS](https://owasp.org/projects/asvs) · [NISTIR 8259A — IoT Core Device Baseline](https://csrc.nist.gov/pubs/ir/8259/a/final) · [NIST SSDF](https://csrc.nist.gov/pubs/sp/800/218/final)

## Basismaatregelen bij ontwerp en code

Pas [één oplossing voor vergelijkbare gevallen](AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen) toe op alle ingangen met dezelfde bevoegdheden, invoervoorwaarden en gegevensgrenzen. Toets bij verschillende rollen of toegangsgrenzen de daarvoor geldende regels afzonderlijk.

- **Controleer bevoegdheden bij de actie.** Stel vast wie de gebruiker of dienst is en controleer bij iedere beschermde handeling of die actor toegang heeft tot het specifieke record, bestand of apparaat. Pas de juiste klant- of accountgrens toe in de gegevensopvraging. Behandel de interface, routeparameters en meegestuurde velden als invoer die de actor kan aanpassen.
- **Valideer invoer aan de grens waar die wordt verwerkt.** Gebruik expliciete invoer- en uitvoermodellen en sta alleen velden toe die de actie mag wijzigen. Gebruik geparameteriseerde SQL en veilige uitvoercodering. Beperk en controleer uploads op type, grootte, inhoud waar van toepassing en toegang. Beoordeel bij externe opvragingen en redirects welke bestemmingen zijn toegestaan. Toets bij webwijzigingen de toepasselijke eisen voor scripts, sessies en verzoeken die gegevens wijzigen.
- **Beperk rechten en blootstelling.** Geef diensten en achtergrondtaken alleen de bevoegdheden die ze nodig hebben. Gebruik veilige configuratie en transport volgens het profiel. Bewaar en retourneer alleen gegevens die nodig zijn. Registreer beveiligingsrelevante gebeurtenissen met veilige identificatie, zoals een taak-, leverings- of correlatie-ID. Houd wachtwoorden, sleutels, tokens en andere geheimen altijd buiten logs, foutmeldingen en telemetrie. Neem overige gevoelige inhoud alleen op als dit nodig én volgens het beveiligingsprofiel toegestaan is. Beperk die inhoud en bescherm de toegang.
- **Bescherm onderhoud en wijzigingen.** Gebruik onderhouden dependencies en de afgesproken update- en releaseprocedure. Volg bij bestaande gegevens de [afspraken over wijzigingen via de applicatie](README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie).

## Verplichte validatie van velden en bestanden

- **Elk invoerveld heeft een contract.** Valideer serverzijdig ieder veld dat via een formulier, route, query, API, import of bericht binnenkomt. Gebruik een expliciet invoermodel met toegestane velden. Leg per veld vast of het verplicht is, welk type, formaat, bereik en welke lengte passen en welke combinaties geldig zijn. Ook optionele velden worden gevalideerd zodra ze zijn aangeleverd. De browser mag sneller feedback geven. De ontvangende code dwingt de grens af.
- **Normaliseer gericht en valideer de uitkomst.** Gebruik alleen afgesproken omzettingen, bijvoorbeeld omringende spaties verwijderen bij een referentienummer. Laat betekenisvolle vrije tekst intact. Weiger ongeldige invoer met een begrijpelijke fout vóór opslag of vervolgwerk. Bescherm de uitvoer afzonderlijk volgens rij 5 van de [beveiligingscontrole](#minimale-beveiligingscontrole-per-wijziging).
- **Elke bestandsopdracht heeft eigen controles.** Controleer bij upload, import, conversie, preview, uitlezen en downloaden de rechten op de actie en op het specifieke bestand. Valideer bij ontvangst de toegestane grootte, het werkelijke formaat en de vereiste structuur. Leid opslag- en leespaden af uit door de applicatie beheerde identificatie. Controleer bij doorvoer naar een parser of dienst dat de taak en het bestand nog onder de juiste context vallen. Een afgewezen bestand krijgt een zichtbare fout en gaat niet door naar OCR of een andere vervolgstap.

Bronnen. [OWASP — Input Validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) · [OWASP — File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

## Klantgegevens afschermen op twee lagen

Bepaal de actieve klant aan de serverkant uit de geverifieerde identiteit en het klantlidmaatschap. Behandel een klant-ID uit URL, formulier, header of bericht uitsluitend als een gevraagde selectie die tegen die rechten wordt gecontroleerd. Zonder geldige klantcontext geeft een klantgebonden pad geen toegang en draait het geen algemene query.

1. **Applicatielaag.** Controleer bij de serverroute of service of deze actor de actie voor deze klant en dit object mag uitvoeren. Dit geldt ook voor downloads, exports, zoekroutes en taken die later door een worker worden afgehandeld.
2. **Gegevenslaag.** Dwing de klantgrens ook af waar klantdata wordt gelezen, gewijzigd of uitgegeven. Gebruik waar de architectuur dat ondersteunt een onafhankelijke grens, zoals database-row-level security voor lezen én schrijven, klantgebonden opslagrechten of gescheiden opslag. Een tweede aanroep van dezelfde applicatiefilter levert geen onafhankelijke bescherming. Leg vast welke tweede grens geldt en meld aan de eigenaar als die voor een geraakt klantpad niet haalbaar is.

Trek de geverifieerde klantcontext door naar caches, zoekindexen, bestanden, exportbestemmingen en wachtrijen. Maak toegang over klantgrenzen heen een expliciete, apart geautoriseerde en controleerbare beheerroute. Gebruik voor normale klantafhandeling een uitvoeridentiteit die de gegevensgrens niet kan omzeilen.

Test met twee klanten. Verifieer dat klant X via de normale route alleen eigen gegevens leest of wijzigt en geen gegevens of beschermde metadata van klant Y krijgt. Test de tweede laag ook afzonderlijk met de gewone uitvoerrechten, bijvoorbeeld via een bestaande integratietest die aantoont dat een opvraging zonder applicatiefilter nog steeds door de gegevenslaag tot klant X beperkt blijft. Controleer ook dat een ontbrekende klantcontext geen klantdata oplevert.

Bronnen. [OWASP — Multi-Tenant Application Security](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html) · [Microsoft — Row-Level Security in SQL Server](https://learn.microsoft.com/en-us/sql/relational-databases/security/row-level-security?view=sql-server-ver17)

## Verplichte beveiligingscheck vóór implementatie

Lees vóór implementatie het beveiligingsdeel van het lokale applicatieprofiel en bepaal welke grenzen de wijziging raakt. Voer de check uit bij een nieuwe of gewijzigde ingang, koppeling, bevoegdheid, gegevensstroom, runtimeconfiguratie of uitrolroute. Volg de route van actor en invoer via verwerking naar opslag en uitvoer. Leg per geraakt punt kort vast **wat bescherming nodig heeft, waar die wordt afgedwongen, wat er gebeurt bij uitval of ontbrekende context en hoe je dat aantoont**. Als geen beveiligingsgrens verandert, volstaat een korte motivering. Leg open ontwerpkeuzes met merkbare gevolgen voor volgens de [AI-werkinstructies](AI-werkinstructies.md#doel-scope-en-verificatie).

| Onderdeel | Wat vóór implementatie vastligt |
| --- | --- |
| **Veilige standaardinstellingen** | Bepaal welke ingangen, poorten en gegevens van buiten of op het lokale netwerk bereikbaar mogen zijn. Houd beheer, debugfuncties en testaccounts standaard uit of afgeschermd. Gebruik individuele of per installatie uitgegeven inloggegevens. Controleer identiteit en rechten ook tussen onderdelen. |
| **Identiteit, beheer en accountherstel** | Hergebruik waar passend de bestaande identiteitsprovider. Eis phishingbestendige MFA voor online beheeraccounts. Leg voor gevoelige acties vast wanneer herauthenticatie nodig is. Ontwerp ook sessie-intrekking en accountherstel, met bescherming tegen accountovername en een duidelijke route voor het vervangen van authenticatiemiddelen. |
| **Minimale rechten en gegevensbescherming** | Scheid dienstidentiteiten waar webapp, workers, integraties of uitrol verschillende rechten nodig hebben. Leg per identiteit vast wat ze mag lezen, wijzigen en versturen. Werk klantgrenzen uit volgens de [afscherming op twee lagen](#klantgegevens-afschermen-op-twee-lagen). Leg voor gevoelige gegevens ook opslag, bewaartermijn, verwijdering en intrekking of rotatie van toegangsgegevens vast. |
| **Kwetsbaarheden en beveiligingsupdates** | Leg vast wie meldingen en relevante adviezen volgt, welke versies en dependencies in gebruik zijn en hoe een getroffen onderdeel tijdelijk wordt afgeschermd of uitgeschakeld. Bepaal hoe je een urgente patch veilig uitrolt en de actieve versie verifieert. Geef bereikbare, actief misbruikte kwetsbaarheden voorrang. Leg voor verspreide code en firmware de controle op herkomst en integriteit van updates vast. |
| **Detectie, ingrijpen en herstel** | Bepaal welke gebeurtenissen een signaal geven, wie opvolgt en hoe sessies, sleutels of koppelingen worden ingetrokken. Houd voor kritieke data een herstelkopie aan die gewone productie-identiteiten niet kunnen verwijderen en leg vast hoe je herstel beproeft. |
| **AI en toolrechten** | Behandel documenten, OCR-tekst, webinhoud en modeluitvoer als onbetrouwbare invoer. Geef een model of AI-tool alleen gegevens en bevoegdheden die bij de taak horen. Laat de applicatie elke toolactie buiten het model toetsen aan gebruiker of dienst, klant en toegestane handeling. Geef leestaken standaard alleen leesrechten en eis expliciete bevestiging bij gevoelige gegevensdeling of moeilijk omkeerbare wijzigingen. Pas dezelfde toegangsgrenzen toe op AI-ontwikkeltools, testgegevens, productiecredentials en uitrolrechten. |

Neem voor iedere geraakte beveiligingsgrens een gerichte test of configuratiecontrole op in het ontwerp. Bij OCR kan de app bijvoorbeeld bewijzen dat de worker alleen het document uit de geautoriseerde taak kan lezen, en dat tekst uit een document geen export of gegevenswijziging kan starten. Verifieer na implementatie de gemaakte keuzes met de [15 controles per wijziging](#minimale-beveiligingscontrole-per-wijziging).

Bronnen. [OWASP Secure by Design](https://owasp.org/projects/secure-by-design-framework?tab=checklist) · [NIST — Authenticatieniveaus](https://pages.nist.gov/800-63-4/sp800-63b/aal/) · [NIST — Secure Software Development Framework](https://csrc.nist.gov/pubs/sp/800/218/final) · [NIST — Incident Response](https://csrc.nist.gov/pubs/sp/800/61/r3/final) · [OWASP — Excessive Agency](https://genai.owasp.org/llm2026/llm032026-excessive-agency/)

## Beveiliging controleren bij wijzigingen

1. **Vóór ontwerp en implementatie.** Voer de [verplichte beveiligingscheck vóór implementatie](#verplichte-beveiligingscheck-vóór-implementatie) uit. [OWASP — Threat Modeling](https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html)
2. **Tijdens het schrijven van code.** Plaats de maatregelen waar de handeling wordt afgedwongen en gebruik de bestaande beveiligingsmechanismen van het platform. Controleer bij wijzigingen rond bijvoorbeeld login, rollen, tokenbeheer of gegevensscheiding de betrokken aanroepers en verwerking op de achtergrond.
3. **Na implementatie en vóór oplevering.** Voer de [minimale beveiligingscontrole per wijziging](#minimale-beveiligingscontrole-per-wijziging) uit als onderdeel van de controle vóór de eindtests. Verifieer geraakte beveiligingsgrenzen in de eindtests.
4. **Vóór een release.** Beoordeel bevindingen tegen het afgesproken profiel en de releasecriteria. Leg beslissingen en bewijs vast. Een open of onbewezen eis telt als open punt en wordt volgens de afgesproken releaseprocedure afgehandeld.

## Minimale beveiligingscontrole per wijziging

Loop na iedere afgeronde software-, dependency- of configuratiewijziging deze vragen langs. Vergelijk met de vorige versie en volg de geraakte route van ingang tot opslag, uitvoer en eventuele vervolgverwerking. Bekijk ook de configuratie die de toegang werkelijk bepaalt, zoals die van een proxy, gateway of host, als de wijziging die grens raakt. Het beveiligingsprofiel bepaalt de aanvullende eisen per applicatie.

Lees de checklist in drie stappen. Bepaal eerst welke ingangen, opgeslagen gegevens, uitgangen en runtime-instellingen de wijziging raakt. Kies vervolgens de toepasselijke rijen, inclusief gedeelde code en alternatieve ingangen. Controleer per gekozen rij het verwachte gedrag én de beschreven weigering, grens of fout. Gebruik de [teststrategie](README-teststrategie.md) en bestaande, toegestane testmiddelen.

| Nr. en controle | Wanneer van toepassing | Concreet bewijs dat Codex zoekt |
| --- | --- | --- |
| **1. Identiteit, sessie en herstel** | Login, tokens, cookies, afmelden of accountherstel verandert. | Geldige identiteit werkt. Ontbrekende, verlopen of ongeldige inloggegevens geven geen toegang. Controleer bij geraakt accountherstel de geldigheidsduur en het eenmalige gebruik. Controleer bij sessiewijzigingen de toepasselijke cookie-instellingen en afmelding. |
| **2. Rechten op functie, object en klant** | Route, actie, filter, bestand, export of worker verandert. | Laat de bevoegde actor de handeling uitvoeren. Controleer dat een niet-aangemelde actor, een onbevoegde rol en een actor van een andere klant het beschermde object niet kunnen lezen of wijzigen, voor zover die grenzen gelden. Controleer de serverroute zelf en toets bij klantdata de [tweede afschermingslaag](#klantgegevens-afschermen-op-twee-lagen) afzonderlijk. |
| **3. Velden, exports en caches** | API-model, zoekresultaat, export, update of cache verandert. | Vergelijk de daadwerkelijke uitvoer met de toegestane velden. Controleer dat extra invoervelden geen beschermde status, rol of eigenaar kunnen wijzigen. Verifieer bij caching dat een andere gebruiker of klant geen eerder opgeslagen privérespons krijgt. |
| **4. Invoervalidatie en normalisatie** | Formulier, API, import, koppeling of wachtrijbericht verandert. | Controleer dat ieder geraakt veld onder de [verplichte validatie](#verplichte-validatie-van-velden-en-bestanden) valt. Toets geldige invoer op de grens, ongeldige invoer net erbuiten en de verwachte fout zonder vervolgactie. |
| **5. XSS, SQL en andere interpretatie** | Invoer belandt in HTML, een preview, een query, commando, template of parser. | Volg de waarde tot waar die geïnterpreteerd wordt. Bevestig contextgebonden uitvoercodering, een veilige DOM-API of een vertrouwde sanitizer voor toegestane HTML. Toon met onschuldige tekst met speciale tekens dat die als inhoud verschijnt. Controleer queryparameters, vaste commando’s met afzonderlijke argumenten en veilige parserinstellingen waar van toepassing. |
| **6. Uploads, verwerking en downloads** | Upload, PDF-preview, archief, OCR of download verandert. | Volg de [verplichte bestandscontroles](#verplichte-validatie-van-velden-en-bestanden). Toets een geldig bestand, een verkeerd type, een beschadigd bestand en de relevante limiet. Controleer bij archieven ook grenzen ná uitpakken en dat bestanden binnen de bedoelde opslaglocatie blijven. |
| **7. Browsergrenzen** | Sessiecookies, cross-origin toegang, formulieren, ingebedde weergave of browserheaders veranderen. | Controleer dat relevante wijzigingsverzoeken met en zonder geldige CSRF-bescherming de verwachte uitkomst krijgen. Verifieer toegestane origins en voor de route geldende headers of browserbeperkingen, bijvoorbeeld voor framing of scriptuitvoering. |
| **8. Uitgaande verbindingen en integratie-input** | URL-opvraging, doorverwijzing, webhook of partnerrespons verandert. | Controleer dat de uitgaande client alleen afgesproken schema’s en bestemmingen gebruikt en dat redirectverwerking die grens bewaart. Gebruik testbestemmingen of een testdubbel voor weigeringen. Valideer herkomst, authenticiteit waar vereist en structuur van binnenkomende integratiegegevens vóór verwerking. |
| **9. Transport en werkelijk bereikbare ingangen** | Routering, proxy, host, API-versie, listener of netwerkconfiguratie verandert. | Vergelijk verwachte en effectieve ingangen, inclusief oude routes, directe backend-ingangen, opslag, debug- en beheerfuncties. Publieke routes met beschermde data of sessies vereisen HTTPS. Als publieke poort 80 dient voor doorverwijzing, geeft die alleen de bedoelde HTTPS-redirect, zonder beschermde inhoud, sessiegegevens of verwerking van acties. Controleer API-transport, certificaatvalidatie en de tussenverbindingen volgens het profiel. |
| **10. Geheimen, cryptografie en opslag** | Wachtwoord, sleutel, opslag, tokenondertekening of versleuteling verandert. | Controleer de bestaande beveiligde sleutelbron, het gebruik van platformmechanismen en toepasselijke opslag- en transportbescherming. Controleer bij wijzigingen aan verificatie dat ongeldige handtekeningen of certificaten worden geweigerd. Bekijk responses, logs, traces en artefacten op geheimen en volg de [commitcontrole](#houd-geheimen-uit-git). |
| **11. Misbruik en resourcegrenzen** | Publieke, kostbare of gevoelige handeling verandert, zoals login, export, upload, OCR of AI. | Controleer relevante limieten voor verzoeken, grootte, parallel werk, herhalingen of kosten. Toets met een kleine, begrensde proef dat de afgesproken limiet leidt tot weigering, uitstel of een gecontroleerde fout. Controleer dat zware verwerking daarna geen nieuw werk aanneemt voor dat verzoek. |
| **12. Procesregels, herhaling en integriteit** | Statusovergang, goedkeuring, webhook, queue, facturering, import of update verandert. | Controleer dat een vereiste vorige stap serverzijdig wordt afgedwongen. Toets waar relevant dat dubbele aflevering of gelijktijdige uitvoering geen dubbel effect heeft en dat een bericht of artefact met een ongeldige integriteitscontrole wordt geweigerd. |
| **13. Foutpaden, logging en signalering** | Foutafhandeling, retries, auditlogs of monitoring verandert. | Test een gecontroleerde fout, bijvoorbeeld een onbereikbare afhankelijkheid. Bij ontbrekende autorisatie-informatie blijft beschermde toegang geweigerd. Controleer dat de ontvanger een bruikbare fout krijgt zonder stacktrace of gevoelige gegevens. Controleer of de verwachte beveiligingsgebeurtenis met een veilige identifier zichtbaar is en of bestaande signalering blijft werken. |
| **14. Configuratie en minimale rechten** | Featureflag, service-identiteit, opslagbeleid, configuratie of uitrol verandert. | Vergelijk de effectieve instellingen per geraakte omgeving. Controleer dat de dienst alleen de afgesproken rechten krijgt, dat debugfuncties en publieke opslag alleen bereikbaar zijn waar expliciet bedoeld, en dat ontbrekende beveiligingsconfiguratie geen onveilige terugval veroorzaakt. |
| **15. Dependencies, build en levering** | Dependency, lockfile, CI-workflow, installatiescript of releaseartefact verandert. | Controleer de herkomst en gewijzigde directe en transitieve dependencies met de bestaande scan of adviesbron. Controleer bij workflows welke code uitvoert met schrijf- of uitrolrechten en of die rechten beperkt blijven. Verifieer de afgesproken integriteitscontrole op het uiteindelijke pakket als de levering verandert. |

**Vastleggen.** Als geen beveiligingsgrens geraakt wordt, noteer kort welke wijziging is bekeken en waarom. Noteer voor relevante controles de rij, de geraakte route of configuratie en het bewijs uit de code, test of draaiende omgeving. Voorbeeld van een oplevernotitie. ‘Rij 2 en 6, dossierdownload. Eigen klant krijgt het bestand. Andere klant en anonieme gebruiker krijgen geen bestand of beschermde metadata. Lokale integratietest geslaagd.’

**Verdiepen.** Gebruik [OWASP ASVS](https://asvs.owasp.org/) voor toetsbare eisen buiten deze lijst en [OWASP Secure Code Review](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Code_Review_Cheat_Sheet.html) voor beoordelingsmethoden. Loop bij een nieuwe publieke route, nieuwe vertrouwensgrens of ingrijpende wijziging rond toegang, betalingen of gevoelige data ook de toepasselijke risico’s uit de [OWASP Top 10:2025](https://top10.owasp.org/2025/) en de [OWASP API Security Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10/) na. Gebruik voor specifieke uitwerking [invoervalidatie](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html), [bestandsuploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [TLS](https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html) en [softwareleveringsketen](https://cheatsheetseries.owasp.org/cheatsheets/Software_Supply_Chain_Security_Cheat_Sheet.html).

Leg per relevante bevinding de route of configuratie, verwachte bescherming, werkelijke uitkomst en mogelijke impact vast. Herstel een nieuwe beveiligingsregressie binnen de opdracht en herhaal de controle. Een bevestigde nieuw geïntroduceerde kwetsbaarheid of ontbrekend vereist bewijs voor een geraakte beveiligingsgrens houdt de release tegen. Leg punten buiten de opdracht voor volgens de [AI-werkinstructies](AI-werkinstructies.md#doel-scope-en-verificatie).

Referenties voor beoordeling en testbewijs. [OWASP — Secure Code Review](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Code_Review_Cheat_Sheet.html) · [NIST SSDF — Code Review en Tests](https://pages.nist.gov/nccoe-devsecops/example-implementation-1-2/appendix-c.html)

## Houd geheimen uit Git

Commit nooit echte wachtwoorden, tokens, API-sleutels, privésleutels, verbindingsstrings met inloggegevens of herstelcodes. Dit geldt ook voor testbestanden, voorbeelden, back-ups, screenshots en gegenereerde uitvoer. Gebruik een geheimenopslag of veilige configuratie die pas tijdens gebruik beschikbaar komt. Gebruik in voorbeelden herkenbare placeholders en synthetische gegevens.

Vóór iedere commit controleert Codex de geselecteerde wijzigingen en het commitbericht. Gebruik een automatische scan van die selectie, met geredigeerde uitvoer. Als de scan iets vindt, ontbreekt of faalt, gaat de commit pas door zodra de oorzaak is opgelost en de controle slaagt. Omzeil de controle niet. Bekijk de selectie ook inhoudelijk, omdat een scanner onbekende geheimen kan missen.

Als een echt geheim al gecommit of gedeeld is, rapporteer de vindplaats zonder de waarde en laat het geheim intrekken of roteren. Beoordeel daarna met de verantwoordelijke waar het nog zichtbaar is en welke opruiming van Git-geschiedenis of externe kopieën nodig is.

## Lokale commitcontrole

Gebruik de versiebeheerde pre-commit-hook van de repository met [Gitleaks](https://github.com/gitleaks/gitleaks). De hooks scannen staged wijzigingen en het commitbericht. De pre-commit-hook blokkeert bekende geheimpaden zoals echte `.env`-bestanden. De scanner vult de standaarddetectie aan met een regel voor letterlijke wachtwoorden en tokens.

Activeer dit per checkout nadat je Gitleaks hebt geïnstalleerd. Controleer vooraf of de checkout al een hook of een andere hookmap gebruikt. Neem een bestaande controle mee in dezelfde hookketen.

```sh
git config --local core.hooksPath "$(git rev-parse --show-toplevel)/.githooks"
```

Als Gitleaks buiten het zoekpad staat, kan de checkout de locatie lokaal vastleggen met de Git-instelling `security.gitleaksPath`. De hook blokkeert een commit als de scanner niet beschikbaar is. Test een nieuwe aansluiting in een tijdelijke repository met synthetische waarden en controleer ook dat een gewone commit slaagt.

Activeer op GitHub push protection waar het repositorytype en abonnement dat ondersteunen. Een lokale Git-hook voert de controle uit in checkouts waarin hij is ingesteld. Voor wijzigingen die via GitHub of via een andere checkout binnenkomen, is aanvullende bescherming op dat kanaal nodig. [GitHub — Push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection)
