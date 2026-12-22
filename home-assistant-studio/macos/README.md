# Home Assistant Container op een Mac met DHCP

Desktop blijft de lokale webpoort van Home Assistant gebruiken. Publiceer 8123, 49880 en 49881 van de bestaande container uitsluitend op 127.0.0.1, met dezelfde poortnummers. Laat een eventuele lokale HTTPS-proxy op 127.0.0.1 staan. Behoud het bestaande configuratievolume. Gebruik deze optie alleen op een vertrouwd thuisnetwerk.

Installeer het script met Node.js als gebruikersagent met twee argumenten, de LAN-interface (bijvoorbeeld en0) en een eigen schrijfbare map met rechten 0700. Koppel alleen die map als alleen-lezen aan /run/buttonplus-host in de container en stel BUTTONPLUS_HOST_ADDRESS=file in. Het script bevat geen sleutels. Het stuurt de twee beveiligde Studio-poorten door op het private IPv4-adres van de gekozen interface. Bij een netwerkonderbreking stopt de doorgifte. De webpoorten blijven lokaal.

De agent controleert de interface elke vijf seconden en publiceert het adres pas na het openen van beide poorten. De integratie leest elke vijftien seconden één klein bestand buiten de eventloop. Alleen een adreswijziging werkt de configuratie bij via Home Assistant. Bij aanvang, een wijziging of een nieuwe koppeling vraagt de integratie Homey via de bestaande beveiligde verbinding het adres te bevestigen. Homey bewaart het adres pas na een geauthenticeerd antwoord en een tweede controle van de koppeling. Mislukte verificatie wordt opnieuw geprobeerd. De oude koppeling blijft zolang behouden.

Dit geldt voor Homey als paneelcontroller. Een rechtstreeks aan Home Assistant gekoppeld fysiek paneel bewaart bij koppelen het adres van de controller. Gebruik daarvoor een stabiel LAN-adres. Er is geen wijziging aan de paneelfirmware of de koppeling van Desktop.

Controleer na installatie de lokale webinterface, de Homey-koppeling en de poortbindingen na een herstart. Om terug te keren, stop de gebruikersagent en herstel de vorige container met hetzelfde volume en de vorige poortbindingen. Laat nooit twee Home Assistant-processen hetzelfde configuratievolume gebruiken.
