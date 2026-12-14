/* Shared by Homey, Desktop and the native Home Assistant sidebar. */
globalThis.StudioQuickStart=(()=>{
 const releases='https://github.com/matiediep/buttonplus-studio/releases';
 const haRepository='https://github.com/matiediep/buttonplus-studio-home-assistant';
 const haInstall='https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&amp;repository=buttonplus-studio-home-assistant&amp;category=integration';
 const homeyTest='https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/';
 const editions={homey:'Homey',desktop:'Button+ Studio Desktop',ha:'Home Assistant'};
 const copy={
  nl:{
   title:'Snelstartgids',guideFor:'Gids voor',
   usbController:['Ga verder in Button+ Studio Desktop','Na installatie van Desktop opent deze knop de USB-wizard voor deze controller.'],
   haUsb:'Gebruik in de Button+ Studio-zijbalk van Home Assistant <strong>Info → Snelstartgids → Ga verder in Button+ Studio Desktop</strong>. Via deze tijdelijke link kun je de firmware via USB installeren en het paneel koppelen zonder zelf een toegangstoken aan te maken.',
   haLink:['Koppel Studio Desktop blijvend',[
    'Open <strong>Configuratie → Koppelingen → Home Assistant</strong> en klik op <strong>Verbinden met Home Assistant…</strong>. Klik op <strong>Zoek Home Assistant</strong> of vul de <strong>Home Assistant URL</strong> handmatig in. Als je het protocol weglaat, vult Studio <code>http://</code> aan. Met deze koppeling kun je je Home Assistant-panelen later in Desktop bekijken en hun editor openen. Kies het volledige HTTPS-adres als het in de lijst staat. Vindt Studio via mDNS geen werkend adres, dan zoekt het ook op poort 8123 op je lokale netwerk.',
    'Open in Home Assistant je beheerdersprofiel via je naam in de zijbalk. Ga naar <strong>Beveiliging → Toegangstokens met lange levensduur → Maak token aan</strong>. Geef het token een naam en kopieer het zodra het verschijnt.',
    'Plak het rechtstreeks in <strong>Toegangstoken</strong> in Studio Desktop en klik op <strong>Verbinden</strong>. Links van de knop staat of de verbinding is gelukt.',
    'Na het verbinden draagt Desktop bestaande zelfstandige panelen automatisch over aan Home Assistant. Home Assistant maakt een eigen startindeling wanneer de Desktop-startindeling ongewijzigd is. Bij een eigen indeling blijven het actieve ontwerp en apart opgeslagen wijzigingen behouden. Zodra het paneel de plaatsing bevestigt, beheert Home Assistant het paneel en bewaart het de indeling.',
   ]],
   connect:['Sluit Button+ aan','Verbind je <strong>Button+ V2</strong> via een USB-C-datakabel met je computer.'],
   download:['Download Button+ Studio Desktop','Installeer en open Button+ Studio Desktop op de computer die via USB is aangesloten. Kies op de openbare releasepagina de DMG voor Mac met Apple Silicon of de Setup-EXE voor Windows x64.'],
   releases:'Desktop-downloads op GitHub',homeyTest:'Open Homey Test',
   firmware:['Installeer de firmware','Ga naar <strong>Panelen → Paneel toevoegen</strong> en kies <strong>Installeren via USB…</strong>. De wizard <strong>Button+ Studio installeren via USB</strong> opent.'],
   backup:'Reservekopie',write:'Firmware schrijven',
   wifi:['Verbind je Button+ met wifi','Laat de USB-kabel aangesloten en zorg dat <strong>Wi-Fi instellen via USB</strong> is aangevinkt. Vul de naam en het wachtwoord van je 2,4 GHz-wifinetwerk in. Gebruik hetzelfde lokale netwerk als je controller. Button+ Studio verbindt het paneel met wifi zodra de firmware is gestart.'],
   starterTitle:'Wacht op de startindeling',
   starter:{
    desktop:'Button+ Studio zet op een nieuw, leeg paneel een startscherm met datum, tijd en paneeltemperatuur. Als de thuislocatie ontbreekt, kies je één keer je woonplaats voor Open-Meteo en Buienradar GPS. Je kunt de indeling aanpassen in Button+ Studio.',
    homey:'Homey maakt en plaatst automatisch een startindeling op een nieuw, leeg paneel. De pagina’s gebruiken beschikbare apparaten en bronnen.',
    ha:'Laat de Button+ Studio-zijbalk open. Button+ Studio maakt en plaatst automatisch een startindeling op een nieuw, leeg paneel met beschikbare entiteiten en bronnen.',
   },
   design:['Maak je eerste ontwerp',[
    'Open de <strong>Bibliotheek</strong>. Maak een ontwerp onder <strong>Grote schermen</strong> en maak je knoppenbalken onder <strong>Knopmodules</strong>.',
    'Maak onder <strong>Pagina’s / sjablonen</strong> een <strong>Vaste pagina</strong> en combineer je hoofdscherm en knoppenbalken.',
    'Open je paneel onder <strong>Panelen</strong>. Voeg de gewenste sjablonen toe via <strong>Pagina / sjabloon toevoegen</strong>.',
    'Trek in het <strong>Paginavlak</strong> een pijl van een knop naar de pagina die die knop moet openen.',
    'Klik op <strong>Plaatsen</strong> en bevestig om je ontwerp naar het paneel te sturen.',
   ]],
   haInstallLink:'Open Button+ Studio in Home Assistant',
   haInstall:'Vanaf Home Assistant 2026.11. Koppel zo nodig je eigen GitHub-account en klik op <strong>Opnieuw proberen</strong>. Kies <strong>Toevoegen → Installeren → Instellen</strong>.',
   haAddFromLink:'Open de Marktplaats in Home Assistant en kies <strong>Toevoegen via link</strong>. Plak deze GitHub-URL',
   haUpdate:'<strong>Bèta</strong>. Open onder <strong>Instellingen → Apparaten en diensten → Marktplaats</strong> de apparaatpagina van Button+ Studio. Schakel de entiteit <strong>Pre-release</strong> in en zet daarna de schakelaar aan. Installeer de update via <strong>Instellingen → Updates</strong> en herstart Home Assistant.',
   homeyUpdate:['Button+ Studio op Homey bijwerken','Homey werkt de app automatisch bij via het kanaal waarop je hem hebt geïnstalleerd. Wil je direct bijwerken? Open de bijbehorende Homey-app-pagina, klik op <strong>Installeren</strong> en kies dezelfde Homey. Voor testversies gebruik je Homey Test.'],
   ready:['Veel plezier!','Probeer de knoppen op je Button+ en pas de pagina’s aan in Button+ Studio.'],
  },
  en:{
   title:'Quick Start',guideFor:'Guide for',
   usbController:['Continue in Button+ Studio Desktop','After installing Desktop, use this button to open the USB wizard for this controller.'],
   haUsb:'In the Home Assistant Button+ Studio sidebar, choose <strong>Info → Quick Start → Continue in Button+ Studio Desktop</strong>. This temporary link lets you install the firmware over USB and pair the panel without creating an access token.',
   haLink:['Keep Studio Desktop connected',[
    'Open <strong>Configuration → Connections → Home Assistant</strong> and click <strong>Connect to Home Assistant…</strong>. Click <strong>Find Home Assistant</strong> or enter the <strong>Home Assistant URL</strong> manually. If you omit the protocol, Studio adds <code>http://</code>. This connection lets you view your Home Assistant panels in Desktop and open their editor later. Select the full HTTPS address if it appears in the list. If mDNS yields no working address, Studio also checks your local network on port 8123.',
    'In Home Assistant, open your administrator profile by clicking your name in the sidebar. Go to <strong>Security → Long-lived access tokens → Create token</strong>. Name the token and copy it when it appears.',
    'Paste it directly into <strong>Access token</strong> in Studio Desktop and click <strong>Connect</strong>. The result appears to the left of the button.',
    'Once connected, Desktop automatically transfers existing standalone panels to Home Assistant. Home Assistant creates its own starter layout when the Desktop starter is unchanged. For a customised layout, the active layout and any separately saved changes are retained. Once the panel confirms deployment, Home Assistant manages the panel and stores the design.',
   ]],
   connect:['Plug in your Button+','Connect your <strong>Button+ V2</strong> to your computer with a USB-C data cable.'],
   download:['Download Button+ Studio Desktop','Install and open Button+ Studio Desktop on the computer connected by USB. On the public release page, choose the DMG for Mac with Apple Silicon or the Setup EXE for Windows x64.'],
   releases:'Desktop downloads on GitHub',homeyTest:'Open Homey Test',
   firmware:['Install the firmware','Go to <strong>Panels → Add panel</strong> and choose <strong>Install via USB…</strong>. The <strong>Install Button+ Studio via USB</strong> wizard opens.'],
   backup:'Back up',write:'Write firmware',
   wifi:['Connect your Button+ to Wi-Fi','Keep the USB cable connected and make sure <strong>Set up Wi-Fi over USB</strong> is checked. Enter the name and password for your 2.4 GHz Wi-Fi network. Use the same local network as your controller. Button+ Studio connects the panel to Wi-Fi after the firmware starts.'],
   starterTitle:'Wait for the starter layout',
   starter:{
    desktop:'Button+ Studio adds a home screen with the date, time and panel temperature to a new, empty panel. If the home location is missing, choose your town once for Open-Meteo and Buienradar GPS. You can edit the layout in Button+ Studio.',
    homey:'Homey automatically creates and deploys a starter layout to a new, empty panel. Pages use available devices and sources.',
    ha:'Keep the Button+ Studio sidebar open. Button+ Studio automatically creates and deploys a starter layout to a new, empty panel using available entities and sources.',
   },
   design:['Create your first design',[
    'Open <strong>Library</strong>. Create a design under <strong>Large screens</strong> and create your button bars under <strong>Button modules</strong>.',
    'Under <strong>Pages / Templates</strong>, create a <strong>Fixed page</strong> and combine your main screen and button bars.',
    'Open your panel under <strong>Panels</strong>. Use <strong>Add Page / Template</strong> to add the templates you want.',
    'In the <strong>Page map</strong>, drag an arrow from a button to the page it should open.',
    'Click <strong>Deploy</strong> and confirm to send your design to the panel.',
   ]],
   haInstallLink:'Open Button+ Studio in Home Assistant',
   haInstall:'Requires Home Assistant 2026.11 or later. If prompted, connect your own GitHub account and select <strong>Try again</strong>. Choose <strong>Add → Install → Set up</strong>.',
   haAddFromLink:'In Home Assistant Marketplace, choose <strong>Add from link</strong> and paste this GitHub URL',
   haUpdate:'<strong>Beta</strong>. Under <strong>Settings → Devices &amp; services → Marketplace</strong>, open the Button+ Studio device page. Enable the <strong>Pre-release</strong> entity, then turn on its switch. Install the update from <strong>Settings → Updates</strong> and restart Home Assistant.',
   homeyUpdate:['Update Button+ Studio on Homey','Homey automatically updates the app on the channel you installed it from. To update immediately, open the matching Homey app listing, select <strong>Install</strong> and choose the same Homey. For prereleases, use Homey Test.'],
   ready:['Enjoy!','Try the buttons on your Button+ and customise your pages in Button+ Studio.'],
  },
  de:{
   title:'Schnellstart',guideFor:'Anleitung für',
   usbController:['In Button+ Studio Desktop fortfahren','Nach der Installation von Desktop öffnet diese Schaltfläche den USB-Assistenten für diesen Controller.'],
   haUsb:'Wähle in der Button+ Studio-Seitenleiste von Home Assistant <strong>Info → Schnellstart → In Button+ Studio Desktop fortfahren</strong>. Über diesen temporären Link kannst du die Firmware per USB installieren und das Panel koppeln, ohne ein Zugriffstoken zu erstellen.',
   haLink:['Studio Desktop dauerhaft verbinden',[
    'Öffne <strong>Konfiguration → Verbindungen → Home Assistant</strong> und klicke auf <strong>Mit Home Assistant verbinden…</strong>. Klicke auf <strong>Home Assistant suchen</strong> oder gib die <strong>Home Assistant URL</strong> manuell ein. Ohne Protokoll ergänzt Studio <code>http://</code>. Mit dieser Verbindung kannst du deine Home-Assistant-Panels später in Desktop anzeigen und ihren Editor öffnen. Wähle die vollständige HTTPS-Adresse aus, wenn sie in der Liste steht. Wenn mDNS keine erreichbare Adresse liefert, sucht Studio auch im lokalen Netzwerk auf Port 8123.',
    'Klicke in der Home-Assistant-Seitenleiste auf deinen Namen, um dein Administratorprofil zu öffnen. Gehe zu <strong>Sicherheit → Langlebige Zugriffstoken → Token erstellen</strong>. Gib dem Token einen Namen und kopiere es, sobald es angezeigt wird.',
    'Füge es direkt in das Feld <strong>Access-Token</strong> in Studio Desktop ein und klicke auf <strong>Anschluss</strong>. Das Ergebnis erscheint links neben der Schaltfläche.',
    'Nach dem Verbinden überträgt Desktop eigenständige Panels automatisch an Home Assistant. Home Assistant ersetzt ein unverändertes Desktop-Startlayout durch sein eigenes. Bei einem eigenen Layout bleiben das aktive Design und separat gespeicherte Änderungen erhalten.',
   ]],
   connect:['Button+ anschließen','Verbinde dein <strong>Button+ V2</strong> per USB-C-Datenkabel mit dem Computer.'],
   download:['Button+ Studio Desktop herunterladen','Installiere und öffne Button+ Studio Desktop auf dem per USB verbundenen Computer. Wähle auf der öffentlichen Release-Seite die DMG für Mac mit Apple Silicon oder die Setup-EXE für Windows x64.'],
   releases:'Desktop-Downloads auf GitHub',homeyTest:'Homey Test öffnen',
   firmware:['Firmware installieren','Gehe zu <strong>Panels → Panel hinzufügen</strong> und wähle <strong>Über USB installieren…</strong>. Der Assistent <strong>Button+ Studio über USB installieren</strong> öffnet sich.'],
   backup:'Sicherung',write:'Firmware schreiben',
   wifi:['Button+ mit dem WLAN verbinden','Lass das USB-Kabel angeschlossen und stelle sicher, dass <strong>Wi-Fi über USB einrichten</strong> aktiviert ist. Gib den Namen und das Passwort deines 2,4-GHz-WLANs ein. Verwende dasselbe lokale Netzwerk wie dein Controller. Button+ Studio verbindet das Panel nach dem Start der Firmware mit dem WLAN.'],
   starterTitle:'Auf das Startlayout warten',
   starter:{
    desktop:'Button+ Studio überträgt auf ein neues, leeres Panel einen Startbildschirm mit Datum, Uhrzeit und Paneltemperatur. Falls der Standort fehlt, wähle einmal deinen Wohnort für Open-Meteo und Buienradar GPS. Du kannst das Layout in Button+ Studio bearbeiten.',
    homey:'Homey erstellt für ein neues, leeres Panel automatisch ein Startlayout und überträgt es. Die Seiten nutzen verfügbare Geräte und Quellen.',
    ha:'Lass die Button+ Studio-Seitenleiste geöffnet. Button+ Studio erstellt für ein neues, leeres Panel automatisch ein Startlayout mit verfügbaren Entitäten und Quellen und überträgt es.',
   },
   design:['Erstelle dein erstes Design',[
    'Öffne die <strong>Bibliothek</strong>. Erstelle ein Design unter <strong>Große Bildschirme</strong> und deine Tastenleisten unter <strong>Tastenmodule</strong>.',
    'Erstelle unter <strong>Seiten/Vorlagen</strong> eine <strong>Feste Seite</strong> und kombiniere deinen Hauptbildschirm mit den Tastenleisten.',
    'Öffne dein Panel unter <strong>Panels</strong>. Füge die gewünschten Vorlagen über <strong>Seite hinzufügen / Template</strong> hinzu.',
    'Ziehe im <strong>Seitenplan</strong> einen Pfeil von einer Taste zu der Seite, die sie öffnen soll.',
    'Klicke auf <strong>Übertragen</strong> und bestätige, um dein Design an das Panel zu senden.',
   ]],
   haInstallLink:'Button+ Studio in Home Assistant öffnen',
   haInstall:'Ab Home Assistant 2026.11. Verbinde bei Bedarf dein eigenes GitHub-Konto und wähle <strong>Erneut versuchen</strong>. Wähle <strong>Hinzufügen → Installieren → Einrichten</strong>.',
   haAddFromLink:'Wähle im Home-Assistant-Marktplatz <strong>Über Link hinzufügen</strong> und füge diese GitHub-URL ein',
   haUpdate:'<strong>Beta</strong>. Öffne unter <strong>Einstellungen → Geräte &amp; Dienste → Marktplatz</strong> die Geräteseite von Button+ Studio. Aktiviere die Entität <strong>Pre-release</strong> und schalte danach den Schalter ein. Installiere das Update unter <strong>Einstellungen → Updates</strong> und starte Home Assistant neu.',
   homeyUpdate:['Button+ Studio auf Homey aktualisieren','Homey aktualisiert die App automatisch über den Installationskanal. Wenn du sofort aktualisieren möchtest, öffne die passende App-Seite, wähle <strong>Installieren</strong> und wähle denselben Homey. Nutze für Vorabversionen Homey Test.'],
   ready:['Panel ausprobieren','Probiere die Tasten deines Button+ aus und passe die Seiten in Button+ Studio an.'],
  },
  es:{
   title:'Inicio rápido',guideFor:'Guía para',
   usbController:['Continuar en Button+ Studio Desktop','Después de instalar Desktop, usa este botón para abrir el asistente USB de este controlador.'],
   haUsb:'En la barra lateral de Button+ Studio en Home Assistant, elige <strong>Info → Inicio rápido → Continuar en Button+ Studio Desktop</strong>. Con este enlace temporal puedes instalar el firmware por USB y vincular el panel sin crear un token de acceso.',
   haLink:['Mantén Studio Desktop conectado',[
    'Abre <strong>Configuración → Conexiones → Home Assistant</strong> y haz clic en <strong>Conectar con Home Assistant…</strong>. Pulsa <strong>Buscar Home Assistant</strong> o introduce la <strong>URL Home Assistant</strong> manualmente. Si omites el protocolo, Studio añade <code>http://</code>. Con esta conexión podrás consultar tus paneles de Home Assistant en Desktop y abrir su editor más adelante. Selecciona la dirección HTTPS completa si aparece en la lista. Si mDNS no encuentra una dirección accesible, Studio también busca en tu red local en el puerto 8123.',
    'En Home Assistant, haz clic en tu nombre en la barra lateral para abrir tu perfil de administrador. Ve a <strong>Seguridad → Tokens de acceso de larga duración → Crear token</strong>. Dale un nombre al token y cópialo cuando aparezca.',
    'Pégalo directamente en <strong>Acceso a la ficha</strong> en Studio Desktop y haz clic en <strong>Conectar</strong>. El resultado aparece a la izquierda del botón.',
    'Al conectar, Desktop transfiere automáticamente los paneles independientes a Home Assistant. Home Assistant sustituye el diseño inicial de Desktop si sigue intacto y conserva los diseños personalizados y los cambios guardados por separado.',
   ]],
   connect:['Conecta tu Button+','Conecta tu <strong>Button+ V2</strong> al ordenador con un cable de datos USB-C.'],
   download:['Descarga Button+ Studio Desktop','Instala y abre Button+ Studio Desktop en el ordenador conectado por USB. En la página pública de versiones, elige el DMG para Mac con Apple Silicon o el instalador EXE para Windows x64.'],
   releases:'Descargas de Desktop en GitHub',homeyTest:'Abrir Homey Test',
   firmware:['Instala el firmware','Ve a <strong>Paneles → Añadir panel</strong> y elige <strong>Instalar por USB…</strong>. Se abre el asistente <strong>Instalar Button+ Studio por USB</strong>.'],
   backup:'Copia de seguridad',write:'Escribir firmware',
   wifi:['Conecta tu Button+ a la red wifi','Mantén conectado el cable USB y asegúrate de que <strong>Configurar Wi-Fi sobre USB</strong> esté marcado. Introduce el nombre y la contraseña de tu red wifi de 2,4 GHz. Usa la misma red local que tu controlador. Button+ Studio conecta el panel a la red wifi cuando se inicia el firmware.'],
   starterTitle:'Espera al diseño inicial',
   starter:{
    desktop:'Button+ Studio añade a un panel nuevo y vacío una pantalla de inicio con la fecha, la hora y la temperatura del panel. Si falta la ubicación, elige tu localidad una vez para Open-Meteo y Buienradar GPS. Puedes editar el diseño en Button+ Studio.',
    homey:'Homey crea y aplica automáticamente un diseño inicial en un panel nuevo y vacío. Las páginas usan los dispositivos y las fuentes disponibles.',
    ha:'Mantén abierta la barra lateral de Button+ Studio. Button+ Studio crea y aplica automáticamente un diseño inicial en un panel nuevo y vacío con las entidades y fuentes disponibles.',
   },
   design:['Crea tu primer diseño',[
    'Abre la <strong>Biblioteca</strong>. Crea un diseño en <strong>Pantallas grandes</strong> y las barras de botones en <strong>Módulos de botones</strong>.',
    'En <strong>Páginas / Plantillas</strong>, crea una <strong>Página fija</strong> y combina tu pantalla principal con las barras de botones.',
    'Abre tu panel en <strong>Paneles</strong>. Elige <strong>Agregar página / Plantilla</strong> para añadir las plantillas que quieras.',
    'En <strong>Página</strong>, arrastra una flecha desde un botón hasta la página que debe abrir.',
    'Haz clic en <strong>Enviar al panel</strong> y confirma para enviar el diseño.',
   ]],
   haInstallLink:'Abrir Button+ Studio en Home Assistant',
   haInstall:'Requiere Home Assistant 2026.11 o posterior. Si se solicita, conecta tu propia cuenta de GitHub y elige <strong>Reintentar</strong>. Elige <strong>Añadir → Instalar → Configurar</strong>.',
   haAddFromLink:'En el Marketplace de Home Assistant, elige <strong>Añadir mediante enlace</strong> y pega esta URL de GitHub',
   haUpdate:'<strong>Beta</strong>. Abre la página del dispositivo Button+ Studio en <strong>Ajustes → Dispositivos y servicios → Marketplace</strong>. Habilita la entidad <strong>Pre-release</strong> y después activa el interruptor. Instala la actualización desde <strong>Ajustes → Actualizaciones</strong> y reinicia Home Assistant.',
   homeyUpdate:['Actualiza Button+ Studio en Homey','Homey actualiza automáticamente la app a través del canal desde el que la instalaste. Para actualizarla de inmediato, abre la ficha correspondiente de Homey, selecciona <strong>Instalar</strong> y elige el mismo Homey. Para las versiones preliminares, usa Homey Test.'],
   ready:['Prueba el panel','Prueba los botones de tu Button+ y personaliza las páginas en Button+ Studio.'],
  },
 };
 const usbCopy={
  nl:{
   open:'Open Button+ Studio Desktop', close:'Sluiten',
   paste:'USB-installatielink plakken…', linkLabel:'USB-installatielink',
   homey:'Start de eerste USB-installatie voor deze Homey.',
   ha:'Start de eerste USB-installatie voor deze Home Assistant.',
   hint:'Opent Desktop niet? Kopieer de link en kies in de USB-wizard van Desktop ‘USB-installatielink plakken…’. De link is vijf minuten geldig.',
  },
  en:{
   open:'Open Button+ Studio Desktop', close:'Close',
   paste:'Paste USB installation link…', linkLabel:'USB installation link',
   homey:'Start the first USB installation for this Homey.',
   ha:'Start the first USB installation for this Home Assistant.',
   hint:'If Desktop does not open, copy the link and choose “Paste USB installation link…” in the Desktop USB wizard. The link is valid for five minutes.',
  },
  de:{
   open:'Button+ Studio Desktop öffnen', close:'Schließen',
   paste:'USB-Installationslink einfügen…', linkLabel:'USB-Installationslink',
   homey:'Starte die erste USB-Installation für diesen Homey.',
   ha:'Starte die erste USB-Installation für diese Home-Assistant-Instanz.',
   hint:'Falls Desktop sich nicht öffnet, kopiere den Link und wähle im Desktop-USB-Assistenten „USB-Installationslink einfügen…“. Der Link ist fünf Minuten gültig.',
  },
  es:{
   open:'Abrir Button+ Studio Desktop', close:'Cerrar',
   paste:'Pegar enlace de instalación USB…', linkLabel:'Enlace de instalación USB',
   homey:'Inicia la primera instalación por USB para este Homey.',
   ha:'Inicia la primera instalación por USB para esta instancia de Home Assistant.',
   hint:'Si Desktop no se abre, copia el enlace y elige «Pegar enlace de instalación USB…» en el asistente USB de Desktop. El enlace es válido durante cinco minutos.',
  },
 };
 function resolveLanguage(...locales){
  for(const locale of locales){
   if(typeof locale!=='string')continue;
   const language=locale.trim().toLowerCase().split(/[-_]/,1)[0];
   if(Object.hasOwn(copy,language))return language;
  }
  return 'en';
 }
 function usbDialog(language,controller){
  const d=usbCopy[resolveLanguage(language)];
  return {title:d.open,subtitle:d[controller],hint:d.hint,close:d.close,paste:d.paste,linkLabel:d.linkLabel};
 }
 function usbHandoff(language,controller,link,escape){
  const copy=usbDialog(language,controller);
  return {...copy,body:`<p><a class="quick-start-download" href="${escape(link)}">${escape(copy.title)}</a></p>
   <p>${escape(copy.hint)}</p>
   <label class="field"><span>${escape(copy.linkLabel)}</span><input readonly value="${escape(link)}" autocomplete="off"></label>`};
 }
 const external='target="_blank" rel="noopener noreferrer"';
 const art=(kind,html)=>`<div class="quick-start-art quick-start-${kind}" aria-hidden="true">${html}</div>`;
 const panelArt=art('panel','<span></span><i></i><i></i>');
 function view(hostEdition,language,desktopEdition='desktop'){
  const desktop=hostEdition==='desktop';
  const edition=desktop&&Object.hasOwn(editions,desktopEdition)?desktopEdition:hostEdition;
  const lang=resolveLanguage(language);
  const d=copy[lang];
  const ha=edition==='ha';
  const step=([heading,body],visual='',extra='')=>{
   const content=Array.isArray(body)?
    `<ol class="quick-start-design-steps">${body.map(item=>`<li>${item}</li>`).join('')}</ol>`:`<p>${body}</p>`;
   return `<li><div class="quick-start-copy"><h3>${heading}</h3>${content}${extra}</div>${visual}</li>`;
  };
  const downloads=`<div class="quick-start-downloads">
   <a class="quick-start-download" href="${releases}" ${external}>${d.releases}</a>
  </div>`;
  const homeyTestLink=desktop?'':`<p><a href="${homeyTest}" ${external}>${d.homeyTest}</a></p>`;
  const controllerUsb=desktop?'':`<p>${d.usbController[1]}</p><button type="button" class="primary"
   data-action="${edition==='homey'?'controller-usb-access':'ha-usb-access'}">${d.usbController[0]}</button>`;
  return `<article class="studio-guide quick-start" lang="${lang}" aria-labelledby="quick-start-title">
   <div class="quick-start-heading">
    <h2 id="quick-start-title" tabindex="-1">${d.title} · ${editions[edition]}</h2>
    ${desktop?`<label>${d.guideFor}
     <select data-quick-start-edition>${['desktop','homey','ha'].map(id=>
      `<option value="${id}"${edition===id?' selected':''}>${editions[id]}</option>`).join('')}</select>
    </label>`:''}
   </div>
   ${ha? `<p><a href="${haInstall}" ${external}>${d.haInstallLink}</a>. ${d.haInstall}</p><p>${d.haAddFromLink}. <a href="${haRepository}" ${external}>${haRepository}</a></p><p>${d.haUpdate}</p>` : ''}
   <ol class="quick-start-steps" role="list">
    ${step(d.connect,art('usb','<span class="quick-start-computer"></span><span class="quick-start-cable">USB-C</span><span class="quick-start-device">Button+</span>'))}
    ${desktop?'':step(d.download,'',downloads+controllerUsb)}
    ${step(ha?[d.firmware[0],d.haUsb]:d.firmware,art('flash',`<span>${d.backup}</span><b>→</b><span>${d.write}</span>`),ha&&desktop?`<p>${d.firmware[1]}</p>`:'')}
    ${step(d.wifi)}
    ${step([d.starterTitle,d.starter[edition]],panelArt)}
    ${ha?step(d.haLink):''}
    ${step(d.design)}
    ${edition==='homey'?step(d.homeyUpdate,'',homeyTestLink):''}
    ${step(d.ready)}
   </ol>
  </article>`;
 }
 return {view,resolveLanguage,usbDialog,usbHandoff};
})();
