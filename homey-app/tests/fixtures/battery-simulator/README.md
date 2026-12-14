# Studio Accusimulator

Deze Homey-testapp biedt twee virtuele thuisaccu’s met instelbaar actueel vermogen, laadpercentage en bruikbare capaciteit.

Installeer vanuit deze map met `homey app install` op een aparte test-Homey. Voeg **Studio Testaccu A** en **Studio Testaccu B** toe via **Studio Accusimulator → Testaccu**. De virtuele accu’s melden zich bij Homey Energy als thuisaccu’s. Stel de meetwaarden in via de instellingen van het apparaat. Een positief vermogen betekent laden. Een negatief vermogen betekent ontladen.

Kies in Button+ Studio bij **Energiebeheer → Accu’s** voor **Automatisch via Energie**. Met de standaardwaarden staat er **1.200 W** laden en **800 W** ontladen. Testaccu A heeft 5 kWh en staat standaard op 68%, en B heeft 10 kWh en staat op 42%. Samen hebben ze 7,6 kWh beschikbaar van 15 kWh bruikbare capaciteit. De detailpagina rondt dat af naar 51%.

Op de test-Homey komen de gesimuleerde metingen ook in Homey Energy terecht.
