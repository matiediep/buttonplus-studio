/* Shared by Homey, Desktop and the native Home Assistant sidebar. */
globalThis.StudioQuickStart=(()=>{
 const releases='https://github.com/matiediep/buttonplus-studio/releases';
 const homeyStore='https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/';
 const haRepository='https://github.com/matiediep/buttonplus-studio-home-assistant';
 const haInstall='https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&amp;repository=buttonplus-studio-home-assistant&amp;category=integration';
 const editions={homey:'Homey',desktop:'Standalone (MQTT)',ha:'Home Assistant',hue:'Philips Hue'};
 const copy={
  nl:{
   title:'Snelstartgids',guideFor:'Gids voor',
   connect:['Sluit Button+ aan','Verbind je <strong>Button+ V2</strong> via een USB-C-datakabel met je computer.'],
   usbController:'Ga verder in Button+ Studio Desktop',
   download:['Installeer Button+ Studio Desktop','Download de app op de Mac of Windows-computer waarop je het paneel hebt aangesloten. Installeer de app en ga op die computer terug naar deze snelstartgids in {controller}. Staat de app er al op? Ga dan naar stap 3.'],
   handoff:'Klik hieronder op <strong>{continue}</strong>. Klik in het volgende venster op <strong>{open}</strong>. Controleer in de Desktop-app het adres van {controller} en klik op <strong>Doorgaan</strong>. De USB-wizard opent automatisch.',
   direct:'Start je liever rechtstreeks in de Desktop-app?',
   firmware:['Open de USB-wizard in Button+ Studio Desktop','Open de geïnstalleerde app op je computer. Ga naar <strong>Panelen → Paneel toevoegen → Installeren via USB…</strong>. De wizard <strong>Button+ Studio installeren via USB</strong> opent.'],
   controller:'Kies <strong>{controller}</strong>. Volg zo nodig de stappen om verbinding te maken.',
   install:['Installeer Button+ Studio','Klik op <strong>Verbinden en paneel controleren</strong>. Laat de gebundelde firmware geselecteerd. Vul je 2,4GHz-wifigegevens in voor het netwerk van je controller. Laat koppelen aangevinkt. Klik op <strong>Firmware uploaden naar Button+-paneel</strong>, bevestig en laat USB aangesloten tot de wizard klaar is.'],
   homeyInstall:['Installeer Button+ Studio op Homey','Open de {store}, kies <strong>Installeren</strong> en selecteer je Homey. Staat de app er al op? Ga dan verder met stap 2.'],
   panelFirmware:'Installeer de firmware op het paneel',
   homeyTitle:'Voeg het paneel toe als apparaat in Homey',
   finishTitle:'Open je paneel',
   finish:{
    desktop:'Kies zo nodig je woonplaats of ga verder zonder weer. Wacht tot het startontwerp actief is en open je paneel onder <strong>Panelen</strong>.',
    homey:'Open na de USB-installatie <strong>Apparaten → Nieuw apparaat → Button+ Studio → Button+-paneel</strong>. Kies binnen 110 seconden <strong>Button+ [paneel-ID] · Button+ Studio Desktop</strong> en ga door. Homey koppelt het paneel en plaatst automatisch het startontwerp. Sluit de USB-wizard. In Desktop verschijnt het paneel automatisch onder <strong>Panelen</strong> bij dezelfde Homey.',
    ha:'Klik na het koppelen in Desktop op <strong>Home Assistant openen</strong>. Laat <strong>Button+ Studio</strong> in de zijbalk open. Studio plaatst automatisch het startontwerp met je Home Assistant-apparaten. Open het paneel onder <strong>Panelen</strong>.'
   },
   huePrepare:['Bereid je Hue Bridge voor','Verbind de computer en de Bridge met hetzelfde lokale netwerk. Controleer in de Hue-app of je minstens één lamp kunt bedienen. Sluit een knopmodule aan op het paneel.'],
   hueTarget:'Kies <strong>Philips Hue</strong> en selecteer je Bridge. Niet gevonden? Vul het IP-adres van de Bridge in. Druk bij de eerste koppeling op de Bridge-knop zodra de blauwe ringen verschijnen.',
   hue:['Open je Hue-paneel','Desktop maakt met de lampen en kamers van je Bridge een startontwerp en plaatst het automatisch. Wacht op de bevestiging, sluit de wizard en open je paneel onder <strong>Panelen</strong>.'],
   desktopTarget:'Kies <strong>Zelfstandig</strong>.',
   haTitle:'Installeer Button+ Studio in Home Assistant',
   haTarget:'Kies <strong>Home Assistant</strong> en selecteer je installatie. Nog niet verbonden? Kies <strong>Zoek Home Assistant</strong> of vul het adres in. Maak in je beheerdersprofiel via <strong>Profiel → Beveiliging</strong> een toegangstoken met lange levensduur. Plak het in Desktop en klik op <strong>Verbinden</strong>.',
   haFinish:'Wacht tot Desktop meldt dat het startontwerp is geplaatst. Klik op <strong>Home Assistant openen</strong>. Je vindt het paneel in de zijbalk onder <strong>Button+ Studio → Panelen</strong>.',
   haInstall:'Installeer Button+ Studio via de Marktplaats (Home Assistant 2026.11 of nieuwer). Kies <strong>Toevoegen → Installeren → Instellen</strong>.',
   haAddFromLink:'Toevoegen via link',
   installer:'Download voor',releases:'Desktop-downloads op GitHub',
   haInstallLink:'Open Button+ Studio in Home Assistant',
  },
  en:{
   title:'Quick Start',guideFor:'Guide for',
   connect:['Plug in your Button+','Connect your <strong>Button+ V2</strong> to your computer with a USB-C data cable.'],
   usbController:'Continue in Button+ Studio Desktop',
   download:['Install Button+ Studio Desktop','Download and install the app on the Mac or Windows computer connected to the panel. On that computer, return to this Quick Start guide in {controller}. Already installed? Go to step 3.'],
   handoff:'Click <strong>{continue}</strong> below. In the next window, click <strong>{open}</strong>. Check that Desktop shows the correct {controller} and click <strong>Continue</strong>. The USB wizard opens automatically.',
   direct:'Prefer to start directly in the Desktop app?',
   firmware:['Open the USB wizard in Button+ Studio Desktop','Open the installed app on your computer. Go to <strong>Panels → Add panel → Install via USB…</strong>. The <strong>Install Button+ Studio via USB</strong> wizard opens.'],
   controller:'Choose <strong>{controller}</strong>. Follow the connection steps if prompted.',
   install:['Install Button+ Studio','Click <strong>Connect and check panel</strong>. Leave the bundled firmware selected. Enter the 2.4 GHz Wi-Fi details for your controller’s network. Keep pairing checked. Click <strong>Upload firmware to Button+ panel</strong>, confirm and leave USB connected until the wizard finishes.'],
   homeyInstall:['Install Button+ Studio on Homey','Open the {store}, choose <strong>Install</strong> and select your Homey. If the app is already installed, continue with step 2.'],
   panelFirmware:'Install the firmware on the panel',
   homeyTitle:'Add the panel as a device in Homey',
   finishTitle:'Open your panel',
   finish:{
    desktop:'Choose your town if prompted or continue without weather. Wait for the starter layout to become active, then open your panel under <strong>Panels</strong>.',
    homey:'After USB installation, open <strong>Devices → New device → Button+ Studio → Button+ panel</strong>. Within 110 seconds, select <strong>Button+ [panel ID] · Button+ Studio Desktop</strong>. Homey pairs the panel and installs the starter design automatically. Close the USB wizard. The panel appears automatically under <strong>Panels</strong> in Desktop for the same Homey.',
    ha:'After pairing, click <strong>Open Home Assistant</strong> in Desktop. Keep <strong>Button+ Studio</strong> open in the sidebar while it installs the starter design using your Home Assistant devices. Open your panel under <strong>Panels</strong>.'
   },
   huePrepare:['Prepare your Hue Bridge','Connect the computer and Bridge to the same local network. Check that you can control at least one light in the Hue app. Attach a button module to the panel.'],
   hueTarget:'Choose <strong>Philips Hue</strong> and select your Bridge. If it is missing, enter its IP address. The first time you connect, press its button when the blue rings appear.',
   hue:['Open your Hue panel','Desktop creates a starter design from your Bridge lights and rooms and installs it automatically. Wait for confirmation, close the wizard and open your panel under <strong>Panels</strong>.'],
   desktopTarget:'Choose <strong>Standalone</strong>.',
   haTitle:'Install Button+ Studio in Home Assistant',
   haTarget:'Choose <strong>Home Assistant</strong> and select your installation. Not connected yet? Choose <strong>Find Home Assistant</strong> or enter its address. In your administrator profile, open <strong>Profile → Security</strong> and create a long-lived access token. Paste it into Desktop and click <strong>Connect</strong>.',
   haFinish:'Wait for Desktop to confirm the starter design. Click <strong>Open Home Assistant</strong> and find the panel under <strong>Button+ Studio → Panels</strong> in the sidebar.',
   haInstall:'Install Button+ Studio from Marketplace (Home Assistant 2026.11 or later). Choose <strong>Add → Install → Set up</strong>.',
   haAddFromLink:'Add from link',
   installer:'Download for',releases:'Desktop downloads on GitHub',
   haInstallLink:'Open Button+ Studio in Home Assistant',
  },
  de:{
   title:'Schnellstart',guideFor:'Anleitung für',
   connect:['Button+ anschließen','Verbinde dein <strong>Button+ V2</strong> per USB-C-Datenkabel mit dem Computer.'],
   usbController:'In Button+ Studio Desktop fortfahren',
   download:['Button+ Studio Desktop installieren','Lade die App auf den Mac oder Windows-PC herunter, an dem das Panel angeschlossen ist. Installiere sie und kehre auf diesem Computer zum Schnellstart in {controller} zurück. Schon installiert? Weiter mit Schritt 3.'],
   handoff:'Klicke unten auf <strong>{continue}</strong> und im nächsten Fenster auf <strong>{open}</strong>. Prüfe in Desktop die angezeigte Installation von {controller} und klicke auf <strong>Weiter</strong>. Der USB-Assistent öffnet sich automatisch.',
   direct:'Direkt in der Desktop-App starten?',
   firmware:['USB-Assistenten in Button+ Studio Desktop öffnen','Öffne die installierte App auf deinem Computer. Wähle <strong>Panels → Panel hinzufügen → Über USB installieren…</strong>. Der Assistent <strong>Button+ Studio über USB installieren</strong> öffnet sich.'],
   controller:'Wähle <strong>{controller}</strong>. Folge bei Bedarf den Schritten zum Verbinden.',
   install:['Button+ Studio installieren','Klicke auf <strong>Verbinden und Panel prüfen</strong>. Lass die mitgelieferte Firmware ausgewählt. Gib die 2,4-GHz-WLAN-Daten für das Netzwerk deiner Steuerung ein. Lass die Kopplung aktiviert. Klicke auf <strong>Firmware auf das Button+-Panel laden</strong>, bestätige und lass USB bis zum Abschluss angeschlossen.'],
   homeyInstall:['Button+ Studio auf Homey installieren','Öffne den {store}, wähle <strong>Installieren</strong> und dann deinen Homey. Ist die App bereits installiert, fahre mit Schritt 2 fort.'],
   panelFirmware:'Firmware auf dem Panel installieren',
   homeyTitle:'Panel als Gerät in Homey hinzufügen',
   finishTitle:'Panel öffnen',
   finish:{
    desktop:'Wähle bei Bedarf deinen Wohnort oder fahre ohne Wetter fort. Warte, bis das Startlayout aktiv ist, und öffne dein Panel unter <strong>Panels</strong>.',
    homey:'Öffne nach der USB-Installation <strong>Geräte → Neues Gerät → Button+ Studio → Button+ panel</strong>. Wähle innerhalb von 110 Sekunden <strong>Button+ [Panel-ID] · Button+ Studio Desktop</strong> en ga door. Homey koppelt das Panel und installiert automatisch das Startlayout. Schließe den USB-Assistenten. Das Panel erscheint in Desktop automatisch unter <strong>Panels</strong> beim selben Homey.',
    ha:'Klicke nach dem Koppeln in Desktop auf <strong>Home Assistant öffnen</strong>. Lass <strong>Button+ Studio</strong> in der Seitenleiste geöffnet, bis das Startlayout mit deinen Home Assistant-Geräten automatisch installiert ist. Öffne dein Panel unter <strong>Panels</strong>.'
   },
   huePrepare:['Hue Bridge vorbereiten','Verbinde Computer und Bridge mit demselben lokalen Netzwerk. Prüfe, ob du in der Hue-App mindestens eine Lampe steuern kannst. Schließe ein Tastenmodul am Panel an.'],
   hueTarget:'Wähle <strong>Philips Hue</strong> und deine Bridge. Fehlt sie, gib ihre IP-Adresse ein. Drücke beim ersten Verbinden ihre Taste, sobald die blauen Ringe erscheinen.',
   hue:['Hue-Panel öffnen','Desktop erstellt das Startlayout mit den Lampen und Räumen deiner Bridge und installiert es automatisch. Warte auf die Bestätigung, schließe den Assistenten und öffne das Panel unter <strong>Panels</strong>.'],
   desktopTarget:'Wähle <strong>Eigenständig</strong>.',
   haTitle:'Button+ Studio in Home Assistant installieren',
   haTarget:'Wähle <strong>Home Assistant</strong> und deine Installation. Noch nicht verbunden? Wähle <strong>Home Assistant suchen</strong> oder gib die Adresse ein. Erstelle im Administratorprofil unter <strong>Profil → Sicherheit</strong> ein langlebiges Zugriffstoken. Füge es in Desktop ein und klicke auf <strong>Verbinden</strong>.',
   haFinish:'Warte, bis Desktop das Startlayout bestätigt. Klicke auf <strong>Home Assistant öffnen</strong>. In der Seitenleiste findest du das Panel unter <strong>Button+ Studio → Panels</strong>.',
   haInstall:'Installiere Button+ Studio über den Marketplace (Home Assistant 2026.11 oder neuer). Wähle <strong>Hinzufügen → Installieren → Einrichten</strong>.',
   haAddFromLink:'Über Link hinzufügen',
   installer:'Download für',releases:'Desktop-Downloads auf GitHub',
   haInstallLink:'Button+ Studio in Home Assistant öffnen',
  },
  es:{
   title:'Inicio rápido',guideFor:'Guía para',
   connect:['Conecta tu Button+','Conecta tu <strong>Button+ V2</strong> al ordenador con un cable de datos USB-C.'],
   usbController:'Continuar en Button+ Studio Desktop',
   download:['Instala Button+ Studio Desktop','Descarga e instala la aplicación en el Mac o PC con Windows al que has conectado el panel. En ese ordenador, vuelve a esta guía de inicio rápido en {controller}. Si ya está instalada, continúa con el paso 3.'],
   handoff:'Pulsa <strong>{continue}</strong> y, en la ventana siguiente, <strong>{open}</strong>. Comprueba en Desktop que la instalación de {controller} sea la correcta y pulsa <strong>Continuar</strong>. El asistente USB se abrirá automáticamente.',
   direct:'¿Prefieres empezar directamente en la aplicación de escritorio?',
   firmware:['Abre el asistente USB en Button+ Studio Desktop','Abre la aplicación instalada en tu ordenador. Ve a <strong>Paneles → Añadir panel → Instalar por USB…</strong>. Se abre el asistente <strong>Instalar Button+ Studio por USB</strong>.'],
   controller:'Elige <strong>{controller}</strong>. Sigue los pasos para conectar si es necesario.',
   install:['Instala Button+ Studio','Pulsa <strong>Conectar y comprobar el panel</strong>. Mantén seleccionado el firmware incluido. Introduce los datos del Wi-Fi de 2,4 GHz de la red de tu controlador. Deja activada la vinculación. Pulsa <strong>Cargar firmware en el panel Button+</strong>, confirma y deja el USB conectado hasta que termine el asistente.'],
   homeyInstall:['Instala Button+ Studio en Homey','Abre la {store}, pulsa <strong>Instalar</strong> y selecciona tu Homey. Si ya tienes la aplicación, continúa con el paso 2.'],
   panelFirmware:'Instala el firmware en el panel',
   homeyTitle:'Añade el panel como dispositivo en Homey',
   finishTitle:'Abre tu panel',
   finish:{
    desktop:'Si se solicita, elige tu localidad o continúa sin información meteorológica. Cuando se active el diseño inicial, abre el panel en <strong>Paneles</strong>.',
    homey:'Tras la instalación por USB, abre <strong>Dispositivos → Nuevo dispositivo → Button+ Studio → Button+ panel</strong>. Selecciona <strong>Button+ [ID del panel] · Button+ Studio Desktop</strong> en 110 segundos. Homey conecta el panel e instala automáticamente el diseño inicial. Cierra el asistente USB. El panel aparecerá automáticamente en <strong>Paneles</strong> en Desktop para el mismo Homey.',
    ha:'Tras el emparejamiento, pulsa <strong>Abrir Home Assistant</strong> en Desktop. Deja abierto <strong>Button+ Studio</strong> en la barra lateral mientras instala automáticamente el diseño inicial con tus dispositivos de Home Assistant. Abre tu panel en <strong>Paneles</strong>.'
   },
   huePrepare:['Prepara tu Hue Bridge','Conecta el ordenador y el Bridge a la misma red local. Comprueba en la aplicación Hue que puedes controlar al menos una luz. Conecta un módulo de botones al panel.'],
   hueTarget:'Elige <strong>Philips Hue</strong> y selecciona tu Bridge. Si no aparece, introduce su dirección IP. La primera vez, pulsa su botón cuando aparezcan los anillos azules.',
   hue:['Abre tu panel Hue','Desktop crea un diseño inicial con las luces y habitaciones del Bridge y lo instala automáticamente. Espera la confirmación, cierra el asistente y abre el panel en <strong>Paneles</strong>.'],
   desktopTarget:'Elige <strong>Independiente</strong>.',
   haTitle:'Instala Button+ Studio en Home Assistant',
   haTarget:'Elige <strong>Home Assistant</strong> y selecciona tu instalación. Si aún no está conectada, pulsa <strong>Buscar Home Assistant</strong> o introduce la dirección. En el perfil de administrador, ve a <strong>Perfil → Seguridad</strong> y crea un token de acceso de larga duración. Pégalo en Desktop y pulsa <strong>Conectar</strong>.',
   haFinish:'Espera a que Desktop confirme el diseño inicial. Pulsa <strong>Abrir Home Assistant</strong>. Encontrarás el panel en <strong>Button+ Studio → Paneles</strong> en la barra lateral.',
   haInstall:'Instala Button+ Studio desde Marketplace (Home Assistant 2026.11 o posterior). Elige <strong>Añadir → Instalar → Configurar</strong>.',
   haAddFromLink:'Añadir mediante enlace',
   installer:'Descargar para',releases:'Descargas de Desktop en GitHub',
   haInstallLink:'Abrir Button+ Studio en Home Assistant',
  },
 };
 const usbCopy={
  nl:{
   open:'Open Button+ Studio Desktop', close:'Sluiten',
   paste:'USB-installatielink plakken…', linkLabel:'USB-installatielink',
   homey:'Start de eerste USB-installatie voor deze Homey. Voeg daarna het paneel als apparaat toe in Homey.',
   ha:'Start de eerste USB-installatie voor deze Home Assistant.',
   hint:'Opent Desktop niet? Kopieer de link en kies in de USB-wizard van Desktop ‘USB-installatielink plakken…’. De link is vijf minuten geldig.',
  },
  en:{
   open:'Open Button+ Studio Desktop', close:'Close',
   paste:'Paste USB installation link…', linkLabel:'USB installation link',
   homey:'Start the first USB installation for this Homey. Then add the panel as a device in Homey.',
   ha:'Start the first USB installation for this Home Assistant.',
   hint:'If Desktop does not open, copy the link and choose “Paste USB installation link…” in the Desktop USB wizard. The link is valid for five minutes.',
  },
  de:{
   open:'Button+ Studio Desktop öffnen', close:'Schließen',
   paste:'USB-Installationslink einfügen…', linkLabel:'USB-Installationslink',
   homey:'Starte die erste USB-Installation für diesen Homey. Füge das Panel danach als Gerät in Homey hinzu.',
   ha:'Starte die erste USB-Installation für diese Home-Assistant-Instanz.',
   hint:'Falls Desktop sich nicht öffnet, kopiere den Link und wähle im Desktop-USB-Assistenten „USB-Installationslink einfügen…“. Der Link ist fünf Minuten gültig.',
  },
  es:{
   open:'Abrir Button+ Studio Desktop', close:'Cerrar',
   paste:'Pegar enlace de instalación USB…', linkLabel:'Enlace de instalación USB',
   homey:'Inicia la primera instalación por USB para este Homey. Después, añade el panel como dispositivo en Homey.',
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
 const installers=[
  {label:'Mac (Apple Silicon)',file:'ButtonPlus-Studio-Desktop-Mac-arm64.dmg'},
  {label:'Windows (x64)',file:'ButtonPlus-Studio-Desktop-Setup-Windows-x64.exe'}
 ];
 let downloads;
 // Keep both options on phones, iPads in desktop mode and unidentified browsers.
 function platformInstallers(){
  const browser=globalThis.navigator||{};
  const platform=browser.userAgentData?.platform||browser.platform||browser.userAgent||'';
  if(browser.userAgentData?.mobile||/Android|iPhone|iPad|iPod/i.test(browser.userAgent))return installers;
  if(/^Mac|Macintosh/i.test(platform))return browser.maxTouchPoints>1?installers:[installers[0]];
  if(/^Win|Windows NT/i.test(platform))return [installers[1]];
  return installers;
 }
 // Accept only published Desktop tags and the fixed installer names from this repository.
 function selectInstallers(entries,targets){
  const published=entries.filter(item=>item?.draft===false&&typeof item.prerelease==='boolean'&&
   typeof item.tag_name==='string'&&/^desktop-v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(item.tag_name)&&Array.isArray(item.assets))
   .sort((a,b)=>a.prerelease-b.prerelease||b.tag_name.localeCompare(a.tag_name,'en',{numeric:true}));
  return targets.flatMap(({file,label})=>{
   const release=published.find(item=>item.assets.some(asset=>asset?.name===file&&asset.state==='uploaded'));
   if(!release)return [];
   const tag=release.tag_name;
   return [{url:releases+'/download/'+tag+'/'+file,label:label+' · '+tag.slice(9)+(release.prerelease?' beta':'')}];
  });
 }
 // Prefer the stable release even when it predates the recent list of betas.
 async function loadInstallers(){
  const api='https://api.github.com/repos/matiediep/buttonplus-studio/releases';
  const options={credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(6000)};
  const targets=platformInstallers();
  const latest=await fetch(api+'/latest',options);
  const stable=latest.ok?[await latest.json()]:[];
  const available=selectInstallers(stable,targets);
  if(available.length===targets.length)return available;
  const recent=await fetch(api+'?per_page=10',options);
  return recent.ok?selectInstallers(stable.concat(await recent.json()),targets):available;
 }
 // Update the visible link in place so keyboard focus and the USB action are preserved.
 function showInstallers(result,d){
  downloads=result;
  if(!result.length||globalThis.StudioQuickStart?.view!==view)return;
  const link=document.querySelector('.quick-start-downloads a');
  if(!link)return;
  for(const [index,{url,label}] of result.entries()){
   const anchor=index?link.cloneNode(false):link;
   anchor.href=url;
   anchor.textContent=d.installer+' '+label;
   if(index)link.after(anchor);
  }
 }
 // Keep the release list usable while loading or if GitHub is unavailable.
 function downloadLinks(d){
  if(!downloads&&globalThis.fetch){
   downloads=[];
   void loadInstallers().catch(()=>[]).then(result=>showInstallers(result,d));
  }
  if(!downloads?.length)return `<a class="quick-start-download" href="${releases}" ${external}>${d.releases}</a>`;
  return downloads.map(({url,label})=>
   `<a class="quick-start-download" href="${url}" ${external}>${d.installer} ${label}</a>`).join('');
 }
 // Show prerequisites in Desktop and keep the handoff steps specific to the starting app.
 function view(hostEdition,language,desktopEdition='desktop'){
  const desktop=hostEdition==='desktop';
  const edition=desktop&&Object.hasOwn(editions,desktopEdition)?desktopEdition:hostEdition;
  const lang=resolveLanguage(language);
  const d=copy[lang];
  const homey=edition==='homey', ha=edition==='ha', hue=edition==='hue';
  const step=([heading,body],extra='',visual='')=>
   `<li><div class="quick-start-copy"><h3>${heading}</h3><p>${body}</p>${extra}</div>${visual}</li>`;
  const controller=homey?d.controller.replaceAll('{controller}',editions.homey):ha?d.haTarget:hue?d.hueTarget:d.desktopTarget;
  const finish=ha&&desktop?d.haFinish:d.finish[edition];
  // The download belongs to the computer. The controller link starts the installed app.
  const installDesktop=desktop?'':step([d.download[0],d.download[1].replace('{controller}',editions[edition])],
   `<div class="quick-start-downloads">${downloadLinks(d)}</div>`);
  const wizard=desktop?step(d.firmware,`<p>${controller}</p>`):step([d.firmware[0],
   d.handoff.replace('{continue}',d.usbController).replace('{open}',usbCopy[lang].open).replace('{controller}',editions[edition])],
   `<div class="quick-start-downloads">
    <button type="button" class="primary" data-action="${homey?'controller-usb-access':'ha-usb-access'}">${d.usbController}</button>
   </div>`+(homey?`<details><summary>${d.direct}</summary><p>${d.firmware[1]} ${controller}</p></details>`:''));

  return `<article class="studio-guide quick-start" lang="${lang}" aria-labelledby="quick-start-title">
   <div class="quick-start-heading">
    <h2 id="quick-start-title" tabindex="-1">${d.title} · ${editions[edition]}</h2>
    ${desktop?`<label>${d.guideFor}
     <select data-quick-start-edition>${['desktop','homey','ha','hue'].map(id=>
      `<option value="${id}"${edition===id?' selected':''}>${editions[id]}</option>`).join('')}</select>
    </label>`:''}
   </div>
   <ol class="quick-start-steps" role="list">
    ${homey&&desktop?step([d.homeyInstall[0],d.homeyInstall[1].replace('{store}',`<a href="${homeyStore}" ${external}>Homey App Store</a>`)]):''}
    ${ha&&desktop?step([d.haTitle,`<a href="${haInstall}" ${external}>${d.haInstallLink}</a>. ${d.haInstall}`],
     `<details><summary>${d.haAddFromLink}</summary><p><a href="${haRepository}" ${external}>${haRepository}</a></p></details>`):''}
    ${hue?step(d.huePrepare):''}
    ${step(d.connect,'','<div class="quick-start-art quick-start-usb" aria-hidden="true"><span class="quick-start-computer"></span><span class="quick-start-cable">USB-C</span><span class="quick-start-device">Button+</span></div>')}
    ${installDesktop}
    ${wizard}
    ${step(edition!=='desktop'?[d.panelFirmware,d.install[1]]:d.install)}
    ${step(hue?d.hue:[homey?d.homeyTitle:d.finishTitle,finish])}
   </ol>
  </article>`;
 }
 return {view,resolveLanguage,usbDialog,usbHandoff};
})();
