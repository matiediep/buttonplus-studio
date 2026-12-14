'use strict';
StudioLanguage.addMessages(DesktopMessages);
let studioLanguage='en';
function setStudioLanguage(language){
 studioLanguage=StudioLanguage.normalize(language);
 document.documentElement.lang=studioLanguage;
}
const desktopCopy={
 'Knop':'Button','Opslaan':'Save','Helderheid':'Brightness','Waardeweergave':'Value display',
 'pagina’s':'pages','hoofdschermen':'main screens',
 'Paneel niet gevonden.':'Panel not found.','De plaatsingsstatus ontbreekt.':'Deployment status unavailable.',
 'Configuratie geplaatst':'Design deployed',
 'Gebruik statische SVG Tiny 1.2-iconen tot 4 KiB. De gekozen paletkleur kleurt het icoon in.':'Use static SVG Tiny 1.2 icons up to 4 KiB. The selected colour tints the icon.',
 'Kies een SVG-bestand van maximaal 4 KiB.':'Choose an SVG file up to 4 KiB.',

 'Verbinden met Homey…':'Connect to Homey…','Laatst naar paneel verstuurd:':'Last deployed:',
 'Configuratie':'Settings','Je panelen':'Your panels','Je ontwerpbibliotheek':'Design library',
 'Eén bibliotheek voor je hele huis.':'Shared design library','Maak hoofdschermen en knopmodules één keer en gebruik ze op meerdere panelen.':'Reuse screens and button modules across panels.',
 'Gedeeld voor alle panelen':'Shared designs','Jouw huis, jouw bediening':'Your Button+',
 'Geef elk ontwerp een naam. Gebruik het waar je wilt.':'Create once. Use on any panel.',
 'Stel hier je paneel samen met de items uit je bibliotheek.':'Build your panel from library designs.',
 'Stel de inhoud van het hoofdscherm samen.':'Design the main screen.',
 'Hoofdschermen':'Main screens','Knopmodules':'Button modules','Ontwerp bewaren':'Save design',
 'Op paneel plaatsen':'Deploy','Opslaan en plaatsen op ⟦10⟧':'Save and deploy to ⟦10⟧',
 'Opslaan en versturen naar ⟦24⟧':'Save and deploy to ⟦24⟧',
 'Open een paneel om het aan te passen. Test directe apparaatbediening en paginanavigatie met de voorbeeldknoppen. Koppel fysieke knoppen aan Flows in Homey.':'Open a panel to edit or test it.',
 'Dit gedeelde ontwerp wordt gebruikt op ⟦0⟧. Aanpassingen blijven concept tot je die per paneel verstuurt.':'Used on ⟦0⟧. Deploy changes per panel.',
 'Dit ontwerp is beschikbaar voor alle panelen.':'Shared by all panels.',
 'Naam in de bibliotheek':'Design name','Per knop via de bibliotheek':'Selected library buttons',
 'Beveiliging en ontgrendelingsduur':'Protection and duration',
 'Authenticatie instellen':'Set up authentication','Authenticatie vereist voor deze knop':'Require authentication',
 'Ontgrendeld gedurende (seconden)':'Unlock duration (seconds)',
 'Kies in de bibliotheek per linker- en rechterknop of authenticatie vereist is. Dit kan bij hoofdschermen en knoppenbalken; de beveiliging volgt het ontwerp op iedere pagina.':'Select protected buttons in Library. Protection follows each design across pages.',
 'Geldt op panelen met authenticatie per knop. De beveiliging volgt dit bibliotheekontwerp op iedere pagina.':'Used by panels with per-button authentication, on every page using this design.',
 'MQTT-bericht versturen':'Send MQTT message','Homey Flow of geen directe actie':'Flow or no direct action',
 'Geen directe actie':'No direct action','Pagina wisselen':'Change page',
 'Waarde tonen':'Show value','Kort oplichten bij indrukken':'Flash on press',
 'De kleur geldt voor het lampje aan de voorkant en de wandverlichting achter de knop.':'Sets the front and rear button lights.',
 'Voeg eerst een ingeschakelde server toe bij Configuratie → MQTT.':'Add an enabled server in Settings → MQTT.',
 'Kleine knoppen gebruiken iconen van 48 × 48 pixels op een scherm van 160 × 80 pixels. De ingestelde knopactie blijft behouden.':'48 × 48 icons on a 160 × 80 screen. Button actions stay unchanged.',
 'Gebruik de knoppen in het voorbeeld om de indeling te testen.':'Use the preview buttons to test your layout.',
 'Voor bibliotheekknoppen met authenticatie is paneelfirmware 0.3.121 of nieuwer nodig.':'Protected buttons need firmware 0.3.121 or later.'
};
function studioT(source,tokens={}){const copy=studioLanguage==='en'?(desktopCopy[source]||source):source;return StudioLanguage.text(copy,studioLanguage,tokens);}
function desktopRequestErrorDetail(message){
 return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
}
function studioError(message){
 if(typeof message!=='string')return message;
 const detail=desktopRequestErrorDetail(message);
 return (studioLanguage==='en'&&desktopCopy[detail])||StudioLanguage.message(detail,studioLanguage);
}
