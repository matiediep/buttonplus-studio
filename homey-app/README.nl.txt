Breng je dagelijkse bediening samen aan de muur. Ontwerp overzichtelijke pagina’s voor je Button+-panelen, richt de fysieke knoppen in en bekijk nuttige informatie in één oogopslag. Met een gedeelde bibliotheek van schermen en knopmodules geef je iedere kamer een vertrouwde indeling.

Kies apparaten en Flows uit Homey, bekijk je ontwerp en verstuur het naar het gekozen paneel zodra het klaar is. Panelen en actuele waarden werken via het lokale netwerk. Vereist Homey 12.9 of hoger en de Studio-paneelfirmware. Beschikbaar in Nederlands, Engels en Frans.

Eigen Button+ V2-firmware
-------------------------
Studio 0.1.90 kan firmware 0.3.64 via MQTT koppelen. Gebruik handmatig
verbinden met het paneel-IP terwijl de MQTT-koppelmodus openstaat.
Gebruik bij een bestaand Studio-paneel de herstelroute van dat apparaat
om zijn oude Homey-identiteit, ontwerpen en Flows te behouden. Studio
controleert het eerder opgeslagen MAC-adres vóór de brokerwijziging.

Kies en bewerk ontwerpen op dezelfde plek als voorheen. Op paneel plaatsen
activeert de gevalideerde wijzigingen als één ontwerp. Het paneel behoudt
de actieve pagina zolang die nog bestaat. De gewone SVG-afbeelding in de
hoofdschermeditor wordt tijdens het toepassen omgezet naar RGB565 en
meegestuurd. Bij een volgend ontwerp kan Studio de ongewijzigde
afbeelding uit de actieve versie hergebruiken.

De optionele velden onder Eigen firmware gebruiken dezelfde valueId,
colorScale en mediaMap als de firmwarevoorbeelden. Homey pusht gekoppelde
Homey- en MQTT-waarden via de beheerbroker. De Studio-reservekopie blijft
de bewerkbare JSON met onder meer de originele SVG's. Op eigen firmware
kan Herstellen het laatst vervangen Studio-ontwerp opnieuw toepassen.

Lang indrukken en herhalen worden op het paneel herkend. Bestaande
Flow-kaarten behouden hun identiteit. Voor eigen firmware is driedubbel
klikken als apart event beschikbaar. Onderlijnen, uitlijning binnen een
tekstvak en tijdelijke Flow-overschrijvingen van labels, SVG's en
ledkleuren zijn niet beschikbaar op eigen firmware.
