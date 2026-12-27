/* Shared by Homey, Desktop and the native Home Assistant sidebar. */
globalThis.StudioQuickStart=(()=>{
 const releases='https://github.com/matiediep/buttonplus-studio/releases';
 const haRepository='https://github.com/matiediep/buttonplus-studio-home-assistant';
 const haInstall='https://my.home-assistant.io/redirect/marketplace_repository/?owner=matiediep&amp;repository=buttonplus-studio-home-assistant&amp;category=integration';
 const editions={homey:'Homey',desktop:'Button+ Studio Desktop',ha:'Home Assistant',hue:'Philips Hue'};
 const copy={
  nl:{
   title:'Snelstartgids',guideFor:'Gids voor',
   connect:['Sluit Button+ aan','Verbind je <strong>Button+ V2</strong> via een USB-C-datakabel met je computer.'],
   usbController:'Ga verder in Button+ Studio Desktop',
   download:['Open de USB-wizard','Installeer en open Button+ Studio Desktop op de computer die via USB is aangesloten.'],
   firmware:['Open de USB-wizard','Ga naar <strong>Panelen → Paneel toevoegen → Installeren via USB…</strong>. De wizard <strong>Button+ Studio installeren via USB</strong> opent.'],
   homeyAccess:'Nieuw apparaat in Homey? Maak in de Homey-webapp onder <strong>Instellingen → API-sleutels</strong> een sleutel voor apparaatbeheer. Vul die eenmalig in bij deze Homey in Desktop.',
   controller:'Kies <strong>{controller}</strong>. Volg zo nodig de stappen om verbinding te maken.',
   install:['Installeer Button+ Studio','Klik op <strong>Verbinden en paneel controleren</strong>. Laat de gebundelde firmware geselecteerd. Vul je 2,4GHz-wifigegevens in voor het netwerk van je controller. Laat koppelen aangevinkt. Klik op <strong>Firmware uploaden naar Button+-paneel</strong>, bevestig en laat USB aangesloten tot de wizard klaar is.'],
   finishTitle:'Open je paneel',
   finish:{
    desktop:'Kies zo nodig je woonplaats of ga verder zonder weer. Wacht tot het startontwerp actief is en open je paneel onder <strong>Panelen</strong>.',
    homey:'Vraagt Desktop om het paneel toe te voegen? Ga in Homey naar <strong>Apparaten → Nieuw apparaat → Button+ Studio</strong> en kies het paneel met <strong>Button+ Studio Desktop</strong> in de naam. Open het paneel zodra het startontwerp actief is.',
    ha:'Laat de Button+ Studio-zijbalk open tot het startontwerp actief is. Open het paneel daar. Voor weergave in Desktop verbind je Home Assistant via <strong>Instellingen → Koppelingen</strong>.'
   },
   hueTarget:'Kies <strong>Philips Hue</strong>. Selecteer je Bridge en druk bij de eerste koppeling op de Bridge-knop.',
   hue:['Plaats het Hue-startontwerp','Kies na de USB-installatie <strong>Philips Hue instellen → Hue-startontwerp plaatsen</strong>. Kies zo nodig je woonplaats of ga verder zonder weer.'],
   desktopTarget:'Kies <strong>Zelfstandig</strong>.',
   haInstall:'Installeer Button+ Studio via de Marktplaats (Home Assistant 2026.11 of nieuwer). Kies <strong>Toevoegen → Installeren → Instellen</strong>.',
   haAddFromLink:'Toevoegen via link',
   installer:'Download voor',releases:'Desktop-downloads op GitHub',
   haInstallLink:'Open Button+ Studio in Home Assistant',
  },
  en:{
   title:'Quick Start',guideFor:'Guide for',
   connect:['Plug in your Button+','Connect your <strong>Button+ V2</strong> to your computer with a USB-C data cable.'],
   usbController:'Continue in Button+ Studio Desktop',
   download:['Open the USB wizard','Install and open Button+ Studio Desktop on the computer connected by USB.'],
   firmware:['Open the USB wizard','Go to <strong>Panels → Add panel → Install via USB…</strong>. The <strong>Install Button+ Studio via USB</strong> wizard opens.'],
   homeyAccess:'For a new Homey device, create a key with device management access in the Homey web app under <strong>Settings → API Keys</strong>. Enter it once in Desktop for this Homey.',
   controller:'Choose <strong>{controller}</strong>. Follow the connection steps if prompted.',
   install:['Install Button+ Studio','Click <strong>Connect and check panel</strong>. Leave the bundled firmware selected. Enter the 2.4 GHz Wi-Fi details for your controller’s network. Keep pairing checked. Click <strong>Upload firmware to Button+ panel</strong>, confirm and leave USB connected until the wizard finishes.'],
   finishTitle:'Open your panel',
   finish:{
    desktop:'Choose your town if prompted or continue without weather. Wait for the starter layout to become active, then open your panel under <strong>Panels</strong>.',
    homey:'If Desktop asks you to add the panel, go to <strong>Devices → New device → Button+ Studio</strong> in Homey and select the panel with <strong>Button+ Studio Desktop</strong> in its name. Open the panel when the starter layout is active.',
    ha:'Keep the Button+ Studio sidebar open until the starter layout is active. Open the panel there. To see it in Desktop, connect Home Assistant under <strong>Settings → Connections</strong>.'
   },
   hueTarget:'Choose <strong>Philips Hue</strong>. Select your Bridge and press its button the first time you connect.',
   hue:['Place the Hue starter design','After USB installation, choose <strong>Set up Philips Hue → Place Hue starter design</strong>. Choose your town if prompted or continue without weather.'],
   desktopTarget:'Choose <strong>Standalone</strong>.',
   haInstall:'Install Button+ Studio from Marketplace (Home Assistant 2026.11 or later). Choose <strong>Add → Install → Set up</strong>.',
   haAddFromLink:'Add from link',
   installer:'Download for',releases:'Desktop downloads on GitHub',
   haInstallLink:'Open Button+ Studio in Home Assistant',
  },
  de:{
   title:'Schnellstart',guideFor:'Anleitung für',
   connect:['Button+ anschließen','Verbinde dein <strong>Button+ V2</strong> per USB-C-Datenkabel mit dem Computer.'],
   usbController:'In Button+ Studio Desktop fortfahren',
   download:['USB-Assistenten öffnen','Installiere und öffne Button+ Studio Desktop auf dem per USB verbundenen Computer.'],
   firmware:['USB-Assistenten öffnen','Wähle <strong>Panels → Panel hinzufügen → Über USB installieren…</strong>. Der Assistent <strong>Button+ Studio über USB installieren</strong> öffnet sich.'],
   homeyAccess:'Erstelle für ein neues Homey-Gerät in der Homey-Web-App unter <strong>Einstellungen → API-Schlüssel</strong> einen Schlüssel zur Geräteverwaltung. Gib ihn einmal in Desktop für diesen Homey ein.',
   controller:'Wähle <strong>{controller}</strong>. Folge bei Bedarf den Schritten zum Verbinden.',
   install:['Button+ Studio installieren','Klicke auf <strong>Verbinden und Panel prüfen</strong>. Lass die mitgelieferte Firmware ausgewählt. Gib die 2,4-GHz-WLAN-Daten für das Netzwerk deiner Steuerung ein. Lass die Kopplung aktiviert. Klicke auf <strong>Firmware auf das Button+-Panel laden</strong>, bestätige und lass USB bis zum Abschluss angeschlossen.'],
   finishTitle:'Panel öffnen',
   finish:{
    desktop:'Wähle bei Bedarf deinen Wohnort oder fahre ohne Wetter fort. Warte, bis das Startlayout aktiv ist, und öffne dein Panel unter <strong>Panels</strong>.',
    homey:'Wenn Desktop dich dazu auffordert, öffne in Homey <strong>Geräte → Neues Gerät → Button+ Studio</strong> und wähle das Panel mit <strong>Button+ Studio Desktop</strong> im Namen. Öffne das Panel, sobald das Startlayout aktiv ist.',
    ha:'Lass die Button+ Studio-Seitenleiste geöffnet, bis das Startlayout aktiv ist. Öffne dort das Panel. Für die Anzeige in Desktop verbinde Home Assistant unter <strong>Einstellungen → Verbindungen</strong>.'
   },
   hueTarget:'Wähle <strong>Philips Hue</strong>. Wähle deine Bridge und drücke beim ersten Verbinden ihre Taste.',
   hue:['Hue-Startlayout übertragen','Wähle nach der USB-Installation <strong>Philips Hue einrichten → Hue-Startlayout übertragen</strong>. Wähle bei Bedarf deinen Ort oder fahre ohne Wetter fort.'],
   desktopTarget:'Wähle <strong>Eigenständig</strong>.',
   haInstall:'Installiere Button+ Studio über den Marketplace (Home Assistant 2026.11 oder neuer). Wähle <strong>Hinzufügen → Installieren → Einrichten</strong>.',
   haAddFromLink:'Über Link hinzufügen',
   installer:'Download für',releases:'Desktop-Downloads auf GitHub',
   haInstallLink:'Button+ Studio in Home Assistant öffnen',
  },
  es:{
   title:'Inicio rápido',guideFor:'Guía para',
   connect:['Conecta tu Button+','Conecta tu <strong>Button+ V2</strong> al ordenador con un cable de datos USB-C.'],
   usbController:'Continuar en Button+ Studio Desktop',
   download:['Abre el asistente USB','Instala y abre Button+ Studio Desktop en el ordenador conectado por USB.'],
   firmware:['Abre el asistente USB','Ve a <strong>Paneles → Añadir panel → Instalar por USB…</strong>. Se abre el asistente <strong>Instalar Button+ Studio por USB</strong>.'],
   homeyAccess:'Para un dispositivo nuevo, crea una clave con permiso para gestionar dispositivos en <strong>Ajustes → Claves API</strong> de la aplicación web de Homey. Introdúcela una sola vez en Desktop para este Homey.',
   controller:'Elige <strong>{controller}</strong>. Sigue los pasos para conectar si es necesario.',
   install:['Instala Button+ Studio','Pulsa <strong>Conectar y comprobar el panel</strong>. Mantén seleccionado el firmware incluido. Introduce los datos del Wi-Fi de 2,4 GHz de la red de tu controlador. Deja activada la vinculación. Pulsa <strong>Cargar firmware en el panel Button+</strong>, confirma y deja el USB conectado hasta que termine el asistente.'],
   finishTitle:'Abre tu panel',
   finish:{
    desktop:'Si se solicita, elige tu localidad o continúa sin información meteorológica. Cuando se active el diseño inicial, abre el panel en <strong>Paneles</strong>.',
    homey:'Si Desktop pide añadir el panel, ve a <strong>Dispositivos → Nuevo dispositivo → Button+ Studio</strong> en Homey y elige el panel con <strong>Button+ Studio Desktop</strong> en el nombre. Abre el panel cuando se active el diseño inicial.',
    ha:'Deja abierta la barra lateral de Button+ Studio hasta que se active el diseño inicial. Abre el panel allí. Para verlo en Desktop, conecta Home Assistant en <strong>Configuración → Conexiones</strong>.'
   },
   hueTarget:'Elige <strong>Philips Hue</strong>. Selecciona tu Bridge y pulsa su botón la primera vez.',
   hue:['Aplicar diseño inicial de Hue','Tras instalar por USB, elige <strong>Configurar Philips Hue → Aplicar diseño inicial de Hue</strong>. Elige tu localidad si se solicita o continúa sin el tiempo.'],
   desktopTarget:'Elige <strong>Independiente</strong>.',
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
 // Renders only the steps required to install and open a first panel.
 function view(hostEdition,language,desktopEdition='desktop'){
  const desktop=hostEdition==='desktop';
  const edition=desktop&&Object.hasOwn(editions,desktopEdition)?desktopEdition:hostEdition;
  const lang=resolveLanguage(language);
  const d=copy[lang];
  const ha=edition==='ha', hue=edition==='hue';
  const step=([heading,body],extra='',visual='')=>
   `<li><div class="quick-start-copy"><h3>${heading}</h3><p>${body}</p>${extra}</div>${visual}</li>`;
  const controllerUsb=desktop?'':`<div class="quick-start-downloads">
   ${downloadLinks(d)}
   <button type="button" class="primary" data-action="${edition==='homey'?'controller-usb-access':'ha-usb-access'}">${d.usbController}</button>
  </div>`;
  const controller=desktop&&(edition==='homey'||ha)
   ?d.controller.replaceAll('{controller}',editions[edition]):hue?d.hueTarget:desktop?d.desktopTarget:'';
  const wizard=desktop?d.firmware:d.download;
  return `<article class="studio-guide quick-start" lang="${lang}" aria-labelledby="quick-start-title">
   <div class="quick-start-heading">
    <h2 id="quick-start-title" tabindex="-1">${d.title} · ${editions[edition]}</h2>
    ${desktop?`<label>${d.guideFor}
     <select data-quick-start-edition>${['desktop','homey','ha','hue'].map(id=>
      `<option value="${id}"${edition===id?' selected':''}>${editions[id]}</option>`).join('')}</select>
    </label>`:''}
   </div>
   ${ha&&desktop?`<p><a href="${haInstall}" ${external}>${d.haInstallLink}</a>. ${d.haInstall}</p>
   <details><summary>${d.haAddFromLink}</summary><p><a href="${haRepository}" ${external}>${haRepository}</a></p></details>`:''}
   <ol class="quick-start-steps" role="list">
    ${step(d.connect,'','<div class="quick-start-art quick-start-usb" aria-hidden="true"><span class="quick-start-computer"></span><span class="quick-start-cable">USB-C</span><span class="quick-start-device">Button+</span></div>')}
    ${step(wizard,desktop?`<p>${controller}</p>`:controllerUsb)}
    ${step(d.install,edition==='homey'?`<p>${d.homeyAccess}</p>`:'')}
    ${step(hue?d.hue:[d.finishTitle,d.finish[edition]])}
   </ol>
  </article>`;
 }
 return {view,resolveLanguage,usbDialog,usbHandoff};
})();
