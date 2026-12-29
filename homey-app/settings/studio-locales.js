// Studio-authored interface strings. Dutch keys map to English, French, German and Spanish.
const StudioMessages = {
  "Meerdere hoofdschermen": ["Multiple main displays", "Plusieurs écrans principaux", "Mehrere Hauptbildschirme", "Varias pantallas principales"],
  "Meerdere hoofdschermen op deze pagina": ["Multiple main displays on this page", "Plusieurs écrans principaux sur cette page", "Mehrere Hauptbildschirme auf dieser Seite", "Varias pantallas principales en esta página"],
  "Blader met de linker- en rechterknop naast het hoofdscherm. Dit vervangt 1× indrukken zolang deze optie aanstaat.": ["Use the left and right side buttons to browse. This overrides their single-press actions while enabled.", "Utilisez les boutons gauche et droit pour défiler. Cette option remplace leurs actions à simple pression.", "Mit den Seitentasten links und rechts blättern. Dies ersetzt den einfachen Tastendruck, solange die Option aktiv ist.", "Usa los botones izquierdo y derecho para cambiar de pantalla. Esta opción sustituye la pulsación simple mientras esté activa."],
  "Hoofdscherm toevoegen": ["Add main display", "Ajouter un écran principal", "Hauptbildschirm hinzufügen", "Añadir pantalla principal"],
  "Hoofdscherm verwijderen": ["Remove main display", "Supprimer un écran principal", "Hauptbildschirm entfernen", "Eliminar pantalla principal"],
  "Hoofdscherm ⟦0⟧ van deze pagina verwijderen?": ["Remove main display ⟦0⟧ from this page?", "Retirer l’écran principal ⟦0⟧ de cette page ?", "Hauptbildschirm ⟦0⟧ von dieser Seite entfernen?", "¿Eliminar la pantalla principal ⟦0⟧ de esta página?"],
  "Vorig hoofdscherm": ["Previous main display", "Écran principal précédent", "Vorheriger Hauptbildschirm", "Pantalla principal anterior"],
  "Volgend hoofdscherm": ["Next main display", "Écran principal suivant", "Nächster Hauptbildschirm", "Pantalla principal siguiente"],
  "Controleer de hoofdschermen van deze pagina.": ["Check the main displays on this page.", "Vérifiez les écrans principaux de cette page.", "Prüfen Sie die Hauptbildschirme dieser Seite.", "Revisa las pantallas principales de esta página."],
  "Sluit een hoofdscherm aan.": ["Connect a main display.", "Branchez un écran principal.", "Schließen Sie einen Hauptbildschirm an.", "Conecta una pantalla principal."],
  "Meerdere hoofdschermen vereisen paneelfirmware 0.3.404 of nieuwer.": ["Multiple main displays require panel firmware 0.3.404 or later.", "Plusieurs écrans principaux nécessitent le micrologiciel 0.3.404 ou ultérieur.", "Mehrere Hauptbildschirme erfordern Panel-Firmware 0.3.404 oder neuer.", "Varias pantallas principales requieren firmware 0.3.404 o posterior."],
  "Vast": ["Fixed", "Fixe", "Fest", "Fijo"],
  "Helderheid per pagina": ["Page brightness", "Luminosité de la page", "Seitenhelligkeit", "Brillo de página"],
  "Een vaste waarde geldt voor het hoofdscherm en de knopschermen, ook bij automatisch dimmen.": ["A fixed level applies to the main and button displays even when automatic dimming is enabled.", "Une valeur fixe s’applique à l’écran principal et aux écrans des boutons, même avec la luminosité automatique.", "Ein fester Wert gilt auch bei automatischer Dimmung für Hauptdisplay und Tastendisplays.", "El valor fijo se aplica a la pantalla principal y a las de los botones incluso con el brillo automático."],
  "Helderheid per pagina vereist paneelfirmware 0.3.403 of nieuwer.": ["Page brightness requires panel firmware 0.3.403 or later.", "La luminosité par page nécessite le micrologiciel 0.3.403 ou ultérieur.", "Die Seitenhelligkeit erfordert Panel-Firmware 0.3.403 oder neuer.", "El brillo por página requiere firmware 0.3.403 o posterior."],
  "Camera’s vereisen paneelfirmware 0.3.398 of nieuwer.": ["Cameras require panel firmware 0.3.398 or later.", "Les caméras nécessitent le micrologiciel 0.3.398 ou ultérieur.", "Kameras erfordern Firmware 0.3.398 oder höher.", "Las cámaras requieren firmware 0.3.398 o posterior."],
  "Geen camera beschikbaar.": ["No camera available.", "Aucune caméra disponible.", "Keine Kamera verfügbar.", "No hay cámaras disponibles."],
  "Vergelijkingen vereisen paneelfirmware 0.3.397 of nieuwer.": ["Comparisons require panel firmware 0.3.397 or later.", "Les comparaisons nécessitent le micrologiciel 0.3.397 ou ultérieur.", "Vergleiche erfordern Firmware 0.3.397 oder höher.", "Las comparaciones requieren firmware 0.3.397 o posterior."],
  "Eerste passende regel": ["First matching rule", "Première règle correspondante", "Erste passende Regel", "Primera regla coincidente"],
  "De eerste passende regel geldt. Bij een ontbrekende waarde blijft het lampje uit.": ["The first match wins. Missing values turn the light off.", "La première règle correspondante s’applique. Sans valeur, le voyant reste éteint.", "Die erste passende Regel gilt. Ohne Wert bleibt die LED aus.", "Se aplica la primera coincidencia. Sin valor, el piloto se apaga."],
  "Bij geen overeenkomst": ["If no rule matches", "Si aucune règle ne correspond", "Wenn keine Regel zutrifft", "Si no hay coincidencia"],
  "Tot (exclusief)": ["To (exclusive)", "À (exclu)", "Bis (exklusiv)", "Hasta (excluido)"],
  "Vanaf … tot": ["From … to", "De … à", "Von … bis", "Desde … hasta"],
  "Groter dan of gelijk aan": ["Greater than or equal to", "Supérieur ou égal à", "Größer oder gleich", "Mayor o igual que"],
  "Groter dan": ["Greater than", "Supérieur à", "Größer als", "Mayor que"],
  "Kleiner dan of gelijk aan": ["Less than or equal to", "Inférieur ou égal à", "Kleiner oder gleich", "Menor o igual que"],
  "Kleiner dan": ["Less than", "Inférieur à", "Kleiner als", "Menor que"],
  "Niet gelijk aan": ["Not equal to", "Différent de", "Ungleich", "Distinto de"],
  "Gelijk aan": ["Equal to", "Égal à", "Gleich", "Igual a"],
  "Vergelijking": ["Comparison", "Comparaison", "Vergleich", "Comparación"],
  "Vergelijkingen": ["Comparisons", "Comparaisons", "Vergleiche", "Comparaciones"],
  "Vul een unieke waarde in. Maximaal 16 regels en 48 UTF-8-bytes per tekst.": ["Enter a unique value. Up to 16 rules and 48 UTF-8 bytes per text.", "Saisissez une valeur unique. Maximum de 16 règles et de 48 octets UTF-8 par texte.", "Eindeutigen Wert eingeben. Bis zu 16 Regeln und 48 UTF-8-Bytes pro Text.", "Introduce un valor único. Máximo de 16 reglas y 48 bytes UTF-8 por texto."],
  "Geschiedenis niet beschikbaar.": ["History unavailable.", "Historique indisponible.", "Verlauf nicht verfügbar.", "Historial no disponible."],
  "Testwaarde toevoegen": ["Add test value", "Ajouter la valeur de test", "Testwert hinzufügen", "Añadir valor de prueba"],
  "Bereik toevoegen vanaf testwaarde": ["Start range at test value", "Créer une plage à partir de la valeur de test", "Bereich ab Testwert hinzufügen", "Iniciar intervalo en el valor de prueba"],
  "Nog geen waarden ontvangen.": ["No values received yet.", "Aucune valeur reçue.", "Noch keine Werte empfangen.", "Aún no se han recibido valores."],
  "Geschiedenis wissen": ["Clear history", "Effacer l’historique", "Verlauf löschen", "Borrar historial"],
  "Bekende waarden": ["Known values", "Valeurs connues", "Bekannte Werte", "Valores conocidos"],
  "Eerder ontvangen": ["Previously received", "Valeurs reçues", "Bisher empfangen", "Valores recibidos"],
  "Huidige waarde": ["Current value", "Valeur actuelle", "Aktueller Wert", "Valor actual"],
  "Testwaarde": ["Test value", "Valeur de test", "Testwert", "Valor de prueba"],
  "Bereiken": ["Ranges", "Plages", "Bereiche", "Intervalos"],
  "Exacte waarden": ["Exact values", "Valeurs exactes", "Exakte Werte", "Valores exactos"],
  "Regels voor": ["Rules for", "Règles pour", "Regeln für", "Reglas para"],
  "Icoon en tekst": ["Icon and text", "Icône et texte", "Symbol und Text", "Icono y texto"],
  "Toon op paneel": ["Show on panel", "Afficher sur le panneau", "Auf dem Panel anzeigen", "Mostrar en el panel"],
  "Vanaf ⟦0⟧": ["From ⟦0⟧", "À partir de ⟦0⟧", "Ab ⟦0⟧", "Desde ⟦0⟧"],
  "⟦0⟧ tot ⟦1⟧": ["⟦0⟧ to ⟦1⟧", "De ⟦0⟧ à ⟦1⟧", "⟦0⟧ bis ⟦1⟧", "De ⟦0⟧ a ⟦1⟧"],
  "Vast icoon": ["Fixed icon", "Icône fixe", "Festes Symbol", "Icono fijo"],
  "Icoon op basis van een waarde": ["Icon based on a value", "Icône selon une valeur", "Wertabhängiges Symbol", "Icono según un valor"],
  "Vast label": ["Fixed label", "Libellé fixe", "Feste Beschriftung", "Etiqueta fija"],
  "Icoon op basis van een waarde met vast label": ["Value-based icon with a fixed label", "Icône selon une valeur avec libellé fixe", "Wertabhängiges Symbol mit fester Beschriftung", "Icono según un valor con etiqueta fija"],
  "Dynamische opmaak": ["Dynamic formatting", "Mise en forme dynamique", "Dynamische Formatierung", "Formato dinámico"],
  "Vaste opmaak": ["Fixed formatting", "Mise en forme fixe", "Feste Formatierung", "Formato fijo"],
  "Waarde toevoegen": ["Add value","Ajouter une valeur","Wert hinzufügen","Añadir valor"],
  "Gebruik de exacte waarde. Zonder overeenkomst blijft het lampje uit.": ["Enter the exact value. No match turns the light off.","Saisissez la valeur exacte. Sans correspondance, le voyant reste éteint.","Exakten Wert eingeben. Ohne Treffer bleibt die LED aus.","Introduce el valor exacto. Sin coincidencia, el indicador se apaga."],
  "Controleer de bron, waarden en helderheid van het statuslampje.": ["Check the status light source, values and brightness.","Vérifiez la source, les valeurs et la luminosité du voyant.","Quelle, Werte und Helligkeit der Status-LED prüfen.","Comprueba la fuente, los valores y el brillo del indicador."],
  "Kleur per waarde voor het statuslampje vereist paneelfirmware 0.3.396 of nieuwer.": ["Status light colours by value require panel firmware 0.3.396 or newer.","La couleur du voyant par valeur nécessite le firmware 0.3.396 ou ultérieur.","Statusfarben nach Wert erfordern Panel-Firmware 0.3.396 oder neuer.","Los colores por valor del indicador requieren el firmware 0.3.396 o posterior."],
  "Paneel herstarten": ["Restart panel", "Redémarrer le panneau", "Panel neu starten", "Reiniciar panel"],
  "Paneel ⟦0⟧ herstarten": ["Restart panel ⟦0⟧", "Redémarrer le panneau ⟦0⟧", "Panel ⟦0⟧ neu starten", "Reiniciar panel ⟦0⟧"],
  "Het paneel is kort offline. Je instellingen en ontwerp blijven behouden.": ["The panel will briefly go offline. Your settings and design will be preserved.", "Le panneau sera brièvement hors ligne. Vos réglages et votre configuration seront conservés.", "Das Panel ist kurz offline. Einstellungen und Design bleiben erhalten.", "El panel se desconectará brevemente. Se conservarán los ajustes y el diseño."],
  "Het paneel heeft de herstart bevestigd.": ["The panel accepted the restart request.", "Le panneau a accepté la demande de redémarrage.", "Das Panel hat den Neustart bestätigt.", "El panel ha aceptado la solicitud de reinicio."],
  "Herstarten vereist paneelfirmware 0.3.395 of nieuwer.": ["Restart requires panel firmware 0.3.395 or later.", "Le redémarrage nécessite le firmware 0.3.395 ou ultérieur.", "Der Neustart erfordert Panel-Firmware ab 0.3.395.", "El reinicio requiere firmware 0.3.395 o posterior."],
  "Het paneel is bezig en kan nu niet herstarten.": ["The panel is busy and cannot restart now.", "Le panneau est occupé et ne peut pas redémarrer maintenant.", "Das Panel ist beschäftigt und kann jetzt nicht neu starten.", "El panel está ocupado y no se puede reiniciar ahora."],
  "Emoji": ["Emoji", "Emoji", "Emoji", "Emoji"],
  "Gezichten en gebaren": ["Faces and gestures", "Visages et gestes", "Gesichter und Gesten", "Caras y gestos"],
  "Huis en tuin": ["Home and garden", "Maison et jardin", "Haus und Garten", "Casa y jardín"],
  "Weer en natuur": ["Weather and nature", "Météo et nature", "Wetter und Natur", "Tiempo y naturaleza"],
  "Eten en drinken": ["Food and drink", "Cuisine et boissons", "Essen und Trinken", "Comida y bebida"],
  "Vervoer en reizen": ["Travel and transport", "Voyages et transports", "Reisen und Verkehr", "Viajes y transporte"],
  "Symbolen en kleuren": ["Symbols and colors", "Symboles et couleurs", "Symbole und Farben", "Símbolos y colores"],
  "Automatiseringen": ["Automations", "Automatisations", "Automatisierungen", "Automatizaciones"],
  "Agenda’s": ["Calendars", "Calendriers", "Kalender", "Calendarios"],
  "Gesprekken": ["Conversations", "Conversations", "Gespräche", "Conversaciones"],
  "Gebeurtenissen": ["Events", "Événements", "Ereignisse", "Eventos"],
  "Getalwaarden": ["Numbers", "Valeurs numériques", "Zahlenwerte", "Valores numéricos"],
  "Keuzelijsten": ["Selection lists", "Listes de choix", "Auswahllisten", "Listas de selección"],
  "Takenlijsten": ["To-do lists", "Listes de tâches", "Aufgabenlisten", "Listas de tareas"],
  "Spraak": ["Speech", "Parole", "Sprache", "Voz"],
  "Updates": ["Updates", "Mises à jour", "Updates", "Actualizaciones"],
  "Zones": ["Zones", "Zones", "Zonen", "Zonas"],
  "Voertuigen": ["Vehicles", "Véhicules", "Fahrzeuge", "Vehículos"],

  "Schakelaars": ["Switches", "Interrupteurs", "Schalter", "Interruptores"],
  "Sensoren": ["Sensors", "Capteurs", "Sensoren", "Sensores"],
  "Binaire sensoren": ["Binary sensors", "Capteurs binaires", "Binärsensoren", "Sensores binarios"],
  "Zonwering": ["Covers", "Volets et stores", "Beschattung", "Persianas"],
  "Sloten": ["Locks", "Serrures", "Schlösser", "Cerraduras"],
  "Aanwezigheid": ["Presence", "Présence", "Anwesenheit", "Presencia"],
  "Scripts": ["Scripts", "Scripts", "Skripte", "Scripts"],
  "Ventilatoren": ["Fans", "Ventilateurs", "Ventilatoren", "Ventiladores"],
  "Verlichtingssterkte": ["Illuminance", "Éclairement", "Beleuchtungsstärke", "Iluminancia"],
  "Energieverbruik": ["Energy consumption", "Consommation d’énergie", "Energieverbrauch", "Consumo de energía"],
  "CO₂": ["CO₂", "CO₂", "CO₂", "CO₂"],
  "Beweging": ["Motion", "Mouvement", "Bewegung", "Movimiento"],
  "Contact": ["Contact", "Contact", "Kontakt", "Contacto"],
  "Dempen": ["Mute", "Couper le son", "Stummschalten", "Silenciar"],
  "Stroomsterkte": ["Current", "Intensité", "Stromstärke", "Corriente"],
  "Spanning": ["Voltage", "Tension", "Spannung", "Voltaje"],
  "Verdieping": ["Floor", "Étage", "Etage", "Planta"],
  "Integratie": ["Integration", "Intégration", "Integration", "Integración"],
  "Alleen beschikbare entiteiten": ["Available entities only", "Entités disponibles uniquement", "Nur verfügbare Entitäten", "Solo entidades disponibles"],
  "Diagnostiek verbergen": ["Hide diagnostics", "Masquer les diagnostics", "Diagnose ausblenden", "Ocultar diagnósticos"],
  "Configuratie verbergen": ["Hide configuration", "Masquer la configuration", "Konfiguration ausblenden", "Ocultar configuración"],
  "Extra attributen verbergen": ["Hide extra attributes", "Masquer les attributs supplémentaires", "Zusätzliche Attribute ausblenden", "Ocultar atributos adicionales"],
  "Helpers": ["Helpers", "Entrées", "Helfer", "Ayudantes"],
  "Overige": ["Other", "Autres", "Sonstige", "Otros"],
  "Extra attributen": ["Extra attributes", "Attributs supplémentaires", "Zusätzliche Attribute", "Atributos adicionales"],
  "Alle": ["All", "Tous", "Alle", "Todos"],
  "Meer filters": ["More filters", "Plus de filtres", "Weitere Filter", "Más filtros"],
  "Alle filters wissen": ["Clear all filters", "Effacer tous les filtres", "Alle Filter löschen", "Borrar todos los filtros"],

  "Vorig ontwerp herstellen": ["Restore previous design", "Restaurer la conception précédente", "Vorheriges Design wiederherstellen", "Restaurar el diseño anterior"],
  "Het laatst vervangen ontwerp wordt opnieuw toegepast op dit paneel.": ["The last replaced design will be restored on this panel.", "La dernière conception remplacée sera restaurée sur ce panneau.", "Das zuletzt ersetzte Design wird auf diesem Panel wiederhergestellt.", "Se restaurará el último diseño sustituido en este panel."],
  "Vorig ontwerp hersteld.": ["Previous design restored.", "Conception précédente restaurée.", "Vorheriges Design wiederhergestellt.", "Diseño anterior restaurado."],
  "De configuratie is elders gewijzigd. Je concept blijft behouden. Open Studio opnieuw voor de nieuwste versie.": ["Settings changed elsewhere. Your draft is safe. Reopen Studio for the latest version.", "Les réglages ont été modifiés ailleurs. Votre brouillon est conservé. Rouvrez Studio pour obtenir la dernière version.", "Die Einstellungen wurden an anderer Stelle geändert. Dein Entwurf bleibt erhalten. Öffne Studio erneut, um die neueste Version zu laden.", "La configuración ha cambiado en otro lugar. Se conserva tu borrador. Vuelve a abrir Studio para obtener la última versión."],
  "configuratie ⟦0⟧": ["configuration ⟦0⟧", "configuration ⟦0⟧", "Konfiguration ⟦0⟧", "configuración ⟦0⟧"],
  "De Studio-aanvraag is mislukt.": ["The Studio request failed.", "La demande de Studio a échoué.", "Die Studio-Anfrage ist fehlgeschlagen.", "La solicitud de Studio ha fallado."],
  "Ongeldige knopscherm-highlight-instelling.": ["Invalid button screen highlight setting.", "Réglage de surbrillance de l’écran du bouton non valide.", "Ungültige Hervorhebungseinstellung für den Tastenbildschirm.", "Ajuste de resaltado de la pantalla del botón no válido."],
  "Ongeldige Button+ Studio Desktop-link.": ["Invalid Button+ Studio Desktop link.", "Lien Button+ Studio Desktop non valide.", "Ungültiger Link für Button+ Studio Desktop.", "Enlace de Button+ Studio Desktop no válido."],
  "Home Assistant heeft de aanvraag van Button+ Studio niet beantwoord.": ["Home Assistant did not respond to the Button+ Studio request.", "Home Assistant n’a pas répondu à la demande de Button+ Studio.", "Home Assistant hat auf die Anfrage von Button+ Studio nicht geantwortet.", "Home Assistant no ha respondido a la solicitud de Button+ Studio."],
  "Dit paneel heeft al een ontwerp van een andere installatie.": ["This panel already has a design from another installation.", "Ce panneau contient déjà une conception provenant d’une autre installation.", "Dieses Panel enthält bereits ein Design aus einer anderen Installation.", "Este panel ya tiene un diseño de otra instalación."],
  "Het ontwerp is elders gewijzigd. Herlaad Button+ Studio.": ["The design was changed elsewhere. Reload Button+ Studio.", "La conception a été modifiée ailleurs. Rechargez Button+ Studio.", "Das Design wurde an anderer Stelle geändert. Lade Button+ Studio neu.", "El diseño se ha modificado en otro lugar. Vuelve a cargar Button+ Studio."],
  "Kies een Button+ Studio-back-up uit Home Assistant.": ["Choose a Button+ Studio backup from Home Assistant.", "Choisissez une sauvegarde Button+ Studio provenant de Home Assistant.", "Wähle eine Sicherung von Button+ Studio aus Home Assistant.", "Elige una copia de seguridad de Button+ Studio de Home Assistant."],
  "De eigen iconen in de reservekopie zijn ongeldig.": ["The custom icons in the backup are invalid.", "Les icônes personnalisées de la sauvegarde ne sont pas valides.", "Die eigenen Symbole in der Sicherung sind ungültig.", "Los iconos personalizados de la copia de seguridad no son válidos."],
  "Open het paneel opnieuw.": ["Reopen the panel.", "Rouvrez le panneau.", "Öffne das Panel erneut.", "Vuelve a abrir el panel."],
  "Ongeldige achtergrondbibliotheek.": ["Invalid background library.", "Bibliothèque d’arrière-plans non valide.", "Ungültige Hintergrundbibliothek.", "Biblioteca de fondos no válida."],
  "Ongeldig aantal pixels voor de achtergrond.": ["Invalid background pixel count.", "Nombre de pixels de l’arrière-plan non valide.", "Ungültige Pixelanzahl für den Hintergrund.", "Número de píxeles del fondo no válido."],
  "Zelfstandige .svg van maximaal ⟦1⟧ KiB. Studio schaalt de afbeelding naar het scherm en snijdt zo nodig bij.": ["Standalone .svg up to ⟦1⟧ KiB. Studio scales the image to fit the screen and crops it if needed.", "Fichier .svg autonome de ⟦1⟧ Kio maximum. Studio adapte l’image à l’écran et la recadre si nécessaire.", "Eigenständige .svg-Datei mit maximal ⟦1⟧ KiB. Studio passt das Bild an den Bildschirm an und schneidet es bei Bedarf zu.", "Archivo .svg independiente de hasta ⟦1⟧ KiB. Studio ajusta la imagen a la pantalla y la recorta si es necesario."],
  "Ruw RGB565-bestand (.rgb565, .raw of .bin), zonder header. Pixels staan per rij vanaf linksboven.": ["Raw RGB565 file (.rgb565, .raw or .bin) without a header. Pixels are arranged row by row from the top left.", "Fichier RGB565 brut (.rgb565, .raw ou .bin) sans en-tête. Les pixels sont disposés ligne par ligne à partir du coin supérieur gauche.", "RGB565-Rohdatei (.rgb565, .raw oder .bin) ohne Header. Die Pixel sind zeilenweise ab der oberen linken Ecke angeordnet.", "Archivo RGB565 sin procesar (.rgb565, .raw o .bin) sin cabecera. Los píxeles se organizan por filas desde la esquina superior izquierda."],
  "Upload een achtergrond en kies die later in een hoofdscherm of knopscherm.": ["Upload a background to use later on a main screen or button screen.", "Importez un arrière-plan à utiliser ensuite sur un écran principal ou un écran de bouton.", "Lade einen Hintergrund hoch, um ihn später für einen Haupt- oder Tastenbildschirm auszuwählen.", "Sube un fondo para usarlo más tarde en una pantalla principal o de botón."],
  "Gedeelde onderdelen": ["Shared components", "Éléments partagés", "Gemeinsame Elemente", "Elementos compartidos"],
  "Homey Flow starten": ["Start a Homey Flow", "Lancer un Flow Homey", "Homey Flow starten", "Iniciar un Flow de Homey"],
  "Actie verwijderen": ["Remove action", "Supprimer l’action", "Aktion entfernen", "Eliminar acción"],
  "Kies een bruikbaar paginasjabloon.": ["Choose a usable page template.", "Choisissez un modèle de page utilisable.", "Wähle eine verwendbare Seitenvorlage.", "Elige una plantilla de página válida."],
  "MQTT-topic": ["MQTT topic", "Sujet MQTT", "MQTT-Topic", "Tema MQTT"],
  "Deze melding is inmiddels gewijzigd.": ["This incident has changed.", "Cet incident a été modifié.", "Diese Meldung wurde inzwischen geändert.", "Esta incidencia ha cambiado."],
  "Ongeldige paginasjablonen.": ["Invalid page templates.", "Modèles de page non valides.", "Ungültige Seitenvorlagen.", "Plantillas de página no válidas."],
  "Open eerst de nieuwste versie van het ontwerp.": ["Open the latest version of the design first.", "Ouvrez d’abord la dernière version de la conception.", "Öffne zuerst die neueste Version des Designs.", "Abre primero la última versión del diseño."],
  "⟦0⟧ is niet bereikbaar.": ["Cannot connect to ⟦0⟧.", "Impossible de se connecter à ⟦0⟧.", "⟦0⟧ ist nicht erreichbar.", "No se puede conectar con ⟦0⟧."],
  "Datum": ["Date", "Date", "Datum", "Fecha"],
  "Plaats het opgeslagen ontwerp op dit paneel.": ["Deploy the saved design to this panel.", "Déployez la conception enregistrée sur ce panneau.", "Übertrage das gespeicherte Design auf dieses Panel.", "Envía el diseño guardado a este panel."],
  "Geplaatst en gecontroleerd.": ["Deployed and verified.", "Déploiement vérifié.", "Übertragen und überprüft.", "Enviado y verificado."],
  "Controleer het gekozen paneel.": ["Check the selected panel.", "Vérifiez le panneau sélectionné.", "Prüfe das ausgewählte Panel.", "Comprueba el panel seleccionado."],
  "Ontwerp plaatsen": ["Deploy design", "Déployer la conception", "Design übertragen", "Enviar diseño"],
  "De status van het paneel is gewijzigd. Open de plaatsing opnieuw.": ["The panel status has changed. Reopen the deployment dialog.", "L’état du panneau a changé. Rouvrez la fenêtre de déploiement.", "Der Panelstatus hat sich geändert. Öffne den Übertragungsdialog erneut.", "El estado del panel ha cambiado. Vuelve a abrir el diálogo de envío."],
  "Homey heeft de plaatsing nog niet bevestigd.": ["Homey has not confirmed deployment yet.", "Homey n’a pas encore confirmé le déploiement.", "Homey hat die Übertragung noch nicht bestätigt.", "Homey aún no ha confirmado el envío."],
  "Update via USB": ["Update via USB", "Mise à jour par USB", "Update über USB", "Actualizar por USB"],
  "Geen verbinding": ["Disconnected", "Déconnecté", "Keine Verbindung", "Sin conexión"],
  "Dit paneelontwerp is elders gewijzigd.": ["This panel design was changed elsewhere.", "Cette conception de panneau a été modifiée ailleurs.", "Dieses Paneldesign wurde an anderer Stelle geändert.", "Este diseño de panel se ha modificado en otro lugar."],
  "Kies een afmeldtermijn tussen 1 en 3650 dagen, of schakel automatisch afmelden uit.": ["Choose a dismissal period of 1 to 3650 days or disable automatic dismissal.", "Choisissez un délai de 1 à 3650 jours ou désactivez le masquage automatique.", "Wähle eine Frist von 1 bis 3650 Tagen oder deaktiviere das automatische Ausblenden.", "Elige un plazo de 1 a 3650 días o desactiva el cierre automático."],
  "Bericht voor aan / uit": ["On/off message", "Message marche/arrêt", "Nachricht für Ein/Aus", "Mensaje de encendido y apagado"],
  "Bericht voor meer": ["Increase message", "Message d’augmentation", "Nachricht zum Erhöhen", "Mensaje para aumentar"],
  "Bericht voor minder": ["Decrease message", "Message de diminution", "Nachricht zum Verringern", "Mensaje para reducir"],
  "Kies een apparaat.": ["Choose a device.", "Choisissez un appareil.", "Wähle ein Gerät.", "Elige un dispositivo."],
  "Kies een lamp.": ["Choose a light.", "Choisissez une lampe.", "Wähle eine Lampe.", "Elige una luz."],
  "Gebruik maximaal 24 UTF-8-bytes voor het label.": ["Use up to 24 UTF-8 bytes for the label.", "Limitez le libellé à 24 octets UTF-8.", "Verwende maximal 24 UTF-8-Byte für die Beschriftung.", "Usa un máximo de 24 bytes UTF-8 para la etiqueta."],
  "Laat de lichtsensor de helderheid van het paneel aanpassen.": ["Let the light sensor adjust panel brightness.", "Laissez le capteur de lumière régler la luminosité du panneau.", "Lass den Lichtsensor die Helligkeit des Panels anpassen.", "Deja que el sensor de luz ajuste el brillo del panel."],
  "Het doelscherm bestaat niet meer.": ["The target screen no longer exists.", "L’écran cible n’existe plus.", "Der Zielbildschirm existiert nicht mehr.", "La pantalla de destino ya no existe."],
  "Dit weersjabloon is niet beschikbaar voor deze bron.": ["This weather template is unavailable for this source.", "Ce modèle météo est indisponible pour cette source.", "Diese Wettervorlage ist für diese Quelle nicht verfügbar.", "Esta plantilla meteorológica no está disponible para esta fuente."],
  "Selecteer een hoofdscherm.": ["Select a main screen.", "Sélectionnez un écran principal.", "Wähle einen Hauptbildschirm.", "Selecciona una pantalla principal."],
  "Taal": ["Language", "Langue", "Sprache", "Idioma"],
  "Kies de taal en datumnotatie voor je panelen.": ["Choose the language and date format used on your panels.", "Choisissez la langue et le format de date de vos panneaux.", "Wähle Sprache und Datumsformat für deine Panels.", "Elige el idioma y el formato de fecha de tus paneles."],
  "Studio gebruikt een 24-uursklok en de tijdzone van je computer (⟦0⟧).": ["Studio uses a 24-hour clock and your computer’s time zone (⟦0⟧).", "Studio utilise le format 24 heures et le fuseau horaire de votre ordinateur (⟦0⟧).", "Studio verwendet das 24-Stunden-Format und die Zeitzone deines Computers (⟦0⟧).", "Studio utiliza el formato de 24 horas y la zona horaria del ordenador (⟦0⟧)."],
  "Taal opslaan": ["Save language", "Enregistrer la langue", "Sprache speichern", "Guardar idioma"],
  "Status-topic": ["Status topic", "Sujet d’état", "Status-Topic", "Tema de estado"],
  "Knopactie-topic": ["Button action topic", "Sujet d’action du bouton", "Topic für Tastenaktionen", "Tema de acción del botón"],
  "Niveau-topic (optioneel)": ["Level topic (optional)", "Sujet de niveau (facultatif)", "Topic für den Wert (optional)", "Tema de nivel (opcional)"],
  "Aanpassen-topic (optioneel)": ["Adjustment topic (optional)", "Sujet de réglage (facultatif)", "Topic zum Anpassen (optional)", "Tema de ajuste (opcional)"],
  "Apparaten horen bij een apparaatoverzicht.": ["Devices belong in a device overview.", "Les appareils doivent figurer dans une vue d’ensemble des appareils.", "Geräte gehören in eine Geräteübersicht.", "Los dispositivos deben estar en una vista general de dispositivos."],
  "Een paginasjabloon verwijst naar een ontbrekend scherm of knopmodule.": ["A page template refers to a missing screen or button module.", "Un modèle de page fait référence à un écran ou à un module de boutons manquant.", "Eine Seitenvorlage verweist auf einen fehlenden Bildschirm oder ein fehlendes Tastenmodul.", "Una plantilla de página hace referencia a una pantalla o a un módulo de botones que falta."],
  "Kies een actieve terugkeerpagina.": ["Choose an active return page.", "Choisissez une page de retour active.", "Wähle eine aktive Rückkehrseite.", "Elige una página de retorno activa."],
  "Kies een detailsjabloon voor het apparaatoverzicht.": ["Choose a detail template for the device overview.", "Choisissez un modèle de détail pour la vue d’ensemble des appareils.", "Wähle eine Detailvorlage für die Geräteübersicht.", "Elige una plantilla de detalles para la vista de dispositivos."],
  "Kies een geldig apparaat op een ander apparaatoverzicht.": ["Choose a valid device from another device overview.", "Choisissez un appareil valide dans une autre vue d’ensemble.", "Wähle ein gültiges Gerät aus einer anderen Geräteübersicht.", "Elige un dispositivo válido de otra vista de dispositivos."],
  "Kies verschillende meldingscategorieën en een paneel met minstens één knopmodule.": ["Choose distinct incident categories and a panel with at least one button module.", "Choisissez des catégories d’incidents distinctes et un panneau avec au moins un module de boutons.", "Wähle unterschiedliche Meldungskategorien und ein Panel mit mindestens einem Tastenmodul.", "Elige categorías de incidencias distintas y un panel con al menos un módulo de botones."],
  "Meldingscategorieën horen bij Storingsmeldingen.": ["Incident categories belong under Incidents.", "Les catégories d’incidents se trouvent dans Incidents.", "Meldungskategorien gehören zu den Störungsmeldungen.", "Las categorías de incidencias pertenecen a Incidencias."],
  "Ongeldige Energiebeheer-pagina.": ["Invalid energy management page.", "Page de gestion de l’énergie non valide.", "Ungültige Energiemanagementseite.", "Página de gestión de energía no válida."],
  "Ongeldige knopindeling voor raambekleding.": ["Invalid button layout for window coverings.", "Disposition des boutons non valide pour les stores.", "Ungültige Tastenbelegung für den Sonnenschutz.", "Distribución de botones no válida para persianas."],
  "Ongeldige pagina voor Onderdelen wisselen.": ["Invalid page for switching components.", "Page non valide pour le changement de composants.", "Ungültige Seite zum Wechseln der Elemente.", "Página no válida para cambiar elementos."],
  "Kies een paneelwaarde, weerbron, Home Assistant-entiteit of MQTT-topic als schermbron.": ["Choose a panel value, weather source, Home Assistant entity or MQTT topic as the screen source.", "Choisissez une valeur du panneau, une source météo, une entité Home Assistant ou un sujet MQTT comme source de l’écran.", "Wähle einen Panelwert, eine Wetterquelle, eine Home Assistant-Entität oder ein MQTT-Topic als Bildschirmquelle.", "Elige un valor del panel, una fuente meteorológica, una entidad de Home Assistant o un tema MQTT como fuente de pantalla."],
  "De configuratie is elders gewijzigd. Bewaar je concept en laad eerst de nieuwste configuratie.": ["The configuration changed elsewhere. Save your draft and load the latest configuration first.", "La configuration a changé ailleurs. Enregistrez votre brouillon et chargez d’abord la dernière configuration.", "Die Konfiguration wurde an anderer Stelle geändert. Speichere deinen Entwurf und lade zuerst die neueste Konfiguration.", "La configuración ha cambiado en otro lugar. Guarda el borrador y carga primero la configuración más reciente."],
  "Vul voor beide standen een geldige tekst in (maximaal 48 bytes per tekst).": ["Enter valid text for both states (up to 48 bytes each).", "Saisissez un texte valide pour chaque état (48 octets maximum par texte).", "Für beide Zustände gültigen Text eingeben (jeweils maximal 48 Byte).", "Escribe un texto válido para cada estado (máximo 48 bytes por texto)."],
  "Icoon naast de tekst": ["Icon beside text", "Icône à côté du texte", "Symbol neben dem Text", "Icono junto al texto"],
  "Alleen iconen": ["Icons only", "Icônes uniquement", "Nur Symbole", "Solo iconos"],
  "Kort": ["Short","Court","Kurz","Corto"],
  "Laaddetails": ["Charge details","Détails charge","Ladedetails","Datos de carga"],
  "Voorverwarmen": ["Preheat","Préchauffer","Vorheizen","Precalentar"],
  "Laden aan/uit": ["Charge on/off","Charge M/A","Laden an/aus","Carga sí/no"],
  "Start laden": ["Start charge","Démarrer","Laden starten","Iniciar carga"],
  "Stop laden": ["Stop charge","Arrêter","Laden stoppen","Parar carga"],
  "Laadt": ["Charging","En charge","Lädt","Cargando"],
  "Laadt niet": ["Not charging","Pas en charge","Lädt nicht","Sin carga"],
  "Gestopt": ["Stopped","Arrêté","Gestoppt","Detenido"],
  "Kabel los": ["Unplugged","Débranché","Getrennt","Desconectado"],
  "Aangesloten": ["Connected","Branché","Verbunden","Conectado"],
  "Volgeladen": ["Full","Chargé","Voll","Completo"],
  "Inactief": ["Idle","En attente","Inaktiv","Inactivo"],
  "Weg": ["Away","Absent","Unterwegs","Fuera"],
  "Afgesloten": ["Locked","Verrouillé","Verriegelt","Cerrado"],
  "Rijdt": ["Driving","En route","Fährt","En marcha"],
  "Klimaat aan": ["Climate on","Clim. active","Klima an","Clima activo"],
  "Klimaat uit": ["Climate off","Clim. arrêtée","Klima aus","Clima apagado"],
  "Bandenspanning laag": ["Low tyre pressure","Pression basse","Reifendruck niedrig","Presión baja"],
  "Bandenspanning OK": ["Tyre pressure OK","Pression OK","Reifendruck OK","Presión correcta"],
  "Laaddoel": ["Charge target","Objectif","Ladeziel","Objetivo"],
  "Vermogen": ["Power","Puissance","Leistung","Potencia"],
  "Snelheid": ["Speed","Vitesse","Tempo","Velocidad"],
  "Voertuigwaarschuwing": ["Vehicle alert","Alerte véhicule","Fahrzeugwarnung","Alerta del coche"],
  "Geen waarschuwingen": ["No alerts","Aucune alerte","Keine Warnungen","Sin alertas"],
  "Geen alarm": ["No alarm","Aucune alarme","Kein Alarm","Sin alarma"],
  "Kies een beschikbare auto.": ["Choose an available car.","Choisissez une voiture disponible.","Verfügbares Auto wählen.","Selecciona un coche disponible."],
  "Ongeldige autopagina.": ["Invalid car page.","Page de voiture invalide.","Ungültige Autoseite.","Página de coche no válida."],
  "Auto vereist een hoofdscherm en paneelfirmware 0.3.197 of nieuwer.": ["Car requires a main display and panel firmware 0.3.197 or later.","Voiture nécessite un écran principal et le firmware 0.3.197 ou ultérieur.","Auto benötigt ein Hauptdisplay und Firmware ab 0.3.197.","Coche requiere una pantalla principal y firmware 0.3.197 o posterior."],
  "Alleen om 05.00 uur lokale paneeltijd. Bij −75 dBm of zwakker wisselt het paneel alleen als een ander toegangspunt minstens 10 dB sterker is. Plaats het ontwerp om de wijziging toe te passen.": ["Only at 05:00 panel time. At −75 dBm or weaker, the panel switches only if another access point is at least 10 dB stronger. Deploy the design to apply.", "À 05 h 00 heure locale uniquement. À −75 dBm ou moins, le panneau change de point d’accès uniquement pour un gain de 10 dB minimum. Déployez le projet.", "Nur um 05:00 Uhr Ortszeit. Bei −75 dBm oder schwächer wechselt das Panel nur zu einem mindestens 10 dB stärkeren Zugangspunkt. Design übertragen.", "Solo a las 05:00 hora local. Con −75 dBm o menos, el panel solo cambia a un punto de acceso que mejore la señal al menos 10 dB. Aplica el diseño."],
  "Wifi-diagnose": ["Wi-Fi diagnostics", "Diagnostic Wi-Fi", "WLAN-Diagnose", "Diagnóstico wifi"],
  "Kanaal": ["Channel", "Canal", "Kanal", "Canal"],
  "Huidige verbinding": ["Current connection", "Connexion actuelle", "Aktuelle Verbindung", "Conexión actual"],
  "Alternatieven bij de nachtmeting": ["Alternatives at the nightly scan", "Alternatives lors du relevé nocturne", "Alternativen beim Nachtscan", "Alternativas en la medición nocturna"],
  "Geen alternatief gevonden.": ["No alternative found.", "Aucune alternative trouvée.", "Keine Alternative gefunden.", "No se encontró ninguna alternativa."],
  "Nog geen nachtmeting beschikbaar.": ["No nightly scan yet.", "Aucun relevé nocturne disponible.", "Noch kein Nachtscan verfügbar.", "Todavía no hay medición nocturna."],
  "Onderbrekingen sinds de herstart": ["Disconnections since restart", "Déconnexions depuis le redémarrage", "Abbrüche seit Neustart", "Desconexiones desde el reinicio"],
  "Laatste onderbreking": ["Last disconnection", "Dernière déconnexion", "Letzter Abbruch", "Última desconexión"],
  "Redencode": ["Reason code", "Code du motif", "Grundcode", "Código de motivo"],
  "Op dit paneel blijven sommige labels boven staan tot je de firmware bijwerkt naar 0.3.372 of nieuwer.": ["Some labels stay above the content until you update the panel to firmware 0.3.372 or later.","Certains libellés restent en haut jusqu’à la mise à jour du micrologiciel du panneau vers la version 0.3.372 ou ultérieure.","Einige Beschriftungen bleiben oben, bis die Panel-Firmware auf 0.3.372 oder neuer aktualisiert wird.","Algunas etiquetas permanecerán arriba hasta que actualices el firmware del panel a la versión 0.3.372 o posterior."],
  "Labelpositie": ["Label position","Position du libellé","Position der Beschriftung","Posición de la etiqueta"],
  "Label boven": ["Label above","Libellé en haut","Beschriftung oben","Etiqueta arriba"],
  "Label onder": ["Label below","Libellé en bas","Beschriftung unten","Etiqueta abajo"],
  "Ongeldige labelpositie.": ["Invalid label position.","Position du libellé non valide.","Ungültige Beschriftungsposition.","Posición de etiqueta no válida."],
  "Deze labelpositie vereist paneelfirmware 0.3.372 of nieuwer.": ["This label position requires panel firmware 0.3.372 or later.","Cette position du libellé nécessite le firmware 0.3.372 ou ultérieur.","Diese Beschriftungsposition erfordert Panel-Firmware 0.3.372 oder neuer.","Esta posición de etiqueta requiere el firmware 0.3.372 o posterior."],
  "Tekst boven icoon": ["Text above icon", "Texte au-dessus de l’icône", "Text über dem Symbol", "Texto sobre el icono"],
  "Laat leeg om het paginanummer te tonen.": ["Leave blank to show the page number.", "Laissez vide pour afficher le numéro de page.", "Leer lassen, um die Seitenzahl anzuzeigen.", "Deja el campo vacío para mostrar el número de página."],
  "Knopblad verwijderen": ["Delete button sheet", "Supprimer le volet de boutons", "Tastenblatt löschen", "Eliminar hoja de botones"],
  "Knopblad verwijderen?": ["Delete button sheet?", "Supprimer le volet de boutons ?", "Tastenblatt löschen?", "¿Eliminar la hoja de botones?"],
  "Weet je zeker dat je knopblad ⟦0⟧ van ‘⟦1⟧’ met alle knoppen wilt verwijderen?": ["Are you sure you want to delete button sheet ⟦0⟧ of “⟦1⟧” and all its buttons?", "Voulez-vous vraiment supprimer le volet ⟦0⟧ de « ⟦1⟧ » avec tous ses boutons ?", "Möchtest du Tastenblatt ⟦0⟧ von „⟦1⟧“ mit allen Tasten wirklich löschen?", "¿Quieres eliminar la hoja de botones ⟦0⟧ de «⟦1⟧» con todos sus botones?"],
  "Alleen het eerste knopblad blijft over. De bladerknop linksonder verdwijnt.": ["Only the first sheet will remain. The bottom left navigation button will disappear.", "Seul le premier volet restera. Le bouton de navigation en bas à gauche disparaîtra.", "Nur das erste Tastenblatt bleibt erhalten. Die Blättertaste unten links entfällt.", "Solo quedará la primera hoja. El botón de navegación inferior izquierdo desaparecerá."],
  "Meerdere subschermen": ["Multiple subpages", "Plusieurs sous-pages", "Mehrere Unterseiten", "Varias subpáginas"],
  "Meer knoppen op deze pagina": ["More buttons on this page", "Plus de boutons sur cette page", "Mehr Tasten auf dieser Seite", "Más botones en esta página"],
  "Button volgorde": ["Button order", "Ordre des boutons", "Tastenreihenfolge", "Orden de botones"],
  "Sleep een knop naar een andere plek of klik op twee knoppen om ze te wisselen.": ["Drag a button to another position or click two buttons to swap them.", "Faites glisser un bouton ou cliquez sur deux boutons pour les permuter.", "Ziehe eine Taste an eine andere Stelle oder klicke auf zwei Tasten, um sie zu tauschen.", "Arrastra un botón a otra posición o pulsa dos botones para intercambiarlos."],
  "Knopblad toevoegen": ["Add button sheet", "Ajouter un volet de boutons", "Tastenblatt hinzufügen", "Añadir hoja de botones"],
  "Knopblad": ["Button sheet", "Volet de boutons", "Tastenblatt", "Hoja de botones"],
  "Volgend knopblad": ["Next button sheet", "Volet de boutons suivant", "Nächstes Tastenblatt", "Siguiente hoja de botones"],
  "Klik op Meer om de knop in te stellen. Blader met 1× bij Knoptesten.": ["Select More to configure the button. Use 1× under Button tests to change sheets.", "Sélectionnez Plus pour configurer le bouton. Utilisez 1× dans les tests des boutons pour changer de volet.", "Wähle Mehr, um die Taste einzurichten. Blättere mit 1× unter Tastentests.", "Selecciona Más para configurar el botón. Usa 1× en las pruebas de botones para cambiar de hoja."],
  "Maak de extra knopbladen leeg op één knop na.": ["Leave at most one button on the extra sheets.", "Laissez au maximum un bouton sur les volets supplémentaires.", "Auf den zusätzlichen Blättern darf höchstens eine Taste belegt sein.", "Deja como máximo un botón en las hojas adicionales."],
  "Maak de knop linksonder vrij om te bladeren.": ["Free the bottom left button to browse.", "Libérez le bouton en bas à gauche pour naviguer.", "Gib die Taste unten links zum Blättern frei.", "Libera el botón inferior izquierdo para navegar."],
  "Ongeldig knopblad.": ["Invalid button sheet.", "Volet de boutons non valide.", "Ungültiges Tastenblatt.", "Hoja de botones no válida."],
  "Sluit minstens één knoppenbalk aan om te bladeren.": ["Connect at least one button bar to browse.", "Connectez au moins une barre de boutons pour naviguer.", "Schließe zum Blättern mindestens eine Tastenleiste an.", "Conecta al menos una barra de botones para navegar."],
  "Sluit de ontbrekende knoppenbalken weer aan.": ["Reconnect the missing button bars.", "Reconnectez les barres de boutons manquantes.", "Schließe die fehlenden Tastenleisten wieder an.", "Vuelve a conectar las barras de botones que faltan."],
  "Alle knopbladen van deze pagina worden ook verwijderd.": ["All button sheets on this page will also be deleted.", "Tous les volets de boutons de cette page seront également supprimés.", "Alle Tastenblätter dieser Seite werden ebenfalls gelöscht.", "También se eliminarán todas las hojas de botones de esta página."],
  "Mediabediening": ["Media controls", "Commandes multimédias", "Mediensteuerung", "Controles multimedia"],
  "Speler": ["Player", "Lecteur", "Player", "Reproductor"],
  "Radiostations": ["Radio stations", "Stations de radio", "Radiosender", "Emisoras de radio"],
  "Afspeellijsten": ["Playlists", "Listes de lecture", "Wiedergabelisten", "Listas de reproducción"],
  "Albums": ["Albums", "Albums", "Alben", "Álbumes"],
  "Aangepaste mediabediening vereist paneelfirmware 0.3.370 of nieuwer.": ["Custom media controls require panel firmware 0.3.370 or later.", "Les commandes multimédias personnalisées nécessitent le micrologiciel 0.3.370 ou ultérieur.", "Eigene Mediensteuerung erfordert Firmware 0.3.370 oder neuer.", "Los controles multimedia personalizados requieren firmware 0.3.370 o posterior."],
  "Kies geldige media-instellingen.": ["Choose valid media settings.", "Choisissez des paramètres multimédias valides.", "Gültige Medieneinstellungen wählen.", "Elige ajustes multimedia válidos."],
  "Scènes openen": ["Open scenes", "Ouvrir les scènes", "Szenen öffnen", "Abrir escenas"],
  "Donkerder": ["Dimmer", "Moins lumineux", "Dunkler", "Menos brillo"],
  "Helderder": ["Brighter", "Plus lumineux", "Heller", "Más brillo"],
  "Kleur wijzigen": ["Change colour", "Modifier la couleur", "Farbe ändern", "Cambiar color"],
  "Vorige kleur": ["Previous colour", "Couleur précédente", "Vorherige Farbe", "Color anterior"],
  "Wittint wijzigen": ["Change white tone", "Modifier la teinte du blanc", "Weißton ändern", "Cambiar tono de blanco"],
  "Verzadiging wijzigen": ["Change saturation", "Modifier la saturation", "Sättigung ändern", "Cambiar saturación"],
  "Verzadiging verlagen": ["Decrease saturation", "Réduire la saturation", "Sättigung verringern", "Reducir saturación"],
  "Verzadiging verhogen": ["Increase saturation", "Augmenter la saturation", "Sättigung erhöhen", "Aumentar saturación"],
  "Ongeldige knopacties voor verlichting.": ["Invalid lighting button actions.", "Actions des boutons d’éclairage non valides.", "Ungültige Lichttastenaktionen.", "Acciones de botones de iluminación no válidas."],
  "Aangepaste knopacties voor verlichting vereisen paneelfirmware 0.3.369 of nieuwer.": ["Custom lighting button actions require panel firmware 0.3.369 or later.", "Les actions personnalisées des boutons d’éclairage nécessitent le micrologiciel 0.3.369 ou ultérieur.", "Eigene Lichttastenaktionen erfordern Panel-Firmware 0.3.369 oder neuer.", "Las acciones personalizadas de iluminación requieren firmware 0.3.369 o posterior."],
  "Openen": ["Open","Ouvrir","Öffnen","Abrir"],
  "Openen of sluiten tot loslaten vereist paneelfirmware 0.3.368 of nieuwer.": ["Holding to open or close requires panel firmware 0.3.368 or later.","Ouvrir ou fermer jusqu’au relâchement nécessite le micrologiciel 0.3.368 ou ultérieur.","Öffnen oder Schließen bis zum Loslassen erfordert Firmware 0.3.368 oder neuer.","Abrir o cerrar hasta soltar requiere el firmware 0.3.368 o posterior."],
  "Openen (tot loslaten)": ["Open (until released)","Ouvrir (jusqu’au relâchement)","Öffnen (bis zum Loslassen)","Abrir (hasta soltar)"],
  "Sluiten (tot loslaten)": ["Close (until released)","Fermer (jusqu’au relâchement)","Schließen (bis zum Loslassen)","Cerrar (hasta soltar)"],
  "Openen / sluiten (tot loslaten)": ["Open / close (until released)","Ouvrir / fermer (jusqu’au relâchement)","Öffnen / schließen (bis zum Loslassen)","Abrir / cerrar (hasta soltar)"],
  "Openen / sluiten bij lang indrukken vereist paneelfirmware 0.3.367 of nieuwer.": ["Long-press open / close requires panel firmware 0.3.367 or later.","Ouvrir / fermer par appui long nécessite le micrologiciel 0.3.367 ou ultérieur.","Öffnen / schließen durch langes Drücken erfordert Firmware 0.3.367 oder neuer.","Abrir / cerrar con pulsación larga requiere el firmware 0.3.367 o posterior."],
  "Ongeldige knopacties voor raambekleding.": ["Invalid covering button actions.","Actions incorrectes pour les stores.","Ungültige Tastenaktionen für Abdeckungen.","Acciones de botón no válidas para las coberturas."],
  "Aangepaste knopacties voor raambekleding vereisen paneelfirmware 0.3.365 of nieuwer.": ["Custom covering actions require panel firmware 0.3.365 or later.","Les actions personnalisées des stores nécessitent le micrologiciel 0.3.365 ou ultérieur.","Eigene Tastenaktionen für Abdeckungen erfordern Firmware 0.3.365 oder neuer.","Las acciones personalizadas para coberturas requieren firmware 0.3.365 o posterior."],
  "Sommige pagina’s delen nog ontwerpen. Een wijziging kan ook een andere pagina aanpassen.": ["Some pages still share designs. An edit may also change another page.","Certaines pages partagent encore des créations. Une modification peut aussi affecter une autre page.","Einige Seiten teilen noch Entwürfe. Änderungen können auch eine andere Seite betreffen.","Algunas páginas todavía comparten diseños. Un cambio también puede afectar a otra página."],
  "Eerdere ontwerpen": ["Earlier designs", "Créations antérieures", "Frühere Entwürfe", "Diseños anteriores"],
  "Vorige reservekopie downloaden": ["Download previous backup", "Télécharger la sauvegarde précédente", "Vorherige Sicherung herunterladen", "Descargar copia de seguridad anterior"],
  "De vorige reservekopie is van vóór de laatste import of de overgang naar zelfstandige pagina’s.": ["The previous backup predates the last import or the upgrade to independent pages.", "La sauvegarde précédente date d’avant la dernière importation ou le passage aux pages indépendantes.", "Die vorherige Sicherung stammt aus der Zeit vor dem letzten Import oder der Umstellung auf unabhängige Seiten.", "La copia anterior es previa a la última importación o al cambio a páginas independientes."],
  "Kies dit PIN-scherm bij Pincode vragen op een paginakoppeling.": ["Select this PIN screen under Require PIN on a page link.", "Choisissez cet écran PIN sous Demander le code PIN sur un lien de page.", "Wähle diesen PIN-Bildschirm unter PIN anfordern bei einer Seitenverknüpfung.", "Elige esta pantalla PIN en Pedir PIN en un enlace de página."],
  "Stel de apparaten of bronnen van de kopie in na het toevoegen.": ["Configure the devices or sources of the copy after adding it.", "Configurez les appareils ou sources de la copie après son ajout.", "Richte nach dem Hinzufügen die Geräte oder Quellen der Kopie ein.", "Configura los dispositivos o las fuentes de la copia después de añadirla."],
  "De koppeling en het netwerk blijven behouden.": ["Pairing and network settings are preserved.", "L’association et le réseau sont conservés.", "Kopplung und Netzwerk bleiben erhalten.", "Se conservan el enlace y la red."],
  "De opgeslagen indeling van dit paneel wordt verwijderd.": ["The saved layout of this panel will be removed.", "La disposition enregistrée de ce panneau sera supprimée.", "Das gespeicherte Layout dieses Panels wird entfernt.", "Se eliminará el diseño guardado de este panel."],
  "⟦0⟧ wordt uit ⟦1⟧ verwijderd.": ["⟦0⟧ will be removed from ⟦1⟧.", "⟦0⟧ sera supprimé de ⟦1⟧.", "⟦0⟧ wird aus ⟦1⟧ entfernt.", "Se eliminará ⟦0⟧ de ⟦1⟧."],
  "Inclusief onderliggende pagina’s: ⟦0⟧": ["Includes child pages: ⟦0⟧", "Pages incluses : ⟦0⟧", "Enthaltene Unterseiten: ⟦0⟧", "Páginas secundarias incluidas: ⟦0⟧"],
  "Onbekend icoon “⟦0⟧” op bibliotheekscherm “⟦1⟧”.": ["Unknown icon “⟦0⟧” on library screen “⟦1⟧”.", "Icône inconnue « ⟦0⟧ » sur l’écran « ⟦1⟧ » de la bibliothèque.", "Unbekanntes Symbol „⟦0⟧“ auf dem Bibliotheksbildschirm „⟦1⟧“.", "Icono desconocido «⟦0⟧» en la pantalla «⟦1⟧» de la biblioteca."],
  "Onbekend icoon “⟦0⟧” op de paginaknop van “⟦1⟧”.": ["Unknown icon “⟦0⟧” on the page button of “⟦1⟧”.", "Icône inconnue « ⟦0⟧ » sur le bouton de page de « ⟦1⟧ ».", "Unbekanntes Symbol „⟦0⟧“ auf der Seitentaste von „⟦1⟧“.", "Icono desconocido «⟦0⟧» en el botón de página de «⟦1⟧»."],
  "Onbekend icoon “⟦0⟧” op alle schermen.": ["Unknown icon “⟦0⟧” on all screens.", "Icône inconnue « ⟦0⟧ » sur tous les écrans.", "Unbekanntes Symbol „⟦0⟧“ auf allen Bildschirmen.", "Icono desconocido «⟦0⟧» en todas las pantallas."],
  "Onbekend icoon “⟦0⟧” op “⟦1⟧”.": ["Unknown icon “⟦0⟧” on “⟦1⟧”.", "Icône inconnue « ⟦0⟧ » sur « ⟦1⟧ ».", "Unbekanntes Symbol „⟦0⟧“ auf „⟦1⟧“.", "Icono desconocido «⟦0⟧» en «⟦1⟧»."],
  "Onbekend knopicoon “⟦0⟧” links op “⟦1⟧”.": ["Unknown icon “⟦0⟧” on the left button of “⟦1⟧”.", "Icône inconnue « ⟦0⟧ » sur le bouton de gauche de « ⟦1⟧ ».", "Unbekanntes Tastensymbol „⟦0⟧“ links auf „⟦1⟧“.", "Icono desconocido «⟦0⟧» en el botón izquierdo de «⟦1⟧»."],
  "Onbekend knopicoon “⟦0⟧” rechts op “⟦1⟧”.": ["Unknown icon “⟦0⟧” on the right button of “⟦1⟧”.", "Icône inconnue « ⟦0⟧ » sur le bouton de droite de « ⟦1⟧ ».", "Unbekanntes Tastensymbol „⟦0⟧“ rechts auf „⟦1⟧“.", "Icono desconocido «⟦0⟧» en el botón derecho de «⟦1⟧»."],

  "Paneelontwerp verlaten?": ["Leave panel design?", "Quitter la conception du panneau ?", "Panelentwurf verlassen?", "¿Salir del diseño del panel?"],
  "Wil je de wijzigingen aan ⟦0⟧ opslaan?": ["Save your changes to ⟦0⟧?", "Enregistrer les modifications de ⟦0⟧ ?", "Änderungen an ⟦0⟧ speichern?", "¿Guardar los cambios en ⟦0⟧?"],
  "Opslaan + plaatsen op ⟦0⟧": ["Save + deploy to ⟦0⟧", "Enregistrer + déployer sur ⟦0⟧", "Speichern + auf ⟦0⟧ übertragen", "Guardar + enviar a ⟦0⟧"],
  "Verwerpen": ["Discard", "Ignorer", "Verwerfen", "Descartar"],
  "Ander hoofdscherm tonen": ["Show another main display","Afficher un autre écran principal","Anderen Hauptbildschirm anzeigen","Mostrar otra pantalla principal"],
  "PIN-scherm instellen": ["Set up PIN screen", "Configurer l’écran PIN", "PIN-Bildschirm einrichten", "Configurar pantalla de PIN"],
  "Stel eerst ten minste één pincode in bij het paneel.": ["Set at least one PIN in panel settings first.", "Définissez au moins un code PIN dans les réglages du panneau.", "Lege zuerst mindestens eine PIN in den Paneleinstellungen fest.", "Configura al menos un PIN en los ajustes del panel."],
  "Geen ruimte voor een nieuw PIN-scherm. Verwijder eerst een ongebruikt sjabloon.": ["No room for a new PIN screen. Remove an unused template first.", "Espace insuffisant pour un écran PIN. Supprimez un modèle inutilisé.", "Kein Platz für einen neuen PIN-Bildschirm. Entferne eine ungenutzte Vorlage.", "No hay espacio para una nueva pantalla de PIN. Elimina una plantilla sin usar."],
  "Kies verschillende kleuren voor tekst en achtergrond.": ["Choose different text and background colours.", "Choisissez des couleurs différentes pour le texte et le fond.", "Wähle unterschiedliche Farben für Text und Hintergrund.", "Elige colores distintos para el texto y el fondo."],
  "Controleer de aandachtsmelding.": ["Check the attention alert.","Vérifiez l’alerte lumineuse.","Prüfe das Lichtsignal.","Comprueba el aviso luminoso."],
  "Gebruik pincodes van 3 tot 6 cijfers voor een aandachtsmelding.": ["Use 3 to 6 digit PINs for an attention alert.","Utilisez des codes PIN de 3 à 6 chiffres pour une alerte lumineuse.","Verwende für das Lichtsignal PINs mit 3 bis 6 Ziffern.","Usa códigos PIN de 3 a 6 dígitos para el aviso luminoso."],
  "Voor een aandachtsmelding is paneelfirmware 0.3.386 of nieuwer nodig.": ["Attention alerts require panel firmware 0.3.386 or later.","L’alerte lumineuse nécessite le micrologiciel 0.3.386 ou ultérieur.","Das Lichtsignal erfordert Panel-Firmware 0.3.386 oder neuer.","El aviso luminoso requiere el firmware 0.3.386 o posterior."],
  "Aandachtsmelding": ["Attention alert","Alerte lumineuse","Lichtsignal","Aviso luminoso"],
  "Rood looplicht tot de juiste pincode, zonder tijdslimiet of annuleren.": ["Red lights sweep down until the correct PIN is entered. No timeout or cancellation.","Défilement rouge jusqu’au bon code PIN, sans délai ni annulation.","Rotes Lauflicht bis zur richtigen PIN, ohne Zeitlimit oder Abbruch.","Luces rojas en secuencia hasta introducir el PIN correcto, sin límite de tiempo ni cancelación."],
  "Pincode vragen": ["Require a PIN","Demander un code PIN","PIN abfragen","Solicitar PIN"],
  "Bestemming wijzigen": ["Change destination","Changer la destination","Ziel ändern","Cambiar destino"],
  "Pincodes beheren": ["Manage PINs","Gérer les codes PIN","PINs verwalten","Gestionar PIN"],
  "Kiezen…": ["Choose…","Choisir…","Auswählen…","Elegir…"],
  "Bestemming voor alle exemplaren van deze knop": ["Destination for all uses of this button","Destination pour toutes les utilisations de ce bouton","Ziel für alle Instanzen dieser Taste","Destino para todas las instancias de este botón"],
  "Afspelen / pauzeren": ["Play / pause","Lecture / pause","Wiedergabe / Pause","Reproducir / pausar"],
  "Openen / sluiten": ["Open / close","Ouvrir / fermer","Öffnen / schließen","Abrir / cerrar"],
  "Spelers": ["Players","Lecteurs","Player","Reproductores"],
  "Bronnen": ["Sources","Sources","Quellen","Fuentes"],
  "Spelers kiezen": ["Choose players","Choisir les lecteurs","Player auswählen","Elegir reproductores"],
  "Ruimtes kiezen": ["Choose rooms","Choisir les pièces","Räume auswählen","Elegir habitaciones"],
  "Stekkers kiezen": ["Choose plugs","Choisir les prises","Steckdosen auswählen","Elegir enchufes"],
  "Lampen kiezen": ["Choose lights","Choisir les lampes","Lampen auswählen","Elegir luces"],
  "Kleuren en iconen": ["Colours and icons","Couleurs et icônes","Farben und Symbole","Colores e iconos"],
  "Sjabloon opslaan": ["Save template","Enregistrer le modèle","Vorlage speichern","Guardar plantilla"],
  "Ruimtes": ["Rooms","Pièces","Räume","Habitaciones"],
  "Direct schakelen verwijdert de aangepaste indeling van de detailpagina.": ["Direct switching removes the custom detail page layout.","La commande directe supprime la disposition personnalisée de la page de détail.","Direktes Schalten entfernt das eigene Layout der Detailseite.","La conmutación directa elimina el diseño personalizado de la página de detalles."],
  "Nieuwe pagina koppelen": ["Link a new page","Lier une nouvelle page","Neue Seite verknüpfen","Vincular página nueva"],
  "Eerder": ["Earlier","Plus tôt","Früher","Antes"],
  "Vast in sjabloon": ["Fixed in template","Fixé dans le modèle","In der Vorlage festgelegt","Fijo en la plantilla"],
  "Knop kopiëren": ["Copy button","Copier le bouton","Taste kopieren","Copiar botón"],
  "Voorbeeld openen": ["Open preview","Ouvrir l’aperçu","Vorschau öffnen","Abrir vista previa"],
  "Koppeling bewerken": ["Edit link","Modifier le lien","Verknüpfung bearbeiten","Editar vínculo"],
  "Zonder koppeling": ["Without link","Sans lien","Ohne Verknüpfung","Sin vínculo"],
  "Alle groepen": ["All groups","Tous les groupes","Alle Gruppen","Todos los grupos"],
  "Toepassen": ["Apply","Appliquer","Anwenden","Aplicar"],
  "Paginakoppelingen blijven op hun plaats.": ["Page links stay in place.","Les liens entre pages restent en place.","Seitenverknüpfungen bleiben erhalten.","Los vínculos de página se mantienen."],
  "Geen resultaten": ["No results","Aucun résultat","Keine Ergebnisse","Sin resultados"],
  "Open pagina": ["Open page","Ouvrir la page","Seite öffnen","Abrir página"],
  "Actie niet beschikbaar": ["Action unavailable","Action indisponible","Aktion nicht verfügbar","Acción no disponible"],
  "Testcode": ["Test code","Code de test","Testcode","Código de prueba"],
  "Probeer opnieuw": ["Try again","Réessayer","Erneut versuchen","Volver a intentar"],
  "Huidige pagina": ["Current page","Page actuelle","Aktuelle Seite","Página actual"],
  "Probeer Meer met 9 lampen": ["Try More with 9 lights","Essayer Plus avec 9 lampes","Mehr mit 9 Lampen testen","Probar Más con 9 luces"],
  "Naar pagina": ["Go to page","Aller à la page","Zur Seite","Ir a la página"],
  "Pagina kiezen": ["Choose page","Choisir une page","Seite auswählen","Elegir página"],
  "Koppeling verwijderen": ["Remove link","Supprimer le lien","Verknüpfung entfernen","Eliminar enlace"],
  "Lege pagina": ["Blank page","Page vierge","Leere Seite","Página en blanco"],
  "Sjabloon gebruiken": ["Use template","Utiliser un modèle","Vorlage verwenden","Usar plantilla"],
  "Nieuw sjabloon": ["New template","Nouveau modèle","Neue Vorlage","Nueva plantilla"],
  "Als startpagina instellen": ["Set as home page","Définir comme page d’accueil","Als Startseite festlegen","Establecer como inicio"],
  "Sjabloon": ["Template","Modèle","Vorlage","Plantilla"],
  "Sjabloon bewerken": ["Edit template","Modifier le modèle","Vorlage bearbeiten","Editar plantilla"],
  "Snelkoppelingen": ["Shortcuts","Raccourcis","Verknüpfungen","Accesos directos"],
  "Knop bewerken": ["Edit button","Modifier le bouton","Taste bearbeiten","Editar botón"],
  "Kies een ontwerp": ["Choose a design","Choisir un design","Entwurf auswählen","Elegir un diseño"],
  "Onderdeel losmaken": ["Detach component","Détacher le composant","Komponente lösen","Desvincular componente"],
  "Paneel ontwerpen": ["Design panel","Concevoir le panneau","Panel gestalten","Diseñar panel"],
  "Lang": ["Long","Long","Lang","Larga"],
  "Knoptesten": ["Button tests","Tests des boutons","Tastentests","Pruebas de botones"],
  "Live testen": ["Live test","Test en direct","Live testen","Prueba en vivo"],
  "ongebruikt": ["unused","inutilisée","ungenutzt","sin usar"],
  "Pagina": ["Page","Page","Seite","Página"],
  "Pagina-instellingen": ["Page settings","Réglages de la page","Seiteneinstellungen","Configuración de la página"],
  "Bestaande pagina kopiëren": ["Copy existing page","Copier une page existante","Vorhandene Seite kopieren","Copiar página existente"],
  "Niet gekoppeld op dit paneel: ⟦0⟧": ["Not linked on this panel: ⟦0⟧","Non lié sur ce panneau : ⟦0⟧","Auf diesem Panel nicht verknüpft: ⟦0⟧","Sin vincular en este panel: ⟦0⟧"],
  "Geen voorbeeld": ["No preview","Aucun aperçu","Keine Vorschau","Sin vista previa"],
  "Ongeldige ontwerpbibliotheek.": ["Invalid design library.","Bibliothèque de designs non valide.","Ungültige Designbibliothek.","Biblioteca de diseños no válida."],
  "Pagina kopiëren": ["Copy page","Copier la page","Seite kopieren","Copiar página"],
  "Paneelopbouw": ["Panel layout","Disposition du panneau","Panelaufbau","Distribución del panel"],
  "Aantal knoppenbalken": ["Number of button bars","Nombre de barres de boutons","Anzahl der Tastenleisten","Número de barras de botones"],
  "Alleen voorbeeld": ["Preview only","Aperçu uniquement","Nur Vorschau","Solo vista previa"],
  "Kopie": ["Copy","Copie","Kopie","Copia"],
  "Gedeelde onderdelen blijven gekoppeld.": ["Shared components stay linked.","Les composants partagés restent liés.","Gemeinsame Komponenten bleiben verknüpft.","Los componentes compartidos siguen vinculados."],
  "De pagina is gewijzigd. Open de pagina opnieuw.": ["The page has changed. Reopen it.","La page a changé. Rouvrez-la.","Die Seite wurde geändert. Öffne sie erneut.","La página ha cambiado. Vuelve a abrirla."],
  "Deze versie (⟦0⟧) ondersteunt de gekozen functie niet.": ["This version (⟦0⟧) does not support the selected feature.", "Cette version (⟦0⟧) ne prend pas en charge la fonction choisie.", "Diese Version (⟦0⟧) unterstützt die gewählte Funktion nicht.", "Esta versión (⟦0⟧) no admite la función elegida."],
  "Je ontwerp staat nog in de editor. Probeer na de update opnieuw op te slaan.": ["Your design is still in the editor. Try saving again after the update.", "Votre design est toujours dans l’éditeur. Réessayez de l’enregistrer après la mise à jour.", "Dein Design ist noch im Editor. Speichere es nach dem Update erneut.", "Tu diseño sigue en el editor. Vuelve a guardarlo después de actualizar."],
  "Deze functie werkt met versie ⟦0⟧. Studio kon je versie niet controleren. Werk een oudere versie bij en probeer het opnieuw.": ["This feature works with version ⟦0⟧. Studio could not verify your version. Update older versions and try again.", "Cette fonction est disponible dans la version ⟦0⟧. Studio n’a pas pu vérifier votre version. Mettez à jour les anciennes versions et réessayez.", "Diese Funktion ist in Version ⟦0⟧ verfügbar. Studio konnte deine Version nicht überprüfen. Aktualisiere ältere Versionen und versuche es erneut.", "Esta función está disponible en la versión ⟦0⟧. Studio no pudo comprobar tu versión. Actualiza las versiones anteriores y vuelve a intentarlo."],
  "Werk ⟦0⟧ bij": ["Update ⟦0⟧", "Mettez à jour ⟦0⟧", "⟦0⟧ aktualisieren", "Actualiza ⟦0⟧"],
  "Controleer de versie van ⟦0⟧": ["Check your version of ⟦0⟧", "Vérifiez la version de ⟦0⟧", "Version von ⟦0⟧ prüfen", "Comprueba la versión de ⟦0⟧"],
  "Paneelfirmware": ["Panel firmware", "Firmware du panneau", "Panel-Firmware", "Firmware del panel"],
  "Alle schermen": ["All screens", "Tous les écrans", "Alle Bildschirme", "Todas las pantallas"],
  "Onbekend gedeeld object ⟦0⟧ (⟦1⟧).": ["Unknown shared object ⟦0⟧ (⟦1⟧).", "Objet partagé inconnu ⟦0⟧ (⟦1⟧).", "Unbekanntes gemeinsames Objekt ⟦0⟧ (⟦1⟧).", "Objeto compartido desconocido ⟦0⟧ (⟦1⟧)."],
  "Onbekend onderdeel in ⟦0⟧, object ⟦1⟧ (⟦2⟧).": ["Unknown element in ⟦0⟧, object ⟦1⟧ (⟦2⟧).", "Élément inconnu dans ⟦0⟧, objet ⟦1⟧ (⟦2⟧).", "Unbekanntes Element in ⟦0⟧, Objekt ⟦1⟧ (⟦2⟧).", "Elemento desconocido en ⟦0⟧, objeto ⟦1⟧ (⟦2⟧)."],
  "Deze reservekopie vereist een nieuwere versie van ⟦0⟧.": ["This backup requires a newer version of ⟦0⟧.", "Cette sauvegarde nécessite une version plus récente de ⟦0⟧.", "Diese Sicherung erfordert eine neuere Version von ⟦0⟧.", "Esta copia de seguridad requiere una versión más reciente de ⟦0⟧."],
  "⟦0⟧ vereist paneelfirmware ⟦1⟧ of nieuwer op ⟦2⟧ (⟦3⟧).": ["⟦0⟧ requires panel firmware ⟦1⟧ or later on ⟦2⟧ (⟦3⟧).", "⟦0⟧ nécessite le firmware ⟦1⟧ ou ultérieur sur ⟦2⟧ (⟦3⟧).", "⟦0⟧ erfordert Firmware ⟦1⟧ oder neuer auf ⟦2⟧ (⟦3⟧).", "⟦0⟧ requiere firmware ⟦1⟧ o posterior en ⟦2⟧ (⟦3⟧)."],
  "⟦0⟧ · object ⟦1⟧": ["⟦0⟧ · object ⟦1⟧", "⟦0⟧ · objet ⟦1⟧", "⟦0⟧ · Objekt ⟦1⟧", "⟦0⟧ · objeto ⟦1⟧"],
  "Desktop bijwerken": ["Update Desktop", "Mettre à jour Desktop", "Desktop aktualisieren", "Actualizar Desktop"],
  "Home Assistant-updates": ["Home Assistant updates", "Mises à jour de Home Assistant", "Home Assistant-Updates", "Actualizaciones de Home Assistant"],
  "Homey-app controleren": ["Check Homey app", "Vérifier l’application Homey", "Homey-App prüfen", "Comprobar la app de Homey"],
  "Verbindingen": ["Connections", "Connexions", "Verbindungen", "Conexiones"],
  "Systeem": ["System", "Système", "System", "Sistema"],
  "Alle instellingen": ["All settings", "Tous les réglages", "Alle Einstellungen", "Todos los ajustes"],
  "Servers en berichten": ["Servers and messages", "Serveurs et messages", "Server und Nachrichten", "Servidores y mensajes"],
  "Paneelupdates": ["Panel updates", "Mises à jour du panneau", "Panel-Updates", "Actualizaciones del panel"],
  "Horizontaal": ["Horizontal", "Horizontal", "Horizontal", "Horizontal"],
  "Verticaal": ["Vertical", "Vertical", "Vertikal", "Vertical"],
  "Objecten op dit scherm": ["Objects on this screen", "Objets sur cet écran", "Objekte auf diesem Bildschirm", "Objetos en esta pantalla"],
  "Ongedaan maken": ["Undo", "Annuler la modification", "Rückgängig", "Deshacer"],
  "Alle objecten": ["All objects", "Tous les objets", "Alle Objekte", "Todos los objetos"],
  "1× indrukken": ["Press once", "Appuyer 1 fois", "1× drücken", "Pulsar 1 vez"],
  "2× indrukken": ["Press twice", "Appuyer 2 fois", "2× drücken", "Pulsar 2 veces"],
  "3× indrukken": ["Press three times", "Appuyer 3 fois", "3× drücken", "Pulsar 3 veces"],
  "Acties": ["Actions", "Actions", "Aktionen", "Acciones"],
  "Actie kiezen": ["Choose action", "Choisir une action", "Aktion wählen", "Elegir acción"],
  "Zie 1× indrukken": ["See Press once", "Voir Appuyer 1 fois", "Siehe 1× drücken", "Ver Pulsar 1 vez"],
  "Stel herhalen in bij 1× indrukken.": ["Set repetition under Press once.", "La répétition se règle sous Appuyer 1 fois.", "Wiederholung wird unter 1× drücken eingestellt.", "La repetición se configura en Pulsar 1 vez."],
  "⟦0⟧ van 4 ingesteld": ["⟦0⟧ of 4 assigned", "⟦0⟧ sur 4 configurées", "⟦0⟧ von 4 zugewiesen", "⟦0⟧ de 4 configuradas"],
  "Kant-en-klare module toevoegen": ["Add ready-made module", "Ajouter un module prêt à l’emploi", "Fertiges Modul hinzufügen", "Añadir módulo prediseñado"],
  "Kant-en-klare modules": ["Ready-made modules", "Modules prêts à l’emploi", "Fertige Module", "Módulos prediseñados"],
  "Complete pagina’s": ["Complete pages", "Pages complètes", "Ganze Seiten", "Páginas completas"],
  "Pagina’s": ["Pages", "Pages", "Seiten", "Páginas"],
  "Hoe werkt het?": ["How does it work?", "Comment ça marche ?", "Wie funktioniert das?", "¿Cómo funciona?"],
  "Hoofdscherm + knopscherm": ["Main screen + button display", "Écran principal + écran des boutons", "Hauptbildschirm + Tastendisplay", "Pantalla principal + pantalla de botones"],
  "Bij Verlichting kies je de lampen wanneer je de pagina toevoegt.": ["For Lighting, select the lights when adding the page.", "Pour Éclairage, sélectionnez les lampes en ajoutant la page.", "Bei Beleuchtung wählst du die Lampen beim Hinzufügen der Seite.", "En Iluminación, selecciona las luces al añadir la página."],
  "Zelf samengestelde pagina · Onderdelen wisselen": ["Custom page · Swap parts", "Page personnalisée · Échanger des éléments", "Eigene Seite · Teile wechseln", "Página personalizada · Intercambiar elementos"],
  "Begrepen": ["Got it", "Compris", "Verstanden", "Entendido"],
  "Paneel bewerken": ["Edit panel", "Modifier le panneau", "Panel bearbeiten", "Editar panel"],
  "Meer opties": ["More options", "Plus d’options", "Weitere Optionen", "Más opciones"],
  "1 actieve pagina": ["1 active page", "1 page active", "1 aktive Seite", "1 página activa"],
  "Knopschermen": ["Button displays", "Écrans des boutons", "Tastendisplays", "Pantallas de botones"],
  "Knopscherm vervangen": ["Replace button display", "Remplacer l’écran des boutons", "Tastendisplay ersetzen", "Reemplazar pantalla de botones"],
  "Nieuw knopscherm": ["New button display", "Nouvel écran de boutons", "Neues Tastendisplay", "Nueva pantalla de botones"],
  "Hoofdscherm vervangen": ["Replace main screen", "Remplacer l’écran principal", "Hauptbildschirm ersetzen", "Reemplazar pantalla principal"],
  "Zelf samengestelde pagina": ["Custom page", "Page personnalisée", "Eigene Seite", "Página personalizada"],
  "Pagina samenstellen": ["Build a page", "Composer une page", "Seite gestalten", "Crear página"],
  "Module kiezen": ["Choose module", "Choisir un module", "Modul wählen", "Elegir módulo"],
  "Pagina bewerken": ["Edit page", "Modifier la page", "Seite bearbeiten", "Editar página"],
  "Opgeslagen in Studio": ["Saved in Studio", "Enregistré dans Studio", "In Studio gespeichert", "Guardado en Studio"],
  "Nog niet opgeslagen": ["Not saved yet", "Pas encore enregistré", "Noch nicht gespeichert", "Sin guardar"],
  "Nog niet op paneel geplaatst": ["Not yet sent to panel", "Pas encore envoyé au panneau", "Noch nicht übertragen", "Aún no se ha enviado al panel"],
  "Paneel is bijgewerkt": ["Panel is up to date", "Panneau à jour", "Panel ist aktuell", "Panel actualizado"],
  "Knop naar deze pagina": ["Button to this page", "Bouton vers cette page", "Taste für diese Seite", "Botón para esta página"],
  "Dynamische afbeeldingen vereisen paneelfirmware 0.3.355.": ["Dynamic images require panel firmware 0.3.355.", "Les images dynamiques nécessitent le firmware 0.3.355 du panneau.", "Dynamische Bilder erfordern Panel-Firmware 0.3.355.", "Las imágenes dinámicas requieren el firmware 0.3.355 del panel."],
  "Dynamische afbeelding": ["Dynamic image", "Image dynamique", "Dynamisches Bild", "Imagen dinámica"],
  "Uitlijnen": ["Align", "Aligner", "Ausrichten", "Alinear"],
  "Even groot": ["Match size", "Même taille", "Gleiche Größe", "Igualar tamaño"],
  "Tekstbasislijn": ["Text baseline", "Ligne de base du texte", "Textgrundlinie", "Línea de base del texto"],
  "Horizontaal centreren": ["Center horizontally", "Centrer horizontalement", "Horizontal zentrieren", "Centrar horizontalmente"],
  "Verticaal centreren": ["Center vertically", "Centrer verticalement", "Vertikal zentrieren", "Centrar verticalmente"],
  "Horizontaal verdelen": ["Distribute horizontally", "Répartir horizontalement", "Horizontal verteilen", "Distribuir horizontalmente"],
  "Verticaal verdelen": ["Distribute vertically", "Répartir verticalement", "Vertikal verteilen", "Distribuir verticalmente"],
  "Deze uitlijning past niet. Controleer de selectie en de beschikbare ruimte.": ["Check the selection and available space for this alignment.", "Vérifiez la sélection et l’espace disponible pour cet alignement.", "Auswahl und verfügbaren Platz für diese Ausrichtung prüfen.", "Compruebe la selección y el espacio disponible para esta alineación."],
  "Scènes": ["Scenes","Scènes","Szenen","Escenas"],
  "Ontspannen": ["Relax","Détente","Entspannen","Relax"],
  "Gedimd": ["Dimmed","Tamisé","Gedimmt","Atenuado"],
  "Scènes in de knopindeling vereisen paneelfirmware 0.3.354 of nieuwer.": ["Scenes in a custom layout require panel firmware 0.3.354 or later.","Les scènes personnalisées nécessitent le micrologiciel 0.3.354 ou ultérieur.","Szenen in der Tastenbelegung erfordern Firmware 0.3.354 oder neuer.","Las escenas en la distribución requieren firmware 0.3.354 o posterior."],
  "Zonnescherm": ["Awning", "Store banne", "Markise", "Toldo"],
  "Rolluik": ["Roller shutter", "Volet roulant", "Rollladen", "Persiana enrollable"],
  "Jaloezieën": ["Venetian blinds", "Stores vénitiens", "Jalousien", "Venecianas"],
  "Iconen voor": ["Icons for","Icônes pour","Symbole für","Iconos para"],
  "Bedieningsknoppen": ["Control buttons","Boutons de commande","Bedientasten","Botones de control"],
  "Gordijnen": ["Curtains", "Rideaux", "Vorhänge", "Cortinas"],
  "De knoppen passen bij de raambekleding. Bij jaloezieën kun je bijvoorbeeld ook de lamellen kantelen.": ["Buttons depend on the window covering. For example, you can also tilt the slats on Venetian blinds.", "Les boutons dépendent du type de store ou de rideau. Pour les stores vénitiens, vous pouvez aussi incliner les lames.", "Die Tasten richten sich nach der Beschattung. Bei Jalousien lassen sich auch die Lamellen neigen.", "Los botones dependen del tipo de cortina o persiana. En las venecianas también puedes inclinar las lamas."],
  "Bedien de raambekleding in de geselecteerde ruimte.": ["Control the window covering in the selected room.", "Commandez les stores ou rideaux de la pièce sélectionnée.", "Beschattung im ausgewählten Raum steuern.", "Controla las cortinas o persianas de la estancia seleccionada."],
  "Bekijk per ruimte de stand van de raambekleding.": ["Check the position of each window covering by room.", "Consultez la position des stores et rideaux dans chaque pièce.", "Position der Fensterbeschattung pro Raum ansehen.", "Consulta la posición de las cortinas y persianas de cada estancia."],
  "Raambekleding in het voorbeeld": ["Example window coverings", "Stores et rideaux de l’exemple", "Beispiele für Fensterbeschattung", "Cortinas y persianas de ejemplo"],
  "De volumestap geldt voor nieuwe spelers. Je kunt de stap per speler aanpassen.": ["The volume step applies to new players. You can adjust it for each player.", "Le pas de volume s’applique aux nouveaux lecteurs. Vous pouvez l’ajuster pour chaque lecteur.", "Der Lautstärkeschritt gilt für neue Player und lässt sich pro Player anpassen.", "El paso de volumen se aplica a los nuevos reproductores. Puedes ajustarlo para cada uno."],
  "Bekijk de bediening van de speler en stel de volumestap in.": ["Preview player controls and set the volume step.", "Consultez les commandes du lecteur et réglez le pas de volume.", "Bedienelemente ansehen und Lautstärkeschritt einstellen.", "Consulta los controles del reproductor y ajusta el paso de volumen."],
  "Bekijk welke spelers muziek afspelen en welke op pauze staan.": ["See which players are playing music and which are paused.", "Voyez quels lecteurs diffusent de la musique et lesquels sont en pause.", "Sieh, welche Player Musik abspielen und welche pausieren.", "Consulta qué reproductores están activos y cuáles están en pausa."],
  "Spelers in het voorbeeld": ["Example players", "Lecteurs de l’exemple", "Beispielplayer", "Reproductores de ejemplo"],
  "De zijknoppen regelen de temperatuur. De knoppen onder het scherm tonen de beschikbare standen.": ["The side buttons adjust the temperature. The buttons below the display show available modes.", "Les boutons latéraux règlent la température. Les boutons sous l’écran indiquent les modes disponibles.", "Die Seitentasten regeln die Temperatur. Die Tasten unter dem Display zeigen die verfügbaren Modi.", "Los botones laterales ajustan la temperatura. Los botones bajo la pantalla muestran los modos disponibles."],
  "Stel de gewenste temperatuur in en kies een verwarmingsstand.": ["Set the target temperature and select a heating mode.", "Réglez la température de consigne et choisissez un mode de chauffage.", "Zieltemperatur einstellen und Heizmodus wählen.", "Ajusta la temperatura deseada y elige un modo de calefacción."],
  "Bekijk per kamer de huidige en gewenste temperatuur.": ["See the current and target temperatures for each room.", "Consultez la température actuelle et la consigne de chaque pièce.", "Aktuelle und gewünschte Temperatur pro Raum ansehen.", "Consulta la temperatura actual y deseada de cada habitación."],
  "Kamers in het voorbeeld": ["Example rooms", "Pièces de l’exemple", "Beispielräume", "Habitaciones de ejemplo"],
  "Overzichtspagina": ["Overview page", "Page d’ensemble", "Übersichtsseite", "Página de resumen"],
  "Detailpagina": ["Detail page", "Page de détail", "Detailseite", "Página de detalle"],
  "Kies wat je op de tegels ziet en wat er gebeurt als je op een lampknop drukt.": ["Choose what appears on each tile and what happens when you press a light button.", "Choisissez le contenu des tuiles et l’action du bouton de chaque lampe.", "Wähle die Anzeige der Kacheln und die Aktion beim Drücken einer Lichttaste.", "Elige qué se muestra en cada tarjeta y qué ocurre al pulsar el botón de una luz."],
  "Stel in hoe je een geselecteerde lamp bedient en welke functies op de knoppen beschikbaar zijn.": ["Choose how to control a selected light and which functions appear on its buttons.", "Choisissez comment commander la lampe sélectionnée et quelles fonctions affecter aux boutons.", "Lege fest, wie du die ausgewählte Lampe bedienst und welche Funktionen die Tasten haben.", "Elige cómo controlar la luz seleccionada y qué funciones tendrán los botones."],
  "Met één druk op de knop schakel je de lamp aan of uit. Je blijft in het overzicht.": ["Press once to switch the light on or off and stay on the overview.", "Appuyez une fois pour allumer ou éteindre la lampe sans quitter la vue d’ensemble.", "Ein Tastendruck schaltet die Lampe ein oder aus. Du bleibst in der Übersicht.", "Pulsa una vez para encender o apagar la luz sin salir del resumen."],
  "Kies de naam en het icoon van de knop die dit overzicht opent.": ["Choose the name and icon of the button that opens this overview.", "Choisissez le nom et l’icône du bouton qui ouvre cette vue d’ensemble.", "Wähle Name und Symbol der Taste, die diese Übersicht öffnet.", "Elige el nombre y el icono del botón que abre este resumen."],
  "Kies de kleuren en iconen voor dit sjabloon.": ["Choose colours and icons for this template.", "Choisissez les couleurs et les icônes de ce modèle.", "Wähle Farben und Symbole für diese Vorlage.", "Elige los colores e iconos de esta plantilla."],
  "Lampbediening": ["Light controls", "Commandes de la lampe", "Lichtsteuerung", "Controles de luz"],
  "Deze indeling geldt voor alle pagina’s met dit sjabloon.": ["This layout applies to every page using this template.", "Cette disposition s’applique à toutes les pages utilisant ce modèle.", "Diese Belegung gilt für alle Seiten mit dieser Vorlage.", "Esta distribución se aplica a todas las páginas con esta plantilla."],
  "Zelf samenstellen": ["Custom layout", "Personnaliser", "Selbst festlegen", "Personalizar"],
  "Standaard herstellen": ["Restore defaults", "Rétablir les réglages par défaut", "Standard wiederherstellen", "Restaurar valores"],
  "Kies een functie of sleep deze naar een andere knop.": ["Choose a function or drag it to another button.", "Choisissez une fonction ou faites-la glisser vers un autre bouton.", "Funktion wählen oder auf eine andere Taste ziehen.", "Elige una función o arrástrala a otro botón."],
  "Actieve functie bij pagina openen": ["Active control when the page opens", "Commande active à l’ouverture de la page", "Aktive Funktion beim Öffnen der Seite", "Función activa al abrir la página"],
  "Is de gekozen functie niet beschikbaar, dan opent de eerste beschikbare functie.": ["If unavailable, the first available control opens.", "Si elle est indisponible, la première commande disponible s’ouvre.", "Falls nicht verfügbar, öffnet sich die erste verfügbare Funktion.", "Si no está disponible, se abre la primera función disponible."],
  "Niet-ondersteunde functies blijven leeg. De andere knoppen houden hun plek.": ["Unsupported controls stay blank. Other buttons keep their positions.", "Les boutons non pris en charge restent vides. Les autres gardent leur place.", "Nicht unterstützte Tasten bleiben leer. Die anderen behalten ihre Position.", "Los botones no compatibles quedan vacíos. Los demás mantienen su posición."],
  "Laatst gebruikte functie": ["Last control used", "Dernière commande utilisée", "Zuletzt verwendete Funktion", "Última función utilizada"],
  "Geen functie": ["No function", "Aucune fonction", "Keine Funktion", "Sin función"],
  "Ongeldige knopindeling voor lampbediening.": ["Invalid light control layout.", "Disposition de commandes non valide.", "Ungültige Tastenbelegung für die Lichtsteuerung.", "Distribución de controles de luz no válida."],
  "Kies ten minste één functie.": ["Choose at least one control.", "Choisissez au moins une commande.", "Wähle mindestens eine Funktion.", "Elige al menos una función."],
  "Zelf samengestelde lampbediening vereist paneelfirmware 0.3.353 of nieuwer.": ["Custom light controls require panel firmware 0.3.353 or later.", "Les commandes personnalisées nécessitent le micrologiciel 0.3.353 ou ultérieur.", "Die eigene Lichtsteuerung erfordert Firmware 0.3.353 oder neuer.", "Los controles personalizados requieren firmware 0.3.353 o posterior."],
  "Geen mediaspeler beschikbaar.": ["No media player available.", "Aucun lecteur disponible.", "Kein Mediaplayer verfügbar.", "No hay reproductores disponibles."],
  "MQTT-afbeelding": ["MQTT image", "Image MQTT", "MQTT-Bild", "Imagen MQTT"],
  "Streammedia-afbeelding": ["Streaming audio image", "Image du flux audio", "Audiostream-Bild", "Imagen de audio en streaming"],
  "Apparaten laden…": ["Loading devices…","Chargement des appareils…","Geräte werden geladen…","Cargando dispositivos…"],
  "Apparaten laden mislukt.": ["Could not load devices.","Impossible de charger les appareils.","Geräte konnten nicht geladen werden.","No se pudieron cargar los dispositivos."],
  "Mediaspelers laden…": ["Loading media players…", "Chargement des lecteurs multimédias…", "Mediaplayer werden geladen…", "Cargando reproductores multimedia…"],
  "Mediaspelers laden mislukt": ["Could not load media players", "Impossible de charger les lecteurs multimédias", "Mediaplayer konnten nicht geladen werden", "No se pudieron cargar los reproductores multimedia"],
  "Mediaspeler": ["Media player", "Lecteur multimédia", "Mediaplayer", "Reproductor multimedia"],
  "Passend": ["Fit", "Ajuster", "Einpassen", "Ajustar"],
  "Vullend": ["Fill", "Remplir", "Ausfüllen", "Rellenar"],
  "Voorkeur": ["Preference", "Préférence", "Bevorzugt", "Preferencia"],
  "Albumhoes": ["Album cover", "Pochette", "Albumcover", "Portada"],
  "Zenderlogo": ["Station logo", "Logo de la station", "Senderlogo", "Logotipo de emisora"],
  "Geen afbeelding": ["No image", "Sans image", "Kein Bild", "Sin imagen"],
  "Muziekicoon": ["Music icon", "Icône de musique", "Musiksymbol", "Icono de música"],
  "Vierkant": ["Square", "Carré", "Quadratisch", "Cuadrado"],
  "Behouden": ["Keep", "Conserver", "Beibehalten", "Conservar"],
  "Hoekafronding": ["Corner radius", "Rayon des coins", "Eckenradius", "Radio de esquina"],
  "Controleer de bron, positie en afmetingen.": ["Check the source, position and size.", "Vérifiez la source, la position et les dimensions.", "Quelle, Position und Größe prüfen.", "Comprueba la fuente, la posición y el tamaño."],
  "Geen mediaspelers gevonden.": ["No media players found.", "Aucun lecteur multimédia trouvé.", "Keine Mediaplayer gefunden.", "No se han encontrado reproductores."],
  "Tekst passend maken": ["Fit text","Ajuster le texte","Text einpassen","Ajustar texto"],
  "Automatisch verkleinen": ["Shrink automatically","Réduire automatiquement","Automatisch verkleinern","Reducir automáticamente"],
  "Meerdere regels": ["Wrap text","Plusieurs lignes","Zeilenumbruch","Varias líneas"],
  "Meerdere regels en verkleinen": ["Wrap and shrink","Plusieurs lignes et réduction","Umbrechen und verkleinern","Varias líneas y reducir"],
  "Afkorten met …": ["Shorten with …","Tronquer avec …","Mit … kürzen","Acortar con …"],
  "Maximaal aantal regels": ["Maximum lines","Nombre maximal de lignes","Maximale Zeilenzahl","Máximo de líneas"],
  "Minimale lettergrootte (px)": ["Minimum font size (px)","Taille minimale (px)","Mindestschriftgröße (px)","Tamaño mínimo (px)"],
  "Bestaande weergave": ["Current layout","Affichage existant","Bisherige Darstellung","Vista actual"],
  "Nieuwe firmware beschikbaar voor één paneel.": ["New firmware is available for one panel.", "Un nouveau micrologiciel est disponible pour un panneau.", "Für ein Panel ist neue Firmware verfügbar.", "Hay nuevo firmware disponible para un panel."],
  "Nieuwe firmware beschikbaar voor ⟦0⟧ panelen.": ["New firmware is available for ⟦0⟧ panels.", "Un nouveau micrologiciel est disponible pour ⟦0⟧ panneaux.", "Für ⟦0⟧ Panels ist neue Firmware verfügbar.", "Hay nuevo firmware disponible para ⟦0⟧ paneles."],
  "Bekijk firmware": ["View firmware", "Voir le micrologiciel", "Firmware ansehen", "Ver firmware"],
  "Button+ Studio op Homey kan worden bijgewerkt van ⟦0⟧ naar ⟦1⟧.": ["Button+ Studio on Homey can be updated from ⟦0⟧ to ⟦1⟧.", "Button+ Studio sur Homey peut être mis à jour de ⟦0⟧ vers ⟦1⟧.", "Button+ Studio auf Homey kann von ⟦0⟧ auf ⟦1⟧ aktualisiert werden.", "Button+ Studio en Homey se puede actualizar de ⟦0⟧ a ⟦1⟧."],
  "Button+ Studio in Home Assistant kan worden bijgewerkt van ⟦0⟧ naar ⟦1⟧.": ["Button+ Studio in Home Assistant can be updated from ⟦0⟧ to ⟦1⟧.", "Button+ Studio dans Home Assistant peut être mis à jour de ⟦0⟧ vers ⟦1⟧.", "Button+ Studio in Home Assistant kann von ⟦0⟧ auf ⟦1⟧ aktualisiert werden.", "Button+ Studio en Home Assistant se puede actualizar de ⟦0⟧ a ⟦1⟧."],
  "Werk bij in Homey.": ["Update in Homey.", "Effectuez la mise à jour dans Homey.", "Aktualisiere in Homey.", "Actualiza en Homey."],
  "Werk bij via Instellingen → Updates in Home Assistant.": ["Update in Home Assistant under Settings → Updates.", "Effectuez la mise à jour dans Paramètres → Mises à jour de Home Assistant.", "Aktualisiere unter Einstellungen → Updates in Home Assistant.", "Actualiza en Ajustes → Actualizaciones en Home Assistant."],
  "Paneelfirmware bijwerken": ["Update panel firmware", "Mettre à jour le micrologiciel des panneaux", "Panel-Firmware aktualisieren", "Actualizar el firmware de los paneles"],
  "Update naar ⟦0⟧ beschikbaar": ["Update to ⟦0⟧ available", "Mise à jour vers ⟦0⟧ disponible", "Update auf ⟦0⟧ verfügbar", "Actualización a ⟦0⟧ disponible"],
  "Firmwarestatus onbekend": ["Firmware status unknown", "État du micrologiciel inconnu", "Firmwarestatus unbekannt", "Estado del firmware desconocido"],
  "Sla de aangeboden firmwareversies voor deze panelen over": ["Skip these firmware versions for these panels", "Ignorer ces versions pour ces panneaux", "Diese Firmware-Versionen für diese Panels überspringen", "Omitir estas versiones de firmware para estos paneles"],
  "Panelen bijwerken": ["Update panels", "Mettre à jour les panneaux", "Panels aktualisieren", "Actualizar los paneles"],
  "Beheer via de gekoppelde controller": ["Managed by its controller", "Géré par son contrôleur", "Wird über den zugehörigen Controller verwaltet", "Gestionado por su controlador"],
  "Deze versie is overgeslagen": ["This version was skipped", "Cette version a été ignorée", "Diese Version wurde übersprungen", "Esta versión se ha omitido"],
  "Update via USB nodig": ["USB update required", "Mise à jour par USB requise", "USB-Update erforderlich", "Se requiere una actualización por USB"],
  "Open Instellingen → Firmware om dit paneel met een back-up bij te werken.": ["Open Settings → Firmware to update this panel with a backup.", "Ouvrez Configuration → Micrologiciel pour mettre ce panneau à jour avec une sauvegarde.", "Öffne Einstellungen → Firmware, um dieses Panel mit einer Sicherung zu aktualisieren.", "Abre Configuración → Firmware para actualizar este panel con una copia de seguridad."],
  "Later": ["Later", "Plus tard", "Später", "Más tarde"],
  "Regengrafiek · maximum": ["Rain chart maximum", "Maximum du graphique de pluie", "Regendiagramm · Maximum", "Gráfico de lluvia · máximo"],
  "Regengrafiek · midden": ["Rain chart midpoint", "Milieu du graphique de pluie", "Regendiagramm · Mitte", "Gráfico de lluvia · centro"],
  "Regenstatus": ["Rain status", "État des précipitations", "Regenstatus", "Estado de la lluvia"],
  "Begin van de bui": ["Rain starts at", "Début de l’averse", "Regenbeginn", "Inicio de la lluvia"],
  "Minuten tot de bui": ["Minutes until rain", "Minutes avant la pluie", "Minuten bis zum Regen", "Minutos hasta la lluvia"],
  "Verwachting tot": ["Forecast until", "Prévisions jusqu’à", "Vorhersage bis", "Pronóstico hasta"],
  "Neerslag komende 30 minuten": ["Rain in the next 30 minutes", "Pluie dans les 30 prochaines minutes", "Regen in den nächsten 30 Minuten", "Lluvia en los próximos 30 minutos"],
  "Neerslag komend uur": ["Rain in the next hour", "Pluie dans la prochaine heure", "Regen in der nächsten Stunde", "Lluvia en la próxima hora"],
  "Neerslag komende twee uur": ["Rain in the next two hours", "Pluie dans les deux prochaines heures", "Regen in den nächsten zwei Stunden", "Lluvia en las próximas dos horas"],
  "Tijdstip regengrafiek": ["Rain chart time", "Heure du graphique de pluie", "Uhrzeit im Regendiagramm", "Hora del gráfico de lluvia"],
  "Regenintensiteit": ["Rain intensity", "Intensité de la pluie", "Regenintensität", "Intensidad de lluvia"],
  "Dimniveau": ["Brightness", "Luminosité", "Helligkeit", "Brillo"],
  "Kleurtemperatuur": ["Colour temperature", "Température de couleur", "Farbtemperatur", "Temperatura de color"],
  "Kleurtoon": ["Hue", "Teinte", "Farbton", "Tono"],
  "Overmorgen": ["Day after tomorrow", "Après-demain", "Übermorgen", "Pasado mañana"],
  "Dag 4": ["Day 4", "Jour 4", "Tag 4", "Día 4"],
  "Dag 5": ["Day 5", "Jour 5", "Tag 5", "Día 5"],
  "Knoppen": ["Buttons", "Boutons", "Tasten", "Botones"],
  "Regenradar": ["Rain radar", "Radar de pluie", "Regenradar", "Radar de lluvia"],
  "Lokaal": ["Local", "Local", "Lokal", "Local"],
  "Kies weerbron voor voorspellingen": ["Choose forecast source", "Choisir la source des prévisions", "Vorhersagequelle wählen", "Elegir fuente del pronóstico"],
  "Lokaal weerstation": ["Local weather station", "Station météo locale", "Lokale Wetterstation", "Estación meteorológica local"],
  "Geen lokaal weerstation": ["No local weather station", "Aucune station locale", "Keine lokale Wetterstation", "Sin estación local"],
  "Primair scherm": ["Opening screen", "Écran initial", "Startbildschirm", "Pantalla inicial"],
  "Indeling hoofdscherm": ["Main screen layout", "Disposition de l’écran principal", "Layout des Hauptbildschirms", "Diseño de pantalla principal"],
  "Indeling voorspellingsscherm": ["Forecast screen layout", "Disposition des prévisions", "Layout der Vorhersage", "Diseño del pronóstico"],
  "Indeling regenradar": ["Rain radar layout", "Disposition du radar de pluie", "Regenradar-Layout", "Diseño del radar de lluvia"],
  "Nu": ["Now", "Maintenant", "Jetzt", "Ahora"],
  "Actuele weersgegevens": ["Current weather", "Conditions actuelles", "Aktuelles Wetter", "Tiempo actual"],
  "Weersvoorspelling": ["Weather forecast", "Prévisions météo", "Wettervorhersage", "Pronóstico del tiempo"],
  "Geen apart scherm": ["No separate screen", "Aucun écran distinct", "Kein eigener Bildschirm", "Sin pantalla independiente"],
  "Scherm Nu uitschakelen": ["Disable Now screen", "Désactiver l’écran Maintenant", "Bildschirm Jetzt deaktivieren", "Desactivar pantalla Ahora"],
  "Weerbeeld": ["Weather conditions", "Conditions météo", "Wetterlage", "Estado del tiempo"],
  "Maximumtemperatuur": ["High temperature", "Température maximale", "Höchsttemperatur", "Temperatura máxima"],
  "Minimumtemperatuur": ["Low temperature", "Température minimale", "Tiefsttemperatur", "Temperatura mínima"],
  "Weerdatum": ["Forecast date", "Date des prévisions", "Vorhersagedatum", "Fecha del pronóstico"],
  "Temperatuurgrafiek": ["Temperature chart", "Graphique des températures", "Temperaturdiagramm", "Gráfico de temperatura"],
  "Temperatuurschaal": ["Temperature scale", "Échelle des températures", "Temperaturskala", "Escala de temperatura"],
  "Paginatitel": ["Page title", "Titre de la page", "Seitentitel", "Título de página"],
  "GFT": ["Organic waste", "Déchets organiques", "Bioabfall", "Residuos orgánicos"],
  "PMD": ["PMD", "PMC", "Verpackungen (PMD)", "Envases (PMD)"],
  "Papier": ["Paper", "Papier", "Papier", "Papel"],
  "Glas": ["Glass", "Verre", "Glas", "Vidrio"],
  "Textiel": ["Textiles", "Textiles", "Textilien", "Textiles"],
  "Restafval": ["Residual waste", "Déchets résiduels", "Restmüll", "Residuos no reciclables"],
  "Afvalbeheer": ["Waste collection", "Collecte des déchets", "Abfallkalender", "Recogida de residuos"],
  "Afval ophalen": ["Waste collections", "Collecte des déchets", "Abholtermine", "Próximas recogidas"],
  "Toon notificatie": ["Show notification", "Afficher la notification", "Benachrichtigung anzeigen", "Mostrar notificación"],
  "Alleen de dag ervoor": ["Only the day before", "Uniquement la veille", "Nur am Vortag", "Solo el día anterior"],
  "Alleen op de ophaaldag": ["Only on collection day", "Uniquement le jour de la collecte", "Nur am Abholtag", "Solo el día de la recogida"],
  "De dag ervoor én op de ophaaldag": ["The day before and on collection day", "La veille et le jour de la collecte", "Am Vortag und am Abholtag", "El día anterior y el día de la recogida"],
  "Ongeldige afvalnotificatie.": ["Invalid waste notification.", "Notification de déchets non valide.", "Ungültige Abfallbenachrichtigung.", "Notificación de residuos no válida."],
  "Dubbele tekstgrootte en grotere iconen": ["Double text size and larger icons", "Texte deux fois plus grand et icônes agrandies", "Doppelte Schriftgröße und größere Symbole", "Texto al doble de tamaño e iconos más grandes"],
  "Ongeldige tekstgrootte.": ["Invalid text size.", "Taille du texte incorrecte.", "Ungültige Schriftgröße.", "Tamaño de texto no válido."],
  "Accentkleur": ["Accent color", "Couleur d’accent", "Akzentfarbe", "Color de acento"],
  "Secundaire tekstkleur": ["Secondary text color", "Couleur du texte secondaire", "Sekundäre Textfarbe", "Color secundario del texto"],
  "Afvalachtergrond": ["Waste page background", "Fond de la page de collecte", "Hintergrund der Abfallseite", "Fondo de la página de recogida"],
  "Planningsrij": ["Schedule row", "Ligne du calendrier", "Terminzeile", "Fila del calendario"],
  "Planningswit": ["Schedule white", "Blanc calendrier", "Terminweiß", "Blanco calendario"],
  "Planningsgrijs": ["Schedule gray", "Gris calendrier", "Termingrau", "Gris calendario"],
  "Raambekleding gesloten": ["Closed window covering", "Protection de fenêtre fermée", "Geschlossener Sonnenschutz", "Cubierta de ventana cerrada"],
  "Raambekleding open": ["Open window covering", "Protection de fenêtre ouverte", "Offener Sonnenschutz", "Cubierta de ventana abierta"],
  "Raambekleding actief": ["Active window covering", "Protection de fenêtre active", "Aktiver Sonnenschutz", "Cubierta de ventana activa"],
  "Apparaatgrijs": ["Device gray", "Gris appareil", "Gerätegrau", "Gris dispositivo"],
  "Koraal": ["Coral", "Corail", "Koralle", "Coral"],
  "Amber": ["Amber", "Ambre", "Bernstein", "Ámbar"],
  "Limoen": ["Lime", "Citron vert", "Limettengrün", "Lima"],
  "Smaragd": ["Emerald", "Émeraude", "Smaragdgrün", "Esmeralda"],
  "Mint": ["Mint", "Menthe", "Mint", "Menta"],
  "Cyaan": ["Cyan", "Cyan", "Cyan", "Cian"],
  "Indigo": ["Indigo", "Indigo", "Indigo", "Índigo"],
  "Violet": ["Violet", "Violet", "Violett", "Violeta"],
  "Magenta": ["Magenta", "Magenta", "Magenta", "Magenta"],
  "Zilver": ["Silver", "Argent", "Silber", "Plata"],
  "Antraciet": ["Charcoal", "Anthracite", "Anthrazit", "Antracita"],
  "Kerstbomen": ["Christmas trees", "Sapins de Noël", "Weihnachtsbäume", "Árboles de Navidad"],
  "Chemisch afval": ["Chemical waste", "Déchets chimiques", "Chemieabfälle", "Residuos químicos"],
  "PMD / plastic": ["PMD / plastic", "PMC / plastique", "PMD / Kunststoff", "PMD / plástico"],
  "Audiogroep": ["Audio group", "Groupe audio", "Audiogruppe", "Grupo de audio"],
  "Audiogroep ontkoppelen": ["Unlink audio group", "Dissocier le groupe audio", "Audiogruppe trennen", "Desvincular grupo de audio"],
  "Elektriciteitsnet": ["Power grid", "Réseau électrique", "Stromnetz", "Red eléctrica"],
  "Stroomprijs in euro": ["Electricity price in euros", "Prix de l’électricité en euros", "Strompreis in Euro", "Precio de la electricidad en euros"],
  "Pijl accu laden": ["Battery charging arrow", "Flèche de charge de batterie", "Pfeil zum Laden des Akkus", "Flecha de carga de batería"],
  "Pijl accu ontladen": ["Battery discharging arrow", "Flèche de décharge de batterie", "Pfeil zum Entladen des Akkus", "Flecha de descarga de batería"],
  "Pijl linksonder": ["Down-left arrow", "Flèche vers le bas à gauche", "Pfeil nach links unten", "Flecha hacia abajo a la izquierda"],
  "Pijl rechtsonder": ["Down-right arrow", "Flèche vers le bas à droite", "Pfeil nach rechts unten", "Flecha hacia abajo a la derecha"],
  "Pijl linksboven": ["Up-left arrow", "Flèche vers le haut à gauche", "Pfeil nach links oben", "Flecha hacia arriba a la izquierda"],
  "Pijl rechtsboven": ["Up-right arrow", "Flèche vers le haut à droite", "Pfeil nach rechts oben", "Flecha hacia arriba a la derecha"],
  "Stroom omlaag": ["Flow down", "Flux descendant", "Strom abwärts", "Flujo hacia abajo"],
  "Stroom omhoog": ["Flow up", "Flux ascendant", "Strom aufwärts", "Flujo hacia arriba"],
  "Notificaties": ["Notifications", "Notifications", "Benachrichtigungen", "Notificaciones"],
  "Tekst- en icoongrootte": ["Text and icon size", "Taille du texte et des icônes", "Text- und Symbolgröße", "Tamaño del texto y de los iconos"],
  "Afvalapp": ["Waste app", "Application de collecte", "Abfall-App", "App de recogida"],
  "Kies een beschikbare afvalapp.": ["Choose an available waste app.", "Choisissez une application de collecte disponible.", "Wähle eine verfügbare Abfall-App.", "Elige una app de recogida disponible."],
  "Installeer en configureer eerst een afvalapp.": ["Install and configure a waste app first.", "Installez et configurez d’abord une application de collecte.", "Installiere und konfiguriere zuerst eine Abfall-App.", "Instala y configura primero una app de recogida."],
  "Ongeldige afvalbeheerpagina.": ["Invalid waste collection page.", "Page de collecte des déchets incorrecte.", "Ungültige Seite für den Abfallkalender.", "Página de recogida de residuos no válida."],
  "Afvalbeheer vereist paneelfirmware 0.3.329 of nieuwer.": ["Waste collection requires panel firmware 0.3.329 or later.", "La collecte des déchets requiert le micrologiciel 0.3.329 ou ultérieur.", "Der Abfallkalender benötigt Panel-Firmware 0.3.329 oder neuer.", "La recogida de residuos requiere el firmware del panel 0.3.329 o posterior."],
  "Sleep tussen de blokken om te ordenen. Sleep op een blok om te groeperen.": ["Drop between cards to reorder. Drop onto a card to group.", "Déposez entre les cartes pour les réordonner, ou sur une carte pour les regrouper.", "Zum Sortieren zwischen die Karten ziehen. Zum Gruppieren auf eine Karte ziehen.", "Suelta entre tarjetas para ordenar o sobre una tarjeta para agrupar."],
  "Ontbinden": ["Dissolve", "Dissocier", "Auflösen", "Desagrupar"],
  "Uit groep halen": ["Remove from group", "Retirer du groupe", "Aus der Gruppe entfernen", "Quitar del grupo"],
  "Deze groep heeft het maximale aantal apparaten.": ["This group has the maximum number of devices.", "Ce groupe a atteint le nombre maximal d’appareils.", "Diese Gruppe hat die maximale Geräteanzahl erreicht.", "Este grupo ya tiene el número máximo de dispositivos."],
  "Groepsactie uitgevoerd.": ["Group action completed.", "Commande de groupe exécutée.", "Gruppenaktion ausgeführt.", "Acción de grupo ejecutada."],
  "Een of meer apparaten hebben de groepsactie niet bevestigd.": ["One or more devices did not confirm the group action.", "Un ou plusieurs appareils n’ont pas confirmé la commande de groupe.", "Mindestens ein Gerät hat die Gruppenaktion nicht bestätigt.", "Uno o más dispositivos no han confirmado la acción de grupo."],
  "Kies geldige groepen met verschillende apparaten op deze pagina.": ["Choose valid groups with distinct devices from this page.", "Choisissez des groupes valides avec des appareils distincts de cette page.", "Wählen Sie gültige Gruppen mit unterschiedlichen Geräten auf dieser Seite.", "Elige grupos válidos con distintos dispositivos de esta página."],
  "De actuele schakelstand van de groep is niet beschikbaar.": ["The current power state of the group is unavailable.", "L’état de marche actuel du groupe est indisponible.", "Der aktuelle Schaltzustand der Gruppe ist nicht verfügbar.", "El estado de encendido del grupo no está disponible."],
  "Bronstatus vernieuwen": ["Refresh source status", "Actualiser l’état des sources", "Quellenstatus aktualisieren", "Actualizar estado de las fuentes"],
  "Voeg MQTT-topics toe aan een groep en kies die groep op een storingspagina.": ["Add MQTT topics to a group and select that group on an incident page.", "Ajoutez des sujets MQTT à un groupe et sélectionnez-le sur une page d’incidents.", "Füge MQTT-Themen zu einer Gruppe hinzu und wähle sie auf einer Störungsseite.", "Añade temas MQTT a un grupo y elígelo en una página de incidencias."],
  "Actuele bron": ["Current source", "Source à jour", "Quelle aktuell", "Fuente actualizada"],
  "Exact MQTT-topic": ["Exact MQTT topic", "Sujet MQTT exact", "Genaues MQTT-Thema", "Tema MQTT exacto"],
  "Volledige JSON-lijst": ["Complete JSON list", "Liste JSON complète", "Vollständige JSON-Liste", "Lista JSON completa"],
  "Meldingstitel": ["Incident title", "Titre de l’incident", "Störungstitel", "Título de la incidencia"],
  "Storingswaarde": ["Fault value", "Valeur de panne", "Störungswert", "Valor de fallo"],
  "Herstelwaarde": ["Recovery value", "Valeur de rétablissement", "Entwarnungswert", "Valor de recuperación"],
  "Aantal cijfers per pincode": ["Digits per PIN", "Nombre de chiffres par code PIN", "Ziffern pro PIN", "Dígitos por PIN"],
  "Kies het aantal cijfers": ["Choose the number of digits", "Choisissez le nombre de chiffres", "Wähle die Anzahl der Ziffern", "Elige la cantidad de dígitos"],
  "Bij bewaren vervallen pincodes met een andere lengte. Laat een ingestelde pincode leeg om die bij gelijke lengte te behouden. Plaats het ontwerp opnieuw na een wijziging.": ["Saving removes PINs of a different length. Leave an existing PIN blank to keep it if the length matches. Deploy the design again after a change.", "L’enregistrement supprime les codes PIN de longueur différente. Laissez vide le champ d’un code existant pour le conserver si sa longueur correspond. Déployez de nouveau le design après une modification.", "Beim Speichern werden PINs mit anderer Länge entfernt. Lass das Feld einer vorhandenen PIN leer, um sie bei gleicher Länge zu behalten. Übertrage das Design nach einer Änderung erneut.", "Al guardar se eliminan los PIN de distinta longitud. Deja en blanco un PIN existente para conservarlo si coincide la longitud. Vuelve a desplegar el diseño tras un cambio."],
  "PIN-lengte wijzigen?": ["Change PIN length?", "Modifier la longueur du code PIN ?", "PIN-Länge ändern?", "¿Cambiar la longitud del PIN?"],
  "Pincodes met een andere lengte vervallen. Plaats het ontwerp opnieuw om de wijziging op het paneel toe te passen.": ["PINs of a different length will be removed. Deploy the design again to apply the change to the panel.", "Les codes PIN de longueur différente seront supprimés. Déployez de nouveau le design pour appliquer la modification au panneau.", "PINs mit anderer Länge werden entfernt. Übertrage das Design erneut, um die Änderung auf das Panel anzuwenden.", "Se eliminarán los PIN de distinta longitud. Vuelve a desplegar el diseño para aplicar el cambio al panel."],
  "Lengte wijzigen en bewaren": ["Change length and save", "Modifier la longueur et enregistrer", "Länge ändern und speichern", "Cambiar la longitud y guardar"],
  "Gebruik precies het gekozen aantal cijfers.": ["Enter exactly the selected number of digits.", "Saisissez exactement le nombre de chiffres choisi.", "Gib genau die gewählte Anzahl von Ziffern ein.", "Introduce exactamente la cantidad de dígitos elegida."],
  "Kies in Paneelinstellingen één PIN-lengte en vervang pincodes met een andere lengte.": ["Choose one PIN length in Panel settings and replace PINs of a different length.", "Choisissez une longueur de PIN dans les réglages du panneau et remplacez les codes d’une autre longueur.", "Wähle in den Panel-Einstellungen eine PIN-Länge und ersetze PINs mit einer anderen Länge.", "Elige una longitud de PIN en los ajustes del panel y sustituye los PIN de otra longitud."],
  "Foute pogingen vóór blokkade": ["Wrong attempts before lockout", "Essais incorrects avant blocage", "Fehlversuche bis zur Sperre", "Intentos fallidos antes del bloqueo"],
  "Blokkadetijd (minuten)": ["Lockout duration (minutes)", "Durée du blocage (minutes)", "Sperrdauer (Minuten)", "Duración del bloqueo (minutos)"],
  "Vul voor de PIN-blokkade een geheel getal van 1 tot 255 in.": ["Enter a whole number from 1 to 255 for PIN lockout.", "Saisissez un entier de 1 à 255 pour le blocage PIN.", "Gib für die PIN-Sperre eine ganze Zahl von 1 bis 255 ein.", "Introduce un número entero de 1 a 255 para el bloqueo del PIN."],
  "Voor een instelbare PIN-blokkade is paneelfirmware 0.3.305 of nieuwer nodig.": ["Configurable PIN lockout requires panel firmware 0.3.305 or later.", "Le blocage PIN configurable nécessite le micrologiciel 0.3.305 ou ultérieur.", "Die konfigurierbare PIN-Sperre benötigt Panel-Firmware 0.3.305 oder neuer.", "El bloqueo configurable del PIN requiere el firmware 0.3.305 o posterior."],
  "Gebruik pincodes van 3 tot 6 cijfers voor een instelbare PIN-blokkade.": ["Use PINs of 3 to 6 digits for configurable lockout.", "Utilisez des codes PIN de 3 à 6 chiffres pour le blocage configurable.", "Verwende PINs mit 3 bis 6 Ziffern für die konfigurierbare Sperre.", "Usa códigos PIN de 3 a 6 dígitos para el bloqueo configurable."],
  "Ingebouwd icoon (ID)": ["Built-in icon (ID)", "Icône intégrée (ID)", "Integriertes Symbol (ID)", "Icono integrado (ID)"],
  "Geldig voor (seconden)": ["Valid for (seconds)", "Validité (secondes)", "Gültig für (Sekunden)", "Válido durante (segundos)"],
  "JSON-veld begintijd (optioneel)": ["JSON start time field (optional)", "Champ JSON de début (facultatif)", "JSON-Feld für Startzeit (optional)", "Campo JSON de inicio (opcional)"],
  "Topic verwijderen": ["Remove topic", "Retirer le sujet", "Thema entfernen", "Quitar tema"],
  "Geen actuele MQTT-waarde ontvangen.": ["No current MQTT value received.", "Aucune valeur MQTT actuelle reçue.", "Kein aktueller MQTT-Wert empfangen.", "No se recibió un valor MQTT actual."],
  "MQTT-storingsgroep": ["MQTT incident group", "Groupe d’incidents MQTT", "MQTT-Störungsgruppe", "Grupo de incidencias MQTT"],
  "Topic toevoegen": ["Add topic", "Ajouter un sujet", "Thema hinzufügen", "Añadir tema"],
  "Een groep kan maximaal zestien topics bevatten.": ["A group can contain up to sixteen topics.", "Un groupe peut contenir jusqu’à seize sujets.", "Eine Gruppe kann bis zu sechzehn Themen enthalten.", "Un grupo admite hasta dieciséis temas."],
  "Voeg minstens één MQTT-topic toe.": ["Add at least one MQTT topic.", "Ajoutez au moins un sujet MQTT.", "Füge mindestens ein MQTT-Thema hinzu.", "Añade al menos un tema MQTT."],
  "Storing": ["Fault", "Panne", "Störung", "Fallo"],
  "Herstel": ["Recovered", "Rétabli", "Wiederhergestellt", "Recuperado"],
  "Snelheid wijzigen": ["Change speed", "Modifier le débit", "Geschwindigkeit ändern", "Cambiar la velocidad"],
  "Ethernet-snelheid wijzigen": ["Change Ethernet speed", "Modifier le débit Ethernet", "Ethernet-Geschwindigkeit ändern", "Cambiar la velocidad Ethernet"],
  "Ethernet-/PoE-module": ["Ethernet/PoE module", "Module Ethernet/PoE", "Ethernet-/PoE-Modul", "Módulo Ethernet/PoE"],
  "Detectie niet beschikbaar": ["Detection unavailable", "Détection indisponible", "Erkennung nicht verfügbar", "Detección no disponible"],
  "Instellen kan zodra het paneel via Ethernet bereikbaar is.": ["Settings are available when the panel is reachable over Ethernet.", "Les réglages sont disponibles lorsque le panneau est joignable par Ethernet.", "Die Einstellungen sind verfügbar, sobald das Panel über Ethernet erreichbar ist.", "Los ajustes están disponibles cuando el panel es accesible por Ethernet."],
  "Synchroniseert bij een netwerkverbinding en daarna elk uur.": ["Synchronizes when the network connects and then every hour.", "Se synchronise à la connexion au réseau, puis toutes les heures.", "Synchronisiert sich beim Netzwerkaufbau und danach stündlich.", "Se sincroniza al conectarse a la red y después cada hora."],
  "Geen Ethernet-link": ["No Ethernet link", "Aucun lien Ethernet", "Keine Ethernet-Verbindung", "Sin enlace Ethernet"],
  "Snelheid en duplex": ["Speed and duplex", "Vitesse et duplex", "Geschwindigkeit und Duplex", "Velocidad y dúplex"],
  "Actieve netwerkverbinding": ["Active network connection", "Connexion réseau active", "Aktive Netzwerkverbindung", "Conexión de red activa"],
  "Ethernetmodule": ["Ethernet module", "Module Ethernet", "Ethernet-Modul", "Módulo Ethernet"],
  "Geen module gedetecteerd": ["No module detected", "Aucun module détecté", "Kein Modul erkannt", "No se detectó ningún módulo"],
  "Ethernet-link": ["Ethernet link", "Lien Ethernet", "Ethernet-Verbindung", "Enlace Ethernet"],
  "Bij verbindingsverlies herstelt het paneel de vorige Ethernet-instelling.": ["If the connection drops, the panel restores the previous Ethernet setting.", "Si la connexion est perdue, le panneau rétablit le réglage Ethernet précédent.", "Bei einem Verbindungsverlust stellt das Panel die vorige Ethernet-Einstellung wieder her.", "Si se pierde la conexión, el panel restaura el ajuste Ethernet anterior."],
  "Het paneel test de Ethernet-instelling…": ["Testing the Ethernet setting…", "Test du réglage Ethernet…", "Ethernet-Einstellung wird geprüft…", "Probando el ajuste Ethernet…"],
  "Het paneel heeft de vorige Ethernet-instelling hersteld.": ["The panel restored the previous Ethernet setting.", "Le panneau a rétabli le réglage Ethernet précédent.", "Das Panel hat die vorige Ethernet-Einstellung wiederhergestellt.", "El panel restauró el ajuste Ethernet anterior."],
  "Ethernet-instelling opgeslagen.": ["Ethernet setting saved.", "Réglage Ethernet enregistré.", "Ethernet-Einstellung gespeichert.", "Ajuste Ethernet guardado."],
  "Controleer de Ethernet-instelling zodra het paneel weer bereikbaar is.": ["Check the Ethernet setting when the panel is reachable again.", "Vérifiez le réglage Ethernet lorsque le panneau est de nouveau accessible.", "Prüfen Sie die Ethernet-Einstellung, sobald das Panel wieder erreichbar ist.", "Comprueba el ajuste Ethernet cuando el panel vuelva a estar disponible."],
  "Ongeldige Ethernet-instelling.": ["Invalid Ethernet setting.", "Réglage Ethernet non valide.", "Ungültige Ethernet-Einstellung.", "Ajuste Ethernet no válido."],
  "Actuele meldingen staan op het paneel": ["Current incidents are shown on the panel", "Les incidents en cours sont affichés sur le panneau", "Aktuelle Meldungen stehen auf dem Panel", "Las incidencias actuales aparecen en el panel"],
  "Eigen meldingen en MQTT": ["Custom and MQTT incidents","Incidents personnalisés et MQTT","Eigene Meldungen und MQTT","Incidencias propias y MQTT"],
  "Icoon bij meldingen": ["Incident item icon","Icône des signalements","Meldungssymbol","Icono de las incidencias"],
  "Aangepaste storingsiconen vereisen paneelfirmware 0.3.373 of nieuwer.": ["Custom incident icons require panel firmware 0.3.373 or later.","Les icônes d’incidents personnalisées nécessitent le micrologiciel 0.3.373 ou ultérieur.","Eigene Störungssymbole erfordern Panel-Firmware 0.3.373 oder neuer.","Los iconos de incidencias personalizados requieren el firmware 0.3.373 o posterior."],
  "Eigen meldingen": ["Custom", "Perso", "Eigene Meld.", "Propias"],
  "Onbeschikbaar": ["Unavailable", "Indisponible", "Nicht verfügbar", "No disponible"],
  "Batterij laag": ["Low battery", "Pile faible", "Batterie leer", "Pila baja"],
  "Apparaatalarm": ["Device alarm", "Alarme", "Gerätealarm", "Alarma"],
  "Storingspagina instellen": ["Configure incident page", "Configurer la page d’incidents", "Störungsseite einstellen", "Configurar página de incidencias"],
  "Recent tonen (uren)": ["Recent window (hours)", "Incidents récents (heures)", "Aktuell anzeigen (Stunden)", "Recientes (horas)"],
  "Rode balk tonen (uren)": ["Red banner duration (hours)", "Durée du bandeau rouge (heures)", "Roter Balken (Stunden)", "Duración de la barra roja (horas)"],
  "Laat de duur leeg om meldingen in de rode balk te tonen tot herstel of afmelden.": ["Leave the duration blank to show incidents in the red banner until they clear or are dismissed.", "Laissez la durée vide pour afficher les incidents dans le bandeau rouge jusqu’au rétablissement ou au masquage.", "Lass die Dauer leer, damit Meldungen bis zur Behebung oder zum Ausblenden in der roten Leiste bleiben.", "Deja la duración vacía para mostrar las incidencias en la barra roja hasta que se resuelvan o se descarten."],
  "Vul een geheel aantal uren in tussen 1 en 65535.": ["Enter a whole number of hours between 1 and 65535.", "Saisissez un nombre entier d’heures compris entre 1 et 65535.", "Gib eine ganze Stundenzahl zwischen 1 und 65535 ein.", "Introduce un número entero de horas entre 1 y 65535."],
  "Voor aangepaste storingsduur is paneelfirmware 0.3.290 of nieuwer nodig.": ["Custom incident durations require panel firmware 0.3.290 or later.", "Une durée personnalisée nécessite le micrologiciel 0.3.290 ou une version ultérieure.", "Eigene Störungszeiträume erfordern Panelfirmware 0.3.290 oder neuer.", "Las duraciones configurables requieren el firmware 0.3.290 o posterior."],
  "Recent": ["Recent", "Récent", "Kürzlich", "Recientes"],
  "Sinds": ["Since", "Depuis", "Seit", "Desde"],
  "Batterijniveau": ["Battery level", "Niveau de pile", "Batteriestand", "Nivel de pila"],
  "Storingscategorieën": ["Incident categories", "Catégories d’incidents", "Störungskategorien", "Categorías de incidencias"],
  "Notificatie-instellingen": ["Notification settings", "Paramètres de notification", "Benachrichtigungseinstellungen", "Configuración de notificaciones"],
  "Storingen": ["Incidents", "Incidents", "Störungen", "Incidencias"],
  "Storingsmeldingen": ["Incidents", "Incidents", "Störungsmeldungen", "Incidencias"],
  "Automatisch afmelden na (dagen)": ["Automatically dismiss after (days)", "Masquer automatiquement après (jours)", "Automatisch ausblenden nach (Tagen)", "Descartar automáticamente después de (días)"],
  "Laat het veld leeg om automatisch afmelden uit te schakelen.": ["Leave blank to disable automatic dismissal.", "Laissez ce champ vide pour désactiver le masquage automatique.", "Lass das Feld leer, um das automatische Ausblenden zu deaktivieren.", "Deja el campo en blanco para desactivar el cierre automático."],
  "Rode balk op dit paneel": ["Red banner on this panel", "Bandeau rouge sur ce panneau", "Rote Leiste auf diesem Panel", "Barra roja en este panel"],
  "Rode balk op dit paneel – alle actieve meldingen": ["Red banner on this panel – all active incidents", "Bandeau rouge sur ce panneau – tous les incidents actifs", "Rote Leiste auf diesem Panel – alle aktiven Meldungen", "Barra roja en este panel – todas las incidencias activas"],
  "Rode balk op dit paneel – alleen urgente meldingen": ["Red banner on this panel – urgent incidents only", "Bandeau rouge sur ce panneau – incidents urgents uniquement", "Rote Leiste auf diesem Panel – nur dringende Meldungen", "Barra roja en este panel – solo incidencias urgentes"],
  "Rode balk op dit paneel – geen storingsmeldingen": ["Red banner on this panel – no incidents", "Bandeau rouge sur ce panneau – aucun incident", "Rote Leiste auf diesem Panel – keine Störungsmeldungen", "Barra roja en este panel – ninguna incidencia"],
  "Voor het uitschakelen van de storingsbalk is paneelfirmware 0.3.387 of nieuwer nodig.": ["Turning off the incident banner requires panel firmware 0.3.387 or later.", "La désactivation du bandeau des incidents nécessite le micrologiciel 0.3.387 ou ultérieur.", "Zum Ausschalten der Störungsleiste ist Panel-Firmware 0.3.387 oder neuer erforderlich.", "Para desactivar la barra de incidencias se necesita el firmware 0.3.387 o posterior."],
  "Kies welke meldingen de rode balk toont.": ["Choose which incidents the red banner shows.", "Choisissez les incidents à afficher dans le bandeau rouge.", "Wähle die Meldungen aus, die in der roten Leiste angezeigt werden.", "Elige qué incidencias muestra la barra roja."],
  "Voor alle actieve meldingen in de rode balk is paneelfirmware 0.3.294 of nieuwer nodig.": ["Showing all active incidents in the red banner requires panel firmware 0.3.294 or later.", "L’affichage de tous les incidents actifs dans le bandeau rouge nécessite le micrologiciel 0.3.294 ou ultérieur.", "Für alle aktiven Meldungen in der roten Leiste ist Panel-Firmware 0.3.294 oder neuer erforderlich.", "Para mostrar todas las incidencias activas en la barra roja se necesita el firmware 0.3.294 o posterior."],
  "Meldingscategorieën kiezen": ["Choose incident categories", "Choisir les catégories d’incidents", "Meldungskategorien auswählen", "Elegir categorías de incidencias"],
  "MQTT-meldingsbronnen": ["MQTT incident sources", "Sources d’incidents MQTT", "MQTT-Meldungsquellen", "Fuentes de incidencias MQTT"],
  "Urgente meldingen toestaan": ["Allow urgent incidents", "Autoriser les incidents urgents", "Dringende Meldungen zulassen", "Permitir incidencias urgentes"],
  "Urgente meldingsbalk": ["Urgent incident bar", "Bandeau d’incidents urgents", "Leiste für dringende Meldungen", "Barra de incidencias urgentes"],
  "Alles afmelden": ["Dismiss all", "Tout masquer", "Alle ausblenden", "Descartar todas"],
  "Alles": ["All", "Tout", "Alle", "Todas"],
  "Afmeldingen gelden tot herstel. Een nieuwe storing verschijnt weer.": ["Dismissals last until recovery. New incidents will appear again.", "Les acquittements restent valables jusqu’au rétablissement. Les nouveaux incidents réapparaissent.", "Ausblendungen gelten bis zur Behebung. Neue Störungen erscheinen wieder.", "Las incidencias quedan descartadas hasta que se resuelvan. Las nuevas volverán a aparecer."],
  "Recent afmelden": ["Dismiss recent", "Acquitter les récents", "Neueste ausblenden", "Descartar recientes"],
  "Recente meldingen afmelden": ["Dismiss recent incidents", "Acquitter les incidents récents", "Neueste Meldungen ausblenden", "Descartar incidencias recientes"],
  "⟦0⟧ melding": ["⟦0⟧ incident", "⟦0⟧ incident", "⟦0⟧ Meldung", "⟦0⟧ incidencia"],
  "⟦0⟧ meldingen": ["⟦0⟧ incidents", "⟦0⟧ incidents", "⟦0⟧ Meldungen", "⟦0⟧ incidencias"],
  "Meldingen afmelden…": ["Dismissing incidents…", "Masquage des incidents…", "Meldungen werden ausgeblendet…", "Descartando incidencias…"],
  "Bevestigen om af te melden, Terug om te annuleren.": ["Confirm to dismiss. Back cancels.", "Confirmer pour masquer. Retour pour annuler.", "Bestätigen zum Ausblenden, Zurück zum Abbrechen.", "Confirma para descartar. Atrás cancela."],
  "Kamer": ["Room", "Pièce", "Raum", "Habitación"],
  "Permanente afmeldingen": ["Permanent dismissals", "Masquages permanents", "Dauerhaft ausgeblendete Meldungen", "Avisos ocultos permanentemente"],
  "Bekijk welke storingsmeldingen op dit paneel verborgen blijven.": ["See which alerts stay hidden on this panel.", "Consultez les alertes qui restent masquées sur ce panneau.", "Hier sehen Sie, welche Meldungen auf diesem Panel ausgeblendet bleiben.", "Consulta qué avisos permanecen ocultos en este panel."],
  "Afmeldingen beheren": ["Manage dismissals", "Gérer les masquages", "Ausblendungen verwalten", "Gestionar avisos ocultos"],
  "Afmelding opheffen…": ["Restoring alert…", "Rétablissement de l’alerte…", "Meldung wird wieder eingeblendet…", "Restaurando aviso…"],
  "Permanente afmeldingen laden…": ["Loading permanent dismissals…", "Chargement des masquages permanents…", "Dauerhaft ausgeblendete Meldungen werden geladen…", "Cargando avisos ocultos permanentemente…"],
  "Afmelding voor ⟦0⟧ opheffen": ["Restore alert for ⟦0⟧", "Rétablir l’alerte pour ⟦0⟧", "Meldung für ⟦0⟧ wieder einblenden", "Restaurar aviso de ⟦0⟧"],
  "Opheffen": ["Restore", "Rétablir", "Wieder einblenden", "Restaurar"],
  "Geen permanente afmeldingen.": ["No permanent dismissals.", "Aucun masquage permanent.", "Keine dauerhaft ausgeblendeten Meldungen.", "No hay avisos ocultos permanentemente."],
  "Permanente afmelding opgeheven.": ["Permanent dismissal removed.", "Masquage permanent levé.", "Dauerhafte Ausblendung aufgehoben.", "Se ha restaurado el aviso."],
  "Ongeldige permanente afmelding.": ["Invalid permanent dismissal.", "Masquage permanent invalide.", "Ungültige dauerhafte Ausblendung.", "Aviso oculto no válido."],
  "Permanente afmeldingen konden niet worden bijgewerkt.": ["Could not update permanent dismissals.", "Impossible de mettre à jour les masquages permanents.", "Dauerhafte Ausblendungen konnten nicht aktualisiert werden.", "No se pudieron actualizar los avisos ocultos."],
  "Het paneel gaf een ongeldige lijst met afmeldingen terug.": ["The panel returned an invalid list of dismissals.", "Le panneau a renvoyé une liste de masquages invalide.", "Das Panel hat eine ungültige Liste mit Ausblendungen geliefert.", "El panel devolvió una lista de avisos ocultos no válida."],
  "Afmelden": ["Dismiss", "Masquer", "Ausblenden", "Descartar"],
  "Bronstatus onbekend": ["Source status unknown", "État de la source inconnu", "Quellenstatus unbekannt", "Estado de la fuente desconocido"],
  "Nooit meer": ["Never again", "Ne plus afficher", "Nie wieder", "Nunca más"],
  "Plaats de storingspagina op een paneel met firmware 0.3.364 of nieuwer.": ["Deploy the incident page to a panel with firmware 0.3.364 or newer.", "Installez la page des incidents sur un panneau avec le firmware 0.3.364 ou ultérieur.", "Die Störungsseite auf ein Panel mit Firmware 0.3.364 oder neuer übertragen.", "Instala la página de incidencias en un panel con firmware 0.3.364 o posterior."],
  "Deze bronnen blijvend verbergen op dit paneel? (⟦0⟧)": ["Permanently hide these sources on this panel? (⟦0⟧)", "Masquer définitivement ces sources sur ce panneau ? (⟦0⟧)", "Diese Quellen auf diesem Panel dauerhaft ausblenden? (⟦0⟧)", "¿Ocultar estas fuentes de forma permanente en este panel? (⟦0⟧)"],
  "Maximaal 32 permanente afmeldingen per paneel.": ["Maximum 32 permanent dismissals per panel.", "Maximum de 32 masquages permanents par panneau.", "Maximal 32 dauerhaft ausgeblendete Quellen pro Panel.", "Máximo de 32 descartes permanentes por panel."],
  "Geen open meldingen": ["No open incidents", "Aucun incident ouvert", "Keine offenen Meldungen", "No hay incidencias abiertas"],
  "Er bestaat al een paginasjabloon met deze naam.": ["A page template with this name already exists.", "Un modèle de page porte déjà ce nom.", "Eine Seitenvorlage mit diesem Namen existiert bereits.", "Ya existe una plantilla de página con este nombre."],
  "Paneelontwerp wacht op plaatsing": ["Panel design pending deployment", "Configuration du panneau en attente de déploiement", "Panel-Entwurf wartet auf Übertragung", "Diseño del panel pendiente de envío"],
  "Verlichtingswaarde op de tegel": ["Light reading on the tile", "Valeur de la lampe sur la tuile", "Lichtwert auf der Kachel", "Valor de iluminación en la tarjeta"],
  "Verlichtingsstatus": ["Light status", "État de la lampe", "Lichtstatus", "Estado de la luz"],
  "Dimniveau (%)": ["Brightness (%)", "Luminosité (%)", "Helligkeit (%)", "Brillo (%)"],
  "Kleurtoon (°)": ["Hue (°)", "Teinte (°)", "Farbton (°)", "Tono (°)"],
  "Wittint (K)": ["White tone (K)", "Teinte du blanc (K)", "Weißton (K)", "Tono de blanco (K)"],
  "Verzadiging (%)": ["Saturation (%)", "Saturation (%)", "Sättigung (%)", "Saturación (%)"],
  "Actie van de lampknop": ["Light button action", "Action du bouton de la lampe", "Aktion der Lichttaste", "Acción del botón de la luz"],
  "Subscherm met lampbediening": ["Open light controls", "Ouvrir les commandes de la lampe", "Lichtsteuerung öffnen", "Abrir los controles de la luz"],
  "Direct aan/uit schakelen": ["Toggle directly", "Allumer ou éteindre directement", "Direkt ein- oder ausschalten", "Encender o apagar directamente"],
  "Direct schakelen vanuit het lampoverzicht vereist paneelfirmware 0.3.235 of nieuwer.": ["Toggling lights directly from the overview requires panel firmware 0.3.235 or later.", "La commande directe des lampes depuis la vue d’ensemble nécessite le micrologiciel 0.3.235 ou ultérieur.", "Direktes Schalten in der Lichtübersicht erfordert Panel-Firmware 0.3.235 oder neuer.", "El control directo desde la vista general requiere el firmware 0.3.235 o posterior."],
  "Alleen vaste tekst": ["Static text only", "Texte fixe uniquement", "Nur fester Text", "Solo texto fijo"],
  "Alleen vast icoon": ["Static icon only", "Icône fixe uniquement", "Nur festes Symbol", "Solo icono fijo"],
  "Vast icoon met vast label": ["Static icon with a fixed label", "Icône fixe avec libellé fixe", "Festes Symbol mit fester Beschriftung", "Icono fijo con etiqueta fija"],
  "Vaste tekst met vast label": ["Static text with a fixed label", "Texte fixe avec libellé fixe", "Fester Text mit fester Beschriftung", "Texto fijo con etiqueta fija"],
  "Uitgelezen waarde met vast label": ["Reading with a fixed label", "Valeur lue avec libellé fixe", "Ausgelesener Wert mit fester Beschriftung", "Valor leído con etiqueta fija"],
  "Alleen uitgelezen waarde": ["Reading only", "Valeur lue uniquement", "Nur ausgelesener Wert", "Solo valor leído"],
  "Standaard volumestap (%)": ["Default volume step (%)", "Pas de volume par défaut (%)", "Standard-Lautstärkeschritt (%)", "Paso de volumen predeterminado (%)"],
  "Volumestap (%)": ["Volume step (%)", "Pas de volume (%)", "Lautstärkeschritt (%)", "Paso de volumen (%)"],
  "Kies een volumestap van 1 tot 100%.": ["Choose a volume step from 1 to 100%.", "Choisissez un pas de volume de 1 à 100 %.", "Wähle einen Lautstärkeschritt von 1 bis 100 %.", "Elige un paso de volumen del 1 al 100 %."],
  "Lokale Sonos-verbinding": ["Local Sonos connection", "Connexion Sonos locale", "Lokale Sonos-Verbindung", "Conexión local de Sonos"],
  "Vul per Sonos-systeem het IP-adres van één speaker in. Laat het veld leeg voor automatische detectie.": ["Enter one speaker IP address per Sonos system. Leave it blank for automatic discovery.", "Saisissez l’adresse IP d’une enceinte par système Sonos. Laissez le champ vide pour la détection automatique.", "Gib pro Sonos-System die IP-Adresse eines Lautsprechers ein. Lasse das Feld für die automatische Erkennung leer.", "Introduce la IP de un altavoz por sistema Sonos. Deja el campo en blanco para la detección automática."],
  "Sonos-systemen worden geladen…": ["Loading Sonos systems…", "Chargement des systèmes Sonos…", "Sonos-Systeme werden geladen…", "Cargando sistemas Sonos…"],
  "Er zijn geen gekoppelde Sonos-systemen gevonden in Homey.": ["No linked Sonos systems were found in Homey.", "Aucun système Sonos associé n’a été trouvé dans Homey.", "In Homey wurden keine gekoppelten Sonos-Systeme gefunden.", "No se encontraron sistemas Sonos vinculados en Homey."],
  "IP-adres van een Sonos-speaker": ["Sonos speaker IP address", "Adresse IP d’une enceinte Sonos", "IP-Adresse eines Sonos-Lautsprechers", "Dirección IP de un altavoz Sonos"],
  "Adres opslaan": ["Save address", "Enregistrer l’adresse", "Adresse speichern", "Guardar dirección"],
  "Homey kan dit Sonos-systeem bereiken.": ["Homey can reach this Sonos system.", "Homey peut joindre ce système Sonos.", "Homey kann dieses Sonos-System erreichen.", "Homey puede acceder a este sistema Sonos."],
  "Sonos-adres opgeslagen.": ["Sonos address saved.", "Adresse Sonos enregistrée.", "Sonos-Adresse gespeichert.", "Dirección de Sonos guardada."],
  "Automatische Sonos-detectie is actief.": ["Automatic Sonos discovery is active.", "La détection automatique de Sonos est active.", "Die automatische Sonos-Erkennung ist aktiv.", "La detección automática de Sonos está activa."],
  "Kies een Sonos-systeem.": ["Choose a Sonos system.", "Sélectionnez un système Sonos.", "Wähle ein Sonos-System.", "Elige un sistema Sonos."],
  "Vul een geldig lokaal IPv4-adres in.": ["Enter a valid local IPv4 address.", "Saisissez une adresse IPv4 locale valide.", "Gib eine gültige lokale IPv4-Adresse ein.", "Introduce una dirección IPv4 local válida."],
  "Homey kon geen Sonos-speaker bereiken op dit adres.": ["Homey could not reach a Sonos speaker at this address.", "Homey n’a pas pu joindre une enceinte Sonos à cette adresse.", "Homey konnte unter dieser Adresse keinen Sonos-Lautsprecher erreichen.", "Homey no pudo acceder a un altavoz Sonos en esta dirección."],
  "Deze speaker hoort bij een ander Sonos-systeem.": ["This speaker belongs to another Sonos system.", "Cette enceinte appartient à un autre système Sonos.", "Dieser Lautsprecher gehört zu einem anderen Sonos-System.", "Este altavoz pertenece a otro sistema Sonos."],
  "USB-installatielink plakken…": ["Paste USB installation link…", "Coller le lien d’installation USB…", "USB-Installationslink einfügen…", "Pegar enlace de instalación USB…"],
  "USB-installatielink": ["USB installation link", "Lien d’installation USB", "USB-Installationslink", "Enlace de instalación USB"],
  "Kies een paneelcontroller": ["Choose a panel controller", "Choisir un contrôleur de panneau", "Einen Panel-Controller wählen", "Elegir un controlador para el panel"],
  "De gekozen controller plaatst zijn startindeling met de beschikbare apparaten.": ["The chosen controller installs its starter design using its available devices.", "Le contrôleur choisi installe sa configuration de départ avec les appareils disponibles.", "Der gewählte Controller installiert sein Startlayout mit den verfügbaren Geräten.", "El controlador elegido instala su diseño inicial con los dispositivos disponibles."],
  "Home Assistant controleren…": ["Checking Home Assistant…", "Vérification de Home Assistant…", "Home Assistant wird geprüft…", "Comprobando Home Assistant…"],
  "Home Assistant heeft de startindeling nog niet bevestigd.": ["Home Assistant has not confirmed the starter design yet.", "Home Assistant n’a pas encore confirmé la configuration de départ.", "Home Assistant hat das Startlayout noch nicht bestätigt.", "Home Assistant aún no ha confirmado el diseño inicial."],
  "Sleutel opslaan": ["Save key", "Enregistrer la clé", "Schlüssel speichern", "Guardar clave"],
  "Sleutel verwijderen": ["Remove key", "Supprimer la clé", "Schlüssel entfernen", "Quitar clave"],
  "Sleutel opgeslagen.": ["Key saved.", "Clé enregistrée.", "Schlüssel gespeichert.", "Clave guardada."],
  "Sleutel verwijderd.": ["Key removed.", "Clé supprimée.", "Schlüssel entfernt.", "Clave eliminada."],
  "Homey heeft geen geldige Sonos-keuzelijst teruggegeven.": ["Homey did not return valid Sonos options.", "Homey n’a pas renvoyé d’options Sonos valides.", "Homey hat keine gültigen Sonos-Optionen zurückgegeben.", "Homey no devolvió opciones válidas de Sonos."],
  "Homey kon de Sonos-actie niet uitvoeren.": ["Homey could not run the Sonos action.", "Homey n’a pas pu exécuter l’action Sonos.", "Homey konnte die Sonos-Aktion nicht ausführen.", "Homey no pudo ejecutar la acción de Sonos."],
  "Homey heeft de Sonos-actie niet uitgevoerd.": ["Homey did not run the Sonos action.", "Homey n’a pas exécuté l’action Sonos.", "Homey hat die Sonos-Aktion nicht ausgeführt.", "Homey no ejecutó la acción de Sonos."],
  "Deze Sonos-favoriet is niet meer beschikbaar. Plaats de Audiopagina opnieuw.": ["This Sonos favorite is no longer available. Deploy the Audio page again.", "Ce favori Sonos n’est plus disponible. Redéployez la page Audio.", "Dieser Sonos-Favorit ist nicht mehr verfügbar. Übertrage die Audioseite erneut.", "Este favorito de Sonos ya no está disponible. Vuelve a desplegar la página Audio."],
  "De Sonos-app biedt deze kamer niet aan om te koppelen.": ["The Sonos app does not offer this room for grouping.", "L’application Sonos ne propose pas cette pièce pour le groupement.", "Die Sonos-App bietet diesen Raum nicht zum Gruppieren an.", "La app Sonos no ofrece esta habitación para agruparla."],
  "De huidige groep van deze Sonos-kamers is niet beschikbaar.": ["The current group for these Sonos rooms is unavailable.", "Le groupe actuel de ces pièces Sonos est indisponible.", "Die aktuelle Gruppe dieser Sonos-Räume ist nicht verfügbar.", "El grupo actual de estas habitaciones Sonos no está disponible."],
  "Welke versie wil je behouden?": ["Which version do you want to keep?", "Quelle version voulez-vous conserver ?", "Welche Version möchtest du behalten?", "¿Qué versión quieres conservar?"],
  "Dit paneelontwerp is intussen elders opgeslagen.": ["This panel design was saved elsewhere in the meantime.", "Cette composition a été enregistrée ailleurs entre-temps.", "Dieses Paneldesign wurde inzwischen an anderer Stelle gespeichert.", "El diseño de este panel se ha guardado en otro lugar."],
  "Deze Studio-configuratie is intussen elders opgeslagen.": ["This Studio configuration was saved elsewhere in the meantime.", "Cette configuration Studio a été enregistrée ailleurs entre-temps.", "Diese Studio-Konfiguration wurde inzwischen an anderer Stelle gespeichert.", "Esta configuración de Studio se ha guardado en otro lugar."],
  "De wijzigingen in de andere versie gaan verloren.": ["Changes in the other version will be lost.", "Les modifications de l’autre version seront perdues.", "Die Änderungen der anderen Version gehen verloren.", "Se perderán los cambios de la otra versión."],
  "Opgeslagen versie behouden": ["Keep saved version", "Conserver la version enregistrée", "Gespeicherte Version behalten", "Conservar versión guardada"],
  "Overschrijven met mijn wijzigingen": ["Overwrite with my changes", "Remplacer par mes modifications", "Mit meinen Änderungen überschreiben", "Sobrescribir con mis cambios"],
  "Er is opnieuw een versie opgeslagen. Kies nogmaals welke versie je wilt behouden.": ["Another version was saved. Choose again which version to keep.", "Une autre version a été enregistrée. Choisissez à nouveau la version à conserver.", "Es wurde erneut eine Version gespeichert. Wähle nochmals, welche Version du behalten möchtest.", "Se ha guardado otra versión. Vuelve a elegir cuál conservar."],
  "Jouw versie is opgeslagen.": ["Your version was saved.", "Votre version a été enregistrée.", "Deine Version wurde gespeichert.", "Se ha guardado tu versión."],
  "De opgeslagen versie is geladen.": ["The saved version was loaded.", "La version enregistrée a été chargée.", "Die gespeicherte Version wurde geladen.", "Se ha cargado la versión guardada."],
  "Bron: ⟦0⟧": ["Source: ⟦0⟧", "Source : ⟦0⟧", "Quelle: ⟦0⟧", "Fuente: ⟦0⟧"],
  "Apparaatwaarde kiezen": ["Choose a device value", "Choisir une valeur d’appareil", "Gerätewert wählen", "Elegir un valor del dispositivo"],
  "Studio gebruikt de bestaande Home Assistant-koppeling van Homey.": ["Studio uses Homey’s existing Home Assistant connection.", "Studio utilise la connexion Home Assistant existante de Homey.", "Studio verwendet die bestehende Home-Assistant-Verbindung von Homey.", "Studio usa la conexión existente de Homey con Home Assistant."],
  "Home Assistant via Homey": ["Home Assistant via Homey", "Home Assistant via Homey", "Home Assistant über Homey", "Home Assistant a través de Homey"],
  "Open je Home Assistant-panelen onder Panelen in Studio Desktop.": ["Open your Home Assistant panels under Panels in Studio Desktop.", "Ouvrez vos panneaux Home Assistant dans Panneaux de Studio Desktop.", "Öffne deine Home-Assistant-Panels unter Panels in Studio Desktop.", "Abre tus paneles de Home Assistant en Paneles de Studio Desktop."],
  "Het ontwerp van dit paneel kon niet worden geopend.": ["Could not open this panel design.", "Impossible d’ouvrir la composition de ce panneau.", "Das Design dieses Panels konnte nicht geöffnet werden.", "No se pudo abrir el diseño de este panel."],
  "Er is een nieuwere versie. Je eerdere concept blijft bewaard.": ["A newer version is available. Your earlier draft is kept.", "Une version plus récente est disponible. Votre brouillon précédent est conservé.", "Eine neuere Version ist verfügbar. Dein früherer Entwurf bleibt gespeichert.", "Hay una versión más reciente. Se conserva tu borrador anterior."],
  "⟦0⟧ is niet bereikbaar. Je werkt met de lokale kopie.": ["Cannot connect to ⟦0⟧. You’re working on the local copy.", "Impossible de se connecter à ⟦0⟧. Vous travaillez sur la copie locale.", "⟦0⟧ ist nicht erreichbar. Du arbeitest mit der lokalen Kopie.", "No se puede conectar con ⟦0⟧. Estás trabajando con la copia local."],
  "Open Button+ Studio in ⟦0⟧ om dit te doen. Daar is het ontwerp opgeslagen.": ["Open Button+ Studio in ⟦0⟧ to do this. That’s where the design is saved.", "Pour effectuer cette action, ouvrez Button+ Studio dans ⟦0⟧. C’est là que la composition est enregistrée.", "Öffne dafür Button+ Studio in ⟦0⟧. Dort ist das Design gespeichert.", "Para realizar esta acción, abre Button+ Studio en ⟦0⟧. Allí se guarda el diseño."],
  "Het ontwerp van dit paneel staat op een andere installatie.": ["This panel’s design is saved on another installation.", "La composition de ce panneau est enregistrée sur une autre installation.", "Das Design dieses Panels ist auf einer anderen Installation gespeichert.", "El diseño de este panel está guardado en otra instalación."],
  "Het ontwerp van dit paneel staat op een andere installatie. Open het ontwerp opnieuw.": ["This panel’s design is saved on another installation. Reopen the design.", "La composition de ce panneau est enregistrée sur une autre installation. Rouvrez la composition.", "Das Design dieses Panels ist auf einer anderen Installation gespeichert. Öffne das Design erneut.", "El diseño de este panel está guardado en otra instalación. Vuelve a abrir el diseño."],
  "Loskoppelen wacht op bevestiging van Homey en Home Assistant.": ["Disconnecting is waiting for confirmation from Homey and Home Assistant.", "La déconnexion attend la confirmation de Homey et de Home Assistant.", "Die Trennung wartet auf die Bestätigung von Homey und Home Assistant.", "La desconexión está pendiente de confirmación de Homey y Home Assistant."],
  "Netwerkinstellingen van Button+ Studio": ["Button+ Studio network settings", "Paramètres réseau de Button+ Studio", "Netzwerkeinstellungen von Button+ Studio", "Ajustes de red de Button+ Studio"],
  "Ingesteld adres van Home Assistant: ⟦0⟧. Bronadres naar het paneel: ⟦1⟧. Controleer via Button+ Studio → ⋮ → Herconfigureer welk adres het paneel kan bereiken.": ["Configured Home Assistant address: ⟦0⟧. Home Assistant contacts the panel from ⟦1⟧. Under Button+ Studio → ⋮ → Reconfigure, check which address the panel can reach.", "Adresse configurée pour Home Assistant : ⟦0⟧. Home Assistant contacte le panneau depuis ⟦1⟧. Dans Button+ Studio → ⋮ → Reconfigurer, vérifiez quelle adresse le panneau peut joindre.", "Eingestellte Home Assistant-Adresse: ⟦0⟧. Home Assistant kontaktiert das Panel von ⟦1⟧ aus. Prüfe unter Button+ Studio → ⋮ → Neu konfigurieren, welche Adresse das Panel erreichen kann.", "Dirección configurada de Home Assistant: ⟦0⟧. Home Assistant contacta con el panel desde ⟦1⟧. En Button+ Studio → ⋮ → Reconfigurar, comprueba a qué dirección puede acceder el panel."],
  "Home Assistant kan het ingestelde adres niet bevestigen. Controleer het via Button+ Studio → ⋮ → Herconfigureer en probeer opnieuw.": ["Home Assistant could not confirm the configured address. Check it under Button+ Studio → ⋮ → Reconfigure and try again.", "Home Assistant n’a pas pu vérifier l’adresse configurée. Vérifiez-la dans Button+ Studio → ⋮ → Reconfigurer et réessayez.", "Home Assistant konnte die eingestellte Adresse nicht bestätigen. Prüfe sie unter Button+ Studio → ⋮ → Neu konfigurieren und versuche es erneut.", "Home Assistant no pudo confirmar la dirección configurada. Compruébala en Button+ Studio → ⋮ → Reconfigurar y vuelve a intentarlo."],
  "Geen netwerkroute naar het paneel.": ["No network route to the panel. Check the panel’s IP address and network connection.", "Aucune route réseau vers le panneau. Vérifiez son adresse IP et sa connexion réseau.", "Keine Netzwerkroute zum Panel. Prüfe die IP-Adresse und die Netzwerkverbindung des Panels.", "No hay ruta de red al panel. Comprueba su dirección IP y su conexión de red."],
  "Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde controllers bereikbaar en probeer opnieuw.": ["Studio could not verify who manages this panel. Check the connections to Homey and Home Assistant, then try again.", "Studio n’a pas pu vérifier qui gère ce panneau. Vérifiez les connexions à Homey et à Home Assistant et réessayez.", "Studio konnte nicht ermitteln, wer dieses Panel verwaltet. Prüfe die Verbindungen zu Homey und Home Assistant und versuche es erneut.", "Studio no pudo verificar quién gestiona este panel. Comprueba las conexiones con Homey y Home Assistant y vuelve a intentarlo."],
  "De Studio-koppeling is gewijzigd. Open de paneelkoppeling opnieuw.": ["The Studio connection changed. Open panel pairing again.", "La connexion à Studio a changé. Relancez l’association du panneau.", "Die Verbindung zu Studio hat sich geändert. Starte die Panel-Kopplung erneut.", "La conexión con Studio ha cambiado. Vuelve a iniciar la vinculación del panel."],
  "Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde Home Assistant bereikbaar en probeer opnieuw.": ["Studio cannot verify who manages the panel. Make the linked Home Assistant reachable and try again.", "Studio ne peut pas vérifier qui gère le panneau. Rétablissez l’accès à Home Assistant et réessayez.", "Studio kann den Eigentümer des Panels nicht prüfen. Stellen Sie die Verbindung zu Home Assistant wieder her und versuchen Sie es erneut.", "Studio no puede verificar quién gestiona el panel. Restablece la conexión con Home Assistant y vuelve a intentarlo."],
  "Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde Homey bereikbaar en probeer opnieuw.": ["Studio cannot verify who manages the panel. Make the linked Homey reachable and try again.", "Studio ne peut pas vérifier qui gère le panneau. Rétablissez l’accès à Homey et réessayez.", "Studio kann den Eigentümer des Panels nicht prüfen. Stellen Sie die Verbindung zu Homey wieder her und versuchen Sie es erneut.", "Studio no puede verificar quién gestiona el panel. Restablece la conexión con Homey y vuelve a intentarlo."],
  "Studio koppelt Homey en Home Assistant…": ["Studio is linking Homey and Home Assistant…", "Studio associe Homey et Home Assistant…", "Studio verbindet Homey und Home Assistant…", "Studio está vinculando Homey y Home Assistant…"],
  "Homey en Home Assistant kunnen elkaars Studio-panelen openen.": ["Homey and Home Assistant can open each other’s Studio panels.", "Homey et Home Assistant peuvent ouvrir leurs panneaux Studio respectifs.", "Homey und Home Assistant können die Studio-Panels des jeweils anderen öffnen.", "Homey y Home Assistant pueden abrir los paneles de Studio del otro."],
  "Studio kon Homey en Home Assistant nog niet rechtstreeks koppelen.": ["Studio could not link Homey and Home Assistant directly yet.", "Studio n’a pas encore pu associer directement Homey et Home Assistant.", "Studio konnte Homey und Home Assistant noch nicht direkt verbinden.", "Studio aún no ha podido vincular directamente Homey y Home Assistant."],
  "Start de USB-installatie voor Homey via de Snelstartgids in Button+ Studio voor Homey.": ["Start USB installation for Homey from the Quick Start guide in Button+ Studio for Homey.", "Lancez l’installation USB pour Homey depuis le guide de démarrage de Button+ Studio pour Homey.", "Starte die USB-Installation für Homey über die Schnellstartanleitung in Button+ Studio für Homey.", "Inicia la instalación por USB para Homey desde la guía de inicio rápido de Button+ Studio para Homey."],
  "Koppelingen": ["Connections", "Connexions", "Verbindungen", "Conexiones"],
  "Homey en Home Assistant": ["Homey and Home Assistant", "Homey et Home Assistant", "Homey und Home Assistant", "Homey y Home Assistant"],
  "Verbindingscode maken": ["Create connection code", "Créer un code de connexion", "Verbindungscode erstellen", "Crear código de conexión"],
  "Verbindingscode invoeren": ["Enter connection code", "Saisir le code de connexion", "Verbindungscode eingeben", "Introducir código de conexión"],
  "Desktop-toegang intrekken": ["Revoke Desktop access", "Révoquer l’accès de Desktop", "Desktop-Zugriff widerrufen", "Revocar el acceso de Desktop"],
  "Desktop-toegang ingetrokken.": ["Desktop access revoked.", "Accès de Desktop révoqué.", "Desktop-Zugriff widerrufen.", "Acceso de Desktop revocado."],
  "Button+ Studio Desktop verbinden": ["Connect Button+ Studio Desktop", "Connecter Button+ Studio Desktop", "Button+ Studio Desktop verbinden", "Conectar Button+ Studio Desktop"],
  "Verbindingscode · vijf minuten geldig": ["Connection code · valid for five minutes", "Code de connexion · valable cinq minutes", "Verbindungscode · fünf Minuten gültig", "Código de conexión · válido durante cinco minutos"],
  "Plak de code in Studio Desktop via Configuratie → Koppelingen → Homey.": ["In Studio Desktop, paste the code under Configuration → Connections → Homey.", "Dans Studio Desktop, collez le code dans Configuration → Connexions → Homey.", "Füge den Code in Studio Desktop unter Konfiguration → Verbindungen → Homey ein.", "En Studio Desktop, pega el código en Configuración → Conexiones → Homey."],
  "Ga in Homey naar Instellingen en open de app Button+ Studio. Kies vervolgens Configuratie → Koppelingen → Homey → ⟦0⟧.": ["In Homey, go to Settings and open the Button+ Studio app. Then select Configuration → Connections → Homey → ⟦0⟧.", "Dans Homey, accédez aux paramètres et ouvrez l’application Button+ Studio. Sélectionnez ensuite Configuration → Connexions → Homey → ⟦0⟧.", "Öffne in Homey die Einstellungen und dann die App Button+ Studio. Wähle anschließend Konfiguration → Verbindungen → Homey → ⟦0⟧.", "En Homey, ve a Ajustes y abre la aplicación Button+ Studio. Luego selecciona Configuración → Conexiones → Homey → ⟦0⟧."],
  "Maak een verbindingscode om deze Homey te openen in Button+ Studio Desktop. De code is vijf minuten geldig.": ["Create a connection code to open this Homey in Button+ Studio Desktop. The code is valid for five minutes.", "Créez un code de connexion pour ouvrir ce Homey dans Button+ Studio Desktop. Il est valable cinq minutes.", "Erstelle einen Verbindungscode, um diesen Homey in Button+ Studio Desktop zu öffnen. Der Code ist fünf Minuten gültig.", "Crea un código de conexión para abrir este Homey en Button+ Studio Desktop. El código caduca en cinco minutos."],
  "Open in Studio Desktop Configuratie → Koppelingen → Home Assistant en gebruik het adres en een langlevend toegangstoken.": ["In Studio Desktop, open Configuration → Connections → Home Assistant and use your address and a long-lived access token.", "Dans Studio Desktop, ouvrez Configuration → Connexions → Home Assistant et utilisez votre adresse et un jeton d’accès longue durée.", "Öffne in Studio Desktop Konfiguration → Verbindungen → Home Assistant und verwende deine Adresse und ein langlebiges Zugriffstoken.", "En Studio Desktop, abre Configuración → Conexiones → Home Assistant y usa tu dirección y un token de acceso de larga duración."],
  "Maak een code in Button+ Studio voor Homey en voer die in bij Configuratie → Koppelingen → Homey in Studio Desktop.": ["Create a code in Button+ Studio for Homey and enter it under Configuration → Connections → Homey in Studio Desktop.", "Créez un code dans Button+ Studio pour Homey et saisissez-le dans Configuration → Connexions → Homey dans Studio Desktop.", "Erstelle einen Code in Button+ Studio für Homey und gib ihn in Studio Desktop unter Konfiguration → Verbindungen → Homey ein.", "Crea un código en Button+ Studio para Homey e introdúcelo en Configuración → Conexiones → Homey en Studio Desktop."],
  "Deze Studio gebruikt de entiteiten van je Home Assistant-integratie.": ["This Studio uses entities from your Home Assistant integration.", "Ce Studio utilise les entités de votre intégration Home Assistant.", "Dieses Studio verwendet Entitäten deiner Home-Assistant-Integration.", "Este Studio usa entidades de tu integración de Home Assistant."],
  "Gebruik het adres van Home Assistant en een langlevend toegangstoken.": ["Use your Home Assistant address and a long-lived access token.", "Utilisez l’adresse de votre Home Assistant et un jeton d’accès longue durée.", "Verwende deine Home-Assistant-Adresse und ein langlebiges Zugriffstoken.", "Usa la dirección de tu Home Assistant y un token de acceso de larga duración."],
  "Status controleren": ["Check status", "Vérifier l’état", "Status prüfen", "Comprobar el estado"],
  "Verbinden met Home Assistant…": ["Connect to Home Assistant…", "Connecter à Home Assistant…", "Mit Home Assistant verbinden…", "Conectar con Home Assistant…"],
  "Setup changed elsewhere. Your draft is saved locally.": ["Setup changed elsewhere. Your draft is saved locally.", "La configuration a changé ailleurs. Votre brouillon est enregistré localement.", "Die Konfiguration wurde an anderer Stelle geändert. Dein Entwurf ist lokal gespeichert.", "La configuración cambió en otro lugar. Tu borrador se guarda localmente."],
  "Historie": ["History", "Historique", "Geschichte", "Historia"],
  "Kies een weerbron.": ["Choose a weather source.", "Choisissez une source météo.", "Wählen Sie eine Wetterquelle.", "Elige una fuente de tiempo."],
  "Bron wissen": ["Clear source", "Effacer la source", "Klare Quelle", "Fuente clara"],
  "Via Home Assistant": ["Via Home Assistant", "Via Home Assistant", "Via Home Assistant", "A través de Home Assistant"],
  "Weerstation": ["Weather station", "Station météo", "Wetterstation", "Estación meteorológica"],
  "Weerapp": ["Weather app", "Application météo", "Wetter-App", "Aplicación meteorológica"],
  "Weerapp of weerstation": ["Weather app or station", "Application ou station météo", "Wetter-App oder Station", "Aplicación o estación meteorológica"],
  "Weerapps en weerstations op Homey": ["Weather apps and stations on Homey", "Applications et stations météo sur Homey", "Wetter-Apps und Stationen auf Homey", "Aplicaciones meteorológicas y estaciones en Homey"],
  "Weer — dagverwachting": ["Weather — daily forecast", "Météo — prévisions quotidiennes", "Wetter — tägliche Vorhersage", "El tiempo — pronóstico diario"],
  "Weer — automatisch": ["Weather — automatic", "Météo — automatique", "Wetter — automatisch", "El tiempo — automático"],
  "Standaardweer van Homey — geen weerdata beschikbaar": ["Built-in Homey weather — no weather data available", "Météo intégrée de Homey — données indisponibles", "Eingebautes Homey-Wetter - keine Wetterdaten verfügbar", "Tiempo incorporado en Homey — no hay datos meteorológicos disponibles"],
  "Standaardweer van Homey": ["Built-in Homey weather", "Météo intégrée de Homey", "Eingebautes Homey Wetter", "Tiempo incorporado Homey"],
  "Kies nul tot vijf knopmodules.": ["Choose zero to five button modules.", "Choisissez de zéro à cinq modules de boutons.", "Wählen Sie null bis fünf Tastenmodule.", "Elija módulos de cero a cinco botones."],
  "Ongeldig knopschermnummer": ["Invalid button display number", "Numéro d’écran de bouton invalide", "Anzeigenummer der ungültigen Schaltfläche", "Número de pantalla de botón inválido"],
  "Volle kleur": ["Full colour", "Couleurs pleines", "Vollfarbe", "Color completo"],
  "Wit met accent": ["White with accent", "Blanc avec accent", "Weiß mit Akzent", "Blanco con acento"],
  "Robotmaaier": ["Robot mower", "Robot tondeuse", "Robotermäher", "Robot cortacésped"],
  "Voor koppelingen op behouden onderdelen is paneelfirmware 0.3.213 of nieuwer nodig.": ["Links on retained parts require panel firmware 0.3.213 or later.", "Les liens sur les éléments conservés nécessitent le micrologiciel 0.3.213 ou ultérieur.", "Links auf zurückgehaltenen Teilen erfordern Panel-Firmware 0.3.213 oder höher.", "Los enlaces sobre piezas retenidas requieren firmware de panel 0.3.213 o posterior."],
  "Blijft staan": ["Stays as is", "Reste en place", "Bleibt, wie es ist", "Permaneces como es"],
  "Vaste pagina · Onderdelen wisselen": ["Fixed page · Swap parts", "Page fixe · Remplacer des éléments", "Feste Seite · Swap-Teile", "Página fija · Piezas de desvío"],
  "Onderdelen wisselen": ["Swap parts", "Remplacer des éléments", "Swapteile", "Piezas de desvío"],
  "Dit paginasjabloon staat nog op een paneel. Plaats eerst een ontwerp zonder dit sjabloon.": ["This page template is still on a panel. Deploy a design without the template first.", "Ce modèle de page est encore utilisé sur un panneau. Déployez d’abord une configuration sans ce modèle.", "Diese Seitenvorlage ist noch auf einem Panel aktiv. Übertrage zuerst ein Design ohne die Vorlage.", "Esta plantilla sigue activa en un panel. Aplica primero un diseño sin ella."],
  "Kleurenpalet bewaard.": ["Colour palette saved.", "Palette de couleurs enregistrée.", "Farbpalette gespeichert.", "Paleta de colores guardada."],
  "Kleuren van gekoppelde sjablonen worden na bewaren op bereikbare panelen bijgewerkt als het ontwerp al up-to-date was.": ["Saving updates linked template colours on reachable panels whose designs were up to date.", "L’enregistrement actualise les couleurs des modèles liés sur les panneaux joignables dont le design était à jour.", "Beim Speichern werden die Farben verknüpfter Vorlagen auf erreichbaren Panels mit aktuellem Design aktualisiert.", "Al guardar se actualizan los colores de las plantillas vinculadas en los paneles accesibles cuyo diseño estaba al día."],
  "Sjabloonknop": ["Template button", "Bouton de modèle", "Vorlagentaste", "Botón de plantilla"],
  "Knopnaam": ["Button name", "Nom du bouton", "Tastenname", "Nombre del botón"],
  "Knopicoon": ["Button icon", "Icône du bouton", "Tastensymbol", "Icono del botón"],
  "Naar startpagina": ["To start page", "Vers la page de démarrage", "Zur Startseite", "A la página de inicio"],
  "Kies een vrije knop voor de sjabloonkoppeling.": ["Choose a free button to link the template.", "Choisissez un bouton libre pour associer le modèle.", "Wähle eine freie Taste für die Vorlagenverknüpfung.", "Elige un botón libre para vincular la plantilla."],
  "Controleer de knopnaam en het knopicoon van het paginasjabloon.": ["Check the page template’s button name and icon.", "Vérifiez le nom et l’icône du bouton du modèle de page.", "Prüfe Tastenname und Tastensymbol der Seitenvorlage.", "Comprueba el nombre y el icono del botón de la plantilla de página."],
  "Studio gebruikt deze naam en dit icoon bij een koppeling vanaf een vrije knop. Laat de knopnaam leeg om de sjabloonnaam te gebruiken.": ["Studio uses this name and icon when you link from a free button. Leave the button name blank to use the template name.", "Studio utilise ce nom et cette icône pour les liens créés depuis un bouton libre. Laissez le nom du bouton vide pour utiliser le nom du modèle.", "Studio verwendet diesen Namen und dieses Symbol beim Verknüpfen einer freien Taste. Lass den Tastennamen leer, um den Vorlagennamen zu verwenden.", "Studio usa este nombre y este icono al vincular desde un botón libre. Deja el nombre del botón vacío para usar el de la plantilla."],
  "Gebruik voor de knopnaam maximaal 24 UTF-8-bytes zonder regeleinden.": ["Use up to 24 UTF-8 bytes for the button name, without line breaks.", "Utilisez au maximum 24 octets UTF-8 pour le nom du bouton, sans saut de ligne.", "Verwende für den Tastennamen höchstens 24 UTF-8-Bytes ohne Zeilenumbrüche.", "Usa hasta 24 bytes UTF-8 para el nombre del botón, sin saltos de línea."],
  "Voor sjabloonknoppen op apparaatoverzichten is paneelfirmware 0.3.219 of nieuwer nodig.": ["Template buttons on device overviews require panel firmware 0.3.219 or later.", "Les boutons de modèle sur les vues d’ensemble des appareils nécessitent le micrologiciel 0.3.219 ou ultérieur.", "Vorlagentasten in Geräteübersichten erfordern Panel-Firmware 0.3.219 oder neuer.", "Los botones de plantilla en las vistas de dispositivos requieren el firmware 0.3.219 o posterior."],
  "Wisselpagina": ["Swap page", "Page de remplacement", "Swap-Seite", "Página de intercambio"],
  "Kies een wisselpagina.": ["Choose a swap page.", "Choisissez une page de remplacement.", "Wählen Sie eine Swap-Seite.", "Elige una página de intercambio."],
  "Wisselpagina niet beschikbaar": ["Swap page unavailable", "Page de remplacement indisponible", "Swap-Seite nicht verfügbar", "Página de inicio indisponible"],
  "Kies minstens één onderdeel om te vervangen.": ["Choose at least one part to replace.", "Choisissez au moins un élément à remplacer.", "Wählen Sie mindestens ein Teil zu ersetzen.", "Elige al menos una parte para reemplazar."],
  "Voeg alleen onderdelen toe die je wilt vervangen. Lege velden behouden wat er op dat moment op het paneel staat.": ["Add only the parts to replace. Empty slots keep what is currently shown on the panel.", "Ajoutez uniquement les éléments à remplacer. Les emplacements vides conservent les éléments affichés.", "Fügen Sie nur die zu ersetzenden Teile hinzu. Leere Schlitze behalten das, was derzeit auf dem Panel angezeigt wird.", "Añadir sólo las partes para reemplazar. Las ranuras vacías guardan lo que se muestra actualmente en el panel."],
  "Plaats het wisselsjabloon op hetzelfde paneel als de knop. Gebruik deze actie op een vaste pagina of wisselpagina.": ["Place the swap template on the same panel as the button. Use this action on a fixed or swap page.", "Placez le modèle sur le même panneau que le bouton. Utilisez cette action sur une page fixe ou de remplacement.", "Legen Sie die Swap-Vorlage auf das gleiche Feld wie die Schaltfläche und verwenden Sie diese Aktion auf einer Fix- oder Swap-Seite.", "Coloque la plantilla de swap en el mismo panel que el botón. Utilice esta acción en una página fija o swap."],
  "Dit wisselsjabloon moet hetzelfde aantal knopmodules hebben als het paneel.": ["This swap template must have the same number of button modules as the panel.", "Ce modèle doit comporter autant de modules de boutons que le panneau.", "Diese Swap-Vorlage muss die gleiche Anzahl von Schaltflächenmodulen wie das Panel haben.", "Esta plantilla de swap debe tener el mismo número de módulos de botones que el panel."],
  "Voor Onderdelen wisselen is paneelfirmware 0.3.212 of nieuwer nodig.": ["Swap parts requires panel firmware 0.3.212 or later.", "Le remplacement nécessite le micrologiciel 0.3.212 ou ultérieur.", "Swap-Teile erfordern Panel-Firmware 0,3.212 oder höher.", "Las partes de las compresas requieren firmware de panel 0.3.212 o posterior."],
  "Kies een onderdeel dat fysiek op dit paneel is aangesloten.": ["Choose a part that is physically connected to this panel.", "Choisissez un élément physiquement connecté à ce panneau.", "Wählen Sie ein Teil, das physisch mit diesem Panel verbunden ist.", "Elija una parte que esté físicamente conectada a este panel."],
  "Raambekledingbeheer": ["Coverings", "Gestion des stores et rideaux", "Abdeckungen", "Coberturas"],
  "Weergave op tegels": ["Tile display", "Affichage sur les tuiles", "Kachelanzeige", "Visualización en mosaicos"],
  "Tegeltekst": ["Tile text", "Texte de la tuile", "Kacheltext", "Texto del mosaico"],
  "Stand": ["State", "État", "Zustand", "Estado"],
  "Kies een geldige weergave op tegels.": ["Choose a valid tile display.", "Choisissez un affichage valide pour les tuiles.", "Wähle eine gültige Kachelanzeige.", "Elige una visualización válida para los mosaicos."],
  "Raambekleding toevoegen": ["Add covering", "Ajouter un équipement", "Deckschicht hinzufügen", "Añadir cobertura"],
  "Kies een raambekleding": ["Select a window covering", "Sélectionner un équipement", "Wählen Sie eine Fensterabdeckung", "Seleccione una ventana"],
  "Kies bij het plaatsen welke raambekleding je wilt bedienen.": ["Choose which window coverings to control when you place the template.", "Choisissez les équipements à commander lors du placement du modèle.", "Wählen Sie aus, welche Fensterabdeckungen beim Platzieren der Vorlage zu steuern sind.", "Elija qué revestimientos de ventana para controlar cuando coloque la plantilla."],
  "Voor raambekleding is nieuwere paneelfirmware nodig.": ["Update the panel firmware to use Coverings.", "Mettez à jour le micrologiciel du panneau pour commander les stores et rideaux.", "Aktualisieren Sie die Panel-Firmware, um Coverings zu verwenden.", "Actualice el firmware del panel para usar Coverings."],
  "Deze raambekledingsfunctie is niet beschikbaar.": ["This covering control is unavailable.", "Cette commande est indisponible.", "Diese Abdeckungssteuerung ist nicht verfügbar.", "Este control de cobertura no está disponible."],
  "Raambekleding": ["Coverings", "Habillage des fenêtres", "Abdeckungen", "Coberturas"],
  "Terras": ["Patio", "Terrasse", "Patio", "Patio"],
  "Zolder": ["Loft", "Combles", "Loft", "Loft"],
  "Helemaal open": ["Open", "Ouvert", "Öffnen", "Abrir"],
  "Gedeeltelijk open": ["Part open", "Entrouvert", "Teil offen", "Parte abierta"],
  "Gesloten": ["Closed", "Fermé", "Geschlossen", "Cerrado"],
  "Jaloezie": ["Venetian blind", "Store vénitien", "Venezianische Blinde", "Veneciano ciego"],
  "Rolgordijn": ["Roller shade", "Store enrouleur", "Rollos", "Tono de rodillos"],
  "Jaloezie dicht": ["Venetian blind closed", "Store vénitien fermé", "Venezianische Blinde geschlossen", "Cerrado veneciano ciego"],
  "Rolgordijn dicht": ["Roller shade closed", "Store enrouleur fermé", "Rollo geschlossen", "Tono de rodillo cerrado"],
  "Raambekleding dicht": ["Covering closed", "Habillage de fenêtre fermé", "Abdeckung geschlossen", "Cubierta cerrada"],
  "Half open": ["Half Open", "Mi-ouvert", "halb geöffnet", "Medio Abierto"],
  "Lamellenhoek": ["Tilt", "Inclinaison", "Neigung", "Inclinación"],
  "Minder open": ["Close slightly", "Fermer un peu", "Etwas geschlossen", "Cerrar un poco"],
  "Verder open": ["Open slightly", "Ouvrir un peu", "Leicht offen", "Abrir un poco"],
  "Minder kantelen": ["Decrease tilt", "Réduire l’inclinaison", "Verringern der Neigung", "Disminuir la inclinación"],
  "Meer kantelen": ["Increase tilt", "Augmenter l’inclinaison", "Steigende Neigung", "Incremento de la inclinación"],
  "Kies raambekleding met de knoppen onder het scherm. Blader linksonder door de apparaten.": ["Choose a window covering using the buttons below the display. Use the bottom-left button to browse the list.", "Sélectionnez un équipement sous l’écran. Utilisez la touche en bas à gauche pour parcourir la liste.", "Wählen Sie eine Fensterabdeckung mit den Tasten unter dem Display und verwenden Sie die unten-links-Taste, um die Liste zu durchsuchen.", "Elija un cubrimiento de la ventana utilizando los botones debajo de la pantalla. Utilice el botón de abajo-izquierda para navegar por la lista."],
  "Tik op − of + om 5 procentpunt te verstellen. Houd de knop ingedrukt om verder te verstellen.": ["Tap − or + to adjust by 5 percentage points. Hold either button to keep adjusting.", "Appuyez sur − ou + pour régler par pas de 5 points. Maintenez la touche pour poursuivre le réglage.", "Tippen Sie auf − oder + um 5 Prozentpunkte einzustellen. Halten Sie beide Tasten gedrückt, um die Einstellung fortzusetzen.", "Pulse − o + para ajustar en 5 puntos porcentuales. Sostenga el botón para seguir ajustando."],
  "Kies Open of Dicht. Druk tijdens de beweging op Stop.": ["Choose Open or Close. Press Stop while the covering is moving.", "Choisissez Ouvrir ou Fermer. Appuyez sur Stop pendant le mouvement.", "Wählen Sie Öffnen oder Schließen. Drücken Sie Stoppen, während sich die Abdeckung bewegt.", "Seleccione Abrir o Cerrar. Presione Stop mientras el revestimiento se mueve."],
  "Kies Open of Dicht.": ["Choose Open or Close.", "Choisissez Ouvrir ou Fermer.", "Wählen Sie Open oder Close.", "Elige Open o Close."],
  "Stroomprijzen bewerken": ["Edit electricity prices", "Modifier les prix de l’électricité", "Bearbeiten der Strompreise", "Modificar los precios de la electricidad"],
  "Stop tijdelijk laden": ["Stop timed charging", "Arrêter la recharge", "Aufladung mit Stoppzeit", "Detén el tiempo cargado"],
  "Laadplanning": ["Charging schedule", "Planning de recharge", "Gebührenplan", "Calendario de carga"],
  "Laadplanning niet beschikbaar": ["Charging schedule unavailable", "Planning de recharge indisponible", "Ladezeitplan nicht verfügbar", "Calendario de carga no disponible"],
  "Geen laadplanning": ["No charging schedule", "Aucune recharge planifiée", "Kein Ladeplan", "No hay horario de carga"],
  "+⟦0⟧ verdere tijdvakken": ["+⟦0⟧ more intervals", "+⟦0⟧ créneaux supplémentaires", "+⟦0⟧ mehr Intervalle", "+⟦0⟧ más intervalos"],
  "Netladen": ["Grid charging", "Charge réseau", "Netzaufladung", "Carga de presión"],
  "Zonladen": ["Solar charging", "Charge solaire", "Solaraufladung", "Carga solar"],
  "Tijdelijk laden": ["Timed charging", "Charge temporaire", "Zeitgesteuerte Aufladung", "Carga oportuna"],
  "Piekpauze kort": ["Peak pause", "Pause de pointe", "Spitzenpause", "Pausa de pico"],
  "Piekpauze": ["Peak-hour pause", "Pause en heures de pointe", "Pause in der Hauptverkehrszeit", "Pausa de pico-hora"],
  "Geen laden": ["No charging", "Pas de recharge", "Keine Aufladung", "No cobran"],
  "2 uur": ["2 hours", "2 h", "2 Stunden", "2 horas"],
  "6 uur": ["6 hours", "6 h", "6 Stunden", "6 horas"],
  "24 uur": ["24 hours", "24 h", "24 Stunden", "24 horas"],
  "Alleen zon": ["Solar only", "Solaire uniquement", "Nur Solar", "Sólo solar"],
  "Continu vandaag": ["Continuous today", "En continu aujourd’hui", "Kontinuierlich heute", "Hoy día contínuo"],
  "Vasthouden": ["Hold", "Maintenir", "Halt", "Espera."],
  "Geen geschikte PowerWizard gevonden. Controleer op Homey of PowerWizard een laadplanning en laadbediening biedt.": ["No compatible PowerWizard found. Check that PowerWizard provides a charging schedule and charging controls on Homey.", "Aucun appareil PowerWizard compatible trouvé. Vérifiez que PowerWizard propose un planning et des commandes de recharge sur Homey.", "Kein passender PowerWizard gefunden. Prüfe auf Homey, ob PowerWizard einen Ladeplan und eine Ladesteuerung bietet.", "No se ha encontrado ningún PowerWizard compatible. Comprueba en Homey que PowerWizard ofrece un plan de carga y controles de carga."],
  "Voor deze pagina heb je PowerWizard op Homey nodig. Open het ontwerp via Homey.": ["This page requires PowerWizard on Homey. Open the design via Homey.", "Cette page nécessite PowerWizard sur Homey. Ouvrez la composition via Homey.", "Diese Seite benötigt PowerWizard auf Homey. Öffne das Design über Homey.", "Esta página requiere PowerWizard en Homey. Abre el diseño desde Homey."],
  "Kies een beschikbare PowerWizard.": ["Select an available PowerWizard.", "Choisissez un appareil PowerWizard disponible.", "Wählen Sie eine verfügbare PowerWizard.", "Seleccione un PowerWizard disponible."],
  "Kies een beschikbare laadactie.": ["Select an available charging action.", "Choisissez une commande de recharge disponible.", "Wählen Sie eine verfügbare Ladeaktion aus.", "Seleccione una acción de carga disponible."],
  "Ongeldige laadpaalpagina.": ["Invalid EV charger page.", "Page de recharge non valide.", "Invalid EV Ladegerät Seite.", "Página de cargador de EV inválido."],
  "Voor de laadpaalpagina is paneelfirmware 0.3.197 of nieuwer nodig.": ["The EV charger page requires panel firmware 0.3.197 or later.", "La page de recharge exige le micrologiciel 0.3.197 ou ultérieur.", "Die EV-Ladegerät-Seite erfordert Panel-Firmware 0.3.197 oder höher.", "La página de cargador EV requiere firmware de panel 0.3.197 o posterior."],
  "Stroomprijzen": ["Electricity prices", "Prix de l’électricité", "Strompreise", "Precios de electricidad"],
  "Sjabloon bewaren": ["Save template", "Enregistrer le modèle", "Vorlage speichern", "Guardar plantilla"],
  "Marktprijs excl. btw": ["Market price excl. VAT", "Prix du marché HT", "Marktpreis exkl. MwSt.", "Precio de mercado sin IVA"],
  "Consumentenprijs incl. btw": ["Consumer price incl. VAT", "Prix consommateur TTC", "Verbraucherpreis inkl. MwSt.", "Precio al consumidor con IVA"],
  "Leveranciersopslag incl. btw (ct/kWh)": ["Supplier surcharge incl. VAT (ct/kWh)", "Supplément fournisseur TTC (c€/kWh)", "Lieferantenzuschlag inkl. MwSt. (ct/kWh)", "Recargo del proveedor con IVA (ct/kWh)"],
  "Btw (%)": ["VAT (%)", "TVA (%)", "MwSt. (%)", "IVA (%)"],
  "Btw op energiebelasting": ["VAT on energy tax", "TVA sur la taxe sur l’énergie", "MwSt. auf die Energiesteuer", "IVA sobre el impuesto energético"],
  "Bedrag exclusief btw": ["Amount excluding VAT", "Montant hors TVA", "Betrag ohne MwSt.", "Importe sin IVA"],
  "Bedrag inclusief btw": ["Amount including VAT", "Montant TVA comprise", "Betrag inkl. MwSt.", "Importe con IVA"],
  "Laat alle bedragen en het btw-percentage leeg voor de kale marktprijs. Bij ingevulde kosten gebruikt Studio standaard 21% btw. De btw geldt voor de marktprijs en voor energiebelasting die je exclusief btw invoert.": ["Leave all amounts and the VAT rate empty for the base market price. When you enter charges, Studio defaults to 21% VAT. VAT applies to the market price and to energy tax entered excluding VAT.", "Laissez les montants et le taux de TVA vides pour afficher le prix de marché hors taxes. Si vous saisissez des frais, Studio applique par défaut une TVA de 21 %. La TVA s’applique au prix de marché et à la taxe sur l’énergie saisie hors TVA.", "Lassen Sie alle Beträge und den MwSt.-Satz für den reinen Marktpreis leer. Bei eingetragenen Kosten verwendet Studio standardmäßig 21 % MwSt. Die MwSt. gilt für den Marktpreis und für die ohne MwSt. eingegebene Energiesteuer.", "Deja los importes y el tipo de IVA en blanco para ver el precio base de mercado. Si indicas costes, Studio aplica un IVA del 21 % por defecto. El IVA se aplica al precio de mercado y al impuesto energético introducido sin IVA."],
  "Vul geldige bedragen en een btw-percentage van 0 tot 100 in.": ["Enter valid amounts and a VAT rate from 0 to 100.", "Saisissez des montants valides et un taux de TVA de 0 à 100.", "Geben Sie gültige Beträge und einen MwSt.-Satz von 0 bis 100 ein.", "Introduce importes válidos y un tipo de IVA de 0 a 100."],
  "Energiebelasting (ct/kWh)": ["Energy tax (ct/kWh)", "Taxe sur l’énergie (c€/kWh)", "Energiesteuer (ct/kWh)", "Tasa de energía (ct/kWh)"],
  "Dit sjabloon wordt op geen paneel gebruikt.": ["No panel uses this template.", "Aucun panneau n’utilise ce modèle.", "Kein Panel verwendet dieses Template.", "Ningún panel utiliza esta plantilla."],
  "Dubbeldruk € voor morgen": ["Double-press € for tomorrow", "Double-appui € pour demain", "Doppelpresse € für morgen", "Doble presión para mañana"],
  "Druk € voor vandaag": ["Press € for today", "Appuyer sur € pour aujourd’hui", "Drücken € für heute", "Prensa € para hoy"],
  "Nieuwe indeling": ["New layout", "Nouvelle disposition", "Neues Layout", "Nuevo diseño"],
  "Ook je huidige concept en de pincodes van dit paneel vervallen.": ["Your current draft and the PINs for this panel will also be removed.", "Le brouillon actuel et les codes PIN de ce panneau seront également supprimés.", "Auch dein aktueller Entwurf und die PINs dieses Panels werden gelöscht.", "También se eliminarán el borrador actual y los códigos PIN de este panel."],
  "Reset": ["Reset", "Réinitialisation", "Zurücksetzen", "Restablecer"],
  "Configuratie resetten": ["Reset configuration", "Réinitialiser la configuration", "Konfiguration zurücksetzen", "Restablecer configuración"],
  "Lege configuratie (één lege pagina)": ["Empty configuration (one blank page)", "Configuration vide (une page vierge)", "Leere Konfiguration (eine leere Seite)", "Configuración vacía (una página en blanco)"],
  "Fabrieksconfiguratie (startontwerp van Studio)": ["Factory configuration (Studio starter design)", "Configuration d’usine (modèle initial de Studio)", "Werkskonfiguration (Startdesign von Studio)", "Configuración de fábrica (diseño inicial de Studio)"],
  "Weet je zeker dat je de huidige configuratie wilt vervangen?": ["Are you sure you want to replace the current configuration?", "Voulez-vous vraiment remplacer la configuration actuelle ?", "Möchtest du die aktuelle Konfiguration wirklich ersetzen?", "¿Seguro que quieres sustituir la configuración actual?"],
  "Pagina 1": ["Page 1", "Page 1", "Seite 1", "Página 1"],
  "Studio overschrijft de pagina’s, paginakoppelingen en ontwerpinstellingen op dit paneel.": ["Studio replaces the pages, page links and design settings on this panel.", "Studio remplace les pages, les liens entre les pages et les réglages de conception de ce panneau.", "Studio ersetzt die Seiten, Seitenverknüpfungen und Designeinstellungen dieses Panels.", "Studio sustituye las páginas, los enlaces entre páginas y los ajustes de diseño de este panel."],
  "Vervangen en plaatsen": ["Replace and deploy", "Remplacer et déployer", "Ersetzen und bereitstellen", "Sustituir y aplicar"],
  "Het bronpaneel is niet meer beschikbaar.": ["The source panel is no longer available.", "Le panneau source n’est plus disponible.", "Das Quellpanel ist nicht mehr verfügbar.", "El panel de origen ya no está disponible."],
  "Standaardconfiguratie herstellen": ["Reset to default", "Rétablir la configuration par défaut", "Zurücksetzen auf Standard", "Reiniciar por defecto"],
  "Studio vervangt alle pagina’s, paginakoppelingen en ontwerpinstellingen van dit paneel door de standaardindeling die het bij de eerste installatie aanmaakt.": ["Studio replaces all pages, page links and design settings for this panel with the default layout it creates during first setup.", "Studio remplace toutes les pages, leurs liens et les réglages de conception de ce panneau par la disposition créée lors de la première installation.", "Studio ersetzt alle Seiten, Seitenlinks und Designeinstellungen für dieses Panel durch das Standardlayout, das es beim ersten Setup erstellt.", "Studio reemplaza todas las páginas, enlaces de página y configuraciones de diseño para este panel con el diseño predeterminado que crea durante la primera configuración."],
  "Dit kan enkele minuten duren.": ["This can take a few minutes.", "Cela peut prendre quelques minutes.", "Das kann einige Minuten dauern.", "Esto puede tardar unos minutos."],
  "Herstellen en plaatsen": ["Reset and deploy", "Réinitialiser et déployer", "Zurücksetzen und Deployment", "Reiniciar y desplegar"],
  "Voor het herstellen van de standaardconfiguratie is paneelfirmware 0.3.195 of hoger nodig. Werk het paneel bij en probeer opnieuw.": ["Reset to default requires panel firmware 0.3.195 or later. Update the panel and try again.", "Le rétablissement de la configuration par défaut nécessite la version 0.3.195 ou ultérieure du micrologiciel. Mettez le panneau à jour et réessayez.", "Zurücksetzen auf Standard erfordert Panel-Firmware 0.3.195 oder höher. aktualisieren Sie das Panel und versuchen Sie es erneut.", "Reiniciar por defecto requiere firmware de panel 0.3.195 o posterior. Actualizar el panel e intentar de nuevo."],
  "Standaardconfiguratie herstellen mislukt": ["Could not reset to default", "Échec du rétablissement de la configuration par défaut", "Konnte nicht auf Standard zurückgesetzt werden", "No se puede reajustar a predeterminado"],
  "Bewerken in ⟦0⟧": ["Edit in ⟦0⟧", "Modifier dans ⟦0⟧", "In ⟦0⟧ bearbeiten", "Editar en ⟦0⟧"],
  "Gekoppelde ontwerpen uit Studio Desktop": ["Linked designs from Studio Desktop", "Configurations liées de Studio Desktop", "Verknüpfte Designs von Studio Desktop", "Diseños relacionados de Studio Desktop"],
  "Kies een plaats met een beschikbare weersvoorspelling.": ["Choose a place with a forecast available.", "Choisissez un lieu avec des prévisions disponibles.", "Wählen Sie einen Ort mit einer verfügbaren Prognose.", "Elija un lugar con un pronóstico disponible."],
  "Vorstbeveiliging": ["Frost protection", "Protection antigel", "Frostschutz", "Protección contra la escotilla"],
  "Vormgeving": ["Appearance", "Apparence", "Aussehen", "Apariencia"],
  "Iconen": ["Icons", "Icônes", "Symbole", "Iconos"],
  "Donker leigrijs": ["Dark slate", "Gris ardoise foncé", "Dunkler Schiefer", "Pizarra oscura"],
  "Koelwit": ["Cool white", "Blanc froid", "Kaltweiß", "blanco guay"],
  "Licht perzik": ["Light peach", "Pêche clair", "Leichtpfirsich", "Ligero durazno"],
  "Mintgroen": ["Mint green", "Vert menthe", "Minzegrün", "Verde de menta"],
  "Zonnegoud": ["Sun gold", "Or solaire", "Sonnengold", "Oro solar"],
  "Warm goud": ["Warm gold", "Or chaud", "Warmes Gold", "Oro cálido"],
  "Kleur stroomprijzenknop": ["Electricity prices button colour", "Couleur du bouton des prix de l’électricité", "Farbe der Strompreistaste", "Color del botón de precios de electricidad"],
  "Elektriciteitsnet": ["Power grid", "Réseau électrique", "Stromnetz", "Red eléctrica"],
  "Dubbeldruk voor morgen": ["Double-press for tomorrow", "Double-appui pour demain", "Doppeldruck für morgen", "Pulsa dos veces para mañana"],
  "Druk voor vandaag": ["Press for today", "Appuyer pour aujourd’hui", "Drücken für heute", "Pulsa para hoy"],
  "Schermachtergrond": ["Screen background", "Fond de l’écran", "Bildschirmhintergrund", "Fondo de pantalla"],
  "Kaartachtergrond": ["Card background", "Fond de la carte", "Kartenhintergrund", "Fondo de la tarjeta"],
  "Kaartachtergrond actief": ["Active card background", "Fond de la carte active", "Aktiver Kartenhintergrund", "Fondo de tarjeta activa"],
  "Kleur actief": ["Active colour", "Couleur active", "Aktive Farbe", "Color activo"],
  "Kleur inactief": ["Inactive colour", "Couleur inactive", "Inaktive Farbe", "Color inactivo"],
  "Apparaaticoontje": ["Device icon", "Icône de l’appareil", "Gerätesymbol", "Icono de dispositivo"],
  "Icoon actief": ["Active icon", "Icône active", "Aktives Icon", "ícono activo"],
  "Icoon inactief": ["Inactive icon", "Icône inactive", "Inaktives Icon", "Icono inactivo"],
  "Standaardicoon": ["Default icon", "Icône par défaut", "Standardsymbol", "Icono predeterminado"],
  "Standaardvormgeving herstellen": ["Restore default appearance", "Rétablir l’apparence par défaut", "Standarderscheinung wiederherstellen", "Restaurar la apariencia predeterminada"],
  "Controleer de kleuren en iconen van het paginasjabloon.": ["Check the page template colours and icons.", "Vérifiez les couleurs et les icônes du modèle de page.", "Überprüfen Sie die Seitenvorlage Farben und Icons.", "Revise los colores y los iconos de la página."],
  "Paneel ⟦0⟧ verwijderen": ["Remove panel ⟦0⟧", "Supprimer le panneau ⟦0⟧", "Panel ⟦0⟧ entfernen", "Eliminar el panel ⟦0⟧"],
  "Paneel verwijderen in Homey": ["Remove panel in Homey", "Supprimer le panneau dans Homey", "Panel in Homey entfernen", "Eliminar el panel en Homey"],
  "Open in Homey de juiste woning en ga naar Apparaten. Open de instellingen van dit paneel en kies Apparaat verwijderen.": ["Select the correct home in Homey and go to Devices. Open this panel’s settings and choose Remove device.", "Sélectionnez le bon domicile dans Homey et ouvrez Appareils. Ouvrez les paramètres du panneau et choisissez Supprimer l’appareil.", "Wähle in Homey das richtige Zuhause und öffne Geräte. Öffne die Einstellungen dieses Panels und wähle Gerät entfernen.", "Selecciona la casa correcta en Homey y ve a Dispositivos. Abre los ajustes de este panel y selecciona Eliminar dispositivo."],
  "Studio verwijdert daarna automatisch het paneel en de opgeslagen indeling. Dit is definitief. Flows die het paneel gebruiken kunnen stoppen met werken.": ["Studio then automatically removes the panel and its saved layout. This is permanent. Flows that use this panel may stop working.", "Studio supprime ensuite automatiquement et définitivement le panneau et sa disposition enregistrée. Les Flows qui utilisent ce panneau risquent de ne plus fonctionner.", "Studio entfernt anschließend das Panel und sein gespeichertes Layout automatisch und endgültig. Flows mit diesem Panel funktionieren möglicherweise nicht mehr.", "Studio eliminará automáticamente el panel y su diseño guardado de forma permanente. Los Flows que usan el panel pueden dejar de funcionar."],
  "Homey openen": ["Open Homey", "Ouvrir Homey", "Homey öffnen", "Abrir Homey"],
  "Studio kan het bijbehorende Homey-apparaat niet eenduidig bepalen.": ["Studio could not uniquely identify the matching Homey device.", "Studio n’a pas pu identifier avec certitude l’appareil Homey correspondant.", "Studio konnte das passende Homey-Gerät nicht eindeutig identifizieren.", "Studio no pudo identificar el dispositivo Homey que coincida."],
  "Pagina / sjabloon toevoegen": ["Add Page / Template", "Ajouter une page / un modèle", "Seite hinzufügen / Template", "Agregar página / Plantilla"],
  "Eigen iconen": ["Custom icons", "Icônes personnalisées", "Benutzerdefinierte Icons", "Iconos personalizados"],
  "SVG toevoegen en terughalen": ["Import and retrieve SVG icons", "Importer et récupérer des icônes SVG", "Importieren und Abrufen von SVG-Icons", "Importar y recuperar iconos SVG"],
  "Gebruik statische SVG Tiny 1.2-iconen tot 16 KiB. Eigen kleuren en verlopen blijven behouden. Tekst wordt Inter SemiBold-vectoren. Voor plaatsing is firmware 0.3.125 vereist.": ["Use static SVG Tiny 1.2 icons up to 16 KiB. Studio preserves original colours and gradients and converts text to Inter SemiBold vector outlines. Deployment requires firmware 0.3.125.", "Utilisez des icônes SVG Tiny 1.2 statiques de 16 Kio maximum. Studio conserve les couleurs et les dégradés d’origine et convertit le texte en contours vectoriels Inter SemiBold. Le déploiement nécessite le micrologiciel 0.3.125.", "Statische SVG Tiny 1.2-Symbole bis 16 KiB verwenden. Studio behält Originalfarben und -verläufe bei und konvertiert Text in Inter SemiBold-Vektorumrisse. Die Bereitstellung erfordert Firmware 0.3.125.", "Usa iconos SVG Tiny 1.2 estáticos de hasta 16 KiB. Studio conserva los colores y degradados originales y convierte el texto en contornos vectoriales en Inter SemiBold. El envío al panel requiere la versión 0.3.125 del firmware."],
  "Icoonnaam bij één bestand (optioneel)": ["Icon name for a single file (optional)", "Nom de l’icône pour un seul fichier (facultatif)", "Icon Name für eine einzelne Datei (optional)", "Nombre de icono para un solo archivo (opcional)"],
  "Sleep één of meer SVG-bestanden hierheen": ["Drop one or more SVG files here", "Déposez un ou plusieurs fichiers SVG ici", "Eine oder mehrere SVG-Dateien hier ablegen", "Suelte uno o más archivos SVG aquí"],
  "Bestanden kiezen": ["Choose files", "Choisir des fichiers", "Wählen Sie Dateien aus", "Elija archivos"],
  "Iconen terughalen vanaf een paneel": ["Retrieve icons from a panel", "Récupérer les icônes d’un panneau", "Abrufen von Icons aus einem Panel", "Recuperar iconos de un panel"],
  "Iconen terughalen": ["Retrieve icons", "Récupérer les icônes", "Icons abrufen", "Recuperar iconos"],
  "Verbind een paneel met firmware 0.3.111 of nieuwer.": ["Connect a panel running firmware 0.3.111 or later.", "Connectez un panneau équipé du micrologiciel 0.3.111 ou ultérieur.", "Verbinden Sie ein Panel mit Firmware 0.3.111 oder höher.", "Conecte un firmware de ejecución de panel 0.3.111 o posterior."],
  "Bestand ⟦0⟧ van ⟦1⟧ verwerken…": ["Processing file ⟦0⟧ of ⟦1⟧…", "Traitement du fichier ⟦0⟧ sur ⟦1⟧…", "Verarbeitungsdatei ⟦0⟧ von ⟦1⟧…", "Archivo de procesamiento ⟦0⟧ de ⟦1⟧…"],
  "Kies een bestand met de extensie .svg.": ["Choose a file with the .svg extension.", "Choisissez un fichier portant l’extension .svg.", "Wählen Sie eine Datei mit der Erweiterung .svg.", "Elija un archivo con la extensión .svg."],
  "Kies een SVG-bestand van maximaal 16 KiB.": ["Choose an SVG file up to 16 KiB.", "Choisissez un fichier SVG de 16 Kio maximum.", "Wählen Sie eine SVG-Datei bis zu 16 KiB.", "Elija un archivo SVG hasta 16 KiB."],
  "Icoon toegevoegd.": ["Icon added.", "Icône ajoutée.", "Icon hinzugefügt.", "Icon añadido."],
  "Dit icoon staat al in je bibliotheek.": ["This icon is already in your library.", "Cette icône figure déjà dans votre bibliothèque.", "Dieses Icon befindet sich bereits in Ihrer Bibliothek.", "Este icono ya está en tu biblioteca."],
  "De SVG-titel is weggelaten. Het beeld blijft gelijk.": ["Studio removed the SVG title. The icon looks the same.", "Studio a supprimé le titre SVG. L’apparence de l’icône reste identique.", "Studio entfernte den SVG-Titel. Das Icon sieht gleich aus.", "Studio removió el título de SVG. El icono se ve igual."],
  "Toegevoegd ⟦0⟧ van ⟦1⟧": ["Added ⟦0⟧ of ⟦1⟧", "⟦0⟧ fichier(s) ajouté(s) sur ⟦1⟧", "⟦0⟧ von ⟦1⟧ hinzugefügt", "Añadido ⟦0⟧ de ⟦1⟧"],
  "Icoon verwijderd.": ["Icon removed.", "Icône supprimée.", "Icon entfernt.", "Icon eliminado."],
  "Ontbrekende iconen teruggehaald.": ["Missing icons retrieved.", "Icônes manquantes récupérées.", "Fehlende Icons abgerufen.", "Se recuperaron los iconos perdidos."],
  "Dit paneel bevat geen eigen iconen.": ["This panel has no custom icons.", "Ce panneau ne contient aucune icône personnalisée.", "Dieses Panel enthält keine eigenen Icons.", "Este panel no contiene iconos personalizados."],
  "Alle iconen van dit paneel staan al in Studio.": ["Studio already has all icons from this panel.", "Studio possède déjà toutes les icônes de ce panneau.", "Studio hat bereits alle Icons aus diesem Panel.", "Studio ya tiene todos los iconos de este panel."],
  "Gebruik een SVG-bestand van maximaal 16 KiB.": ["Use an SVG file up to 16 KiB.", "Utilisez un fichier SVG de 16 Kio maximum.", "Verwenden Sie eine SVG-Datei bis zu 16 KiB.", "Utilice un archivo SVG hasta 16 KiB."],
  "De SVG bevat een ongeldige of niet-ondersteunde instelling. Exporteer het icoon opnieuw als statische SVG Tiny 1.2.": ["The SVG contains an invalid or unsupported setting. Export the icon again as static SVG Tiny 1.2.", "Le SVG contient un réglage incorrect ou non pris en charge. Exportez de nouveau l’icône au format SVG Tiny 1.2 statique.", "Das SVG enthält eine ungültige oder nicht unterstützte Einstellung. Exportieren Sie das Symbol erneut als statisches SVG Tiny 1.2.", "El SVG contiene un entorno inválido o no soportado. Exportar el icono de nuevo como SVG estático Tiny 1.2."],
  "De SVG-opmaak is ongeldig. Controleer of de tags en aanhalingstekens correct zijn afgesloten.": ["The SVG markup is invalid. Check that tags and quotes are closed correctly.", "Le balisage SVG est incorrect. Vérifiez la fermeture des balises et des guillemets.", "Das SVG-Markup ist ungültig. Überprüfen Sie, ob Tags und Anführungszeichen korrekt geschlossen sind.", "La marca SVG es inválida. Compruebe que las etiquetas y las cotizaciones están cerradas correctamente."],
  "SVG-tekst gebruikt Inter SemiBold. Zet andere lettertypen of niet-ondersteunde tekst naar vectorpaden om.": ["SVG text uses Inter SemiBold. Convert other fonts or unsupported text to vector paths.", "Le texte SVG utilise Inter SemiBold. Convertissez les autres polices ou le texte non pris en charge en tracés vectoriels.", "SVG-Text verwendet Inter SemiBold. Konvertieren Sie andere Schriftarten oder nicht unterstützten Text in Vektorpfade.", "El texto de SVG utiliza Inter SemiBold. Convertir otras fuentes o texto sin soporte a los caminos vectoriales."],
  "Een SVG-pad is ongeldig, te lang of bevat niet-ondersteunde opdrachten. Zet het om naar eenvoudige vectorpaden.": ["An SVG path is invalid, too long or contains unsupported commands. Convert it to simple vector paths.", "Un tracé SVG est incorrect, trop long ou contient des commandes non prises en charge. Convertissez-le en tracés vectoriels simples.", "Ein SVG-Pfad ist ungültig, zu lang oder enthält nicht unterstützte Befehle.", "Un camino SVG es inválido, demasiado largo o contiene comandos no soportados. Convertirlo en simples caminos vectoriales."],
  "De SVG is te complex. Vereenvoudig het icoon en probeer opnieuw.": ["The SVG is too complex. Simplify the icon and try again.", "Le SVG est trop complexe. Simplifiez l’icône et réessayez.", "Das SVG ist zu komplex. Vereinfachen Sie das Icon und versuchen Sie es erneut.", "El SVG es demasiado complejo. Simplifica el icono y prueba de nuevo."],
  "Dit SVG-bestand bevat animatie. Verwijder de animatie en probeer opnieuw.": ["This SVG file contains animation. Remove the animation and try again.", "Ce fichier SVG contient une animation. Supprimez-la et réessayez.", "Diese SVG-Datei enthält Animationen. Entfernen Sie die Animation und versuchen Sie es erneut.", "Este archivo SVG contiene animación. Retire la animación y vuelva a probar."],
  "Dit SVG-bestand bevat een script of gebeurtenisactie. Verwijder die en probeer opnieuw.": ["This SVG file contains a script or event handler. Remove it and try again.", "Ce fichier SVG contient un script ou un gestionnaire d’événements. Supprimez-le et réessayez.", "Diese SVG-Datei enthält ein Skript oder einen Event-Handler, entfernen Sie es und versuchen Sie es erneut.", "Este archivo SVG contiene un script o gestor de eventos. Retírelo y prueba de nuevo."],
  "Dit SVG-bestand verwijst naar een externe bron. Gebruik een zelfstandig icoon zonder externe verwijzingen.": ["This SVG file references an external resource. Use a self-contained icon without external references.", "Ce fichier SVG fait référence à une ressource externe. Utilisez une icône autonome sans références externes.", "Diese SVG-Datei verweist auf eine externe Ressource und verwendet ein in sich geschlossenes Symbol ohne externe Referenzen.", "Este archivo SVG hace referencia a un recurso externo. Utilice un icono autocontenido sin referencias externas."],
  "Een SVG-titel mag alleen tekst bevatten en moet bij het icoon of een SVG-vorm staan.": ["An SVG title can only contain text and must belong to the icon or an SVG shape.", "Un titre SVG peut uniquement contenir du texte et doit être associé à l’icône ou à une forme SVG.", "Ein SVG-Titel kann nur Text enthalten und muss zum Icon oder einer SVG-Form gehören.", "Un título SVG sólo puede contener texto y debe pertenecer al icono o una forma SVG."],
  "XML-declaraties buiten de kop en speciale XML-constructies worden niet ondersteund.": ["XML declarations outside the header and special XML constructs are unsupported.", "Les déclarations XML hors de l’en-tête et les constructions XML spéciales ne sont pas prises en charge.", "XML-Deklarationen außerhalb des Headers und spezielle XML-Konstrukte werden nicht unterstützt.", "Las declaraciones XML fuera del encabezado y los constructos XML especiales no son compatibles."],
  "Het bestand is niet als SVG Tiny 1.2 aangeduid. Exporteer het icoon als SVG Tiny 1.2.": ["The file does not declare SVG Tiny 1.2. Export the icon as SVG Tiny 1.2.", "Le fichier ne déclare pas SVG Tiny 1.2. Exportez l’icône au format SVG Tiny 1.2.", "Die Datei deklariert nicht SVG Tiny 1.2. Exportieren Sie das Symbol als SVG Tiny 1.2.", "El archivo no declara SVG Tiny 1.2. Exportar el icono como SVG Tiny 1.2."],
  "De SVG mist een geldige viewBox. Exporteer het icoon met een geldig tekengebied.": ["The SVG is missing a valid viewBox. Export the icon with a valid drawing area.", "Le SVG ne contient pas de viewBox valide. Exportez l’icône avec une zone de dessin valide.", "Der SVG fehlt eine gültige viewBox. Exportieren Sie das Symbol mit einem gültigen Zeichenbereich.", "El SVG está perdiendo una vista válidaBox. Exportar el icono con un área de dibujo válida."],
  "Het SVG-element <⟦0⟧> wordt niet ondersteund. Verwijder het of zet het om naar vectorpaden.": ["The SVG element <⟦0⟧> is unsupported. Remove it or convert it to vector paths.", "L’élément SVG <⟦0⟧> n’est pas pris en charge. Supprimez-le ou convertissez-le en tracés vectoriels.", "Das SVG-Element <⟦0⟧> wird nicht unterstützt.", "El elemento SVG <⟦0⟧> no es compatible. Retire o conviértelo a los caminos vectoriales."],
  "Het SVG-kenmerk ⟦0⟧ wordt niet ondersteund. Verwijder het en probeer opnieuw.": ["The SVG attribute ⟦0⟧ is unsupported. Remove it and try again.", "L’attribut SVG ⟦0⟧ n’est pas pris en charge. Supprimez-le et réessayez.", "Das SVG-Attribut ⟦0⟧ wird nicht unterstützt.", "El atributo SVG ⟦0⟧ no está soportado. Retire y vuelva a intentarlo."],
  "Het SVG-verloop #⟦0⟧ ontbreekt. Voeg de definitie toe of kies een vaste kleur.": ["The SVG gradient #⟦0⟧ is missing. Add its definition or choose a solid colour.", "Le dégradé SVG #⟦0⟧ est manquant. Ajoutez sa définition ou choisissez une couleur unie.", "Der SVG-Gradient #⟦0⟧ fehlt.", "Falta el gradiente SVG #⟦0⟧. Agregue su definición o elija un color sólido."],
  "De SVG bevat geen tekenbare vormen of tekst.": ["The SVG contains no drawable shapes or text.", "Le SVG ne contient aucune forme ni aucun texte à afficher.", "Die SVG enthält keine ziehbaren Formen oder Texte.", "El SVG no contiene formas dibujables ni texto."],
  "Geef het icoon een naam van maximaal 80 UTF-8-bytes.": ["Give the icon a name of up to 80 UTF-8 bytes.", "Donnez à l’icône un nom de 80 octets UTF-8 maximum.", "Geben Sie dem Icon einen Namen von bis zu 80 UTF-8 Bytes.", "Dale al icono un nombre de hasta 80 bytes UTF-8."],
  "Het paneel gaf ongeldige iconen terug.": ["The panel returned invalid icons.", "Le panneau a renvoyé des icônes non valides.", "Das Panel hat ungültige Icons zurückgegeben.", "El panel devolvió iconos inválidos."],
  "Het paneel gaf een ongeldige icoonlengte terug.": ["The panel returned an invalid icon length.", "Le panneau a renvoyé une longueur d’icône non valide.", "Das Panel gab eine ungültige Iconlänge zurück.", "El panel devolvió una longitud de icono inválida."],
  "Het paneel gaf een ongeldige icoonnaam terug.": ["The panel returned an invalid icon name.", "Le panneau a renvoyé un nom d’icône non valide.", "Das Panel hat einen ungültigen Icon-Namen zurückgegeben.", "El panel devolvió un nombre de icono inválido."],
  "De inhoud van het icoon komt niet overeen met het ID.": ["The icon content does not match its ID.", "Le contenu de l’icône ne correspond pas à son identifiant.", "Der Icon-Inhalt entspricht nicht seiner ID.", "El contenido del icono no coincide con su ID."],
  "De bibliotheek heeft ruimte voor maximaal 64 eigen iconen.": ["The library can store up to 64 custom icons.", "La bibliothèque peut stocker jusqu’à 64 icônes personnalisées.", "Die Bibliothek kann bis zu 64 benutzerdefinierte Icons speichern.", "La biblioteca puede almacenar hasta 64 iconos personalizados."],
  "De eigen iconen gebruiken samen maximaal 512 KiB. Verwijder eerst een ongebruikt icoon.": ["Custom icons share a limit of 512 KiB. Remove an unused icon first.", "Les icônes personnalisées partagent une limite de 512 Kio. Supprimez d’abord une icône inutilisée.", "Benutzerdefinierte Symbole teilen sich ein Limit von 512 KiB. Entfernen Sie zuerst ein unbenutztes Symbol.", "Los iconos personalizados comparten un límite de 512 KiB. Eliminar un icono no utilizado primero."],
  "Onbekend eigen icoon.": ["Unknown custom icon.", "Icône personnalisée inconnue.", "Unbekanntes Custom Icon.", "Icono personalizado desconocido."],
  "Dit icoon staat nog in een opmaak of op een paneel. Verwijder het daar eerst en plaats de bijgewerkte opmaak.": ["This icon is still used in a design or on a panel. Remove it there first and deploy the updated design.", "Cette icône est encore utilisée dans une composition ou sur un panneau. Retirez-la d’abord de la composition, puis déployez la mise à jour.", "Dieses Symbol wird immer noch in einem Design oder auf einem Panel verwendet. Entfernen Sie es dort zuerst und stellen Sie das aktualisierte Design bereit.", "Este icono todavía se utiliza en un diseño o en un panel. Retírelo primero y despliegue el diseño actualizado."],
  "Voor eigen iconen is paneelfirmware 0.3.111 of nieuwer nodig.": ["Custom icons require panel firmware 0.3.111 or later.", "Les icônes personnalisées nécessitent le micrologiciel 0.3.111 ou ultérieur.", "Benutzerdefinierte Symbole erfordern Panel-Firmware 0.3.111 oder höher.", "Los iconos personalizados requieren firmware de panel 0.3.111 o posterior."],
  "Het SVG-icoon is ongeldig.": ["The SVG icon is invalid.", "L’icône SVG est non valide.", "Das SVG-Icon ist ungültig.", "El icono SVG es inválido."],
  "Externe of actieve SVG-inhoud is niet toegestaan.": ["External or active SVG content is unsupported.", "Le contenu SVG externe ou actif n’est pas pris en charge.", "Externe oder aktive SVG-Inhalte werden nicht unterstützt.", "El contenido SVG externo o activo no está soportado."],
  "Maximaal 64 eigen iconen.": ["Up to 64 custom icons.", "64 icônes personnalisées au maximum.", "Bis zu 64 benutzerdefinierte Symbole.", "Hasta 64 iconos personalizados."],
  "IP-adres": ["IP address", "Adresse IP", "IP-Adresse", "Dirección IP"],
  "Verbinden": ["Connect", "Connecter", "Verbinden", "Conectar"],
  "De plaatsingsstatus ontbreekt.": ["Deployment status unavailable.", "État du déploiement indisponible.", "Status der Bereitstellung ist nicht verfügbar.", "No se dispone de la categoría de despliegue."],
  "Configuratie geplaatst": ["Design deployed", "Composition déployée", "Einsatz des Entwurfs", "Diseño desplegado"],
  "Achterverlichting": ["Rear lighting", "Éclairage arrière", "Hintere Beleuchtung", "Iluminación trasera"],
  "Achterleds op alle pagina’s": ["Rear LEDs on all pages", "Voyants arrière sur toutes les pages", "Hintere LEDs auf allen Seiten", "Rear LEDs en todas las páginas"],
  "Per knop": ["Per button", "Par bouton", "Pro Knopf", "Por botón"],
  "Vaste kleur": ["Fixed colour", "Couleur fixe", "Feste Farbe", "Color fijo"],
  "Wandverlichting": ["Wall lighting", "Éclairage mural", "Wandbeleuchtung", "Iluminación de pared"],
  "Automatisch dimmen": ["Automatic dimming", "Variation automatique", "Automatisches Dimmen", "Atenuación automática"],
  "Achterverlichting opslaan": ["Save rear lighting", "Enregistrer l’éclairage arrière", "Sichere Rückbeleuchtung", "Guardar iluminación trasera"],
  "Instellingen voor Studio en alle panelen.": ["Settings for Studio and all panels.", "Réglages de Studio et de tous les panneaux.", "Einstellungen für Studio und alle Panels.", "Ajustes para Studio y todos los paneles."],
  "Slaapstand": ["Sleep mode", "Veille", "Ruhezustand", "Modo de sueño"],
  "Alleen de klok blijft zichtbaar. Druk op een toets om de ingestelde startpagina te tonen.": ["Only the clock stays visible. Press a button to show the configured start page.", "Seule l’horloge reste visible. Appuyez sur un bouton pour afficher la page de démarrage configurée.", "Nur die Uhr bleibt sichtbar. Drücken Sie eine Taste, um die konfigurierte Startseite anzuzeigen.", "Sólo el reloj se mantiene visible. Presione un botón para mostrar la página de inicio configurada."],
  "Volgens tijdschema": ["On a schedule", "Selon un horaire", "Auf dem Zeitplan", "En un horario"],
  "Begintijd": ["Start time", "Heure de début", "Startzeit", "Hora de inicio"],
  "Eindtijd": ["End time", "Heure de fin", "Endzeit", "Tiempo final"],
  "Slaapt nu": ["Asleep now", "En veille", "Jetzt schlafen", "Aleep now"],
  "Automatisch slapen ingeschakeld": ["Automatic sleep enabled", "Mise en veille automatique activée", "Automatischer Schlaf ermöglicht", "Dolor automático habilitado"],
  "Na vijf minuten zonder toetsdruk": ["After five minutes without a button press", "Après cinq minutes sans appui", "Nach fünf Minuten ohne Knopfdruck", "Después de cinco minutos sin pulsar un botón"],
  "Paneelinstellingen": ["Panel settings", "Réglages du panneau", "Panel-Einstellungen", "Configuración del panel"],
  "Achterverlichting opgeslagen.": ["Rear lighting saved.", "Éclairage arrière enregistré.", "Hintere Beleuchtung gespeichert.", "Luz trasera salvada."],
  "Beschikbaar vanaf firmware 0.3.89.": ["Available from firmware 0.3.89.", "Disponible à partir du micrologiciel 0.3.89.", "Verfügbar von Firmware 0.3.89.", "Disponible desde firmware 0.3.89."],
  "Maak verbinding met het paneel om de achterverlichting uit te lezen.": ["Connect to the panel to read its rear lighting settings.", "Connectez-vous au panneau pour lire ses réglages d’éclairage arrière.", "Verbinden Sie sich mit dem Panel, um seine hinteren Beleuchtungseinstellungen zu lesen.", "Conéctese al panel para leer sus ajustes de iluminación trasera."],
  "De instellingen voor de achterverlichting zijn nog niet opgehaald.": ["Studio has yet to retrieve the rear lighting settings.", "Studio doit encore récupérer les réglages d’éclairage arrière.", "Studio hat noch nicht die hinteren Beleuchtungseinstellungen abgerufen.", "Studio aún no ha recuperado los ajustes de iluminación trasera."],
  "Kies een verschillende begin- en eindtijd.": ["Choose different start and end times.", "Choisissez des heures de début et de fin différentes.", "Wählen Sie unterschiedliche Start- und Endzeiten.", "Elija diferentes tiempos de inicio y final."],
  "Ongeldige slaapstandinstellingen.": ["Invalid sleep settings.", "Réglages de veille non valides.", "Ungültige Schlafeinstellungen.", "Ajustes de sueño inválidos."],
  "Knop": ["Button", "Bouton", "Taste", "Botón"],
  "Bewaren": ["Save", "Enregistrer", "Speichern", "Guardar"],
  "Veld": ["Field", "Champ", "Feld", "Campo"],
  "Actuele lampkleur": ["Current light colour", "Couleur actuelle de la lampe", "Aktuelle Lichtfarbe", "Color de luz actual"],
  "Naam": ["Name", "Nom", "Name", "Nombre"],
  "Minder": ["Decrease", "Diminuer", "Abnahme", "Disminución"],
  "Meer…": ["More…", "Plus…", "Mehr…", "Más…"],
  "Groep dempen": ["Mute group", "Couper le son du groupe", "Gruppe stummschalten", "Silenciar grupo"],
  "Groepsvolume": ["Group volume", "Volume du groupe", "Gruppenlautstärke", "Volumen del grupo"],
  "Meer audio-opties": ["More audio options", "Plus d’options audio", "Weitere Audiooptionen", "Más opciones de audio"],
  "Meer": ["Increase", "Augmenter", "Erhöhung", "Aumento"],
  "Instellingen voor het fysieke paneel": ["Physical panel settings", "Réglages du panneau physique", "Physische Panel-Einstellungen", "Ajustes del panel físico"],
  "Lamp ⟦0⟧": ["Light ⟦0⟧", "Lampe ⟦0⟧", "Licht ⟦0⟧", "Luz ⟦0⟧"],
  "Voorbeeldapparaat": ["Sample device", "Appareil d’exemple", "Probenentnahmevorrichtung", "Dispositivo de muestra"],
  "Paginavoorbeeld": ["Page preview", "Aperçu de la page", "Seitenvorschau", "Previsualización de página"],
  "Stel je paneel samen met paginasjablonen": ["Build your panel from page templates", "Composez votre panneau avec des modèles de page", "Panel aus Seitenvorlagen zusammenstellen", "Organiza el panel con plantillas de página"],
  "Uitleg over paginasjablonen sluiten": ["Dismiss the page template guide", "Fermer le guide sur les modèles de page", "Hinweis zu Seitenvorlagen schließen", "Cerrar la guía de plantillas de página"],
  "Bibliotheek openen": ["Open library", "Ouvrir la bibliothèque", "Bibliothek öffnen", "Abrir biblioteca"],
  "Voorgedefinieerd": ["Preset layout", "Modèle prédéfini", "Vordefinierte Vorlage", "Diseño predefinido"],
  "Kies een sjabloontype": ["Choose a template type", "Choisissez un type de modèle", "Vorlagentyp wählen", "Elige un tipo de plantilla"],
  "Stel het sjabloon in": ["Set up the template", "Configurez le modèle", "Vorlage einrichten", "Configura la plantilla"],
  "Volledig eigen ontwerp": ["Custom layout", "Création personnalisée", "Eigenes Design", "Diseño personalizado"],
  "Hoofdscherm + knopmodules": ["Main display + button modules", "Écran principal + modules de boutons", "Hauptanzeige + Tastenmodule", "Pantalla principal + módulos de botones"],
  "Vast paginasjabloon": ["Fixed page template", "Modèle de page fixe", "Feste Seitenvorlage", "Plantilla de página fija"],
  "Voeg toe bij Panelen": ["Add in Panels", "Ajoutez dans Panneaux", "Unter Panels hinzufügen", "Añade en Paneles"],
  "Plaats op je Button+": ["Deploy to your Button+", "Déployez sur votre Button+", "Auf dem Button+ installieren", "Instala en tu Button+"],
  "Kies elke lamp maar één keer.": ["Choose each light only once.", "Choisissez chaque lampe une seule fois.", "Wählen Sie jedes Licht nur einmal.", "Elige cada luz una sola vez."],
  "Pagina’s / sjablonen": ["Pages / Templates", "Pages / modèles", "Seiten/Vorlagen", "Páginas / Plantillas"],
  "Verlichtingsbeheer": ["Light Management", "Gestion de l’éclairage", "Lichtsteuerung", "Control de luces"],
  "Apparaattype": ["Device type", "Type d’appareil", "Art des Produkts", "Tipo de dispositivo"],
  "Toon per lamp": ["Show for each light", "Afficher pour chaque lampe", "Zeigen Sie für jedes Licht", "Mostrar por cada luz"],
  "Lamp toevoegen": ["Add light", "Ajouter une lampe", "Licht hinzufügen", "Añadir luz"],
  "Je kiest de lampen wanneer je dit sjabloon op een paneelpagina gebruikt.": ["Choose the lights when you use this template on a panel page.", "Choisissez les lampes quand vous utilisez ce modèle sur une page du panneau.", "Wählen Sie die Lichter aus, wenn Sie diese Vorlage auf einer Panel-Seite verwenden.", "Elige las luces cuando uses esta plantilla en una página de panel."],
  "Voorbeeld met alle functies": ["Preview with all functions", "Aperçu avec toutes les fonctions", "Vorschau mit allen Funktionen", "Vista previa con todas las funciones"],
  "Voorbeeldpaneel": ["Preview panel", "Panneau d’aperçu", "Vorschau-Panel", "Panel de vista previa"],
  "Voorbeeldlamp": ["Preview light", "Lampe d’aperçu", "Vorschaulicht", "Vista previa de la luz"],
  "Kies een lamp": ["Choose a light", "Choisir une lampe", "Wählen Sie ein Licht", "Elija una luz"],
  "Veld toevoegen": ["Add field", "Ajouter un champ", "Feld hinzufügen", "Agregar campo"],
  "Lampnaam": ["Light name", "Nom de la lampe", "Lichtbezeichnung", "Nombre de la luz"],
  "Detail": ["Details", "Détail", "Einzelheiten", "Detalles"],
  "Knopfuncties": ["Button functions", "Fonctions des boutons", "Tastenfunktionen", "Funciones de botón"],
  "Links (%)": ["Left (%)", "Gauche (%)", "Links (%)", "Izquierda (%)"],
  "Boven (%)": ["Top (%)", "Haut (%)", "Oben (%)", "Arriba (%)"],
  "Breedte (%)": ["Width (%)", "Largeur (%)", "Breite (%)", "Ancho (%)"],
  "Tekstgrootte": ["Text size", "Taille du texte", "Textgröße", "Tamaño del texto"],
  "Volgende kleur": ["Next colour", "Couleur suivante", "Nächste Farbe", "Siguiente color"],
  "Warmer wit": ["Warmer white", "Blanc plus chaud", "wärmer weiß", "Warmer blanco"],
  "Koeler wit": ["Cooler white", "Blanc plus froid", "Kühlerweiß", "Más fresco blanco"],
  "Kies minstens één lamp.": ["Choose at least one light.", "Choisissez au moins une lampe.", "Wählen Sie mindestens ein Licht.", "Elige al menos una luz."],
  "Voor lampbediening is paneelfirmware 0.3.167 of nieuwer nodig.": ["Device lighting controls require panel firmware 0.3.167 or later.", "La commande des lampes nécessite le micrologiciel 0.3.167 ou ultérieur.", "Gerätebeleuchtungssteuerungen erfordern Panel-Firmware 0,3.167 oder höher.", "Los controles de iluminación de dispositivos requieren firmware de panel 0.3.167 o posterior."],
  "Controleer de lampen, hoofdschermvelden en knopfuncties.": ["Check the lights, main-screen fields and button functions.", "Vérifiez les lampes, les champs de l’écran principal et les fonctions des boutons.", "Überprüfen Sie die Lichter, Hauptbildschirmfelder und Tastenfunktionen.", "Compruebe las luces, los campos de pantalla principal y las funciones de botones."],
  "Geen lampen beschikbaar": ["No lights available", "Aucune lampe disponible", "Keine Lichter verfügbar", "No hay luces disponibles"],
  "Voor meer dan 27 apparaten of minder dan drie knopmodules is paneelfirmware 0.3.165 of nieuwer nodig.": ["More than 27 devices or fewer than three button modules require panel firmware 0.3.165 or later.", "Plus de 27 appareils ou moins de trois modules de boutons nécessitent le micrologiciel 0.3.165 ou ultérieur.", "Mehr als 27 Geräte oder weniger als drei Tastenmodule erfordern Panel-Firmware 0,3.165 oder höher.", "Más de 27 dispositivos o menos de tres módulos de botones requieren firmware de panel 0.3.165 o posterior."],
  "Kies verschillende apparaten en een paneel met minstens één knopmodule.": ["Choose different devices and a panel with at least one button module.", "Choisissez des appareils différents et un panneau avec au moins un module de boutons.", "Wählen Sie verschiedene Geräte und ein Panel mit mindestens einem Tastenmodul.", "Elija diferentes dispositivos y un panel con al menos un módulo de botón."],
  "Complete, herbruikbare paneelpagina’s": ["Complete, reusable panel pages", "Pages de panneau complètes et réutilisables", "Vollständige, wiederverwendbare Panelseiten", "Páginas de panel completas y reutilizables"],
  "Vaste pagina": ["Fixed page", "Page fixe", "Feste Seite", "Página fija"],
  "Apparaatpagina": ["Device page", "Page d’appareil", "Geräteseite", "Página del dispositivo"],
  "Apparaatoverzicht": ["Device overview", "Vue d’ensemble des appareils", "Geräteübersicht", "Sinopsis del dispositivo"],
  "+ Paginasjabloon toevoegen": ["+ Add page template", "+ Ajouter un modèle de page", "+ Seitenvorlage hinzufügen", "+ Agregar plantilla de página"],
  "Paginasjabloon toevoegen": ["Add page template", "Ajouter un modèle de page", "Seitenvorlage hinzufügen", "Agregar plantilla de página"],
  "Paginasjabloon bewerken": ["Edit page template", "Modifier le modèle de page", "Vorlage für die Bearbeitung der Seite", "Editar plantilla de página"],
  "Geselecteerde pagina": ["Selected page", "Page sélectionnée", "Ausgewählte Seite", "Página seleccionada"],
  "Kies een actieve startpagina op dit paneel.": ["Choose an enabled start page on this panel.", "Choisissez une page de démarrage active sur ce panneau.", "Wählen Sie eine aktivierte Startseite in diesem Panel.", "Elija una página de inicio activada en este panel."],
  "Voor een andere startpagina is paneelfirmware 0.3.170 of nieuwer nodig.": ["A different start page requires panel firmware 0.3.170 or later.", "Une autre page de démarrage nécessite le micrologiciel 0.3.170 ou ultérieur.", "Eine andere Startseite erfordert Panel-Firmware 0.3.170 oder höher.", "Una página de inicio diferente requiere firmware de panel 0.3.170 o posterior."],
  "Startpagina": ["Start page", "Page de démarrage", "Startseite", "Página de inicio"],
  "Terug naar de startpagina na inactiviteit.": ["Return to the start page after inactivity.", "Revenir à la page de démarrage après une période d’inactivité.", "Kehren Sie nach der Inaktivität zur Startseite zurück.", "Volver a la página de inicio después de la inactividad."],
  "Terug na (seconden)": ["Return after (seconds)", "Retour après (secondes)", "Rückkehr nach (Sekunden)", "Regreso después (segundos)"],
  "Vul 0 in om automatisch teruggaan uit te schakelen.": ["Enter 0 to disable automatic return.", "Saisissez 0 pour désactiver le retour automatique.", "Geben Sie 0 ein, um die automatische Rückkehr zu deaktivieren.", "Introdúzcase 0 para desactivar el retorno automático."],
  "Vul een heel aantal seconden tussen 0 en 86400 in.": ["Enter a whole number of seconds between 0 and 86400.", "Saisissez un nombre entier de secondes compris entre 0 et 86400.", "Geben Sie eine ganze Anzahl von Sekunden zwischen 0 und 86400 ein.", "Introduzca todo un número de segundos entre 0 y 86400."],
  "Voor automatisch teruggaan naar de startpagina is paneelfirmware 0.3.175 of nieuwer nodig.": ["Automatic return to the start page requires panel firmware 0.3.175 or later.", "Le retour automatique à la page de démarrage nécessite le micrologiciel du panneau 0.3.175 ou ultérieur.", "Die automatische Rückkehr zur Startseite erfordert Panel-Firmware 0.3.175 oder höher.", "Retorno automático a la página de inicio requiere firmware de panel 0.3.175 o posterior."],
  "Er moet een actieve pagina en een geldige terugkeerpagina overblijven.": ["An active page and a valid return page must remain.", "Une page active et une page de retour valide doivent rester.", "Eine aktive Seite und eine gültige Rücksendeseite müssen verbleiben.", "Debe permanecer una página activa y una página de devolución válida."],
  "De geplaatste pagina ‘⟦0⟧’ en de verbindingen van en naar die pagina worden verwijderd.": ["The placed page ‘⟦0⟧’ and its incoming and outgoing connections will be removed.", "La page placée « ⟦0⟧ » et ses liens entrants et sortants seront supprimés.", "Die platzierte Seite „⟦0⟧ und ihre eingehenden und ausgehenden Verbindungen werden entfernt.", "La página colocada \"⟦0⟧\" y sus conexiones entrantes y salientes serán eliminadas."],
  "Zonder herkomst gaat Terug op ⟦0⟧ voortaan naar ⟦1⟧.": ["With no previous page, Back on ⟦0⟧ will now open ⟦1⟧.", "Sans page précédente, Retour sur ⟦0⟧ ouvrira désormais ⟦1⟧.", "Ohne vorherige Seite öffnet Zurück auf ⟦0⟧ jetzt ⟦1⟧.", "Sin página anterior, Volver a ⟦0⟧ abrirá ⟦1⟧."],
  "Kliktype": ["Click type", "Type de clic", "Klicktyp", "Tipo de clic"],
  "Voeg hier jouw apparaten toe aan het sjabloon.": ["Add your devices to the template here.", "Ajoutez ici vos appareils au modèle.", "Fügen Sie hier Ihre Geräte zur Vorlage hinzu.", "Añade aquí tus dispositivos a la plantilla."],
  "Sjablooninstellingen": ["Template settings", "Réglages du modèle", "Vorlageneinstellungen", "Ajustes de la plantilla"],
  "Sjablooninstellingen bewerken": ["Edit template settings", "Modifier les paramètres du modèle", "Vorlageneinstellungen bearbeiten", "Editar los ajustes de la plantilla"],
  "Bewaar eerst je wijzigingen aan deze pagina.": ["Save your changes to this page first.", "Enregistrez d’abord les modifications de cette page.", "Speichern Sie zuerst Ihre Änderungen an dieser Seite.", "Guarda primero los cambios de esta página."],
  "Apparaten kiezen": ["Choose devices", "Choisir les appareils", "Wählen Sie die Geräte", "Elija dispositivos"],
  "Kies een ruimte": ["Choose a room", "Choisissez une pièce", "Wählen Sie ein Zimmer", "Elige una habitación"],
  "Ruimte toevoegen": ["Add Room", "Ajouter une pièce", "Zimmer hinzufügen", "13.00 horas reunión privada Sala 5"],
  "De opgeslagen paginapositie is ongeldig.": ["The saved page position is invalid.", "La position enregistrée de la page est incorrecte.", "Die gespeicherte Seitenposition ist ungültig.", "La posición guardada de la página no es válida."],
  "Kies een actieve bestemmingspagina op hetzelfde paneel.": ["Choose an active destination page on the same panel.", "Choisissez une page de destination active sur le même panneau.", "Wählen Sie eine aktive Zielseite im selben Panel aus.", "Elija una página de destino activa en el mismo panel."],
  "Voor paginakoppelingen is paneelfirmware 0.3.160 of nieuwer nodig.": ["Page links require panel firmware 0.3.160 or later.", "Les liens entre pages nécessitent le micrologiciel 0.3.160 ou ultérieur.", "Seitenverknüpfungen erfordern Panel-Firmware 0.3.160 oder höher.", "Los enlaces entre páginas requieren firmware de panel 0.3.160 o posterior."],
  "Paginasjabloon": ["Page template", "Modèle de page", "Seitenvorlage", "Plantilla de página"],
  "Paginatype": ["Page type", "Type de page", "Seitentyp", "Tipo de página"],
  "Dimmen als het apparaat dit ondersteunt": ["Dim when the device supports it", "Varier l’intensité si l’appareil le permet", "Dim, wenn das Gerät es unterstützt", "Dim cuando el dispositivo lo soporta"],
  "Detailsjabloon": ["Detail template", "Modèle de détail", "Detailvorlage", "Plantilla de detalle"],
  "Kies een apparaatsjabloon": ["Choose a device template", "Choisir un modèle d’appareil", "Wählen Sie eine Device Template", "Elija una plantilla de dispositivo"],
  "Kies een paginasjabloon": ["Choose a page template", "Choisir un modèle de page", "Wählen Sie eine Seitenvorlage", "Elija una plantilla de página"],
  "Pagina uit sjabloon toevoegen": ["Add page from template", "Ajouter une page à partir d’un modèle", "Seite aus Template hinzufügen", "Añadir página desde la plantilla"],
  "Warm perzik": ["Warm peach", "Pêche chaud", "Warmer Pfirsich", "Melocotón caliente"],
  "Lichtcyaan": ["Light cyan", "Cyan clair", "Leichtes Cyan", "Cian claro"],
  "Diepblauw": ["Deep blue", "Bleu profond", "Tiefblau", "Azul profundo"],
  "Donker petrol": ["Dark teal", "Bleu pétrole foncé", "Dunkler Teal", "Verde azulado oscuro"],
  "Lampgoud": ["Lamp gold", "Or lampe", "Lampengold", "Oro de la lámpara"],
  "Licht blauwgrijs": ["Light blue-grey", "Gris bleuté clair", "Hellblaugrau", "Ligero azul gris"],
  "Warmbruin": ["Warm brown", "Brun chaud", "Warmbraun", "Marrón cálido"],
  "Donker blauwgrijs": ["Dark blue-grey", "Gris bleuté foncé", "Dunkelblaugrau", "Oscuro azul gris"],
  "Schermwit": ["Display white", "Blanc écran", "Anzeige weiß", "Mostrar blanco"],
  "Zwart": ["Black", "Noir", "Schwarz", "Negro"],
  "Deze standaardkleur hoort bij de paginasjablonen.": ["Page templates use this default color.", "Les modèles de pages utilisent cette couleur par défaut.", "Seitenvorlagen verwenden diese Standardfarbe.", "Las plantillas de página usan este color predeterminado."],
  "Tekstkleur knoplabels": ["Button label color", "Couleur du texte des boutons", "Farbe des Knopfetiketts", "Color de la etiqueta de botón"],
  "Knoptekst actief": ["Active button text", "Texte du bouton actif", "Aktiver Tastentext", "Texto del botón activo"],
  "Knoptekst inactief": ["Inactive button text", "Texte du bouton inactif", "Inaktiver Tastentext", "Texto del botón inactivo"],
  "Knopicoon actief": ["Active button icon", "Icône du bouton actif", "Aktives Tastensymbol", "Icono del botón activo"],
  "Knopicoon inactief": ["Inactive button icon", "Icône du bouton inactif", "Inaktives Tastensymbol", "Icono del botón inactivo"],
  "Kleur knopiconen": ["Button icon color", "Couleur des icônes des boutons", "Farbe des Tastensymbols", "Color de icono de botón"],
  "Icoon voor ⟦0⟧": ["Icon for ⟦0⟧", "Icône pour ⟦0⟧", "Icon für ⟦0⟧", "Icono para ⟦0⟧"],
  "IJsgrijs": ["Ice grey", "Gris glacier", "Eisgrau", "Hielo gris"],
  "Hemelsblauw": ["Sky blue", "Bleu ciel", "Himmelblau", "Cielo azul"],
  "Terugkeerpagina": ["Return page", "Page de retour", "Rückfahrtseite", "Página de regreso"],
  "Terugkeerpagina zonder herkomst": ["Return page when there is no previous page", "Page de retour sans page précédente", "Rückgabeseite, wenn keine vorherige Seite vorhanden ist", "Página de regreso cuando no hay página anterior"],
  "Terug naar herkomstpagina": ["Back to where you came from", "Retour à la page d’origine", "Zurück zum Ausgangspunkt", "Volver a la página de origen"],
  "Voor Terug naar herkomstpagina is paneelfirmware 0.3.190 of nieuwer nodig.": ["Returning to the screen you came from requires panel firmware 0.3.190 or later.", "Le retour à la page d’origine nécessite le micrologiciel 0.3.190 ou ultérieur.", "Für die Rückkehr zum Ausgangspunkt ist Firmware 0.3.190 oder neuer erforderlich.", "Volver a la página de origen requiere el firmware 0.3.190 o posterior."],
  "Apparaat toevoegen": ["Add device", "Ajouter un appareil", "Addiervorrichtung", "Agregar dispositivo"],
  "Weergavenaam": ["Display name", "Nom d’affichage", "Anzeigename", "Nombre para mostrar"],
  "Omhoog verplaatsen": ["Move up", "Déplacer vers le haut", "Steigen Sie nach oben", "Muévanse."],
  "Omlaag verplaatsen": ["Move down", "Déplacer vers le bas", "Nach unten verschieben", "Mover hacia abajo"],
  "Sleep om de volgorde te wijzigen": ["Drag to reorder", "Faites glisser pour réorganiser", "Ziehen, um die Reihenfolge zu ändern", "Arrastra para cambiar el orden"],
  "Het apparaatoverzicht vereist drie aangesloten knopmodules.": ["Device overviews require three connected button modules.", "La vue des appareils nécessite trois modules de boutons connectés.", "Geräteübersichten erfordern drei angeschlossene Tastenmodule.", "Las descripciones de dispositivos requieren tres módulos de botones conectados."],
  "Studio kon de plaatsing nog niet bevestigen. Controleer de actieve configuratie op het paneel.": ["Studio could not confirm the deployment yet. Check which configuration is active on the panel.", "Studio n’a pas encore pu confirmer le déploiement. Vérifiez la configuration active sur le panneau.", "Studio konnte die Bereitstellung noch nicht bestätigen. Überprüfen Sie, welche Konfiguration auf dem Panel aktiv ist.", "Studio aún no pudo confirmar el despliegue. Compruebe qué configuración está activa en el panel."],
  "Voor grotere apparaatoverzichten is paneelfirmware 0.3.196 of nieuwer nodig.": ["Larger device lists require panel firmware 0.3.196 or later.", "Les listes d’appareils plus longues nécessitent le micrologiciel 0.3.196 ou ultérieur.", "Größere Gerätelisten erfordern Panel-Firmware 0,3.196 oder höher.", "Las listas de dispositivos más grandes requieren firmware de panel 0.3.196 o posterior."],
  "Er zijn nog geen achtergronden voor dit schermformaat geüpload.": ["No backgrounds have been uploaded for this screen size yet.", "Aucun arrière-plan n’a encore été importé pour ce format d’écran.", "Für diese Bildschirmgröße wurden noch keine Hintergründe hochgeladen.", "Todavía no se han subido fondos para este tamaño de pantalla."],
  "Naar Achtergrondbeheer": ["Open Backgrounds settings", "Ouvrir les paramètres d’arrière-plan", "Hintergrundverwaltung öffnen", "Abrir la gestión de fondos"],
  "Terug naar je ontwerp": ["Back to your design", "Revenir à votre design", "Zurück zu deinem Design", "Volver a tu diseño"],
  "Achtergronden": ["Backgrounds", "Arrière-plans", "Hintergründe", "Fondos"],
  "Voor hoofdschermen en knopschermen": ["For main and button screens", "Pour écrans principaux et écrans de boutons", "für Haupt- und Knopfbildschirme", "Para pantallas principales y botones"],
  "Schermformaat": ["Screen size", "Taille de l’écran", "Bildschirmgröße", "Tamaño de la pantalla"],
  "Afbeeldingsbestand": ["Image file", "Fichier image", "Bilddatei", "Archivo de imagen"],
  "Bestand kiezen…": ["Choose file…", "Choisir un fichier…", "Datei auswählen…", "Elegir archivo…"],
  "Geen bestand gekozen": ["No file selected", "Aucun fichier sélectionné", "Keine Datei ausgewählt", "Ningún archivo seleccionado"],
  "Kies een ondersteund achtergrondbestand.": ["Choose a supported background file.", "Choisissez un fichier d’arrière-plan compatible.", "Wähle eine unterstützte Hintergrunddatei.", "Elige un archivo de fondo compatible."],
  "Afbeelding schalen": ["Image sizing", "Redimensionnement de l’image", "Bildskalierung", "Ajuste de imagen"],
  "Vullen": ["Fill", "Remplir", "Ausfüllen", "Rellenar"],
  "Passend maken": ["Fit", "Ajuster", "Einpassen", "Encajar"],
  "RGB565-voorbeeld": ["RGB565 preview", "Aperçu RGB565", "RGB565-Vorschau", "Vista previa RGB565"],
  "Opslaan in de achtergrondbibliotheek": ["Save to the background library", "Enregistrer dans la bibliothèque d’arrière-plans", "In der Hintergrundbibliothek speichern", "Guardar en la biblioteca de fondos"],
  "PNG en JPG importeren is beschikbaar in Studio Desktop.": ["PNG and JPG import is available in Studio Desktop.", "L’importation PNG et JPG est disponible dans Studio Desktop.", "Der Import von PNG und JPG ist in Studio Desktop verfügbar.", "La importación de PNG y JPG está disponible en Studio Desktop."],
  "Kies een leesbaar PNG- of JPG-bestand.": ["Choose a readable PNG or JPG file.", "Choisissez un fichier PNG ou JPG lisible.", "Wähle eine lesbare PNG- oder JPG-Datei.", "Elige un archivo PNG o JPG que se pueda leer."],
  "Achtergrondbestand": ["Background file", "Fichier d’arrière-plan", "Hintergrunddatei", "Archivo de fondo"],
  "Bytevolgorde voor RGB565": ["RGB565 byte order", "Ordre des octets RGB565", "Byte-Reihenfolge für RGB565", "Orden de bytes para RGB565"],
  "Er zijn nog geen achtergronden voor dit schermformaat geüpload.": ["No backgrounds have been uploaded for this screen size yet.", "Aucun arrière-plan n’a encore été importé pour ce format d’écran.", "Für diese Bildschirmgröße wurden noch keine Hintergründe hochgeladen.", "Todavía no se han subido fondos para este tamaño de pantalla."],
  "Achtergrond uploaden": ["Upload background", "Importer un arrière-plan", "Hintergrund hochladen", "Subir fondo"],
  "SVG uploaden": ["Upload SVG", "Importer un SVG", "SVG hochladen", "Subir SVG"],
  "RGB565 uploaden": ["Upload RGB565", "Importer un RGB565", "RGB565 hochladen", "Subir RGB565"],
  "Zelfstandige SVG, maximaal ⟦1⟧ KiB.": ["Self-contained SVG, up to ⟦1⟧ KiB.", "SVG autonome, ⟦1⟧ Kio maximum.", "Eigenständige SVG-Datei, maximal ⟦1⟧ KiB.", "SVG autónomo, máximo ⟦1⟧ KiB."],
  "Zonder header, rij voor rij vanaf linksboven.": ["No header, row by row from the top left.", "Sans en-tête, ligne par ligne depuis le coin supérieur gauche.", "Ohne Header, zeilenweise ab links oben.", "Sin cabecera, fila por fila desde la esquina superior izquierda."],
  "Exact ⟦1⟧ bytes": ["Exactly ⟦1⟧ bytes", "Exactement ⟦1⟧ octets", "Genau ⟦1⟧ Bytes", "Precisamente ⟦1⟧ bytes"],
  "Nog geen ⟦1⟧-achtergronden.": ["No ⟦1⟧ backgrounds yet.", "Aucun arrière-plan ⟦1⟧ pour le moment.", "Noch keine ⟦1⟧-Hintergründe.", "Todavía no hay fondos ⟦1⟧."],
  "Kies een .svg-bestand.": ["Choose an .svg file.", "Choisissez un fichier .svg.", "Wählen Sie eine .svg-Datei.", "Elija un archivo .svg."],
  "Kies een .rgb565-, .raw- of .bin-bestand.": ["Choose a .rgb565, .raw or .bin file.", "Choisissez un fichier .rgb565, .raw ou .bin.", "Wählen Sie eine .rgb565, .raw oder .bin Datei.", "Elija un archivo .rgb565, .raw o .bin."],
  "In gebruik": ["In use", "En cours d’utilisation", "In Gebrauch", "En uso"],
  "Kies een zelfstandige SVG tot 128 KiB, zonder scripts of externe afbeeldingen.": ["Choose a self-contained SVG up to 128 KiB, without scripts or external images.", "Choisissez un SVG autonome de 128 Kio maximum, sans scripts ni images externes.", "Wählen Sie eine in sich geschlossene SVG bis 128 KiB, ohne Skripte oder externe Bilder.", "Elija un SVG autocontenido hasta 128 KiB, sin scripts o imágenes externas."],
  "Het RGB565-bestand past niet exact op dit scherm.": ["The RGB565 file does not match the exact screen size.", "Le fichier RGB565 ne correspond pas exactement à la taille de l’écran.", "Die RGB565-Datei stimmt nicht mit der genauen Bildschirmgröße überein.", "El archivo RGB565 no coincide con el tamaño exacto de la pantalla."],
  "De achtergrondbibliotheek heeft geen opslagruimte meer.": ["The background library has no storage space left.", "La bibliothèque d’arrière-plans n’a plus d’espace disponible.", "Die Hintergrundbibliothek hat keinen Speicherplatz mehr.", "La biblioteca de fondo no tiene espacio de almacenamiento."],
  "Gebruik deze zijknopacties ook bij Hoofdscherm tonen": ["Use these side-button actions on an alternate main screen", "Utiliser ces actions latérales sur un écran principal alternatif", "Verwenden Sie diese Side-Button-Aktionen auf einem alternativen Hauptbildschirm", "Utilice estas acciones de botón lateral en una pantalla principal alternativa"],
  "Kies bijvoorbeeld Verlagen links en Verhogen rechts. De knopbalken blijven actief.": ["For example, choose Adjust with a negative step on the left and a positive step on the right. The button bars remain active.", "Choisissez par exemple Ajuster avec un pas négatif à gauche et positif à droite. Les barres de boutons restent actives.", "Wählen Sie beispielsweise Adjust mit einem negativen Schritt links und einem positiven Schritt rechts. Die Tastenleisten bleiben aktiv.", "Por ejemplo, elija Ajustar con un paso negativo en la izquierda y un paso positivo en la derecha. Las barras de botones permanecen activas."],
  "Gebruik apparaat-, Flow- of MQTT-acties op de zijknoppen van een alternatief hoofdscherm.": ["Use device, Flow or MQTT actions on the side buttons of an alternate main screen.", "Utilisez des actions d’appareil, de Flow ou MQTT sur les boutons latéraux d’un écran principal alternatif.", "Verwenden Sie Geräte-, Flow- oder MQTT-Aktionen an den Seitentasten eines alternativen Hauptbildschirms.", "Usar las acciones del dispositivo, Flow o MQTT en los botones laterales de una pantalla principal alternativa."],
  "Voor wisselende zijknopacties is paneelfirmware 0.3.163 of nieuwer nodig.": ["Contextual side buttons require panel firmware 0.3.163 or later.", "Les boutons latéraux contextuels requièrent le micrologiciel 0.3.163 ou ultérieur.", "Kontextuelle Seitentasten erfordern Panel-Firmware 0,3.163 oder höher.", "Los botones laterales contextuales requieren firmware de panel 0.3.163 o posterior."],
  "+ Rechthoek": ["+ Rectangle", "+ Rectangle", "+ Rechteck", "+ rectángulo"],
  "Rechthoek": ["Rectangle", "Rectangle", "Rechteck", "Rectángulo"],
  "Cirkel": ["Circle", "Cercle", "Kreis", "Círculo"],
  "Vulkleur": ["Fill colour", "Couleur de remplissage", "Füllfarbe", "Color de relleno"],
  "Cirkel": ["Circle", "Cercle", "Kreis", "Círculo"],
  "Onderdelen": ["Objects", "Objets", "Objekte", "Objetos"],
  "Hoekradius (px)": ["Corner radius (px)", "Rayon des angles (px)", "Eckenradius (px)", "Radio de esquina (px)"],
  "Ongeldige vulkleur.": ["Invalid fill colour.", "Couleur de remplissage invalide.", "Farbe der ungültigen Füllung.", "Color de relleno inválido."],
  "Gebruik 0–120 pixels voor de hoekradius.": ["Enter a corner radius from 0 to 120 pixels.", "Saisissez un rayon de 0 à 120 pixels.", "Geben Sie einen Eckradius von 0 bis 120 Pixel ein.", "Introduzca un radio de esquina de 0 a 120 píxeles."],
  "GitHub-toegang verwijderen": ["Remove GitHub access", "Supprimer l’accès GitHub", "GitHub-Zugriff entfernen", "Eliminar el acceso GitHub"],
  "De firmware-repository moet besloten zijn.": ["The firmware repository must be private.", "Le dépôt de micrologiciel doit être privé.", "Das Firmware-Repository muss privat sein.", "El repositorio de firmware debe ser privado."],
  "Kies een paneel met één tot drie knopmodules.": ["Choose a panel with one to three button modules.", "Choisissez un panneau avec un à trois modules de boutons.", "Wählen Sie ein Panel mit einem bis drei Tastenmodulen.", "Elija un panel con uno a tres módulos de botones."],
  "Kies een actieve paneelpagina.": ["Choose an enabled panel page.", "Choisissez une page active du panneau.", "Wählen Sie eine aktivierte Panel-Seite.", "Elija una página de panel habilitada."],
  "Paneelpagina": ["Panel page", "Page du panneau", "Panelseite", "Página del panel"],
  "Terugkeerknop": ["Return button", "Bouton de retour", "Rückgabetaste", "Botón de retorno"],
  "Kamerknop ⟦0⟧": ["Room button ⟦0⟧", "Bouton de pièce ⟦0⟧", "Zimmertaste ⟦0⟧", "Botón de habitación ⟦0⟧"],
  "Kamer overslaan": ["Skip room", "Ignorer la pièce", "Skip-Raum", "Saltear la habitación"],
  "Gemeten temperatuur · topic": ["Measured temperature topic", "Topic de température mesurée", "Thema gemessene Temperatur", "Tema de temperatura medido"],
  "Doeltemperatuur · topic": ["Target temperature topic", "Topic de température de consigne", "Thema Zieltemperatur", "Tema de temperatura objetivo"],
  "Temperatuur aanpassen · topic": ["Temperature adjustment topic", "Topic de réglage de température", "Thema Temperaturanpassung", "Tema de ajuste de temperatura"],
  "Berichtinhoud −": ["Decrease payload", "Message de diminution", "Verringerung der Nutzlast", "Disminución de la carga útil"],
  "Berichtinhoud +": ["Increase payload", "Message d’augmentation", "Erhöhung der Nutzlast", "Aumento de la carga útil"],
  "Geen thermostaat met een leesbare kamertemperatuur en instelbare doeltemperatuur gevonden.": ["No thermostat with a readable room temperature and an adjustable target was found.", "Aucun thermostat avec température ambiante lisible et consigne réglable n’a été trouvé.", "Es wurde kein Thermostat mit lesbarer Raumtemperatur und einstellbarem Target gefunden.", "No se encontró termostato con una temperatura ambiente legible y un objetivo ajustable."],
  "Kamerpagina’s toevoegen": ["Add room pages", "Ajouter les pages de pièces", "Raumseiten hinzufügen", "Añade páginas de la habitación"],
  "Koppel minimaal één kamer.": ["Connect at least one room.", "Associez au moins une pièce.", "Verbinden Sie mindestens ein Zimmer.", "Conecte al menos una habitación."],
  "Dit schabloon gebruikt drie knopmodules.": ["This template uses three button modules.", "Ce modèle utilise trois modules de boutons.", "Diese Vorlage verwendet drei Schaltflächenmodule.", "Esta plantilla utiliza tres módulos de botones."],
  "Kies een actieve pagina als hoofdmenu.": ["Choose an enabled page as the main menu.", "Choisissez une page active comme menu principal.", "Wählen Sie eine aktivierte Seite als Hauptmenü.", "Elija una página habilitada como el menú principal."],
  "Naar paneelpagina": ["Go to panel page", "Accéder à une page du panneau", "Zu einer Panel-Seite wechseln", "Ir a una página del panel"],
  "Kies een paneelpagina.": ["Choose a panel page.", "Choisissez une page du panneau.", "Wählen Sie eine Panel-Seite.", "Elija una página de panel."],
  "Kamerpagina’s toegevoegd. Gebruik Naar paneelpagina om Verwarming vanuit een andere pagina te openen.": ["Room pages added. Use Go to panel page to open Heating from another page.", "Pages de pièces ajoutées. Utilisez Accéder à une page du panneau pour ouvrir Chauffage depuis une autre page.", "Raumseiten hinzugefügt. Verwende „Zur Panelseite“, um die Heizung von einer anderen Seite aus zu öffnen.", "Se han añadido las páginas de las habitaciones. Usa «Ir a la página del panel» para abrir Calefacción desde otra página."],
  "De ontwerpbibliotheek is vol.": ["The design library is full.", "La bibliothèque de designs est pleine.", "Die Designbibliothek ist voll.", "La biblioteca de diseño está llena."],
  "Controleer op ondertekende firmware voor de besloten testgroep.": ["Check for signed firmware for the private test group.", "Rechercher un micrologiciel signé pour le groupe de test privé.", "Überprüfen Sie auf signierte Firmware für die private Testgruppe.", "Chequee por firmware firmado para el grupo de prueba privado."],
  "Zoek naar nieuwe firmware": ["Check for new firmware", "Rechercher un nouveau micrologiciel", "Suche nach neuer Firmware", "Comprobar nuevo firmware"],
  "Installeer nieuwe firmware op dit paneel na een Studio-update": ["Install new firmware on this panel after a Studio update", "Installer le nouveau micrologiciel sur ce panneau après une mise à jour de Studio", "Installieren Sie neue Firmware auf diesem Panel nach einem Studio-Update", "Instalar nuevo firmware en este panel después de una actualización de Studio"],
  "GitHub-toegang instellen": ["Configure GitHub access", "Configurer l’accès GitHub", "GitHub-Zugriff konfigurieren", "Configurar el acceso GitHub"],
  "GitHub-token met leestoegang": ["GitHub token with read access", "Jeton GitHub avec accès en lecture", "GitHub-Token mit Lesezugriff", "GitHub token con acceso de lectura"],
  "GitHub-toegang opslaan": ["Save GitHub access", "Enregistrer l’accès GitHub", "Speichern Sie GitHub-Zugriff", "Guardar acceso GitHub"],
  "Installeer firmware ⟦0⟧": ["Install firmware ⟦0⟧", "Installer le micrologiciel ⟦0⟧", "Firmware installieren ⟦0⟧", "Instalar firmware ⟦0⟧"],
  "Stel GitHub-toegang in om naar firmware te zoeken.": ["Configure GitHub access to check for firmware.", "Configurez l’accès GitHub pour rechercher un micrologiciel.", "Konfigurieren Sie GitHub-Zugriff, um nach Firmware zu suchen.", "Configurar el acceso GitHub para comprobar el firmware."],
  "Er is nog geen firmware uitgebracht op GitHub.": ["No firmware has been released on GitHub yet.", "Aucun micrologiciel n’a encore été publié sur GitHub.", "Es wurde noch keine Firmware auf GitHub veröffentlicht.", "Aún no se ha liberado firmware en GitHub."],
  "Op het paneel ⟦0⟧ · Op GitHub ⟦1⟧": ["On the panel ⟦0⟧ · On GitHub ⟦1⟧", "Sur le panneau ⟦0⟧ · Sur GitHub ⟦1⟧", "Auf dem Panel ⟦0⟧ · Auf GitHub ⟦1⟧", "En el panel ⟦0⟧ · En GitHub ⟦1⟧"],
  "Automatische update staat klaar": ["Automatic update pending", "Mise à jour automatique en attente", "Automatisches Update noch ausstehend", "Actualización automática pendiente"],
  "Firmware ⟦0⟧ wordt geïnstalleerd · ⟦1⟧%": ["Installing firmware ⟦0⟧ · ⟦1⟧%", "Installation du micrologiciel ⟦0⟧ · ⟦1⟧ %", "Installieren der Firmware ⟦0⟧ · ⟦1⟧%", "Instalación de firmware ⟦0⟧ · ⟦1⟧%"],
  "Firmware downloaden…": ["Downloading firmware…", "Téléchargement du micrologiciel…", "Herunterladen von Firmware…", "Descargando firmware…"],
  "GitHub controleren…": ["Checking GitHub…", "Vérification de GitHub…", "GitHub überprüfen…", "Revisando GitHub…"],
  "Ongeldig GitHub-toegangstoken.": ["Invalid GitHub access token.", "Jeton d’accès GitHub non valide.", "Invalid GitHub Zugriffs-Token.", "Acceso inválido GitHub token."],
  "GitHub gaf HTTP ⟦0⟧. Controleer het leestoken.": ["GitHub returned HTTP ⟦0⟧. Check the read token.", "GitHub a renvoyé HTTP ⟦0⟧. Vérifiez le jeton de lecture.", "GitHub gab HTTP ⟦0⟧ zurück. Überprüfen Sie das gelesene Token.", "GitHub regresó HTTP ⟦0⟧. Compruebe la ficha de lectura."],
  "GitHub is momenteel niet bereikbaar.": ["GitHub is currently unreachable.", "GitHub est actuellement inaccessible.", "GitHub ist derzeit nicht erreichbar.", "GitHub es actualmente inalcanzable."],
  "De nieuwste release moet precies één Studio-firmwarepakket bevatten.": ["The latest release must contain exactly one Studio firmware package.", "La dernière version doit contenir exactement un paquet de micrologiciel Studio.", "Die neueste Version muss genau ein Studio-Firmware-Paket enthalten.", "La última versión debe contener exactamente un paquete de firmware Studio."],
  "Het firmwarebestand op GitHub is onvolledig.": ["The firmware asset on GitHub is incomplete.", "Le fichier de micrologiciel sur GitHub est incomplet.", "Das Firmware-Asset auf GitHub ist unvollständig.", "El activo de firmware en GitHub es incompleto."],
  "Het firmwarepakket wijkt af van de GitHub-release.": ["The firmware package differs from the GitHub release.", "Le paquet de micrologiciel diffère de la version GitHub.", "Das Firmware-Paket unterscheidet sich vom GitHub-Release.", "El paquete de firmware difiere de la versión GitHub."],
  "De aangeboden versie is gewijzigd. Controleer opnieuw.": ["The offered version has changed. Check again.", "La version proposée a changé. Vérifiez à nouveau.", "Die angebotene Version hat sich geändert. Überprüfen Sie noch einmal.", "La versión ofrecida ha cambiado."],
  "Multimedia": ["Multimedia", "Multimédia", "Multimedia", "Multimedia"],
  "Kies een speler of TV. Blader linksonder door de apparaten.": ["Choose a player or TV. Browse devices with the bottom-left button.", "Choisissez un lecteur ou un téléviseur. Parcourez les appareils avec la touche en bas à gauche.", "Wählen Sie einen Player oder einen Fernseher. Durchsuchen Sie Geräte mit der unteren linken Taste.", "Elija un reproductor o TV. Examinar dispositivos con el botón inferior izquierda."],
  "Het grote scherm toont wat er speelt. Regel het volume met de knoppen naast het scherm.": ["The main display shows what is playing. Adjust the volume with the buttons beside the display.", "Le grand écran affiche le média en cours. Réglez le volume avec les touches de chaque côté.", "Das Hauptdisplay zeigt an, was abgespielt wird. Passen Sie die Lautstärke mit den Tasten neben dem Display an.", "La pantalla principal muestra lo que está jugando. Ajusta el volumen con los botones al lado de la pantalla."],
  "Blader met de knoppen naast het scherm. Druk op Afspelen om de gekozen favoriet te starten.": ["Browse using the buttons beside the display. Press Play to start the selected favorite.", "Parcourez les favoris avec les touches latérales. Appuyez sur Lecture pour lancer le favori sélectionné.", "Browsen Sie mit den Tasten neben dem Display und drücken Sie Play, um den ausgewählten Favoriten zu starten.", "Examinar usando los botones al lado de la pantalla. Pulse Jugar para iniciar el favorito seleccionado."],
  "Druk op een compatibele speler om die te koppelen of los te maken.": ["Press a compatible player to link or unlink it.", "Appuyez sur un lecteur compatible pour le grouper ou le dissocier.", "Drücken Sie einen kompatiblen Player, um ihn zu verlinken oder zu entlinken.", "Presione a un jugador compatible para conectarlo o desenlazarlo."],
  "Speelt": ["Playing", "En cours", "Spielen", "Jugar"],
  "Gepauzeerd": ["Paused", "En pause", "Angehalten", "Pausa"],
  "Aanzetten": ["Turn on", "Allumer", "Einschalten", "Encender"],
  "Uitzetten": ["Turn off", "Éteindre", "Abschalten", "Apagar"],
  "Favorieten": ["Favorites", "Favoris", "Favoriten", "Favoritos"],
  "Groep ⟦0⟧": ["Group ⟦0⟧", "Groupe ⟦0⟧", "Gruppe ⟦0⟧", "Grupo ⟦0⟧"],
  "Koppelen": ["Pair", "Associer", "Koppeln", "Vincular"],
  "Ontkoppelen": ["Unlink", "Dissocier", "Verknüpfung aufheben", "Desvincular"],
  "Multimediabeheer": ["Multimedia management", "Gestion multimédia", "Multimedia-Verwaltung", "Gestión multimedia"],
  "Kies spelers en tv’s wanneer je dit sjabloon op een paneelpagina gebruikt.": ["Choose players and TVs when using this template on a panel page.", "Choisissez les lecteurs et téléviseurs lorsque vous utilisez ce modèle sur une page du panneau.", "Wählen Sie Player und Fernseher aus, wenn Sie diese Vorlage auf einer Panel-Seite verwenden.", "Elija jugadores y televisores cuando use esta plantilla en una página de panel."],
  "Status ophalen…": ["Reading status…", "Lecture de l’état…", "Lesestatus…", "Estado de lectura…"],
  "Status onbekend": ["Status unknown", "État inconnu", "Status unbekannt", "Estado desconocido"],
  "Volume afwisselend zachter en harder": ["Alternate volume down and up", "Alterner baisse et hausse du volume", "Abwechselnd leiser und lauter", "Alternar bajar y subir el volumen"],
  "Bij afwisselend volume gaat het geluid eerst zachter. Laat los en houd dezelfde knop binnen één seconde opnieuw ingedrukt om van richting te wisselen.": ["Alternating volume starts by turning the sound down. Release and hold the same button again within one second to reverse direction.", "Le volume baisse d’abord. Relâchez puis maintenez à nouveau le même bouton dans la seconde pour changer de sens.", "Die Lautstärke sinkt zuerst. Loslassen und dieselbe Taste innerhalb einer Sekunde erneut gedrückt halten, um die Richtung zu wechseln.", "Primero baja el volumen. Suelta y vuelve a mantener pulsado el mismo botón en un segundo para cambiar de dirección."],
  "Standaard voor alle spelers": ["Default for all players", "Par défaut pour tous les lecteurs", "Standard für alle Player", "Predeterminado para todos los reproductores"],
  "Luidspreker (audio)": ["Speaker (audio)", "Enceinte audio", "Lautsprecher (Audio)", "Altavoz (audio)"],
  "Televisie (video)": ["TV (video)", "Téléviseur (vidéo)", "Fernseher (Video)", "Televisor (vídeo)"],
  "Volumegolven": ["Volume waves", "Ondes de volume", "Lautstärkewellen", "Ondas de volumen"],
  "Groepsaanduiding": ["Group badge", "Indicateur de groupe", "Gruppenanzeige", "Indicador de grupo"],
  "Kop van de kamerlijst": ["Room list header", "En-tête de la liste des pièces", "Kopf der Raumliste", "Encabezado de la lista de habitaciones"],
  "Kamer koppelen": ["Link room", "Associer une pièce", "Raum verbinden", "Vincular habitación"],
  "Vorige kamer": ["Previous room", "Pièce précédente", "Vorheriger Raum", "Habitación anterior"],
  "Volgende kamer": ["Next room", "Pièce suivante", "Nächster Raum", "Habitación siguiente"],
  "Vorige favoriet": ["Previous favourite", "Favori précédent", "Vorheriger Favorit", "Favorito anterior"],
  "Standaard voor kamergroepen": ["Default for room groups", "Par défaut pour les groupes de pièces", "Standard für Raumgruppen", "Predeterminado para grupos de habitaciones"],
  "Eigen iconen voor koppelen en ontkoppelen vereisen paneelfirmware 0.3.371 of nieuwer.": ["Custom link and unlink icons require panel firmware 0.3.371 or later.", "Les icônes de liaison et de dissociation personnalisées nécessitent le micrologiciel 0.3.371 ou ultérieur.", "Eigene Symbole zum Verbinden und Trennen erfordern Panel-Firmware 0.3.371 oder neuer.", "Los iconos personalizados para vincular y desvincular requieren el firmware 0.3.371 o posterior."],
  "Kamers koppelen": ["Group rooms", "Grouper les pièces", "Gruppenräume", "Habitaciones de grupo"],
  "Gekoppeld aan": ["Grouped with", "Groupé avec", "Gruppiert mit", "Grupos con"],
  "Los": ["Ungrouped", "Dissocié", "Nicht gruppiert", "Sin agrupar"],
  "Vorig favoriet": ["Previous favorite", "Favori précédent", "Früherer Favorit", "Anterior favorito"],
  "Volgende favoriet": ["Next favorite", "Favori suivant", "Nächster Favorit", "Siguiente favorito"],
  "Sonos woonkamer": ["Living room Sonos", "Sonos salon", "Wohnzimmer Sonos", "Sala de estar Sonos"],
  "Sonos keuken": ["Kitchen Sonos", "Sonos cuisine", "Küchen-Sonos", "Cocina Sonos"],
  "TV woonkamer": ["Living room TV", "TV du salon", "Wohnzimmer TV", "Sala de estar TV"],
  "TV slaapkamer": ["Bedroom TV", "TV de la chambre", "Schlafzimmer TV", "Habitación TV"],
  "Kies een lamp met een knop onder het scherm. Een oplichtend lampicoon betekent dat de lamp aan staat.": ["Choose a light using a button below the display. A glowing bulb means the light is on.", "Choisissez une lampe avec une touche sous l’écran. Une ampoule lumineuse indique que la lampe est allumée.", "Wählen Sie ein Licht mit einem Knopf unter dem Display. Eine glühende Glühbirne bedeutet, dass das Licht an ist.", "Elija una luz usando un botón debajo de la pantalla. Una bombilla brillante significa que la luz está encendida."],
  "Druk op Aan / uit om de lamp om te schakelen. Met de blauwe en oranje knop naast het scherm bedien je de gekozen instelling.": ["Press Power to toggle the light. Use the blue and orange buttons beside the display to adjust the selected setting.", "Appuyez sur Marche / arrêt pour allumer ou éteindre la lampe. Utilisez les touches bleue et orange à côté de l’écran pour modifier le réglage sélectionné.", "Drücken Sie Power, um das Licht zu schalten. Verwenden Sie die blauen und orangenen Tasten neben dem Display, um die ausgewählte Einstellung anzupassen.", "Presione Power para cambiar la luz. Utilice los botones azules y naranjas al lado de la pantalla para ajustar el ajuste seleccionado."],
  "Wittint": ["White tone", "Teinte du blanc", "Weißton", "Tono blanco"],
  "Verzadiging": ["Saturation", "Saturation", "Sättigung", "Saturación"],
  "Kies een kamer onder het scherm. Gebruik Volgende of Vorige om door de kamers te bladeren.": ["Choose a room using a button below the display. Use Next or Previous to browse rooms.", "Choisissez une pièce avec une touche sous l’écran. Utilisez Suivant ou Précédent pour parcourir les pièces.", "Wählen Sie einen Raum mit einer Schaltfläche unterhalb des Displays, verwenden Sie Next oder Previous, um Räume zu durchsuchen.", "Elija una habitación usando un botón debajo de la pantalla. Use Siguiente o Anterior para navegar por las habitaciones."],
  "Stel de doeltemperatuur in met de blauwe en oranje zijknoppen. Onder het scherm staan de beschikbare standen voor deze kamer.": ["Adjust the target temperature with the blue and orange side buttons. The modes available for this room are shown below the display.", "Réglez la température de consigne avec les touches latérales bleue et orange. Les modes disponibles dans cette pièce s’affichent sous l’écran.", "Passen Sie die Zieltemperatur mit den blauen und orangenen Seitentasten an. Die für diesen Raum verfügbaren Modi werden unterhalb des Displays angezeigt.", "Ajuste la temperatura del objetivo con los botones laterales azul y naranja. Los modos disponibles para esta habitación se muestran debajo de la pantalla."],
  "Verwarmingsbeheer": ["Heating management", "Gestion du chauffage", "Heizungsmanagement", "Gestión de la calefacción"],
  "Kies bij het plaatsen een thermostaat per kamer.": ["Choose one thermostat per room when adding the page.", "Choisissez un thermostat par pièce lors de l’ajout de la page.", "Wählen Sie einen Thermostat pro Raum, wenn Sie die Seite hinzufügen.", "Elija un termostato por habitación cuando añada la página."],
  "Kamer toevoegen": ["Add room", "Ajouter une pièce", "Raum hinzufügen", "Agregar habitación"],
  "Kies een thermostaat": ["Choose a thermostat", "Choisir un thermostat", "Wählen Sie einen Thermostat", "Elija un termostato"],
  "Standen (maximaal ⟦0⟧)": ["Modes (up to ⟦0⟧)", "Modes (⟦0⟧ maximum)", "Modi (bis ⟦0⟧)", "Modos (hasta ⟦0⟧)"],
  "Kies een temperatuurbron": ["Choose a temperature source", "Choisir une source de température", "Wählen Sie eine Temperaturquelle", "Elija una fuente de temperatura"],
  "Kies een beschikbare verwarmingsstand.": ["Choose an available heating mode.", "Choisissez un mode de chauffage disponible.", "Wählen Sie einen verfügbaren Heizmodus.", "Elija un modo de calefacción disponible."],
  "Eco": ["Eco", "Éco", "Ökoökosystem", "Eco"],
  "Schema": ["Schedule", "Programme", "Zeitplan", "Cuadro"],
  "Handmatig": ["Manual", "Manuel", "Handbuch", "Manual"],
  "Vandaag zie je de minimum- en maximumtemperatuur en zes weergegevens.": ["Today shows the high and low temperatures plus six weather readings.", "Aujourd’hui affiche les températures minimale et maximale et six données météo.", "Heute zeigt die hohen und niedrigen Temperaturen plus sechs Wetterwerte.", "Hoy muestra las altas y bajas temperaturas más seis lecturas del tiempo."],
  "Vergelijk vanaf vandaag vijf dagen. Elke balk loopt van de minimum- tot de maximumtemperatuur op dezelfde schaal.": ["Compare five days starting today. Each bar spans the low and high temperatures on the same scale.", "Comparez cinq jours à partir d’aujourd’hui. Chaque barre relie les températures minimale et maximale sur une échelle commune.", "Vergleichen Sie fünf Tage ab heute. Jeder Balken überspannt die niedrigen und hohen Temperaturen auf der gleichen Skala.", "Compare cinco días a partir de hoy. Cada bar abarca las bajas y altas temperaturas en la misma escala."],
  "Voorspelling": ["Forecast", "Prévisions", "Prognose", "Previsión"],
  "Buienradar": ["Rain radar", "Radar de pluie", "Regenradar", "Rase de lluvia"],
  "Voorbeeld": ["Example", "Exemple", "Beispiel", "Ejemplo"],
  "De balkjes tonen met voorbeeldgegevens hoe hard het de komende twee uur regent.": ["The bars use sample data to show rain intensity for the next two hours.", "Les barres illustrent l’intensité des pluies pour les deux prochaines heures avec des données d’exemple.", "Die Balken verwenden Probendaten, um die Regenintensität für die nächsten zwei Stunden anzuzeigen.", "Las barras utilizan datos de muestra para mostrar intensidad de lluvia durante las próximas dos horas."],
  "⟦0⟧ schakelt de voorbeeldlampen uit.": ["⟦0⟧ switches off the example lights.", "⟦0⟧ éteint les lampes de l’exemple.", "⟦0⟧ schaltet die Beispielleuchten aus.", "⟦0⟧ apaga las luces de ejemplo."],
  "⟦0⟧ schakelt de voorbeeldlampen aan.": ["⟦0⟧ switches on the example lights.", "⟦0⟧ allume les lampes de l’exemple.", "⟦0⟧ schaltet die Beispielleuchten ein.", "⟦0⟧ enciende las luces de ejemplo."],
  "Wakker": ["Wake up", "Se lever", "Wach auf", "Despierta."],
  "Afwezig": ["Away", "Absent", "Auswärts", "Ausente"],
  "Aanwezig": ["At home", "Présent", "Zu Hause", "En casa"],
  "Volume −": ["Volume −", "Volume −", "Volumen −", "Volumen -"],
  "Volume +": ["Volume +", "Volume +", "Volumen +", "Volumen +"],

  "Enkelklik": ["Single click", "Clic simple", "Einfacher Klick", "Solo clic"],
  "Visuele voorbeelden": ["Visual examples", "Exemples visuels", "Interaktive Beispiele", "Ejemplos interactivos"],
  "Radiator": ["Radiator", "Radiateur", "Heizkörper", "Radiador"],
  "Probeer de knoppen zelf!": ["Try the buttons yourself!", "Essayez les boutons !", "Probieren Sie die Buttons selbst aus!", "Pruebe los botones usted mismo!"],
  "Dit interactieve voorbeeld laat zien hoe je Button+ kunt gebruiken. Je kunt het ontwerp volledig zelf nabouwen met de schermen, knoppen en acties van Button+ Studio.": ["This interactive example shows how you can use Button+. You can recreate the entire design yourself with Button+ Studio’s screens, buttons and actions.", "Cet exemple interactif montre comment utiliser Button+. Vous pouvez recréer vous-même l’ensemble du modèle avec les écrans, les boutons et les actions de Button+ Studio.", "Dieses interaktive Beispiel zeigt, wie Sie Button+ verwenden können. Sie können das gesamte Design selbst mit den Bildschirmen, Schaltflächen und Aktionen von Button+ Studio erstellen.", "Este ejemplo interactivo muestra cómo puede utilizar Button+. Puede recrear todo el diseño con pantallas, botones y acciones de Button+ Studio."],
  "Hoofdmenu": ["Main menu", "Menu principal", "Hauptmenü", "Menú principal"],
  "Je bent terug in het hoofdmenu.": ["You are back at the main menu.", "Vous êtes revenu au menu principal.", "Sie sind wieder im Hauptmenü.", "Estás de vuelta en el menú principal."],
  "Radio": ["Radio", "Radio", "Radio", "Radio"],
  "Lampen": ["Lights", "Lumières", "Lichter", "Luces"],
  "Helderheid": ["Brightness", "Luminosité", "Helligkeit", "Brillante"],
  "Minder licht": ["Dim lights", "Baisser la lumière", "Dimmlichter", "Atenuar luces"],
  "Meer licht": ["Brighter", "Augmenter la lumière", "heller", "Más brillante"],
  "Koeler": ["Cooler", "Plus frais", "Kühler", "Más guay"],
  "Warmer": ["Warmer", "Plus chaud", "Wärmer", "Más cálido"],
  "Vandaag": ["Today", "Aujourd’hui", "Heute", "Hoy"],
  "Morgen": ["Tomorrow", "Demain", "Morgen", "Mañana"],

  "Apparaten": ["Devices", "Appareils", "Geräte", "Dispositivos"],
  "Alleen waarde": ["Value only", "Valeur seule", "Nur Wert", "Solo valor"],
  "Kies een apparaatwaarde": ["Choose a device reading", "Choisir une valeur d’appareil", "Wählen Sie ein Device Reading", "Elija una lectura del dispositivo"],
  "Er zijn geen leesbare Homey-apparaatwaarden.": ["No readable Homey device values are available.", "Aucune valeur d’appareil Homey lisible n’est disponible.", "Es sind keine lesbaren Homey-Gerätewerte verfügbar.", "No hay valores legibles de dispositivo Homey disponibles."],
  "Indeling": ["Layout", "Disposition", "Layout", "- ¿Qué?"],
  "Voorgesteld": ["Suggested", "Suggéré", "Vorgeschlagen", "Sugerencias"],
  "Indeling toevoegen": ["Add layout", "Ajouter le modèle", "Layout hinzufügen", "Agregar diseño"],
  "Voorbeeld hoofdscherm": ["Main display preview", "Aperçu de l’écran principal", "Hauptanzeigevorschau", "Vista previa de la pantalla principal"],
  "Meetwaarden": ["Readings", "Mesures", "Lesungen", "Lecturas"],
  "Niveaus": ["Levels", "Niveaux", "Niveaus", "Niveles"],
  "Status en signalen": ["Status and indicators", "État et indicateurs", "Status und Indikatoren", "Situación e indicadores"],
  "Apparaatsjablonen": ["Device templates", "Modèles d’appareils", "Gerätevorlagen", "Plantillas de dispositivo"],
  "CO₂-meting": ["CO₂ reading", "Mesure de CO₂", "CO2-Ablesung", "CO2 reading"],
  "Tracktitel": ["Track title", "Titre du morceau", "Tracktitel", "Título de la pista"],
  "Er is geen geschikte bronwaarde beschikbaar voor dit sjabloon.": ["No suitable source is available for this template.", "Aucune source compatible n’est disponible pour ce modèle.", "Für dieses Template steht keine geeignete Quelle zur Verfügung.", "No hay una fuente adecuada disponible para esta plantilla."],
  "Kies een bron voor elk verplicht veld.": ["Choose a source for each required field.", "Choisissez une source pour chaque champ obligatoire.", "Wählen Sie eine Quelle für jedes erforderliche Feld.", "Elija una fuente para cada campo requerido."],
  "Thermostaat": ["Thermostat", "Thermostat", "Thermostat", "Termostato"],
  "Stroom nu": ["Power now", "Puissance actuelle", "Jetzt Power Now", "Poder ahora"],
  "Energie openen": ["Open energy", "Ouvrir Énergie", "Offene Energie", "Energía abierta"],
  "Overzicht": ["Overview", "Vue d’ensemble", "Übersicht", "Sinopsis"],
  "Huisverbruik": ["Home usage", "Consommation maison", "Heimnutzung", "Uso del hogar"],
  "Laden": ["Charging", "En charge", "Gebühren", "Carga"],
  "Stand-by": ["Standby", "En veille", "Standby", "En espera"],
  "Accukleur laag": ["Low battery colour", "Couleur de batterie basse", "Niedrige Batteriefarbe", "Color de batería bajo"],
  "Accukleur midden": ["Mid battery colour", "Couleur de batterie moyenne", "mittlere Batteriefarbe", "Color de la batería media"],
  "Accukleur hoog": ["High battery colour", "Couleur de batterie haute", "Hohe Batteriefarbe", "Color de batería alto"],
  "Laag accupeil (%)": ["Low battery level (%)", "Niveau de batterie bas (%)", "Niedriger Batteriestand (%)", "Nivel bajo de batería (%)"],
  "Midden accupeil (%)": ["Mid battery level (%)", "Niveau de batterie moyen (%)", "mittlerer Batteriestand (%)", "Nivel medio de la batería (%)"],
  "Hoog accupeil (%)": ["High battery level (%)", "Niveau de batterie haut (%)", "Hoher Batteriestand (%)", "Alto nivel de batería (%)"],
  "Kies drie oplopende accupercentages tussen 0 en 100.": ["Choose three ascending battery percentages between 0 and 100.", "Choisissez trois pourcentages de batterie croissants entre 0 et 100.", "Wählen Sie drei aufsteigende Batterieprozentsätze zwischen 0 und 100.", "Elija tres porcentajes de batería ascendente entre 0 y 100."],
  "Ontladen": ["Discharging", "En décharge", "Entladen", "Desplazamiento"],
  "In rust": ["Idle", "En veille", "Inaktiv", "Inactivo"],
  "Wacht op zon": ["Waiting for solar", "En attente de soleil", "Warten auf Solar", "Esperando por energía solar"],
  "Teruglevering": ["Grid export", "Injection réseau", "Netzausfuhr", "Exportación de rejas"],
  "Energiebeheer": ["Energy Management", "Gestion de l’énergie", "Energiemanagement", "Gestión de energía"],
  "Laadpaalvermogen": ["EV charger power", "Puissance de la borne", "Ladeleistung von EV", "Potencia del cargador EV"],
  "Kies een aparte vermogenssensor voor de laadpaal.": ["Select a separate power sensor for the EV charger.", "Choisissez un capteur de puissance distinct pour la borne.", "Wählen Sie einen separaten Leistungssensor für das EV-Ladegerät.", "Seleccione un sensor de potencia separado para el cargador EV."],
  "Automatisch via Energie": ["Automatic via Energy", "Automatique via Énergie", "Automatisch über Energie", "Automóvil a través de Energía"],
  "Netvermogensbron": ["Grid power source", "Source de puissance réseau", "Netzstromquelle", "Fuente de energía rígida"],
  "Kies je actuele stroomafname en teruglevering": ["Select your current grid import and export", "Choisissez la puissance actuelle soutirée et injectée sur le réseau", "Wähle deinen aktuellen Netzbezug und deine Einspeisung", "Selecciona la potencia actual de consumo e inyección en la red"],
  "Kies een vermogenssensor": ["Select a power sensor", "Choisir un capteur de puissance", "Wählen Sie einen Power Sensor", "Seleccione un sensor de potencia"],
  "Kies een geldige netvermogensbron.": ["Select a valid grid power source.", "Choisissez une source de puissance réseau valide.", "Wählen Sie eine gültige Netzstromquelle.", "Seleccione una fuente de alimentación de red válida."],
  "Negatief vermogen is netafname": ["Negative power means grid import", "Une puissance négative indique un prélèvement", "Negativer Strom bedeutet Netzimport", "Potencia negativa significa importación de cuadrícula"],
  "Netafname": ["Grid import", "Prélèvement réseau", "Netzeinfuhr", "Importación de rejas"],
  "Prijs nu": ["Current tariff", "Prix actuel", "Aktueller Tarif", "Tasa actual"],
  "Actueel vermogen": ["Current power", "Puissance actuelle", "Stromstärke", "Potencia actual"],
  "Vandaag geladen": ["Charged today", "Chargée aujourd’hui", "Heute aufgeladen", "Cargado hoy"],
  "Vandaag ontladen": ["Discharged today", "Déchargée aujourd’hui", "Heute entladen", "Hoy descargado"],
  "Laden pauzeren": ["Pause charging", "Pause charge", "Pausenaufladung", "Carga de pausa"],
  "Ontladen pauzeren": ["Pause discharge", "Pause décharge", "Unterbrechungsentladung", "Descargo de pausa"],
  "Zonne-installatie toevoegen": ["Add solar installation", "Ajouter une installation solaire", "Solaranlage hinzufügen", "Agregar instalación solar"],
  "Geef iedere zonne-installatie een naam.": ["Name each solar installation.", "Nommez chaque installation solaire.", "Nennen Sie jede Solaranlage.", "Nombra cada instalación solar."],
  "Kies unieke bronnen voor de zonnepanelen.": ["Select distinct solar sources.", "Choisissez des sources solaires distinctes.", "Wählen Sie verschiedene Solarquellen.", "Seleccione distintas fuentes solares."],
  "Kies het actuele vermogen van je zonnepanelen": ["Select the current power output of your solar panels", "Choisissez la puissance actuelle de vos panneaux solaires", "Wähle die aktuelle Leistung deiner Solarmodule", "Selecciona la potencia actual de tus paneles solares"],
  "Opwek nu": ["Current output", "Production actuelle", "Stromausgang", "Producción actual"],
  "Opwek vandaag": ["Generated today", "Production du jour", "Heute erzeugt", "Generado hoy"],
  "Laadmodus": ["Charging mode", "Mode de charge", "Lademodus", "Modo de carga"],
  "Laadvermogen": ["Charging power", "Puissance de charge", "Ladestrom", "Potencia de carga"],
  "Deze sessie": ["This session", "Cette session", "Diese Sitzung", "Este período de sesiones"],
  "Zonneladen": ["Solar charging", "Charge solaire", "Solaraufladung", "Carga solar"],
  "Boost 2 uur": ["2-hour boost", "Boost 2 h", "2-Stunden-Boost", "2 horas de impulso"],
  "Kies Accu, Zonnepanelen of Laadpaal voor details. De cijfers en instellingen zijn voorbeelden.": ["Choose Battery, Solar panels or EV charger for details. Readings and controls are simulated.", "Choisissez Batterie, Panneaux solaires ou Borne de recharge pour les détails. Les mesures et commandes sont simulées.", "Wählen Sie Batterie, Solarmodule oder EV-Ladegerät für Details, Messwerte und Steuerungen werden simuliert.", "Elija batería, paneles solares o cargador EV para detalles. Se simulan lecturas y controles."],
  "Probeer de knoppen onder het scherm. Kies Terug om terug te gaan.": ["Try the buttons below the screen. Choose Back to go back.", "Essayez les boutons sous l’écran. Choisissez Retour pour revenir.", "Probieren Sie die Schaltflächen unter dem Bildschirm aus. Wählen Sie Zurück, um zurück zu gehen.", "Pruebe los botones debajo de la pantalla. Elija Volver para volver."],
  "Woonkamer openen": ["Open living room", "Ouvrir le salon", "Offenes Wohnzimmer", "Sala de estar abierta"],
  "Bedien de TV direct of open de verwarming, lampen of radio van de woonkamer.": ["Switch the TV directly, or open the living room heating, lights or radio.", "Commandez directement la TV ou ouvrez le chauffage, l’éclairage ou la radio du salon.", "Schalten Sie den Fernseher direkt oder öffnen Sie die Heizung, das Licht oder das Radio des Wohnzimmers.", "Cambiar la TV directamente, o abrir la sala de estar calefacción, luces o radio."],
  "Zonnepanelen": ["Solar panels", "Panneaux solaires", "Solarpaneele", "Paneles solares"],
  "Naar huis": ["To the house", "Vers la maison", "Zum Haus", "A la casa"],
  "Voorbeeldwaarden": ["Example readings", "Valeurs d’exemple", "Beispielwerte", "Lecturas de ejemplo"],
  "Voorbeeld met voorbeeldwaarden": ["Preview with example readings", "Aperçu avec des valeurs d’exemple", "Vorschau mit Beispiellesungen", "Vista previa con lecturas de ejemplo"],
  "Energiestroom": ["Power flow", "Flux de puissance", "Leistungsfluss", "Flujo de energía"],
  "Gordijnpositie": ["Blind position", "Position du store", "Blindstellung", "Posición ciega"],
  "Luchtkwaliteit": ["Air quality", "Qualité de l’air", "Luftqualität", "Calidad del aire"],
  "Nu speelt": ["Now playing", "En cours de lecture", "Jetzt spielen", "Ahora juegas"],
  "Gemeten temperatuur": ["Measured temperature", "Température mesurée", "Gemessene Temperatur", "Temperatura asegurada"],
  "Doeltemperatuur": ["Target temperature", "Température de consigne", "Zieltemperatur", "Temperatura de destino"],
  "Verwarming actief": ["Heating active", "Chauffage actif", "Heizaktiv", "Calefacción activa"],
  "Gemeten": ["Measured", "Mesurée", "Gemessen", "Medida"],
  "Doel": ["Target", "Consigne", "Ziel", "Meta"],
  "Verwarmt": ["Heating", "Chauffe", "Heizung", "Calefacción"],
  "Koelt": ["Cooling", "Refroidit", "Kühlung", "Enfriamiento"],
  "Verwarming uit": ["Heating off", "Chauffage arrêté", "Abwärmen", "Calefacción"],
  "Eerste meetpunt": ["First meter", "Premier compteur", "erster Meter", "Primer metro"],
  "Tweede meetpunt": ["Second meter", "Deuxième compteur", "zweiter Meter", "Segundo medidor"],
  "Stroomrichting omkeren": ["Reverse flow direction", "Inverser le sens du flux", "Rückströmungsrichtung", "Dirección de flujo inversa"],
  "Bewegingsstatus": ["Movement status", "État du mouvement", "Bewegungsstatus", "Situación de los movimientos"],
  "Gaat open": ["Opening", "Ouverture", "Öffnung", "Apertura"],
  "Gaat dicht": ["Closing", "Fermeture", "Schließen", "Cierre"],
  "Staat stil": ["Stopped", "À l’arrêt", "Angehalten", "Deténganse."],
  "Goed": ["Good", "Bon", "Gut", "Bien."],
  "Let op": ["Elevated", "Élevé", "erhöht", "Elevado"],
  "Ventileren": ["Ventilate", "Aérer", "Belüftung", "Ventilar"],
  "Veel CO₂": ["High CO₂", "CO₂ élevé", "Hohes CO2", "Alto CO2"],
  "Grens ⟦0⟧ (ppm)": ["Threshold ⟦0⟧ (ppm)", "Seuil ⟦0⟧ (ppm)", "Schwellenwert ⟦0⟧ (ppm)", "Umbral ⟦0⟧ (ppm)"],
  "Artiest": ["Artist", "Artiste", "Künstler", "Artista"],
  "Afspeeltijd": ["Elapsed time", "Temps écoulé", "Verstrichene Zeit", "Tiempo transcurrido"],
  "Trackduur": ["Track duration", "Durée du titre", "Gleisdauer", "Duración del seguimiento"],
  "Afspeelvoortgang": ["Playback progress", "Progression de la lecture", "Fortschritte bei der Wiedergabe", "Progresos en la recuperación"],
  "Kies verschillende bronwaarden voor de verplichte velden.": ["Choose distinct source values for the required fields.", "Choisissez des valeurs sources différentes pour les champs obligatoires.", "Wählen Sie unterschiedliche Quellwerte für die erforderlichen Felder.", "Elija valores de origen distintos para los campos requeridos."],
  "Accu’s": ["Batteries", "Batteries", "Batterien", "Baterías"],
  "Accubron": ["Battery source", "Source des batteries", "Batteriequelle", "Fuente de la batería"],
  "Kies een totaalsensor": ["Choose a total sensor", "Choisir un capteur global", "Wählen Sie einen Gesamtsensor", "Elija un sensor total"],
  "Totaal accuvermogen": ["Total battery power", "Puissance totale des batteries", "Gesamtbatterieleistung", "Potencia total de la batería"],
  "Totaal laadvermogen": ["Total charging power", "Puissance totale de charge", "Gesamtladeleistung", "Potencia de carga total"],
  "Totaal laadpercentage": ["Total battery level", "Niveau global des batteries", "Gesamtbatterieverbrauch", "Nivel total de batería"],
  "Aparte bron voor ontladen": ["Separate discharge sensor", "Capteur de décharge distinct", "Separater Entladungssensor", "Sensor de descarga separado"],
  "Negatief vermogen is laden": ["Negative power means charging", "Une puissance négative indique la charge", "Negativer Strom bedeutet Aufladen", "El poder negativo significa carga"],
  "Accu laden": ["Battery charging", "Charge batteries", "Batterieaufladung", "Carga de batería"],
  "Kies geldige bronnen voor het accutotaal.": ["Select valid sources for the battery total.", "Choisissez des sources valides pour le total des batteries.", "Wählen Sie gültige Quellen für die Gesamtbatterie aus.", "Seleccione fuentes válidas para el total de la batería."],
  "Voor energiedetails is paneelfirmware 0.3.156 of nieuwer nodig.": ["Energy details require panel firmware 0.3.156 or later.", "Les détails énergétiques nécessitent le micrologiciel 0.3.156 ou ultérieur.", "Energiedetails erfordern Panel-Firmware 0.3.156 oder höher.", "Los detalles de energía requieren firmware de panel 0.3.156 o posterior."],
  "Maak een paneelknop vrij voor de energiedetails.": ["Free a panel button for energy details.", "Libérez une touche du panneau pour les détails énergétiques.", "Kosten Sie einen Panel-Button für Energiedetails.", "Gratis un botón de panel para detalles de energía."],
  "Accuniveau": ["Battery level", "Niveau de batterie", "Batteriestand", "Nivel de batería"],
  "Overige meetwaarde": ["Other reading", "Autre mesure", "Sonstige Lesungen", "Otras lecturas"],
  "Segmenten": ["Segments", "Segments", "Segmente", "Segmentos"],
  "Halve boog": ["Semicircle", "Demi-cercle", "Halbkreis", "Semicírculo"],
  "Oplopende balkjes": ["Rising bars", "Barres ascendantes", "Steigende Balken", "Barritas de ensueño"],
  "Kies twee tot acht kleurpunten van de eerste balk (0%) tot de laatste balk (100%).": ["Choose two to eight colour points from the first bar (0%) to the last bar (100%).", "Choisissez deux à huit points de couleur de la première barre (0 %) à la dernière (100 %).", "Wählen Sie zwei bis acht Farbpunkte vom ersten Balken (0%) bis zum letzten Balken (100%).", "Elija dos a ocho puntos de color de la primera barra (0%) a la última barra (100%)."],
  "Luidsprekergolven": ["Speaker waves", "Ondes du haut-parleur", "Speakerwellen", "Olas de altavoz"],
  "Draaiknop": ["Volume dial", "Bouton rotatif", "Volumenwahl", "Esfera de volumen"],
  "Volumeliniaal": ["Volume scale", "Échelle de volume", "Volumenskala", "Escala de volumen"],
  "Volumemarkering": ["Volume marker", "Repère de volume", "Volumenmarkierung", "Marcador de volumen"],
  "De volumemarkering moet binnen de grenzen liggen.": ["The volume marker must be within the limits.", "Le repère de volume doit être compris entre les limites.", "Die Lautstärke-Markierung muss innerhalb der Grenzen liegen.", "El marcador de volumen debe estar dentro de los límites."],
  "Terug naar de leveranciersversie": ["Return to vendor firmware", "Revenir au micrologiciel du fabricant", "Zur Hersteller-Firmware zurückkehren", "Volver al firmware del fabricante"],
  "Button+ Studio installeren via USB": ["Install Button+ Studio via USB", "Installer Button+ Studio par USB", "Button+ Studio über USB installieren", "Instalar Button+ Studio por USB"],
  "Open Studio Desktop → Configuratie → Firmware → Firmware herstellen en sluit het paneel aan met een USB-datakabel.": ["Open Studio Desktop → Configuration → Firmware → Restore firmware and connect the panel with a USB data cable.", "Ouvrez Studio Desktop → Configuration → Micrologiciel → Restaurer le micrologiciel et branchez le panneau avec un câble USB de données.", "Öffne Studio Desktop → Konfiguration → Firmware → Firmware wiederherstellen und schließe das Panel mit einem USB-Datenkabel an.", "Abre Studio Desktop → Configuración → Firmware → Restaurar firmware y conecta el panel con un cable USB de datos."],
  "USB-paneelback-up terugzetten": ["Restore USB panel backup", "Restaurer une sauvegarde USB du panneau", "USB-Panel-Backup wiederherstellen", "Restaurar una copia USB del panel"],
  "Paneelfirmware gecontroleerd": ["Panel firmware checked", "Micrologiciel du panneau vérifié", "Panel-Firmware geprüft", "Firmware del panel comprobado"],
  "Geïnstalleerd ⟦0⟧ · vereist ⟦1⟧ of nieuwer": ["Installed ⟦0⟧ · requires ⟦1⟧ or later", "Version installée ⟦0⟧ · version requise ⟦1⟧ ou ultérieure", "Installiert ⟦0⟧ · benötigt ⟦1⟧ oder neuer", "Instalado ⟦0⟧ · requiere ⟦1⟧ o posterior"],
  "Voor sommige panelen staat geen firmwareversie in deze back-up. Studio controleert de ondersteuning bij het plaatsen.": ["This backup omits the firmware version for some panels. Studio checks compatibility when you deploy.", "Cette sauvegarde omet la version du micrologiciel de certains panneaux. Studio vérifie la compatibilité au moment du déploiement.", "Bei einigen Panels fehlt die Firmware-Version in diesem Backup. Studio prüft die Kompatibilität beim Übertragen.", "Esta copia omite la versión de firmware de algunos paneles. Studio comprueba la compatibilidad al aplicar el diseño."],
  "Bevat paneelontwerpen, kleuren en eigen iconen.": ["Includes panel designs, colours and custom icons.", "Comprend les modèles des panneaux, les couleurs et les icônes personnalisées.", "Enthält Panel-Designs, Farben und eigene Symbole.", "Incluye diseños de panel, colores e iconos personalizados."],
  "Firmware herstellen": ["Restore firmware", "Restaurer le micrologiciel", "Firmware wiederherstellen", "Restaurar firmware"],
  "Open Studio Desktop → Configuratie → Firmware → Firmware herstellen. Sluit je Button+-paneel aan met een USB-datakabel.": ["Open Studio Desktop → Configuration → Firmware → Restore firmware. Connect your Button+ panel with a USB data cable.", "Ouvrez Studio Desktop → Configuration → Micrologiciel → Restaurer le micrologiciel. Branchez votre panneau Button+ avec un câble USB de données.", "Öffnen Sie Studio Desktop → Konfiguration → Firmware → Firmware wiederherstellen. Schließe dein Button+-Panel mit einem USB-Datenkabel an.", "Abrir Studio Desktop → Configuración → Firmware → Restaurar firmware. Conecta tu panel Button+ con un cable de datos USB."],
  "Stap ⟦0⟧": ["Step ⟦0⟧", "Palier ⟦0⟧", "Schritt ⟦0⟧", "Paso ⟦0⟧"],
  "Vulbalk": ["Level bar", "Barre de niveau", "Leerstand", "Barra de nivel"],
  "Verkeerslicht": ["Traffic light", "Feu tricolore", "Verkehrsampel", "Luz de tráfico"],
  "Aftellen": ["Countdown", "Compte à rebours", "Countdown", "Cuenta atrás"],
  "Ondergrens": ["Lower limit", "Limite inférieure", "Untere Grenze", "Límite inferior"],
  "Bovengrens": ["Upper limit", "Limite supérieure", "Obere Grenze", "Límite superior"],
  "Verkeerslicht op exacte waarden": ["Traffic light by exact value", "Feu tricolore par valeur exacte", "Ampel nach exaktem Wert", "Luz de tráfico por valor exacto"],
  "Aantal kleuren": ["Number of colours", "Nombre de couleurs", "Anzahl der Farben", "Número de colores"],
  "Kleur ⟦0⟧": ["Colour ⟦0⟧", "Couleur ⟦0⟧", "Farbe ⟦0⟧", "Color ⟦0⟧"],
  "Bronwaarde": ["Source value", "Valeur source", "Quellenwert", "Valor fuente"],
  "Vul per kleur een unieke bronwaarde in.": ["Enter a distinct source value for each colour.", "Saisissez une valeur source distincte pour chaque couleur.", "Geben Sie für jede Farbe einen eindeutigen Quellwert ein.", "Introduzca un valor de fuente distinto para cada color."],
  "Statusstip": ["Status dot", "Voyant de statut", "Statuspunkt", "Punto de estado"],
  "Voor gekleurde icoonregels is paneelfirmware 0.3.72 of nieuwer nodig.": ["Coloured icon rules require panel firmware 0.3.72 or later.", "Les règles d’icône en couleur nécessitent le micrologiciel 0.3.72 ou ultérieur.", "Farbige Symbolregeln erfordern Panel-Firmware 0.3.72 oder höher.", "Las reglas de iconos de colores requieren firmware de panel 0.3.72 o posterior."],
  "Grens gemiddeld": ["Medium threshold", "Seuil moyen", "Mittlere Schwelle", "Nivel medio"],
  "Grens hoog": ["High threshold", "Seuil élevé", "Hoher Schwellenwert", "Alto umbral"],
  "Totale duur (optioneel)": ["Total duration (optional)", "Durée totale (facultative)", "Gesamtlaufzeit (fakultativ)", "Duración total (opcional)"],
  "Laagste bereik": ["Lowest range", "Plage inférieure", "Geringster Bereich", "Alcance más bajo"],
  "Vanaf": ["From", "À partir de", "von", "Desde"],
  "Vanaf (%)": ["From (%)", "À partir de (%)", "Ab (%)", "De (%)"],
  "Gebruik oplopende accugrenzen boven 0% en tot en met 100%.": ["Use increasing battery thresholds above 0% and up to 100%.", "Utilisez des seuils de batterie croissants au-dessus de 0 % et jusqu’à 100 %.", "Verwenden Sie steigende Batterieschwellen über 0% und bis zu 100%.", "Usar umbrales de batería crecientes por encima del 0% y hasta el 100%."],
  "Kies per waardebereik de weergave.": ["Choose the appearance for each value range.", "Choisissez l’affichage de chaque plage de valeurs.", "Wählen Sie das Aussehen für jeden Wertebereich.", "Elija la apariencia para cada rango de valor."],
  "Kies de weergave per toestand.": ["Choose the appearance for each state.", "Choisissez l’affichage de chaque état.", "Wählen Sie das Aussehen für jeden Staat.", "Elige la apariencia para cada estado."],
  "Ongeldige weergaveregel.": ["Invalid display rule.", "Règle d’affichage non valide.", "Ungültige Anzeigeregel.", "Regla de visualización inválida."],
  "Gebruik oplopende ondergrenzen voor de waarderegels.": ["Use increasing lower bounds for value rules.", "Utilisez des limites inférieures croissantes pour les règles de valeur.", "Verwenden Sie steigende Untergrenzen für Werteregeln.", "Usar límites inferiores crecientes para reglas de valor."],
  "De bovengrens moet hoger zijn dan de ondergrens.": ["The upper limit must be greater than the lower limit.", "La limite supérieure doit dépasser la limite inférieure.", "Die obere Grenze muss größer als die untere Grenze sein.", "El límite superior debe ser mayor que el límite inferior."],
  "Van het slot": ["Unlocked", "Déverrouillé", "Entsperrt", "Desbloqueado"],
  "Naar het net": ["To the grid", "Vers le réseau", "An das Netz", "A la rejilla"],
  "Uit het net": ["From the grid", "Depuis le réseau", "Aus dem Netz", "De la rejilla"],
  "Geen uitwisseling": ["No exchange", "Aucun échange", "Kein Austausch", "No hay cambio"],
  "In balans": ["Balanced", "Équilibré", "Ausgewogen", "Saldo"],
  "Negatief": ["Negative", "Négatif", "Negativ", "Negativo"],
  "Positief": ["Positive", "Positif", "Positiv", "Positivo"],
  "Resterend": ["Remaining", "Restant", "Verbleibend", "Permaneciendo"],
  "Stijgend": ["Rising", "En hausse", "Steigend", "Levantamiento"],
  "Dalend": ["Falling", "En baisse", "Fallen", "Cayendo"],
  "Gelijk": ["Unchanged", "Stable", "Unverändert", "Sin cambios"],
  "Trendgrafiek": ["Trend chart", "Graphique de tendance", "Trendkurve", "Gráfico de tendencias"],
  "Toont maximaal 24 recente metingen. Vereist paneelfirmware 0.3.130 of nieuwer.": ["Shows up to 24 recent readings. Requires panel firmware 0.3.130 or later.", "Affiche jusqu’à 24 mesures récentes. Nécessite le micrologiciel du panneau 0.3.130 ou ultérieur.", "Zeigt bis zu 24 aktuelle Messwerte an. Erfordert Panel-Firmware 0,3.130 oder höher.", "Se presenta hasta 24 lecturas recientes. Requiere firmware de panel 0.3.130 o posterior."],
  "Ongeldig trendgrafiekvak.": ["Invalid trend chart area.", "Zone du graphique de tendance non valide.", "Ungültiger Trend Chart Bereich.", "Área de gráfico de tendencia inválida."],
  "Voor een trendgrafiek is paneelfirmware 0.3.130 of nieuwer nodig.": ["A trend chart requires panel firmware 0.3.130 or later.", "Un graphique de tendance nécessite le micrologiciel 0.3.130 ou ultérieur.", "Ein Trendchart erfordert Panel-Firmware 0,3.130 oder höher.", "Un gráfico de tendencia requiere firmware de panel 0.3.130 o posterior."],
  "Voor een vulbalk is paneelfirmware 0.3.72 of nieuwer nodig.": ["A level bar requires panel firmware 0.3.72 or later.", "Une barre de niveau nécessite le micrologiciel 0.3.72 ou ultérieur.", "Eine Levelleiste erfordert Panel-Firmware 0,3.72 oder höher.", "Una barra de nivel requiere firmware de panel 0.3.72 o posterior."],
  "Plaats je ontwerp opnieuw om de tijdserver toe te passen. Vereist paneelfirmware 0.3.129 of nieuwer.": ["Place your design again to apply the time server. Requires panel firmware 0.3.129 or later.", "Déployez de nouveau la composition pour appliquer le serveur horaire. Nécessite le firmware 0.3.129 ou ultérieur.", "Platzieren Sie Ihr Design erneut, um den Zeitserver anzuwenden. Erfordert Panel-Firmware 0.3.129 oder höher.", "Coloque su diseño de nuevo para aplicar el servidor de tiempo. Requiere firmware de panel 0.3.129 o posterior."],
  "Laat het veld leeg als Studio Desktop de tijd moet leveren.": ["Leave the field empty for Studio Desktop to supply the time.", "Laissez le champ vide pour que Studio Desktop fournisse l’heure.", "Lassen Sie das Feld für Studio Desktop leer, um die Zeit anzugeben.", "Deje el campo vacío para Studio Desktop para suministrar el tiempo."],
  "Laat het veld leeg als Homey de tijd moet leveren.": ["Leave the field empty for Homey to supply the time.", "Laissez le champ vide pour que Homey fournisse l’heure.", "Lassen Sie das Feld für Homey leer, um die Zeit anzugeben.", "Deje el campo vacío para Homey para suministrar el tiempo."],
  "Verder": ["Continue", "Continuer", "Weiter", "Continuar"],
  "Voor dit icoon is paneelfirmware 0.3.⟦0⟧ of nieuwer nodig.": ["This icon requires panel firmware 0.3.⟦0⟧ or newer.", "Cette icône nécessite le micrologiciel du panneau 0.3.⟦0⟧ ou version ultérieure.", "Dieses Symbol erfordert Panel-Firmware 0.3.⟦0⟧ oder neuer.", "Este icono requiere firmware de panel 0.3.⟦0⟧ o nuevo."],
  "Meer kleurverzadiging": ["More colour saturation", "Plus de saturation", "Mehr Farbsättigung", "Más saturación de color"],
  "Minder kleurverzadiging": ["Less colour saturation", "Moins de saturation", "Weniger Farbsättigung", "Menos saturación de color"],
  "Kleurverzadiging": ["Colour saturation", "Saturation des couleurs", "Farbsättigung", "Saturación de color"],
  "Dicht": ["Close", "Fermer", "Schließen", "Cerrar"],
  "Open": ["Open", "Ouvrir", "Öffnen", "Abrir"],
  "Knopmodule vanuit apparaat": ["Button module from device", "Module de boutons depuis un appareil", "Tastenmodul aus Gerät erstellen", "Crear módulo de botones desde un dispositivo"],
  "Knopindeling": ["Button assignment", "Affectation des boutons", "Tastenbelegung", "Asignación de botones"],
  "Compatibiliteit": ["Compatibility", "Compatibilité", "Kompatibilität", "Compatibilidad"],
  "De Button+ Studio-firmware is uitsluitend geschikt voor Button+ V2 en voor Button+ V1 met de V1 to V2 Base PCB Upgrade.": ["The Button+ Studio firmware is only compatible with Button+ V2 and Button+ V1 fitted with the V1 to V2 Base PCB Upgrade.", "Le micrologiciel Button+ Studio est uniquement compatible avec le Button+ V2 et le Button+ V1 équipé de la carte V1 to V2 Base PCB Upgrade.", "Die Button+ Studio-Firmware ist ausschließlich mit Button+ V2 und Button+ V1 mit der V1 to V2 Base PCB Upgrade-Platine kompatibel.", "El firmware de Button+ Studio solo es compatible con Button+ V2 y con Button+ V1 equipado con la placa V1 to V2 Base PCB Upgrade."],
  "Homey-integratie": ["Homey integration", "Intégration Homey", "Homey Integration", "Integración Homey"],
  "Homey is een product van Athom B.V. Bij koppeling met Homey gebruikt Studio de Homey Apps SDK en Homey Web API om gekozen apparaten en variabelen uit te lezen en ingestelde acties en Flows uit te voeren.": ["Homey is a product of Athom B.V. When connected to Homey, Studio uses the Homey Apps SDK and Homey Web API to read selected devices and variables and run configured actions and Flows.", "Homey est un produit d’Athom B.V. Une fois connecté à Homey, Studio utilise le SDK Homey Apps et l’API Web Homey pour lire les appareils et variables sélectionnés et exécuter les actions et Flows configurés.", "Homey ist ein Produkt von Athom B.V. Wenn es mit Homey verbunden ist, verwendet Studio das Homey Apps SDK und die Homey Web API, um ausgewählte Geräte und Variablen zu lesen und konfigurierte Aktionen und Flüsse auszuführen.", "Homey es un producto de Athom B.V. Al conectarse a Homey, Studio utiliza el Homey Apps SDK y Homey Web API para leer dispositivos y variables seleccionados y ejecutar acciones y flujos configurados."],
  "De Homey-app kan Buienalarm als optionele weerbron gebruiken wanneer die app op Homey is geïnstalleerd.": ["The Homey app can use Buienalarm as an optional weather source when it is installed on Homey.", "L’application Homey peut utiliser Buienalarm comme source météo facultative lorsque cette application est installée sur Homey.", "Die Homey-App kann Buienalarm als optionale Wetterquelle verwenden, wenn sie auf Homey installiert ist.", "La aplicación Homey puede utilizar Buienalarm como una fuente meteorológica opcional cuando se instala en Homey."],
  "Over Button+ Studio": ["About Button+ Studio", "À propos de Button+ Studio", "Über Button+ Studio", "Acerca de Button+ Studio"],
  "Ronald Wijnsema ontwikkelde Button+ en zette de officiële website op. Button+ Studio is een onafhankelijk project dat voortbouwt op het Button+-platform.": ["Ronald Wijnsema developed Button+ and set up the official website. Button+ Studio is an independent project built on the Button+ platform.", "Ronald Wijnsema a développé Button+ et créé son site officiel. Button+ Studio est un projet indépendant qui s’appuie sur la plateforme Button+.", "Ronald Wijnsema entwickelte Button+ und richtete die offizielle Website ein. Button+ Studio ist ein unabhängiges Projekt, das auf der Button+-Plattform basiert.", "Ronald Wijnsema desarrolló Button+ y estableció el sitio web oficial. Button+ Studio es un proyecto independiente construido en la plataforma Button+."],
  "Mathijs Tieleman en Raimond Kollman hebben Button+ Studio geschreven en beiden de software getest.": ["Mathijs Tieleman and Raimond Kollman wrote Button+ Studio and both tested the software.", "Mathijs Tieleman et Raimond Kollman ont écrit Button+ Studio et ont tous deux testé le logiciel.", "Mathijs Tieleman und Raimond Kollman schrieben Button+ Studio und beide testeten die Software.", "Mathijs Tieleman y Raimond Kollman escribieron Button+ Studio y ambos probaron el software."],
  "Testers": ["Testers", "Testeurs", "Testerinnen und Tester", "Equipo de pruebas"],
  "Bedankt dat jullie Button+ Studio hebben getest.": ["Thank you for testing Button+ Studio.", "Merci d’avoir testé Button+ Studio.", "Danke, dass ihr Button+ Studio getestet habt.", "Gracias por probar Button+ Studio."],
  "Officiële Button+-website": ["Official Button+ website", "Site officiel de Button+", "Offizielle Button+ Website", "Web oficial Button+"],
  "Contact en ondersteuning": ["Contact and support", "Contact et assistance", "Kontakt und Support", "Contacto y apoyo"],
  "Vragen over Button+ Studio? Mail het Studio-team. Voor hulp met Homey kun je terecht op de supportpagina van Homey.": ["Questions about Button+ Studio? Email the Studio team. For help with Homey, visit the Homey support page.", "Une question sur Button+ Studio ? Écrivez à l’équipe Studio. Pour obtenir de l’aide avec Homey, consultez la page d’assistance Homey.", "Fragen zu Button+ Studio? E-Mail an das Studio-Team. Für Hilfe bei Homey besuchen Sie die Homey Support-Seite.", "Preguntas sobre Button+ Studio? Envíe por correo electrónico al equipo Studio. Para obtener ayuda con Homey, visite la página de soporte Homey."],
  "Homey-support": ["Homey support", "Assistance Homey", "Homey Unterstützung", "Soporte Homey"],
  "Bibliotheken en licenties": ["Libraries and licenses", "Bibliothèques et licences", "Bibliotheken und Lizenzen", "Bibliotecas y licencias"],
  "Open een onderdeel om de bijbehorende licentieteksten en copyrightvermeldingen te lezen.": ["Expand a component to read its license texts and copyright notices.", "Développez un composant pour lire ses licences et mentions de droits d’auteur.", "Erweitern Sie eine Komponente, um ihre Lizenztexte und Urheberrechtshinweise zu lesen.", "Ampliar un componente para leer sus textos de licencia y avisos de copyright."],
  "Gebruik hier MQTT voor externe waarden en acties.": ["Use MQTT here for external values and actions.", "Utilisez MQTT ici pour les valeurs et actions externes.", "Verwenden Sie MQTT hier für externe Werte und Aktionen.", "Utilice MQTT aquí para valores y acciones externas."],
  "Opslaan werkt de lijst met externe MQTT-servers bij.": ["Saving updates the list of external MQTT servers.", "L’enregistrement met à jour la liste des serveurs MQTT externes.", "Speichern aktualisiert die Liste der externen MQTT-Server.", "Guardar actualizaciones de la lista de servidores MQTT externos."],
  "Voer de installatiecode in die op het paneel staat.": ["Enter the installation code shown on the panel.", "Saisissez le code d’installation affiché sur le panneau.", "Geben Sie den auf dem Bildschirm angezeigten Installationscode ein.", "Introduzca el código de instalación mostrado en el panel."],
  "De installatiecode is onjuist of verlopen. Druk twee keer kort op CONFIG voor een nieuwe code.": ["The installation code is incorrect or expired. Press CONFIG twice briefly for a new code.", "Le code d’installation est incorrect ou a expiré. Appuyez deux fois brièvement sur CONFIG pour obtenir un nouveau code.", "Der Installationscode ist falsch oder abgelaufen. Drücken Sie CONFIG zweimal kurz für einen neuen Code.", "El código de instalación es incorrecto o expirado. Presione CONFIG dos veces brevemente para un nuevo código."],
  "Opnieuw verbinden": ["Reconnect", "Reconnecter", "Erneut verbinden", "Reconectar"],
  "Paneel opnieuw verbinden": ["Reconnect panel", "Reconnecter le panneau", "Anschlussscheibe", "Panel de reconexión"],
  "Druk twee keer kort op CONFIG op het paneel.": ["Press CONFIG twice briefly on the panel.", "Appuyez deux fois brièvement sur CONFIG sur le panneau.", "Drücke zweimal kurz auf CONFIG am Panel.", "Presione CONFIG dos veces brevemente en el panel."],
  "Je opgeslagen ontwerp blijft beschikbaar om opnieuw te plaatsen.": ["Your saved design stays available to deploy again.", "Vous pouvez redéployer votre composition enregistrée.", "Ihr gespeichertes Design bleibt verfügbar, um es wieder bereitzustellen.", "Su diseño guardado permanece disponible para desplegar de nuevo."],
  "Controleer het IP-adres en vul de installatiecode van vijf tekens in.": ["Check the IP address and enter the five-character installation code.", "Vérifiez l’adresse IP et saisissez le code d’installation à cinq caractères.", "Prüfe die IP-Adresse und gib den fünfstelligen Installationscode ein.", "Revise la dirección IP e introduzca el código de instalación de cinco caracteres."],
  "Paneel opnieuw verbinden…": ["Reconnecting panel…", "Reconnexion du panneau…", "Wiederzuschaltungspanel…", "Panel de reconexión…"],
  "Paneel opnieuw verbonden.": ["Panel reconnected.", "Panneau reconnecté.", "Panel wieder verbunden.", "Panel reconectado."],
  "De koppeling is ingesteld. Het paneel staat nog op pauze.": ["Pairing is set up. The panel is still paused.", "Le jumelage est configuré. Le panneau est toujours en pause.", "Das Pairing ist eingerichtet. Das Panel ist immer noch angehalten.", "Se establece la parrilla, el panel todavía se detiene."],
  "Installatiecode op het paneel": ["Installation code on the panel", "Code d’installation affiché sur le panneau", "Installationscode auf dem Panel", "Código de instalación en el panel"],
  "Het paneel toont een installatiecode van vijf tekens.": ["The panel shows a five-character installation code.", "Le panneau affiche un code d’installation à cinq caractères.", "Das Panel zeigt einen fünfstelligen Installationscode.", "El panel muestra un código de instalación de cinco caracteres."],
  "Laat het paneel via HTTP verbinden.": ["Connect the panel over HTTP.", "Connectez le panneau via HTTP.", "Verbinden Sie das Panel über HTTP.", "Conecta el panel sobre HTTP."],
  "HTTP inschakelen": ["Enable HTTP", "Activer HTTP", "HTTP aktivieren", "HTTP Hable"],
  "Documentatie": ["Documentation", "Documentation", "Dokumentation", "Documentación"],
  "Snelstartgids": ["Quick Start", "Guide de démarrage", "Schnellstart", "Inicio rápido"],
  "Gebruikershandleiding": ["User Guide", "Guide utilisateur", "Benutzerhandbuch", "Guía del usuario"],
  "Ontwikkelaarsreferentie (Engels)": ["Developer Reference (English)", "Référence développeur (anglais)", "Developer Reference (Englisch)", "Referencia del desarrollador (en inglés)"],
  "Terug naar Info": ["Back to Info", "Retour aux informations", "Zurück zu Info", "Volver a Info"],
  "Documentatie wordt geladen…": ["Loading documentation…", "Chargement de la documentation…", "Ladedokumentation…", "Cargando documentación…"],
  "Homey reageert niet.": ["Homey did not respond.", "Homey ne répond pas.", "Homey antwortete nicht.", "Homey no respondió."],
  "Studio maakt zelf een account aan in de MQTT Server-app op deze Homey.": ["Studio creates its own account in the MQTT Server app on this Homey.", "Studio crée son propre compte dans l’application MQTT Server sur ce Homey.", "Studio erstellt ein eigenes Konto in der MQTT Server App auf diesem Homey.", "Studio crea su propia cuenta en la aplicación MQTT Server en este Homey."],
  "Verbinden met MQTT Server": ["Connect to MQTT Server", "Se connecter à MQTT Server", "Verbindung zum MQTT Server", "Conectarse a MQTT Server"],
  "MQTT-verbinding gestart.": ["MQTT connection started.", "Connexion MQTT lancée.", "Die MQTT-Verbindung wurde gestartet.", "La conexión MQTT comenzó."],
  "Wacht tot Button+ Studio verbonden is met de MQTT Server-app.": ["Wait for Button+ Studio to connect to the MQTT Server app.", "Attendez que Button+ Studio se connecte à l’application MQTT Server.", "Warten Sie, bis sich Button+ Studio mit der MQTT Server App verbindet.", "Espere a que Button+ Studio se conecte a la aplicación MQTT Server."],
  "De MQTT Server-app geeft geen geldige gebruikerslijst terug.": ["The MQTT Server app did not return a valid user list.", "L’application MQTT Server n’a pas renvoyé une liste d’utilisateurs valide.", "Die MQTT Server App hat keine gültige Benutzerliste zurückgegeben.", "La aplicación MQTT Server no devolvió una lista de usuarios válida."],
  "De MQTT-gebruikersnaam van Studio is al in gebruik.": ["Studio’s MQTT username is already in use.", "Le nom d’utilisateur MQTT de Studio est déjà utilisé.", "Der MQTT-Benutzername von Studio wird bereits verwendet.", "El nombre de usuario MQTT de Studio ya está en uso."],
  "Installeer de MQTT Server-app op deze Homey.": ["Install the MQTT Server app on this Homey.", "Installez l’application MQTT Server sur ce Homey.", "Installieren Sie die MQTT Server App auf diesem Homey.", "Instala la aplicación MQTT Server en este Homey."],
  "De MQTT Server-app geeft geen geldige MQTT-poort terug.": ["The MQTT Server app did not return a valid port.", "L’application MQTT Server n’a pas renvoyé de port valide.", "Die MQTT Server App hat keinen gültigen Port zurückgegeben.", "La aplicación MQTT Server no devolvió un puerto válido."],
  "MQTT-server voor panelen": ["MQTT server for panels", "Serveur MQTT des panneaux", "MQTT-Server für Panels", "Servidor MQTT para paneles"],
  "MQTT Server-app op Homey": ["MQTT Server app on Homey", "Application MQTT Server sur Homey", "MQTT Server App auf Homey", "Aplicación MQTT Server en Homey"],
  "Je hebt geen extra servers nodig voor de verbinding met je panelen.": ["You do not need additional servers to connect to your panels.", "Aucun serveur supplémentaire n’est nécessaire pour connecter vos panneaux.", "Sie benötigen keine zusätzlichen Server, um sich mit Ihren Panels zu verbinden.", "No necesita servidores adicionales para conectarse a sus paneles."],
  "Het paneelabonnement op de MQTT-server is geweigerd.": ["The MQTT server rejected the panel subscription.", "Le serveur MQTT a refusé l’abonnement des panneaux.", "Der MQTT-Server lehnte das Panel-Abonnement ab.", "El servidor MQTT rechazó la suscripción del panel."],
  "Werkgeheugen bij laatste meting": ["Memory at last sample", "Mémoire lors de la dernière mesure", "Speicher bei der letzten Probe", "Memoria en la última muestra"],
  "Piekgeheugen sinds processtart": ["Peak memory since process start", "Pic de mémoire depuis le démarrage du processus", "Peak Memory seit Beginn des Prozesses", "Memoria de pico desde el inicio del proceso"],
  "Gebruikte JavaScript-heap": ["JavaScript heap used", "Mémoire du tas JavaScript utilisée", "JavaScript Heap wird verwendet", "Jabón de JavaScript usado"],
  "Je kunt ook via Meer → Apps → Button+ Studio → tandwiel Homey-appdiagnostiek naar de ontwikkelaar sturen.": ["You can also send Homey app diagnostics from More → Apps → Button+ Studio → settings.", "Vous pouvez également envoyer le diagnostic Homey via Plus → Apps → Button+ Studio → paramètres.", "Sie können auch Homey-App-Diagnose von More → Apps → Button+ Studio → Einstellungen senden.", "También puede enviar diagnósticos de aplicación Homey desde Más → Aplicaciones → Button+ Studio → Ajustes."],
  "Diagnostiekrapport": ["Diagnostics report", "Rapport de diagnostic", "Diagnosebericht", "Informe de diagnóstico"],
  "Bekijk of deel wat Studio zelf heeft vastgelegd.": ["View or share the events recorded by Studio.", "Consultez ou partagez les événements enregistrés par Studio.", "Sehen oder teilen Sie die von Studio aufgezeichneten Ereignisse.", "Vea o comparta los eventos registrados por Studio."],
  "Gebeurtenissen bekijken": ["View events", "Afficher les événements", "Veranstaltungen ansehen", "Ver eventos"],
  "Diagnostiek downloaden": ["Download diagnostics", "Télécharger le diagnostic", "Download Diagnose", "Descargar diagnóstico"],
  "Delen met de ontwikkelaar": ["Share with the developer", "Partager avec le développeur", "Teilen mit dem Entwickler", "Compartir con el desarrollador"],
  "Diagnostiek wissen": ["Clear diagnostics", "Effacer le diagnostic", "Klare Diagnose", "Diagnósticos claros"],
  "⟦0⟧ vastgelegde gebeurtenissen": ["⟦0⟧ recorded events", "⟦0⟧ événements enregistrés", "⟦0⟧ aufgezeichnete Ereignisse", "Eventos registrados en ⟦0⟧"],
  "Diagnostiek kon niet blijvend worden opgeslagen.": ["Diagnostics could not be saved permanently.", "Le diagnostic n’a pas pu être enregistré durablement.", "Die Diagnose konnte nicht dauerhaft gespeichert werden.", "Los diagnósticos no pueden ser salvados permanentemente."],
  "Er zijn nog geen gebeurtenissen.": ["No events have been recorded yet.", "Aucun événement n’a encore été enregistré.", "Es wurden noch keine Ereignisse aufgezeichnet.", "Todavía no se han registrado eventos."],
  "Dit wist het opgeslagen logboek.": ["This clears the saved log.", "Cette action efface le journal enregistré.", "Dadurch wird das gespeicherte Protokoll gelöscht.", "Esto aclara el registro guardado."],
  "Als uitgebreide logging aanstaat, begint Studio direct een nieuw logboek.": ["If detailed logging is enabled, Studio immediately starts a new log.", "Si la journalisation détaillée est activée, Studio commence immédiatement un nouveau journal.", "Wenn eine detaillierte Protokollierung aktiviert ist, startet Studio sofort ein neues Protokoll.", "Si está habilitado el registro detallado, Studio inicia inmediatamente un nuevo registro."],
  "Diagnostiek gewist.": ["Diagnostics cleared.", "Diagnostic effacé.", "Diagnose gelöscht.", "Diagnósticos aclarados."],
  "Download het rapport, open een e-mail en voeg het JSON-bestand toe. Je verstuurt de e-mail zelf.": ["Download the report, open an email and attach the JSON file. Send the email yourself.", "Téléchargez le rapport, ouvrez un e-mail et joignez le fichier JSON. Envoyez vous-même le message.", "Laden Sie den Bericht herunter, öffnen Sie eine E-Mail und fügen Sie die JSON-Datei an.", "Descargue el informe, abra un correo electrónico y adjunte el archivo JSON. Envíe el correo electrónico usted mismo."],
  "E-mail openen": ["Open email", "Ouvrir la messagerie", "Offene Email", "Correo electrónico abierto"],
  "Bewaar recente gebeurtenissen en metingen, ook na een herstart.": ["Keep recent events and measurements across restarts.", "Conservez les événements et mesures récents après un redémarrage.", "Halten Sie die jüngsten Ereignisse und Messungen über Neustarts hinweg.", "Mantén eventos y mediciones recientes entre reiniciales."],
  "Diagnostiek ophalen…": ["Loading diagnostics…", "Chargement du diagnostic…", "Ladediagnose…", "Cargando diagnósticos…"],
  "Diagnostiek als tekst bekijken": ["View diagnostics as text", "Afficher le diagnostic en texte", "Diagnose als Text ansehen", "Vea el diagnóstico como texto"],
  "Het rapport bevat technische gebeurtenissen en metingen.": ["The report contains technical events and measurements.", "Le rapport contient des événements et des mesures techniques.", "Der Bericht enthält technische Ereignisse und Messungen.", "El informe contiene eventos técnicos y mediciones."],
  "Het diagnostiekrapport kon niet worden opgehaald. Maak een nieuwe export in Studio.": ["Could not load the diagnostics report. Create a new export in Studio.", "Impossible de charger le rapport. Créez un nouvel export dans Studio.", "Der Diagnosebericht konnte nicht geladen werden. Erstellen Sie einen neuen Export in Studio.", "No podía cargar el informe de diagnóstico. Crear una nueva exportación en Studio."],
  "Diagnostiek kon niet worden opgeslagen.": ["Diagnostics could not be saved.", "Le diagnostic n’a pas pu être enregistré.", "Die Diagnosedaten konnten nicht gespeichert werden.", "No se pudieron guardar los datos de diagnóstico."],
  "Homey-locatie": ["Homey location", "Emplacement Homey", "Homey Standort", "Ubicación Homey"],
  "Rechtstreeks van internet": ["Direct from the internet", "Directement depuis Internet", "Direkt aus dem Internet", "Directo desde internet"],
  "Via Homey — geïnstalleerde apps": ["Via Homey — installed apps", "Via Homey — applications installées", "Über Homey — installierte Apps", "Via Homey — aplicaciones instaladas"],
  "Gegevens uit de geïnstalleerde app op je gekoppelde Homey. De locatie wordt in die app bepaald.": ["Data from the installed app on your linked Homey. That app determines the location.", "Données de l’application installée sur votre Homey associé. Le lieu est défini dans cette application.", "Daten aus der installierten App in Ihrem verknüpften Homey. Diese App bestimmt den Standort.", "Datos de la aplicación instalada en su Homey enlazado. Esa aplicación determina la ubicación."],
  "Regengrafiek": ["Rain chart", "Graphique de pluie", "Regenkarten", "Gráfico de lluvias"],
  "Hoogte (px)": ["Height (px)", "Hauteur (px)", "Höhe (px)", "Altura (px)"],
  "De grafiek ververst automatisch via de gekozen buienbron. Vereist paneelfirmware 0.3.130 of nieuwer.": ["The chart updates through the selected rain source. Requires panel firmware 0.3.130 or later.", "Le graphique se met à jour via la source de pluie choisie. Nécessite le micrologiciel 0.3.130 ou ultérieur.", "Das Diagramm wird über die ausgewählte Regenquelle aktualisiert. Erfordert Panel-Firmware 0.3.130 oder höher.", "El gráfico actualiza a través de la fuente de lluvia seleccionada. Requiere firmware de panel 0.3.130 o posterior."],
  "Voor de regengrafiek is paneelfirmware 0.3.130 of nieuwer nodig.": ["The rain chart requires panel firmware 0.3.130 or later.", "Le graphique de pluie nécessite le micrologiciel 0.3.130 ou ultérieur.", "Die Regenkarte erfordert Panel-Firmware 0.3.130 oder höher.", "La tabla de lluvias requiere firmware de panel 0.3.130 o posterior."],
  "Koppel de regengrafiek aan een buienreeks.": ["Link the rain chart to a rain series.", "Associez le graphique à une série de pluie.", "Verknüpfen Sie die Regenkarte mit einer Regenserie.", "Vincular el diagrama de lluvia a una serie de lluvias."],
  "KNMI: gedeeld toegangsquotum bereikt. Probeer later opnieuw of kies een andere weerbron.": ["KNMI: shared access limit reached. Try later or choose another weather source.", "KNMI : quota partagé atteint. Réessayez plus tard ou choisissez une autre source météo.", "KNMI: Shared Access Limit erreicht. Versuchen Sie es später oder wählen Sie eine andere Wetterquelle.", "KNMI: límite de acceso compartido alcanzado. Pruebe más tarde o elija otra fuente del tiempo."],
  "Buien — grafiek komende twee uur": ["Rain — next two hours chart", "Pluie — graphique sur deux heures", "Regen - nächste zwei Stunden Chart", "Lluvia - siguiente gráfico de dos horas"],
  "Weer ophalen lukt niet. Probeer opnieuw of kies een andere plaats.": ["Weather unavailable. Try again or choose another place.", "Météo indisponible. Réessayez ou choisissez un autre lieu.", "Wetter nicht verfügbar. Versuchen Sie es noch einmal oder wählen Sie einen anderen Ort.", "El tiempo no disponible. Intente de nuevo o elija otro lugar."],
  "Kies een geldig icoon bij de waarde.": ["Choose a valid icon beside the value.", "Choisissez une icône valide à côté de la valeur.", "Wählen Sie ein gültiges Icon neben dem Wert.", "Elija un icono válido junto al valor."],
  "Vandaag — kwart regen + UV of wind linksboven": ["Today — quarter rain + UV or wind, top left", "Aujourd’hui — quart pluie + UV ou vent, en haut à gauche", "Heute — Viertelregen + UV oder Wind, oben links", "Hoy — cuarto de lluvia + UV o viento, superior izquierda"],
  "Vandaag — kwart regen + UV of wind rechtsboven": ["Today — quarter rain + UV or wind, top right", "Aujourd’hui — quart pluie + UV ou vent, en haut à droite", "Heute — Viertelregen + UV oder Wind, oben rechts", "Hoy — cuarto de lluvia + UV o viento, arriba derecho"],
  "Vandaag — kwart regen + UV of wind linksonder": ["Today — quarter rain + UV or wind, bottom left", "Aujourd’hui — quart pluie + UV ou vent, en bas à gauche", "Heute — Viertelregen + UV oder Wind, unten links", "Hoy — cuarto de lluvia + UV o viento, fondo izquierdo"],
  "Vandaag — kwart regen + UV of wind rechtsonder": ["Today — quarter rain + UV or wind, bottom right", "Aujourd’hui — quart pluie + UV ou vent, en bas à droite", "Heute — Viertelregen + UV oder Wind, unten rechts", "Hoy — cuarto de lluvia + UV o viento, abajo derecho"],
  "Vandaag — kwart regen + wind linksboven": ["Today — quarter rain + wind, top left", "Aujourd’hui — quart pluie + vent, en haut à gauche", "Heute — Viertelregen + Wind, oben links", "Hoy — cuarto de lluvia + viento, superior izquierda"],
  "Vandaag — kwart regen + wind rechtsboven": ["Today — quarter rain + wind, top right", "Aujourd’hui — quart pluie + vent, en haut à droite", "Heute — Viertelregen + Wind, oben rechts", "Hoy — cuarto de lluvia + viento, arriba derecho"],
  "Vandaag — kwart regen + wind linksonder": ["Today — quarter rain + wind, bottom left", "Aujourd’hui — quart pluie + vent, en bas à gauche", "Heute — Viertelregen + Wind, unten links", "Hoy — cuarto de lluvia + viento, fondo izquierdo"],
  "Vandaag — kwart regen + wind rechtsonder": ["Today — quarter rain + wind, bottom right", "Aujourd’hui — quart pluie + vent, en bas à droite", "Heute — Viertelregen + Wind, unten rechts", "Hoy — cuarto de lluvia + viento, fondo derecho"],

  "Drie dagen — icoon, temperatuur en regenkans": ["Three days — icon, temperature and rain chance", "Trois jours — icône, température et risque de pluie", "Drei Tage — Symbol, Temperatur und Regenwahrscheinlichkeit", "Tres días — icono, temperatura y oportunidad de lluvia"],
  "Vier dagen — icoon, temperatuur en regenkans": ["Four days — icon, temperature and rain chance", "Quatre jours — icône, température et risque de pluie", "Vier Tage — Symbol, Temperatur und Regen Chance", "Cuatro días — icono, temperatura y oportunidad de lluvia"],
  "Vijf dagen — icoon, temperatuur en regenkans": ["Five days — icon, temperature and rain chance", "Cinq jours — icône, température et risque de pluie", "Fünf Tage — Symbol, Temperatur und Regenwahrscheinlichkeit", "Cinco días — icono, temperatura y oportunidad de lluvia"],
  "Drie dagen — temperatuur en regenkans in regels": ["Three days — temperature and rain chance in rows", "Trois jours — température et risque de pluie en lignes", "Drei Tage — Temperatur- und Regenwahrscheinlichkeit in Reihen", "Tres días: temperatura y posibilidades de lluvia en filas"],
  "Vijf dagen — onderste strook met regenkans": ["Five days — bottom strip with rain chance", "Cinq jours — bandeau inférieur avec risque de pluie", "Fünf Tage — unterer Streifen mit Regenwahrscheinlichkeit", "Cinco días - tira inferior con oportunidad de lluvia"],
  "Drie dagen — minimum, maximum en regenkans": ["Three days — low, high and rain chance", "Trois jours — minimum, maximum et risque de pluie", "Drei Tage — niedrig, hoch und Regen Chance", "Tres días: baja, alta y lluviosa"],

  "Vandaag — volledig weerstation": ["Today — full weather screen", "Aujourd’hui — météo complète", "Heute - Vollwetterbildschirm", "Hoy — pantalla meteorológica completa"],
  "Weerpagina": ["Weather page", "Page météo", "Wetterseite", "Página meteorológica"],
  "Indeling voor Voorspelling": ["Forecast layout", "Présentation des prévisions", "Vorhersagelayout", "Diseño del pronóstico"],
  "Indeling voor Regenradar": ["Rain radar layout", "Présentation du radar de pluie", "Regenradarlayout", "Diseño del radar de lluvia"],
  "Indeling voor Vandaag": ["Today layout", "Présentation d’aujourd’hui", "Heute Layout", "Hoy en día diseño"],
  "Voorspellingsbron": ["Forecast source", "Source de prévisions", "Prognosequelle", "Fuente de predicción"],
  "Radarbron": ["Rain radar source", "Source radar de pluie", "Regenradarquelle", "Fuente de radar de lluvia"],
  "Kies een plaats": ["Choose a location", "Choisissez un lieu", "Wählen Sie einen Standort", "Elija una ubicación"],
  "Gebruik deze weerbron": ["Use this weather source", "Utiliser cette source météo", "Verwenden Sie diese Wetterquelle", "Use esta fuente meteorológica"],
  "Kies de bron voor deze weerpagina.": ["Choose the source for this weather page.", "Choisissez la source de cette page météo.", "Wählen Sie die Quelle für diese Wetterseite.", "Elija la fuente para esta página del tiempo."],
  "Kies geldige weerbronnen en een indeling voor Vandaag.": ["Choose valid weather sources and a Today layout.", "Choisissez des sources météo valides et une présentation pour aujourd’hui.", "Wählen Sie gültige Wetterquellen und ein Heute-Layout.", "Elija fuentes de tiempo válidas y un diseño de hoy."],
  "Kies eerst een voorspelling en een radarbron voor deze weerpagina.": ["Choose a forecast source and a rain radar source for this weather page first.", "Choisissez d’abord une source de prévisions et une source radar pour cette page météo.", "Wählen Sie zuerst eine Vorhersagequelle und eine Regenradarquelle für diese Wetterseite.", "Elige una fuente de pronóstico y una fuente de radar de lluvia para esta página del tiempo primero."],
  "Voor de horizonindeling heeft de weerbron de actuele temperatuur en weersituatie nodig.": ["The horizon layout needs current temperature and conditions from the weather source.", "La présentation à l’horizon nécessite la température et les conditions météo actuelles.", "Das Horizontlayout benötigt die aktuelle Temperatur und die Bedingungen der Wetterquelle.", "El diseño del horizonte necesita temperatura y condiciones actuales de la fuente del tiempo."],
  "Weerbron ontbreekt op pagina ⟦0⟧.": ["A weather source is missing from page ⟦0⟧.", "Une source météo manque sur la page ⟦0⟧.", "Eine Wetterquelle fehlt auf Seite ⟦0⟧.", "Falta una fuente de tiempo de la página ⟦0⟧."],
  "Voor een weerpagina is paneelfirmware 0.3.190 of nieuwer nodig.": ["A weather page requires panel firmware 0.3.190 or later.", "Une page météo nécessite le micrologiciel 0.3.190 ou ultérieur.", "Eine Wetterseite erfordert Panel-Firmware 0.3.190 oder höher.", "Una página meteorológica requiere firmware de panel 0.3.190 o posterior."],
  "Vandaag aan de horizon": ["Today on the horizon", "Aujourd’hui à l’horizon", "Heute am Horizont", "Hoy en el horizonte"],
  "Vijf dagen in bereik": ["Five-day temperature ranges", "Plages de température sur cinq jours", "Fünftagestemperaturbereiche", "Rangos de temperatura de cinco días"],
  "Vandaag per dagdeel": ["Today by time of day", "Aujourd’hui par période", "Heute nach Tageszeit", "Hoy en día"],
  "Volgende bui": ["Next shower", "Prochaine averse", "Nächste Dusche", "Siguiente ducha"],
  "Voor temperatuurbereiken is paneelfirmware 0.3.159 of nieuwer nodig.": ["Temperature ranges require panel firmware 0.3.159 or later.", "Les plages de température nécessitent le micrologiciel 0.3.159 ou ultérieur.", "Temperaturbereiche erfordern Panel-Firmware 0,3,159 oder höher.", "Los rangos de temperatura requieren firmware de panel 0.3.159 o posterior."],

  "Zoek en kies een plaats om de sjablonen te bekijken.": ["Find and choose a place to see the templates.", "Recherchez et choisissez un lieu pour afficher les modèles.", "Suchen und wählen Sie einen Ort, um die Vorlagen zu sehen.", "Busque y elija un lugar para ver las plantillas."],
  "Kies een weerbron": ["Choose a weather source", "Choisissez une source météo", "Wählen Sie eine Wetterquelle", "Elija una fuente meteorológica"],
  "Kies een weerbron om de sjablonen te bekijken.": ["Choose a weather source to see the templates.", "Choisissez une source météo pour afficher les modèles.", "Wählen Sie eine Wetterquelle, um die Vorlagen zu sehen.", "Elige una fuente de tiempo para ver las plantillas."],
  "Plaats": ["Place", "Lieu", "Ort", "Lugar"],

  "Vandaag, morgen, daarna volledige dagnamen": ["Today, tomorrow, then full weekdays", "Aujourd’hui, demain, puis jours complets", "Heute, morgen, dann volle Wochentage", "Hoy, mañana, luego todos los días de semana"],
  "Alle dagnamen volledig": ["Full weekdays", "Jours complets", "Ganze Wochentage", "Días de semana completos"],
  "Alleen beschikbare voorspellingen worden getoond. Een enkele temperatuur is het maximum voor die dag; bij twee temperaturen staat het maximum boven het minimum.": ["Only supported forecasts are shown. A single temperature is the daily high; when two are shown, the high is above the low.", "Seules les prévisions disponibles sont affichées. Une seule température indique le maximum du jour ; avec deux températures, le maximum est au-dessus du minimum.", "Es werden nur unterstützte Vorhersagen angezeigt. Eine einzige Temperatur ist das Tageshoch; wenn zwei angezeigt werden, liegt das Hoch über dem Tief.", "Sólo se muestran las previsiones soportadas. Una sola temperatura es la alta diaria; cuando se muestran dos, la alta está por encima de la baja."],
  "Vier dagen — naast elkaar, zonder °C": ["Four days — columns, without °C", "Quatre jours — colonnes, sans °C", "Vier Tage — Säulen, ohne °C", "Cuatro días — columnas, sin °C"],
  "Vijf dagen — compact, zonder °C": ["Five days — compact, without °C", "Cinq jours — compact, sans °C", "5 Tage — kompakt, ohne °C", "Cinco días — compacto, sin °C"],
  "Vier dagen — regenkans, zonder °C": ["Four days — rain chance, without °C", "Quatre jours — risque de pluie, sans °C", "Vier Tage — Regenwahrscheinlichkeit, ohne °C", "Cuatro días – oportunidad de lluvia, sin °C"],
  "Vijf dagen — regenkans, zonder °C": ["Five days — rain chance, without °C", "Cinq jours — risque de pluie, sans °C", "5 Tage — Regenwahrscheinlichkeit, ohne °C", "Cinco días – oportunidad de lluvia, sin °C"],
  "Vijf dagen — compact": ["Five days — compact", "Cinq jours — compact", "5 Tage — Kompakt", "Cinco días - compacto"],
  "Vier dagen — naast elkaar": ["Four days — columns", "Quatre jours — colonnes", "Vier Tage — Spalten", "Cuatro días — columnas"],
  "Vijf dagen — strook onderaan": ["Five days — bottom strip", "Cinq jours — bandeau inférieur", "5 Tage — unterer Streifen", "Cinco días - tira inferior"],
  "Vandaag — kwart linksboven": ["Today — top-left quarter", "Aujourd’hui — quart supérieur gauche", "Heute — oben links Viertel", "Hoy — trimestre superior a izquierda"],
  "Vandaag — kwart rechtsboven": ["Today — top-right quarter", "Aujourd’hui — quart supérieur droit", "Heute — oben rechts Viertel", "Hoy — trimestre de primera derecha"],
  "Vandaag — kwart linksonder": ["Today — bottom-left quarter", "Aujourd’hui — quart inférieur gauche", "Heute — unten links Viertel", "Hoy — trimestre inferior a izquierdo"],
  "Vandaag — kwart rechtsonder": ["Today — bottom-right quarter", "Aujourd’hui — quart inférieur droit", "Heute — unten rechts Viertel", "Hoy —cuarto inferior a derecha"],
  "Vandaag — icoon boven temperatuur links": ["Today — icon above temperature, left", "Aujourd’hui — icône au-dessus, à gauche", "Heute — Symbol über der Temperatur, links", "Hoy — icono sobre la temperatura, izquierda"],
  "Vandaag — icoon boven temperatuur rechts": ["Today — icon above temperature, right", "Aujourd’hui — icône au-dessus, à droite", "Heute — Symbol über der Temperatur, rechts", "Hoy — icono por encima de la temperatura, derecho"],
  "Voorspellingsdag": ["Forecast day", "Jour de prévision", "Prognosetag", "Día del prefacio"],

  "Weer per plaats, zonder account of API-sleutel.": ["Local forecasts. No account or API key.", "Prévisions locales, sans compte ni clé API.", "Lokale Prognosen, kein Konto oder API-Schlüssel.", "Pronóstico local. Sin cuenta ni clave de API."],
  "Plaats zoeken": ["Find a place", "Rechercher un lieu", "Finde einen Platz", "Encontrar un lugar"],
  "Plaatsnaam of postcode": ["Town or postcode", "Ville ou code postal", "Ort oder Postleitzahl", "Ciudad o código postal"],
  "Buien — wanneer begint het?": ["Rain — when does it start?", "Pluie — à quelle heure ?", "Regen - wann fängt es an?", "Lluvia, ¿cuándo empieza?"],
  "Buien — per kwartier": ["Rain — per quarter hour", "Pluie — par quart d’heure", "Regen — pro Viertelstunde", "Lluvia por cuarto de hora"],
  "Buien — neerslagsommen": ["Rain — precipitation totals", "Pluie — cumuls de précipitations", "Regen — Niederschlagssummen", "Lluvia — totales de precipitación"],
  "Buienradar vernieuwt per plaats om de vijf minuten. Gratis voor niet-commercieel gebruik met bronvermelding.": ["Buienradar refreshes per location every five minutes. Free for non-commercial use with attribution.", "Buienradar actualise chaque lieu toutes les cinq minutes. Gratuit pour un usage non commercial avec attribution.", "Buienradar erfrischt sich alle fünf Minuten pro Ort. Kostenlos für nicht-kommerzielle Nutzung mit Zuschreibung.", "Buienradar refresca por ubicación cada cinco minutos. Gratis para uso no comercial con atribución."],
  "KNMI vernieuwt per gebruikte plaats om de tien minuten. De anonieme WMS-toegang heeft een gedeeld quotum.": ["KNMI refreshes each active location every ten minutes. Anonymous WMS access has a shared quota.", "Le KNMI actualise chaque lieu actif toutes les dix minutes. L’accès WMS anonyme a un quota partagé.", "KNMI aktualisiert jeden aktiven Standort alle zehn Minuten. Der anonyme WMS-Zugang hat ein gemeinsames Kontingent.", "KNMI refresca cada ubicación activa cada diez minutos. El acceso WMS anónimo tiene una cuota compartida."],
  "Duitse neerslagradar van DWD via Bright Sky. Waarden voor de gekozen plaats.": ["German precipitation radar from DWD via Bright Sky. Values for the selected place.", "Radar de précipitations allemand du DWD via Bright Sky. Valeurs pour le lieu sélectionné.", "Deutsches Niederschlagsradar vom DWD über Bright Sky. Werte für den ausgewählten Ort.", "radar de precipitación alemán de DWD a través de Bright Sky. Valores para el lugar seleccionado."],
  "Radar van MET Norway voor Noorwegen, Zweden, Finland en Denemarken, waar dekking beschikbaar is. Waarden voor de gekozen plaats.": ["Radar from MET Norway for Norway, Sweden, Finland and Denmark where coverage is available. Values for the selected place.", "Radar de MET Norway pour la Norvège, la Suède, la Finlande et le Danemark selon la couverture. Valeurs pour le lieu sélectionné.", "Radar von MET Norwegen für Norwegen, Schweden, Finnland und Dänemark, sofern Abdeckung verfügbar ist.", "Radar de MET Noruega para Noruega, Suecia, Finlandia y Dinamarca, donde hay cobertura disponible. Valores para el lugar seleccionado."],
  "Gebruiksvoorwaarden": ["Terms of service", "Conditions d’utilisation", "Bedingungen für die Zustellung", "Términos de servicio"],
  "Geen radardekking voor deze plaats. Kies een andere plaats.": ["No radar coverage for this place. Choose another place.", "Ce lieu est hors couverture radar. Choisissez un autre lieu.", "Keine Radarabdeckung für diesen Ort. Wählen Sie einen anderen Ort.", "No hay cobertura de radar para este lugar. Elige otro lugar."],
  "Voorspelling: Open-Meteo. Automatisch vernieuwd; internet vereist.": ["Forecast: Open-Meteo. Auto-updated; internet required.", "Prévisions : Open-Meteo. Actualisation automatique ; Internet requis.", "Prognose: Open-Meteo. Auto-aktualisiert; Internet erforderlich.", "Predicción: Open-Meteo. Auto-updated; internet requerido."],
  "Zoek een plaats met Open-Meteo of voeg een KNMI-apparaat toe in Homey.": ["Find a place with Open-Meteo or add a KNMI device in Homey.", "Recherchez un lieu avec Open-Meteo ou ajoutez un appareil KNMI dans Homey.", "Finden Sie einen Platz mit Open-Meteo oder fügen Sie ein KNMI-Gerät in Homey hinzu.", "Encuentra un lugar con Open-Meteo o añade un dispositivo KNMI en Homey."],
  "Geen plaatsen gevonden. Probeer een andere naam.": ["No places found. Try another name.", "Aucun lieu trouvé. Essayez un autre nom.", "Keine Orte gefunden. Versuchen Sie einen anderen Namen.", "No hay lugares encontrados, prueba otro nombre."],
  "Zoeken…": ["Searching…", "Recherche…", "Durchsuchen…", "Buscando…"],

  "Opnieuw verbinden bij zwakke wifi": ["Reconnect on weak Wi-Fi", "Se reconnecter si le Wi-Fi est faible", "Bei schwachem WLAN neu verbinden", "Reconectar si la señal wifi es débil"],
  "Het paneel controleert elk uur het signaal. Bij −75 dBm of zwakker probeert het opnieuw te verbinden. Plaats het ontwerp om de wijziging toe te passen.": ["The panel checks the signal every hour and tries to reconnect at −75 dBm or weaker. Deploy the design to apply the change.", "Le panneau vérifie le signal chaque heure et tente de se reconnecter à −75 dBm ou moins. Déployez le projet pour appliquer la modification.", "Das Panel prüft das Signal stündlich und versucht bei −75 dBm oder weniger, die Verbindung neu aufzubauen. Übertrage das Design, um die Änderung anzuwenden.", "El panel comprueba la señal cada hora e intenta volver a conectarse a −75 dBm o menos. Envía el diseño para aplicar el cambio."],
  "Automatisch opnieuw verbinden bij zwakke wifi vereist paneelfirmware 0.3.357 of nieuwer.": ["Automatic reconnection on weak Wi-Fi requires panel firmware 0.3.357 or later.", "La reconnexion automatique en cas de signal faible nécessite le micrologiciel 0.3.357 ou ultérieur.", "Die automatische Wiederverbindung bei schwachem WLAN erfordert Panel-Firmware 0.3.357 oder neuer.", "La reconexión automática con señal wifi débil requiere el firmware 0.3.357 o posterior."],
  "Wifi van het paneel": ["Panel Wi-Fi", "Wi-Fi du panneau", "WLAN des Panels", "Wi-Fi del panel"],
  "Kies een ander 2,4 GHz-netwerk of wijzig het wifi-wachtwoord. De koppeling blijft behouden.": ["Choose a different 2.4 GHz network or change the Wi-Fi password. The panel stays paired.", "Choisissez un autre réseau 2,4 GHz ou modifiez le mot de passe Wi-Fi. Le panneau reste associé.", "Wählen Sie ein anderes 2,4-GHz-Netz oder ändern Sie das WLAN-Passwort. Das Panel bleibt gekoppelt.", "Elige otra red de 2,4 GHz o cambia la contraseña Wi-Fi. El panel sigue vinculado."],
  "Wifi wijzigen vanuit Studio vereist paneelfirmware 0.3.232 of nieuwer.": ["Changing Wi-Fi in Studio requires panel firmware 0.3.232 or later.", "Modifier le Wi-Fi depuis Studio nécessite le micrologiciel 0.3.232 ou ultérieur.", "Für WLAN-Änderungen in Studio ist Panel-Firmware 0.3.232 oder neuer erforderlich.", "Cambiar el Wi-Fi desde Studio requiere el firmware 0.3.232 o posterior."],
  "Wifi wijzigen": ["Change Wi-Fi", "Modifier le Wi-Fi", "WLAN ändern", "Cambiar Wi-Fi"],
  "Wifi-netwerknaam (SSID)": ["Wi-Fi network name (SSID)", "Nom du réseau Wi-Fi (SSID)", "WLAN-Name (SSID)", "Nombre de la red Wi-Fi (SSID)"],
  "Gevonden wifi-netwerken": ["Detected Wi-Fi networks", "Réseaux Wi-Fi détectés", "Gefundene WLAN-Netze", "Redes Wi-Fi detectadas"],
  "Kies een gevonden netwerk": ["Select a detected network", "Sélectionner un réseau détecté", "Gefundenes Netz auswählen", "Seleccionar una red detectada"],
  "Zoek wifi-netwerken": ["Scan for Wi-Fi networks", "Rechercher des réseaux Wi-Fi", "WLAN-Netze suchen", "Buscar redes Wi-Fi"],
  "Wifi-wachtwoord": ["Wi-Fi password", "Mot de passe Wi-Fi", "WLAN-Passwort", "Contraseña Wi-Fi"],
  "Studio controleert de verbinding met het nieuwe netwerk voordat het paneel de instellingen bewaart.": ["Studio checks the new connection before the panel saves the settings.", "Studio vérifie la nouvelle connexion avant que le panneau enregistre les réglages.", "Studio prüft die neue Verbindung, bevor das Panel die Einstellungen speichert.", "Studio comprueba la nueva conexión antes de que el panel guarde los ajustes."],
  "Verbind met wifi": ["Connect to Wi-Fi", "Se connecter au Wi-Fi", "Mit WLAN verbinden", "Conectar al Wi-Fi"],
  "Zoekt wifi-netwerken…": ["Scanning for Wi-Fi networks…", "Recherche de réseaux Wi-Fi…", "WLAN-Netze werden gesucht…", "Buscando redes Wi-Fi…"],
  "Het paneel probeert het nieuwe wifi-netwerk…": ["The panel is trying the new Wi-Fi network…", "Le panneau essaie le nouveau réseau Wi-Fi…", "Das Panel versucht, das neue WLAN zu erreichen…", "El panel está probando la nueva red Wi-Fi…"],
  "Kies een gevonden netwerk of vul zelf de naam in.": ["Choose a detected network or enter its name.", "Choisissez un réseau détecté ou saisissez son nom.", "Wählen Sie ein gefundenes Netz oder geben Sie seinen Namen ein.", "Elige una red detectada o introduce su nombre."],
  "Geen wifi-netwerken gevonden. Vul de naam handmatig in.": ["No Wi-Fi networks found. Enter the name manually.", "Aucun réseau Wi-Fi détecté. Saisissez le nom manuellement.", "Keine WLAN-Netze gefunden. Geben Sie den Namen manuell ein.", "No se han encontrado redes Wi-Fi. Introduce el nombre manualmente."],
  "Wifi gewijzigd. Het paneel is bereikbaar op ⟦0⟧.": ["Wi-Fi changed. The panel is available at ⟦0⟧.", "Wi-Fi modifié. Le panneau est accessible à l’adresse ⟦0⟧.", "WLAN geändert. Das Panel ist unter ⟦0⟧ erreichbar.", "Wi-Fi modificado. El panel está disponible en ⟦0⟧."],
  "Geen bevestiging van het paneel. Controleer het netwerk.": ["The panel did not confirm the change. Check the network.", "Le panneau n’a pas confirmé le changement. Vérifiez le réseau.", "Das Panel hat die Änderung nicht bestätigt. Prüfen Sie das Netzwerk.", "El panel no ha confirmado el cambio. Comprueba la red."],
  "Wifi kon niet worden gewijzigd. Het paneel probeert het vorige netwerk opnieuw.": ["Wi-Fi could not be changed. The panel is retrying its previous network.", "Le Wi-Fi n’a pas pu être modifié. Le panneau réessaie son réseau précédent.", "Das WLAN konnte nicht geändert werden. Das Panel versucht erneut, das vorherige Netz zu erreichen.", "No se pudo cambiar el Wi-Fi. El panel vuelve a probar su red anterior."],
  "Tijdserver voor het paneel": ["Panel time server", "Serveur horaire du panneau", "Panel-Zeitserver", "Servidor de tiempo de panel"],
  "Synchroniseert na verbinding met wifi en daarna elk uur.": ["Synchronizes after joining Wi-Fi and then hourly.", "Synchronisation après la connexion Wi-Fi, puis toutes les heures.", "Synchronisiert nach dem Beitritt zu Wi-Fi und dann stündlich.", "Sincroniza después de unirse a Wi-Fi y luego por hora."],
  "NTP-server": ["NTP server", "Serveur NTP", "NTP-Server", "Servidor NTP"],
  "Gebruik een hostnaam of IPv4-adres. Leeg laat de app de tijd leveren. Plaats je ontwerp opnieuw om wijzigingen aan de tijdserver, taal of klokopmaak toe te passen op de zelfstandige paneelklok. Vereist paneelfirmware 0.3.129 of nieuwer.": [
    "Use a hostname or IPv4 address. Leave empty to use the app as the time source. Place your design again to apply changes to the time server, language or clock format on the independent panel clock. Requires panel firmware 0.3.129 or later.",
    "Utilisez un nom d’hôte ou une adresse IPv4. Laissez vide pour utiliser l’application comme source horaire. Déployez de nouveau la composition pour appliquer les changements de serveur, de langue ou de format à l’horloge autonome du panneau. Nécessite le firmware 0.3.129 ou ultérieur.",
    "Verwenden Sie einen Hostnamen oder eine IPv4-Adresse. Lassen Sie die App leer, um die Zeitquelle zu verwenden. Platzieren Sie Ihr Design erneut, um Änderungen am Zeitserver, der Sprache oder dem Uhrformat auf der unabhängigen Panel-Uhr anzuwenden. Erfordert Panel-Firmware 0.3.129 oder höher.",
    "Utilice un nombre de host o dirección IPv4. Deje vacío para usar la aplicación como fuente de tiempo. Coloque su diseño de nuevo para aplicar cambios en el servidor de tiempo, el lenguaje o el formato de reloj en el reloj de panel independiente. Requiere firmware de panel 0.3.129 o posterior."
  ],
  "Blauw": ["Blue", "Bleu", "Blau", "Azul"],
  "Turkoois": ["Turquoise", "Turquoise", "Türkis", "Turquesa"],
  "Groen": ["Green", "Vert", "Grüngrün", "Verde"],
  "Geel": ["Yellow", "Jaune", "Gelb", "Amarillo"],
  "Oranje": ["Orange", "Orange", "Orange", "Naranja"],
  "Rood": ["Red", "Rouge", "rot", "Rojo"],
  "Roze": ["Pink", "Rose", "Rosarot", "Rosa"],
  "Paars": ["Purple", "Violet", "Purpur", "Púrpura"],
  "Grijs": ["Gray", "Gris", "Grau", "Gris"],
  "Wit": ["White", "Blanc", "Weiß", "Blanco"],
  "Helderblauw": ["Clear blue", "Bleu franc", "Klarblau", "Azul claro"],
  "Bladgroen": ["Leaf green", "Vert feuille", "Blattgrün", "Hoja verde"],
  "Tomaatrood": ["Tomato red", "Rouge tomate", "Tomatenrot", "Tomate rojo"],
  "Goudgeel": ["Golden yellow", "Jaune doré", "Goldgelb", "Amarillo dorado"],
  "Amethist": ["Amethyst", "Améthyste", "Amethyst", "Amatista"],
  "Heldercyaan": ["Clear cyan", "Cyan franc", "Klares Cyan", "Cian brillante"],
  "Abrikoos": ["Apricot", "Abricot", "Aprikosen", "Albaricoque"],
  "Framboos": ["Raspberry", "Framboise", "Himbeeren", "Frambuesa"],
  "Zilvergrijs": ["Silver gray", "Gris argenté", "Silbergrau", "gris plateado"],
  "Ivoorwit": ["Ivory white", "Blanc ivoire", "Elfenbeinweiß", "Marfil blanco"],
  "Zachte, heldere en felle kleuren per kleurfamilie": ["Soft, clear and vivid colors grouped by family", "Tons doux, francs et vifs par famille de couleurs", "Weiche, klare und lebendige Farben nach Familie gruppiert", "Colores suaves, claros y vivos agrupados por la familia"],
  "Een ontwerp verwijst naar een ontbrekende paletkleur.": ["A design references a missing palette color.", "Une composition utilise une couleur absente de la palette.", "Ein Design verweist auf eine fehlende Palettenfarbe.", "Un diseño hace referencia a un color de paleta perdido."],
  "Veld vergroten of verkleinen": ["Resize field", "Redimensionner le champ", "Größenänderungsfeld", "Redimensione el campo"],
  "Sjablonen": ["Templates", "Modèles", "Vorlagen", "Plantillas"],
  "Knopacties": ["Button actions", "Actions des boutons", "Tastenaktionen", "Acciones de los botones"],
  "Afbeeldingen": ["Images", "Images", "Bilder", "Imágenes"],
  "Achtergrond kiezen": ["Choose background", "Choisir un arrière-plan", "Wählen Sie den Hintergrund", "Elija fondo"],
  "Achtergrond vervangen": ["Replace background", "Remplacer l’arrière-plan", "Hintergrund ersetzen", "Reemplazar fondo"],
  "Achtergrond verwijderen": ["Remove background", "Supprimer l’arrière-plan", "Hintergrund entfernen", "Eliminar el fondo"],
  "Editorbediening": ["Editor controls", "Commandes de l’éditeur", "Redaktionskontrollen", "Controles de editores"],
  "Meerdere objecten selecteren": ["Select multiple objects","Sélectionner plusieurs objets","Mehrere Objekte auswählen","Seleccionar varios objetos"],
  "Achtergrondafbeelding": ["Background image", "Image de fond", "Hintergrundbild", "Imagen de fondo"],
  "SVG-afbeeldingen": ["SVG images", "Images SVG", "SVG-Bilder", "Imágenes SVG"],
  "Er staan nog geen SVG-afbeeldingen in de bibliotheek.": ["There are no SVG images in the library yet.", "La bibliothèque ne contient encore aucune image SVG.", "In der Bibliothek sind noch keine SVG-Bilder vorhanden.", "Aún no hay imágenes SVG en la biblioteca."],
  "SVG-afbeelding uploaden": ["Upload SVG image", "Importer une image SVG", "SVG-Bild hochladen", "Subir imagen SVG"],
  "Achtergrond uploaden": ["Upload background", "Importer un arrière-plan", "Hintergrund hochladen", "Subir fondo"],
  "Toegevoegd aan de bibliotheek. Kies de afbeelding om die te gebruiken.": ["Added to the library. Select the image to use it.", "Ajoutée à la bibliothèque. Sélectionnez l’image pour l’utiliser.", "Zur Bibliothek hinzugefügt. Wähle das Bild aus, um es zu verwenden.", "Añadida a la biblioteca. Selecciona la imagen para usarla."],
  "De afbeeldingenbibliotheek heeft geen opslagruimte meer.": ["The image library is out of storage space.", "La bibliothèque d’images est pleine.", "Die Bildbibliothek hat keinen Speicherplatz mehr.", "La biblioteca de imágenes se ha quedado sin espacio."],
  "Onderlijnkleur": ["Underline color", "Couleur du soulignement", "Unterstreichungsfarbe", "Color del subrayado"],
  "Zelfde als de tekst": ["Same as the text", "Comme le texte", "Wie der Text", "Igual que el texto"],
  "Voor een aparte onderlijnkleur is paneelfirmware 0.3.234 of nieuwer nodig.": ["A separate underline color requires panel firmware 0.3.234 or later.", "Une couleur de soulignement distincte nécessite le micrologiciel 0.3.234 ou ultérieur.", "Eine eigene Unterstreichungsfarbe erfordert Panel-Firmware 0.3.234 oder neuer.", "El color de subrayado independiente requiere el firmware 0.3.234 o posterior."],
  "Meerdere selecteren": ["Select multiple", "Sélection multiple", "Mehrfach auswählen", "Seleccione múltiples"],
  "⟦0⟧ onderdelen geselecteerd": ["⟦0⟧ items selected", "⟦0⟧ éléments sélectionnés", "⟦0⟧ ausgewählt", "⟦0⟧ artículos seleccionados"],
  "Formaat aanpassen · ⟦0⟧": ["Resize · ⟦0⟧", "Redimensionner · ⟦0⟧", "Größe ändern · ⟦0⟧", "Cambiar tamaño · ⟦0⟧"],
  "Kies een gegevensbron voor elke waarde.": ["Choose a source for each value.", "Choisissez une source pour chaque valeur.", "Wählen Sie für jeden Wert eine Quelle aus.", "Elige una fuente para cada valor."],
  "Icoon bij de waarde": ["Value icon", "Icône de la valeur", "Wertsymbol", "icono de valor"],
  "Icoon verwijderen": ["Remove icon", "Supprimer l’icône", "Icon entfernen", "Quitar icono"],
  "Kleur op basis van de waarde": ["Color by value", "Couleur selon la valeur", "Farbe nach Wert", "Color por valor"],
  "Kleurregel": ["Color rule", "Règle de couleur", "Farbregel", "Regla de color"],
  "Numerieke schaal": ["Numeric scale", "Échelle numérique", "Numerischer Maßstab", "Escala numérica"],
  "Exacte tekstwaarde": ["Exact text value", "Valeur textuelle exacte", "Genauer Textwert", "Valor de texto"],
  "Gebruik de exacte tekst zoals die op het scherm staat.": ["Enter the exact text shown on the display.", "Saisissez exactement le texte affiché à l’écran.", "Geben Sie den genauen Text ein, der auf dem Display angezeigt wird.", "Introduzca el texto exacto que se muestra en la pantalla."],
  "Tekstwaarde": ["Text value", "Valeur textuelle", "Textwert", "Valor de texto"],
  "Tekstwaarde toevoegen": ["Add text value", "Ajouter une valeur textuelle", "Textwert hinzufügen", "Agregar valor de texto"],
  "Label mee laten kleuren": ["Color the label too", "Appliquer aussi la couleur au libellé", "Farbe auch das Label", "Colorear la etiqueta también"],
  "Ongeldige kleurinstelling.": ["Invalid color setting.", "Réglage de couleur invalide.", "Ungültige Farbeinstellung.", "Ajuste de color inválido."],
  "Gebruik één tot zestien tekstwaarden met een kleur.": ["Use one to sixteen text values with a color.", "Utilisez une à seize valeurs textuelles avec une couleur.", "Verwenden Sie 1 bis 16 Textwerte mit einer Farbe.", "Use uno a dieciséis valores de texto con un color."],
  "Gebruik elke tekstwaarde maar één keer.": ["Use each text value only once.", "Utilisez chaque valeur textuelle une seule fois.", "Verwenden Sie jeden Textwert nur einmal.", "Utilice cada valor de texto sólo una vez."],
  "Kies een eenkleurig icoon bij de waarde.": ["Choose a single-color icon for the value.", "Choisissez une icône monochrome pour la valeur.", "Wählen Sie ein einfarbiges Symbol für den Wert.", "Elija un icono de un solo color para el valor."],
  "Ongeldige labelkleurinstelling.": ["Invalid label color setting.", "Réglage de couleur du libellé invalide.", "Ungültige Etiketten-Farbeinstellung.", "Ajuste de color de etiqueta inválida."],
  "Kleurenschaal": ["Color scale", "Échelle de couleurs", "Farbskala", "Escala de color"],
  "Kleur laten meeveranderen met de waarde": ["Change color with the value", "Faire varier la couleur selon la valeur", "Farbe mit dem Wert ändern", "Cambiar el color con el valor"],
  "Kies twee tot acht kleurpunten. Het paneel berekent de tussenkleuren.": ["Choose two to eight color stops. The panel computes the colors in between.", "Choisissez deux à huit points de couleur. Le panneau calcule les couleurs intermédiaires.", "Wählen Sie zwei bis acht Farbstopps. Das Panel berechnet die Farben dazwischen.", "Elija de dos a ocho paradas de color. El panel compute los colores en entre."],
  "Kleurpunt toevoegen": ["Add color stop", "Ajouter un point de couleur", "Farbstopper hinzufügen", "Añadir parada de color"],
  "Gebruik twee tot acht kleurpunten.": ["Use two to eight color stops.", "Utilisez deux à huit points de couleur.", "Verwenden Sie zwei bis acht Farbstopps.", "Use dos a ocho paradas de color."],
  "Een kleurenschaal verwijst naar valueId 1–255.": ["A color scale refers to a valueId between 1 and 255.", "Une échelle de couleurs référence un valueId de 1 à 255.", "Eine Farbskala bezieht sich auf einen WertId zwischen 1 und 255.", "Una escala de color se refiere a un valorId entre 1 y 255."],
  "Vul per kleurpunt een getal met maximaal drie decimalen in.": ["Enter a number with up to three decimal places per color stop.", "Saisissez un nombre avec trois décimales maximum par point de couleur.", "Geben Sie eine Zahl mit bis zu drei Dezimalstellen pro Farbstopp ein.", "Introduzca un número con hasta tres lugares decimales por parada de color."],
  "Gebruik een verschillende waarde voor elk kleurpunt.": ["Use a distinct value for each color stop.", "Utilisez une valeur distincte pour chaque point de couleur.", "Verwenden Sie einen eindeutigen Wert für jeden Farbstopp.", "Utilice un valor distinto para cada parada de color."],
  "Kies een geldige kleur voor elk kleurpunt.": ["Choose a valid color for each color stop.", "Choisissez une couleur valide pour chaque point de couleur.", "Wählen Sie eine gültige Farbe für jeden Farbstopp.", "Elija un color válido para cada parada de color."],
  "Alleen tekst": ["Text only", "Texte seul", "Nur Text", "Texto sólo"],
  "Alleen icoon": ["Icon only", "Icône seule", "Nur Icon", "Icon sólo"],
  "Icoon met label": ["Icon with label", "Icône avec libellé", "Icon mit Label", "Icono con etiqueta"],
  "Tekst met label": ["Text with label", "Texte avec libellé", "Text mit Label", "Texto con etiqueta"],
  "Toevoegen": ["Add", "Ajouter", "Hinzufügen", "Añadir"],
  "Voor meer dan vier objecten op één knopscherm, inclusief de achtergrond, is paneelfirmware 0.3.234 of nieuwer nodig.": ["More than four objects on one button display, including its background, require panel firmware 0.3.234 or later.", "Au-delà de quatre objets sur un écran de bouton, arrière-plan compris, le micrologiciel 0.3.234 ou ultérieur est requis.", "Mehr als vier Objekte auf einem Tastendisplay einschließlich Hintergrund erfordern Firmware 0.3.234 oder neuer.", "Más de cuatro objetos en una pantalla de botón, incluido el fondo, requieren el firmware 0.3.234 o posterior."],
  "SVG-afbeelding vervangen": ["Replace SVG image", "Remplacer l’image SVG", "SVG-Bild ersetzen", "Sustituir imagen SVG"],
  "Vrije indeling": ["Free layout", "Disposition libre", "Freies Layout", "Diseño libre"],
  "Toevoegen": ["Add", "Ajouter", "Hinzufügen", "Añadir"],
  "Eigenschappen": ["Properties", "Propriétés", "Eigenschaften", "Propiedades"],
  "Waarde-instellingen": ["Value settings", "Réglages de la valeur", "Werteinstellungen", "Ajustes de valor"],
  "Tekstopmaak": ["Text formatting", "Mise en forme du texte", "Textformatierung", "Formato de texto"],
  "Positie en formaat": ["Position and size", "Position et taille", "Position und Größe", "Posición y tamaño"],
  "Actie testen": ["Test action", "Tester l’action", "Aktion testen", "Probar acción"],
  "Herhalen is ingesteld bij Enkelklik.": ["Repeat is configured under Single click.", "La répétition est réglée dans Clic simple.", "Wiederholung wird unter Einfachklick eingestellt.", "La repetición se configura en Clic simple."],
  "Apparaat aan/uit": ["Toggle device on/off", "Basculer l’appareil marche/arrêt", "Gerät ein-/ausschalten", "Alternar encendido del dispositivo"],
  "Apparaat inschakelen": ["Turn device on", "Allumer l’appareil", "Gerät einschalten", "Encender dispositivo"],
  "Apparaat uitschakelen": ["Turn device off", "Éteindre l’appareil", "Gerät ausschalten", "Apagar dispositivo"],
  "Waarde verhogen of verlagen": ["Increase or decrease a value", "Augmenter ou diminuer une valeur", "Wert erhöhen oder senken", "Aumentar o reducir un valor"],
  "Naar beginscherm": ["Go to start screen", "Aller à l’écran d’accueil", "Zum Startbildschirm", "Ir a la pantalla de inicio"],
  "Hoofdscherm wisselen": ["Switch main screen", "Changer d’écran principal", "Hauptbildschirm wechseln", "Cambiar pantalla principal"],
  "Hoofdscherm tijdelijk tonen": ["Show a main screen temporarily", "Afficher temporairement un écran principal", "Hauptbildschirm vorübergehend anzeigen", "Mostrar temporalmente una pantalla principal"],
  "Naar gekozen paneelpagina": ["Go to a specific panel page", "Aller à une page précise du panneau", "Zur gewählten Panelseite wechseln", "Ir a una página concreta del panel"],
  "Vorige of volgende paneelpagina": ["Previous or next panel page", "Page précédente ou suivante du panneau", "Vorherige oder nächste Panelseite", "Página anterior o siguiente del panel"],
  "Kies een richting…": ["Choose a direction…", "Choisir une direction…", "Richtung wählen…", "Elegir una dirección…"],
  "Scherm of knopbalken vervangen": ["Replace screen or button bars", "Remplacer l’écran ou les barres de boutons", "Bildschirm oder Tastenleisten ersetzen", "Reemplazar la pantalla o las barras de botones"],
  "Terug naar vorige pagina": ["Back to the previous page", "Revenir à la page précédente", "Zur vorherigen Seite zurück", "Volver a la página anterior"],
  "Naar vorige of volgende pagina": ["Go to previous or next page", "Aller à la page précédente ou suivante", "Zur vorherigen oder nächsten Seite", "Ir a la página anterior o siguiente"],
  "Bestemmingspagina": ["Destination page", "Page de destination", "Zielseite", "Página de destino"],
  "Opent de gekozen paneelpagina met haar hoofdscherm en knopbalken.": ["Opens the selected panel page with its main screen and button bars.", "Ouvre la page du panneau choisie avec son écran principal et ses barres de boutons.", "Öffnet die gewählte Panelseite mit ihrem Hauptbildschirm und ihren Tastenleisten.", "Abre la página del panel elegida con su pantalla principal y sus barras de botones."],
  "Vervangt op de huidige pagina alleen het hoofdscherm en de knopbalken die in de gekozen wisselpagina zijn ingevuld. Plaats de wisselpagina op hetzelfde paneel.": ["Replaces the main screen and button bars specified in the swap page. Add the swap page to the same panel.", "Remplace l’écran principal et les barres de boutons définis dans la page de remplacement. Ajoutez cette page au même panneau.", "Ersetzt den Hauptbildschirm und die Tastenleisten, die auf der Wechselseite festgelegt sind. Fügen Sie die Wechselseite demselben Panel hinzu.", "Reemplaza la pantalla principal y las barras de botones definidas en la página de sustitución. Añade esa página al mismo panel."],
  "Toont het gekozen scherm op de huidige pagina. De knopbalken blijven staan.": ["Displays the selected screen on the current page. The button bars stay in place.", "Affiche l’écran choisi sur la page actuelle. Les barres de boutons restent en place.", "Zeigt den gewählten Bildschirm auf der aktuellen Seite. Die Tastenleisten bleiben bestehen.", "Muestra la pantalla elegida en la página actual. Las barras de botones se mantienen."],
  "Keert terug naar de pagina vanwaar je hier kwam.": ["Returns to the page you opened this page from.", "Revient à la page depuis laquelle vous avez ouvert celle-ci.", "Kehrt zu der Seite zurück, von der aus diese Seite geöffnet wurde.", "Vuelve a la página desde la que abriste esta."],
  "Bladert naar de vorige of volgende pagina in de ingestelde paginavolgorde.": ["Moves to the previous or next page in the configured page order.", "Passe à la page précédente ou suivante dans l’ordre défini.", "Wechselt zur vorherigen oder nächsten Seite in der eingestellten Reihenfolge.", "Pasa a la página anterior o siguiente en el orden configurado."],
  "⟦0⟧ aan/uit": ["Toggle ⟦0⟧", "Basculer ⟦0⟧", "⟦0⟧ ein-/ausschalten", "Alternar ⟦0⟧"],
  "⟦0⟧ inschakelen": ["Turn ⟦0⟧ on", "Allumer ⟦0⟧", "⟦0⟧ einschalten", "Encender ⟦0⟧"],
  "⟦0⟧ uitschakelen": ["Turn ⟦0⟧ off", "Éteindre ⟦0⟧", "⟦0⟧ ausschalten", "Apagar ⟦0⟧"],
  "Zijknoppen tijdens het tonen": ["Side buttons while showing this screen", "Boutons latéraux pendant l’affichage", "Seitentasten während der Anzeige", "Botones laterales durante la visualización"],
  "Acties van de huidige pagina behouden": ["Keep the current page’s actions", "Conserver les actions de la page actuelle", "Aktionen der aktuellen Seite beibehalten", "Mantener las acciones de la página actual"],
  "Acties van het gekozen hoofdscherm gebruiken": ["Use the selected screen’s actions", "Utiliser les actions de l’écran choisi", "Aktionen des gewählten Hauptbildschirms verwenden", "Usar las acciones de la pantalla seleccionada"],
  "Numeriek bereik": ["Numeric range", "Plage numérique", "Zahlenbereich", "Intervalo numérico"],
  "Kleur per waarde": ["Color by value", "Couleur par valeur", "Farbe nach Wert", "Color por valor"],
  "Kleurregel toevoegen": ["Add color rule", "Ajouter une règle de couleur", "Farbregel hinzufügen", "Añadir regla de color"],
  "Kleurregel verwijderen": ["Remove color rule", "Supprimer la règle de couleur", "Farbregel entfernen", "Eliminar regla de color"],
  "Bereik: ⟦0⟧–⟦1⟧": ["Range: ⟦0⟧–⟦1⟧", "Plage : ⟦0⟧–⟦1⟧", "Bereich: ⟦0⟧–⟦1⟧", "Intervalo: ⟦0⟧–⟦1⟧"],
  "Bereik: ⟦0⟧ en hoger": ["Range: ⟦0⟧ and above", "Plage : ⟦0⟧ et plus", "Bereich: ab ⟦0⟧", "Intervalo: ⟦0⟧ o más"],
  "Indeling knopscherm": ["Button screen layout", "Disposition de l’écran du bouton", "Anordnung des Knopfbildschirms", "Diseño de pantalla de botones"],
  "Kleur label": ["Label color", "Couleur du libellé", "Label Farbe", "Color de etiqueta"],
  "Label (optioneel)": ["Label (optional)", "Libellé (facultatif)", "Label (fakultativ)", "etiqueta (opcional)"],
  "Object toevoegen": ["Add object", "Ajouter un objet", "Objekt hinzufügen", "Agregar objeto"],
  "Object": ["Object", "Objet", "Objekt", "Objeto"],
  "SVG-code": ["SVG code", "Code SVG", "SVG-Code", "Código SVG"],
  "SVG-bestand": ["SVG file", "Fichier SVG", "SVG-Datei", "Archivo SVG"],
  "Het SVG-bestand is te groot.": ["The SVG file is too large.", "Le fichier SVG est trop volumineux.", "Die SVG-Datei ist zu groß.", "El archivo SVG es demasiado grande."],
  "Ongeldige knopindeling.": ["Invalid button layout.", "Disposition du bouton invalide.", "Ungültiges Buttonlayout.", "Diseño de botón inválido."],
  "Vul een label in.": ["Enter a label.", "Saisissez un libellé.", "Geben Sie ein Label ein.", "Introduzca una etiqueta."],
  "Knoptekst mag maximaal 48 UTF-8-bytes bevatten.": ["Button text can contain up to 48 UTF-8 bytes.", "Le texte du bouton peut contenir jusqu’à 48 octets UTF-8.", "Button-Text kann bis zu 48 UTF-8 Bytes enthalten.", "El texto de botón puede contener hasta 48 bytes UTF-8."],
  "Een object moet binnen het knopscherm van 160 × 80 pixels vallen.": ["Each object must fit within the 160 × 80 pixel button screen.", "Chaque objet doit tenir dans l’écran de 160 × 80 pixels.", "Jedes Objekt muss in den 160 × 80-Pixel-Button-Bildschirm passen.", "Cada objeto debe caber dentro de la pantalla del botón 160 × 80 píxeles."],
  "Ongeldige grootte of kleur van het knopobject.": ["Invalid size or color for the button object.", "Taille ou couleur de l’objet invalide.", "Ungültige Größe oder Farbe für das Button-Objekt.", "Tamaño o color inválido para el objeto de botón."],
  "Vul geldige tekst, een icoon of een zelfstandige SVG in.": ["Enter valid text, an icon or a self-contained SVG.", "Saisissez du texte, une icône ou un SVG autonome.", "Geben Sie gültigen Text, ein Icon oder eine in sich geschlossene SVG ein.", "Introduzca texto válido, un icono o un SVG autocontenido."],
  "Ongeldige grootte of kleur van de waarde.": ["Invalid size or color for the value.", "Taille ou couleur de la valeur invalide.", "Ungültige Größe oder Farbe für den Wert.", "Tamaño o color inválido para el valor."],
  "Staande lamp": ["Floor lamp", "Lampadaire", "Bodenlampe", "Lámpara de suelo"],
  "Booglamp": ["Arc floor lamp", "Lampadaire arqué", "Bogenbodenleuchte", "Lámpara de suelo de Arco"],
  "Driepootlamp": ["Tripod lamp", "Lampe trépied", "Stativlampe", "Lámpara triple"],
  "Staande uplighter": ["Floor uplighter", "Lampadaire indirect", "Bodenanzünder", "Piso iluminado"],
  "Tafellamp": ["Table lamp", "Lampe de table", "Tischlampe", "Lámpara de mesa"],
  "Bureaulamp": ["Desk lamp", "Lampe de bureau", "Schreibtischlampe", "Lámpara de escritorio"],
  "Nachtlampje": ["Bedside lamp", "Lampe de chevet", "Bettleuchte", "Lámpara de la cama"],
  "Paddenstoellamp": ["Mushroom lamp", "Lampe champignon", "Pilzlampe", "Lámpara de baño"],
  "Hanglamp met kap": ["Pendant shade", "Suspension à abat-jour", "Abhängender Farbton", "Sombra colgante"],
  "Hanglamp met bol": ["Globe pendant", "Suspension boule", "Globusanhänger", "Colgante de globo"],
  "Drie hanglampen": ["Triple pendant", "Suspension triple", "Dreifach-Anhänger", "Colgante triple"],
  "Kroonluchter": ["Chandelier", "Lustre", "Kronleuchter", "Lámpara de araña"],
  "Plafonnière": ["Flush ceiling light", "Plafonnier", "Deckenbeleuchtung", "Lámpara de techo de flujo"],
  "Inbouwspot": ["Recessed spotlight", "Spot encastré", "Eingelassenes Scheinwerferlicht", "Iluminación empobrecida"],
  "Railspots": ["Track lights", "Spots sur rail", "Gleisbefeuerung", "Luces de rastreo"],
  "Wandlamp": ["Wall sconce", "Applique murale", "Wandleuchte", "Cosecha de pared"],
  "Schilderijlamp": ["Picture light", "Éclairage de tableau", "Bildlicht", "Iluminación"],
  "Ledstrip": ["LED strip", "Ruban LED", "LED-Streifen", "Banda LED"],
  "Lantaarn": ["Lantern", "Lanterne", "Laternen", "Linterna"],
  "Tuinpaal met lamp": ["Garden bollard light", "Borne lumineuse de jardin", "Gartenpollenlicht", "Jardín Bollard luz"],
  "Bank": ["Sofa", "Canapé", "Sofa", "Sofá"],
  "Fauteuil": ["Armchair", "Fauteuil", "Sessel", "Silla de armas"],
  "Stoel": ["Chair", "Chaise", "Stuhl", "Presidente"],
  "Barkruk": ["Bar stool", "Tabouret de bar", "Barhocker", "Taburete de bar"],
  "Eettafel": ["Dining table", "Table à manger", "Esstisch", "Mesa de comedor"],
  "Salontafel": ["Coffee table", "Table basse", "Kaffeetisch", "Mesa de café"],
  "Bureau": ["Desk", "Bureau", "Schreibtisch", "Escritorio"],
  "Eenpersoonsbed": ["Single bed", "Lit simple", "Einzelbett", "Cama individual"],
  "Tweepersoonsbed": ["Double bed", "Lit double", "Doppelbettbett", "Cama doble"],
  "Stapelbed": ["Bunk bed", "Lit superposé", "Etagenbett", "Litera"],
  "Kledingkast": ["Wardrobe", "Armoire", "Kleiderschrank", "Armario"],
  "Boekenkast": ["Bookcase", "Bibliothèque", "Bücherregal", "Librería"],
  "Ladekast": ["Chest of drawers", "Commode", "Kommode", "Quiste de cajones"],
  "Tv-meubel": ["TV stand", "Meuble TV", "Fernsehstand", "Sala de TV"],
  "Spiegel": ["Mirror", "Miroir", "Spiegel", "Espejo"],
  "Kapstok": ["Coat rack", "Porte-manteau", "Coat Rack", "Perchero de carne"],
  "Badkamer": ["Bathroom", "Salle de bains", "Badezimmer", "Baño"],
  "Toilet": ["Toilet", "Toilettes", "Toilette", "Inodoro"],
  "Wasruimte": ["Laundry room", "Buanderie", "Wäschereiraum", "Sala de lavandería"],
  "Werkkamer": ["Office", "Bureau à domicile", "Büro", "Oficina"],
  "Kinderkamer": ["Nursery", "Chambre d’enfant", "Baumschulen", "Habitación infantil"],
  "Verlichting": ["Lighting", "Éclairage", "Beleuchtung", "Iluminación"],
  "Meubels": ["Furniture", "Mobilier", "Möbel", "Mobiliario"],
  "Voorbeeldkamer": ["Example room", "Pièce exemple", "Beispielzimmer", "Habitación de ejemplo"],
  "Kamer ⟦0⟧": ["Room ⟦0⟧", "Pièce ⟦0⟧", "Zimmer ⟦0⟧", "Habitación ⟦0⟧"],
  "Kamers": ["Rooms", "Pièces", "Zimmer", "Habitaciones"],
  "Klimaat": ["Climate", "Climat", "Klima", "Clima"],
  "Deuren en ramen": ["Doors and windows", "Portes et fenêtres", "Türen und Fenster", "Puertas y ventanas"],
  "Stroom": ["Power", "Électricité", "Stromstärke", "Poder"],
  "Weer in kleur": ["Weather in color", "Météo en couleurs", "Wetter in Farbe", "El tiempo en color"],
  "Voor dit gekleurde weericoon is paneelfirmware 0.3.⟦0⟧ of nieuwer nodig.": ["This colored weather icon requires panel firmware 0.3.⟦0⟧ or later.", "Cette icône météo en couleurs nécessite le micrologiciel 0.3.⟦0⟧ ou une version ultérieure.", "Dieses farbige Wettersymbol erfordert Panel-Firmware 0.3.⟦0⟧ oder höher.", "Este icono del tiempo de colores requiere firmware de panel 0.3.⟦0⟧ o posterior."],
  "Voor de nieuwe lamp-, meubel- en kamericonen is paneelfirmware 0.3.⟦0⟧ of nieuwer nodig.": ["The new lighting, furniture and room icons require panel firmware 0.3.⟦0⟧ or later.", "Les nouvelles icônes d’éclairage, de mobilier et de pièces nécessitent le micrologiciel 0.3.⟦0⟧ ou ultérieur.", "Die neuen Beleuchtungs-, Möbel- und Raumsymbole erfordern Panel-Firmware 0.3.⟦0⟧ oder höher.", "Los nuevos iconos de iluminación, mobiliario y sala requieren firmware de panel 0.3.⟦0⟧ o posterior."],
  "Zonnig": ["Sunny", "Ensoleillé", "Sonnig", "Soleado"],
  "Heldere nacht": ["Clear night", "Nuit dégagée", "Klare Nacht", "Noche clara"],
  "Overwegend zonnig": ["Mostly sunny", "Majoritairement ensoleillé", "Meistens sonnig", "Casi soleado."],
  "Halfbewolkte nacht": ["Partly cloudy night", "Nuit partiellement nuageuse", "teilweise bewölkte Nacht", "Noche nublada"],
  "Overwegend bewolkt": ["Mostly cloudy", "Majoritairement nuageux", "Hauptsächlich trüb", "Sobre todo nublado"],
  "Zwaarbewolkt": ["Overcast", "Couvert", "Überschüssig", "Cubierto"],
  "Motregen": ["Drizzle", "Bruine", "Nieselregen", "Llovizna"],
  "Buien met opklaringen": ["Showers with sunny spells", "Averses et éclaircies", "Duschen mit Sonnenzaubern", "Duchas con hechizos soleados"],
  "IJzel": ["Freezing rain", "Pluie verglaçante", "Einfrieren von Regen", "Lluvia liberadora"],
  "Zware sneeuwval": ["Heavy snowfall", "Fortes chutes de neige", "Schwerer Schneefall", "Gran nieve"],
  "Onweer met zware regen": ["Thunderstorm with heavy rain", "Orage et fortes pluies", "Gewitter mit starkem Regen", "Tormenta con lluvia pesada"],
  "Harde wind": ["Strong wind", "Vent fort", "Starker Wind", "Fuerte viento"],
  "UV-index": ["UV index", "Indice UV", "UV-Index", "Índice UV"],
  "Windkracht": ["Wind speed", "Force du vent", "Windgeschwindigkeit", "Velocidad del viento"],
  "Windrichting": ["Wind direction", "Direction du vent", "Windrichtung", "Dirección del viento"],
  "Windstoten": ["Wind gusts", "Rafales", "Windböen", "Gotas de viento"],
  "Luchtvochtigheid": ["Humidity", "Humidité de l’air", "Luftfeuchtigkeit", "Humedad"],
  "Luchtdruk": ["Air pressure", "Pression atmosphérique", "Luftdruck", "Presión aérea"],
  "Zichtafstand": ["Visibility", "Visibilité", "Sichtbarkeit", "Visibilidad"],
  "Neerslagkans": ["Chance of precipitation", "Probabilité de précipitations", "Fällungsgefahr", "La oportunidad de la precipitación"],
  "Neerslaghoeveelheid": ["Precipitation amount", "Quantité de précipitations", "Niederschlagsmenge", "Cantidad de precipitación"],
  "Zonsopkomst": ["Sunrise", "Lever du soleil", "Sonnenaufgang", "Amanecer"],
  "Zonsondergang": ["Sunset", "Coucher du soleil", "Sonnenuntergang", "Puesta de sol"],
"Stel hier je paneel samen met de items uit je bibliotheek.": ["Build your panel here with the items from your library.", "Composez ici votre panneau avec les éléments de votre bibliothèque.", "Erstellen Sie Ihr Panel hier mit den Elementen aus Ihrer Bibliothek.", "Construya su panel aquí con los elementos de su biblioteca."],
"Hardblauw": ["Vivid blue", "Bleu vif", "Lebhaftblau", "Vivid azul"],
"Hardgroen": ["Vivid green", "Vert vif", "Lebhaft grün", "Vivid verde"],
"Hardrood": ["Vivid red", "Rouge vif", "Lebhaft rot", "Vivid rojo"],
"Hardgeel": ["Vivid yellow", "Jaune vif", "Lebhaftgelb", "Vivid amarillo"],
"Hardpaars": ["Vivid purple", "Violet vif", "Lebhaft lila", "Vivid morado"],
"Hardcyaan": ["Vivid cyan", "Cyan vif", "Lebhaftes Cyan", "Cian intenso"],
"Hardoranje": ["Vivid orange", "Orange vif", "Lebhafte Orange", "Vivid naranja"],
"Hardroze": ["Vivid pink", "Rose vif", "Lebhaftrosa", "Vivid rosa"],
"Heldergrijs": ["Bright gray", "Gris clair", "Hellgrau", "Brillante gris"],
"Helderwit": ["Bright white", "Blanc pur", "leuchtend weiß", "Blanco brillante"],
"Eigen kleur": ["Custom color", "Couleur personnalisée", "Kundenspezifische Farbe", "Color personalizado"],
"Rustige én felle basiskleuren, met ruimte voor je eigen kleuren": ["Soft and vivid base colors, with room for your own colors", "Des couleurs douces et vives, avec de la place pour vos propres couleurs", "Weiche und lebendige Grundfarben, mit Platz für Ihre eigenen Farben", "Colores base suaves y vívidos, con espacio para tus propios colores"],
"Zonnepanelen aan": ["Solar panels on","Panneaux solaires activés", "Solarmodule eingeschaltet", "Paneles solares encendidos"],
"Zonnepanelen uit": ["Solar panels off","Panneaux solaires désactivés", "Solarmodule ausgeschaltet", "Paneles solares apagados"],
"Accu leeg": ["Battery empty","Batterie vide", "Batterie leer", "Batería vacía"],
"Accu 25%": ["Battery 25%","Batterie 25 %", "Batterie 25 %", "Batería 25%"],
"Accu 50%": ["Battery 50%","Batterie 50 %", "Batterie 50 %", "Batería 50%"],
"Accu 75%": ["Battery 75%","Batterie 75 %", "Batterie 75 %", "Batería 75%"],
"Accu vol": ["Battery full","Batterie pleine", "Batterie voll", "Batería completa"],
"Accu opladen": ["Battery charging","Batterie en charge", "Batterieaufladung", "Carga de batería"],
"Accu ontladen": ["Battery discharging","Batterie en décharge", "Batterieentladung", "Desplazamiento de la batería"],
"Accu in rust": ["Battery idle","Batterie au repos", "Batterie im Leerlauf", "Batería idle"],
"Accu uitgeschakeld": ["Battery disabled","Batterie désactivée", "Batterie deaktiviert", "Batería desactivada"],
"Opgestaan": ["Awake", "Réveillé", "Wach auf", "Despertarse"],
"Scènes en routines": ["Scenes and routines","Scènes et routines", "Szenen und Routinen", "Escenas y rutinas"],
"Thuiskomen": ["Arriving home","Retour à la maison", "Ankunft nach Hause", "Llegando a casa"],
"Weggaan": ["Leaving home","Départ de la maison", "Haus verlassen", "Saliendo de casa"],
"Naar bed": ["Bedtime","Se coucher", "Schlafenszeit", "Hora de dormir"],
"Opstaan": ["Getting up","Se lever", "Aufstehen", "Levantarse"],
"Goedemorgen": ["Good morning","Bonjour", "Guten Morgen", "Buenos días."],
"Vakantie": ["Vacation","Vacances", "Urlaub", "Vacaciones"],
"Etenstijd": ["Dinner time","À table", "Dinnerzeit", "Hora de cenar"],
"Bezoek": ["Guests","Invités", "Gäste", "Invitados"],
"Verbergen op dit scherm": ["Hide on this screen", "Masquer sur cet écran", "Verstecken Sie sich auf diesem Bildschirm", "Escóndete en esta pantalla"],
"Verborgen op dit scherm": ["Hidden on this screen", "Masqués sur cet écran", "Versteckt auf diesem Bildschirm", "Oculto en esta pantalla"],
"Dit onderdeel is gedeeld. Je kunt het op dit scherm verbergen. Zet ‘Op alle schermen tonen’ uit om het naar alleen dit scherm te verplaatsen.": ["This item is shared. You can hide it on this screen. Turn off “Show on all screens” to move it to this screen only.", "Cet élément est partagé. Vous pouvez le masquer sur cet écran. Désactivez « Afficher sur tous les écrans » pour le déplacer uniquement sur cet écran.", "Dieses Element wird geteilt. Sie können es auf diesem Bildschirm ausblenden. Deaktivieren Sie \"Auf allen Bildschirmen anzeigen\", um es nur auf diesen Bildschirm zu verschieben.", "Este artículo es compartido. Usted puede ocultarlo en esta pantalla. Apaga “Mostrar en todas las pantallas” para moverlo a esta pantalla solamente."],
"Ongeldige schermuitzonderingen.": ["Invalid screen exceptions.", "Exceptions d’écran invalides.", "Ungültige Bildschirmausnahmen.", "Excepciones de pantalla inválidas."],

"Homey-gegevensbron gebruiken": ["Use a Homey source", "Utiliser une source Homey", "Verwenden Sie eine Homey-Quelle", "Utilice una fuente Homey"],
"Wachtwoord van de MQTT-server": ["MQTT server password", "Mot de passe du serveur MQTT", "MQTT Server Passwort", "contraseña del servidor MQTT"],
"Er is een wachtwoord opgeslagen. Laat het veld leeg om dit te behouden.": ["A password is saved. Leave the field empty to keep it.", "Un mot de passe est enregistré. Laissez le champ vide pour le conserver.", "Ein Passwort wird gespeichert. Lassen Sie das Feld leer, um es zu behalten.", "Una contraseña es guardada. Deja el campo vacío para mantenerlo."],
"Vul het wachtwoord van je MQTT-server in. Laat dit alleen leeg als de server geen wachtwoord vereist.": ["Enter your MQTT server password. Leave this empty only if the server requires no password.", "Saisissez le mot de passe du serveur MQTT. Laissez ce champ vide uniquement si le serveur ne demande aucun mot de passe.", "Geben Sie Ihr MQTT-Server-Passwort ein. Lassen Sie es nur leer, wenn der Server kein Passwort benötigt.", "Introduzca su contraseña de servidor MQTT. Deje esto vacío sólo si el servidor no requiere contraseña."],
"Verbinding testen": ["Test connection", "Tester la connexion", "Prüfanschluss", "Conexión de prueba"],
"Verbinding testen…": ["Testing connection…", "Test de connexion…", "Verbindungstest…", "Prueba de conexión…"],
"Test de ingevulde verbinding zonder op te slaan. De test verstuurt geen berichten.": ["Test the entered connection without saving. The test sends no messages.", "Testez la connexion saisie sans enregistrer. Le test n’envoie aucun message.", "Testen Sie die eingegebene Verbindung ohne Speichern. Der Test sendet keine Nachrichten.", "Prueba la conexión entrada sin guardar. La prueba no envía mensajes."],
"Test geslaagd: de server is bereikbaar en de inloggegevens zijn geaccepteerd. Sla je instellingen op om deze verbinding te gebruiken.": ["Test passed: the server is reachable and the credentials were accepted. Save your settings to use this connection.", "Test réussi : le serveur est accessible et les identifiants ont été acceptés. Enregistrez les réglages pour utiliser cette connexion.", "Test bestanden: Der Server ist erreichbar und die Anmeldeinformationen wurden akzeptiert. Speichern Sie Ihre Einstellungen, um diese Verbindung zu verwenden.", "Prueba pasada: el servidor es accesible y las credenciales fueron aceptadas. Guarda tus ajustes para usar esta conexión."],
"Test mislukt: ⟦0⟧": ["Test failed: ⟦0⟧", "Échec du test : ⟦0⟧", "Test fehlgeschlagen: ⟦0⟧", "Prueba fallada: ⟦0⟧"],
"Inloggen op de MQTT-server is geweigerd. Controleer gebruikersnaam en wachtwoord.": ["MQTT login was rejected. Check the username and password.", "La connexion MQTT a été refusée. Vérifiez le nom d’utilisateur et le mot de passe.", "MQTT Login wurde abgelehnt. Überprüfen Sie den Benutzernamen und das Passwort.", "MQTT login fue rechazado. Compruebe el nombre de usuario y la contraseña."],
"De MQTT-servernaam is niet gevonden. Controleer het serveradres.": ["The MQTT server name was not found. Check the server address.", "Le nom du serveur MQTT est introuvable. Vérifiez l’adresse.", "Der Name des MQTT-Servers wurde nicht gefunden.", "No se encontró el nombre del servidor MQTT. Compruebe la dirección del servidor."],
"De MQTT-server weigert de verbinding. Controleer het adres, de poort en of de server draait.": ["The MQTT server refused the connection. Check the address, port and whether the server is running.", "Le serveur MQTT refuse la connexion. Vérifiez l’adresse, le port et si le serveur fonctionne.", "Der MQTT-Server verweigerte die Verbindung. Überprüfen Sie die Adresse, den Port und ob der Server läuft.", "El servidor MQTT rechazó la conexión. Compruebe la dirección, el puerto y si el servidor está funcionando."],
"De beveiligde MQTT-verbinding kon niet worden gecontroleerd. Controleer het servercertificaat.": ["The secure MQTT connection could not be verified. Check the server certificate.", "La connexion MQTT sécurisée n’a pas pu être vérifiée. Vérifiez le certificat du serveur.", "Die sichere MQTT-Verbindung konnte nicht verifiziert werden. Überprüfen Sie das Serverzertifikat.", "La conexión MQTT segura no puede ser verificada. Compruebe el certificado del servidor."],
"De MQTT-server is niet bereikbaar. Controleer het adres, de poort en het netwerk.": ["The MQTT server is unreachable. Check the address, port and network.", "Le serveur MQTT est inaccessible. Vérifiez l’adresse, le port et le réseau.", "Der MQTT-Server ist nicht erreichbar. Überprüfen Sie die Adresse, den Port und das Netzwerk.", "El servidor MQTT es inalcanzable. Compruebe la dirección, el puerto y la red."],
"Geen antwoord van de MQTT-server. Controleer het adres, de poort en het netwerk.": ["No response from the MQTT server. Check the address, port and network.", "Aucune réponse du serveur MQTT. Vérifiez l’adresse, le port et le réseau.", "Keine Antwort vom MQTT-Server. Überprüfen Sie Adresse, Port und Netzwerk.", "No hay respuesta del servidor MQTT. Compruebe la dirección, el puerto y la red."],
"Lamp uit": ["Light off", "Lampe éteinte", "Licht ausgeschaltet", "Luz apagada"],
"Lamp aan": ["Light on", "Lampe allumée", "Licht auf", "Luz"],
"Muziek uit": ["Music off", "Musique arrêtée", "Musik ausgeschaltet", "Música apagada"],
"Zonwering uit": ["Awning extended", "Store déployé", "Markise verlängert", "Toldo extendido"],
"Zonwering half uit": ["Awning half extended", "Store à moitié déployé", "Markettenhälfte verlängert", "Se extendió la mitad."],
"Zonwering ingetrokken": ["Awning retracted", "Store replié", "Markise eingefahren", "Toldo recogido"],
"Alarm actief": ["Alarm ringing", "Alarme déclenchée", "Alarmgeräusche", "Anillo de alarma"],
"Onweer": ["Thunderstorm", "Orage", "Gewitter", "Tormenta eléctrica"],
"Sneeuwbuien": ["Snow showers", "Averses de neige", "Schneeduschen", "Duchas de nieve"],
"Natte sneeuw": ["Sleet", "Pluie et neige", "Schneeregen", "Aguanieve"],
"Hagel": ["Hail", "Grêle", "Hagel", "Granizo"],
"Mist": ["Fog", "Brouillard", "Nebel", "Niebla"],
"Halfbewolkt": ["Partly cloudy", "Partiellement nuageux", "teilweise trüb", "Parte nublada"],
"Zware regen": ["Heavy rain", "Forte pluie", "Starkregen", "Lluvia pesada"],
"Radio aan": ["Radio on", "Radio allumée", "Funkgerät", "Radio encendida"],
"Radio uit": ["Radio off", "Radio éteinte", "Radio aus", "Radio apagada"],
"Luidspreker aan": ["Speaker on", "Enceinte allumée", "Referent auf", "Presidente"],
"Luidspreker uit": ["Speaker off", "Enceinte éteinte", "Speaker Off", "Despacho."],
"Airco aan": ["Air conditioning on", "Climatisation allumée", "Klimaanlage auf", "Aire acondicionado en"],
"Airco uit": ["Air conditioning off", "Climatisation éteinte", "Klimaanlage ausgeschaltet", "Aire acondicionado apagado"],
"Kerstboom": ["Christmas tree", "Sapin de Noël", "Weihnachtsbaum", "Árbol de Navidad"],
"Kerstverlichting aan": ["Christmas lights on", "Guirlande allumée", "Weihnachtsbeleuchtung eingeschaltet", "Luces de Navidad encendidas"],
"Kerstverlichting uit": ["Christmas lights off", "Guirlande éteinte", "Weihnachtslichter aus", "Luces de Navidad apagadas"],
"Robotstofzuiger": ["Robot vacuum", "Robot aspirateur", "Robotervakuum", "Vacuno robot"],
"Robotstofzuiger uit": ["Robot vacuum off", "Robot aspirateur arrêté", "Roboter-Vakuum abgeschaltet", "Robot vacío"],
"Grasmaairobot": ["Robot mower", "Robot tondeuse", "Robotermäher", "Robot cortacésped"],
"Grasmaairobot uit": ["Robot mower off", "Robot tondeuse arrêté", "Robotermäher abgeschaltet", "Robot cortacésped apagado"],
"Plant": ["Plant", "Plante", "Pflanzen", "Planta"],
"Waterkraan aan": ["Water tap on", "Robinet ouvert", "Wasserhahn auf", "Grifo de agua"],
"Waterkraan uit": ["Water tap off", "Robinet fermé", "Wasserabscheidung", "Grifo de agua apagado"],
"Beregening aan": ["Irrigation on", "Arrosage activé", "Bewässerung am", "Riego sobre"],
"Beregening uit": ["Irrigation off", "Arrosage désactivé", "Bewässerung abgeschaltet", "Irrigación fuera"],
"Internet": ["Internet", "Internet", "Internet", "Internet"],
"Internet uit": ["Internet disconnected", "Internet déconnecté", "Internet getrennt", "Internet desconectado"],
"Wifi": ["Wi-Fi", "Wi-Fi", "Wi-Fi", "Wi-Fi"],
"Wifi uit": ["Wi-Fi off", "Wi-Fi désactivé", "Wi-Fi Off", "Wi-Fi apagado"],
"Tuin en water": ["Garden and water", "Jardin et eau", "Garten und Wasser", "Jardín y agua"],
"Netwerk": ["Network", "Réseau", "Netz", "Red"],
"Bron": ["Source", "Source", "Quelle", "Fuente"],
"MQTT-server": ["MQTT server", "Serveur MQTT", "MQTT-Server", "Servidor MQTT"],
"Waarde ontvangen als": ["Receive value as", "Recevoir la valeur comme", "Empfangen Sie den Wert als", "Recibir valor como"],
"Getal": ["Number", "Nombre", "Nummer", "Número"],
"Berichtformaat": ["Message format", "Format du message", "Nachrichtenformat", "Formato de mensaje"],
"Losse waarde": ["Plain value", "Valeur simple", "Einfachwert", "Valor nominal"],
"JSON-bericht": ["JSON message", "Message JSON", "JSON-Nachricht", "Mensaje de JSON"],
"JSON-veld": ["JSON field", "Champ JSON", "JSON-Feld", "Campo JSON"],
"Versturen bij": ["Send on", "Envoyer lors de", "Senden Sie auf", "Enviad."],
"Klikken": ["Click", "Clic", "Klicken", "Haga clic"],
"Lang indrukken": ["Long press", "Appui long", "Langpresse", "Pulsación larga"],
"Voert de actie één keer uit na 1 seconde vasthouden.": ["Runs the action once after holding for 1 second.", "Exécute l’action une fois après un maintien d’une seconde.", "Führt die Aktion einmal aus, nachdem es 1 Sekunde lang gehalten wurde.", "Ejecute la acción una vez después de esperar 1 segundo."],
"Kies een losse langdrukactie bij een knop zonder herhaalstap.": ["Choose a separate long-press action on a button without a repeating step.", "Choisissez une action d’appui long distincte sur un bouton sans pas répété.", "Wählen Sie eine separate Aktion mit langem Drücken auf einer Taste ohne einen sich wiederholenden Schritt.", "Elija una acción de larga presión separada en un botón sin un paso de repetición."],
"Voor lang indrukken is paneelfirmware 0.3.80 of nieuwer nodig.": ["Long press requires panel firmware 0.3.80 or later.", "L’appui long nécessite le micrologiciel du panneau 0.3.80 ou ultérieur.", "Lange Presse erfordert Panel-Firmware 0,3.80 oder höher.", "La prensa larga requiere firmware de panel 0.3.80 o posterior."],
"Berichtinhoud": ["Message content", "Contenu du message", "Nachrichteninhalt", "Contenido del mensaje"],
"Waarde controleren": ["Check value", "Vérifier la valeur", "Wert prüfen", "Comprobar valor"],
"Bericht testen": ["Test message", "Tester le message", "Nachricht testen", "Mensaje de prueba"],
"MQTT-bericht versturen": ["Send MQTT message", "Envoyer un message MQTT", "MQTT-Nachricht senden", "Enviar mensaje MQTT"],
"MQTT-bericht verstuurd.": ["MQTT message sent.", "Message MQTT envoyé.", "MQTT-Nachricht gesendet.", "Mensaje de MQTT enviado."],
"Laatst ontvangen: ⟦0⟧": ["Last received: ⟦0⟧", "Dernière valeur reçue : ⟦0⟧", "Zuletzt erhalten: ⟦0⟧", "Última recepción: ⟦0⟧"],
"Server niet beschikbaar": ["Server unavailable", "Serveur indisponible", "Server nicht verfügbar", "Servidor no disponible"],
"Voeg eerst een ingeschakelde server toe bij Configuratie → MQTT.": ["First add an enabled server in Configuration → MQTT.", "Ajoutez d’abord un serveur activé dans Configuration → MQTT.", "Fügen Sie zunächst einen aktivierten Server in Configuration → MQTT hinzu.", "Primero añade un servidor habilitado en Configuración → MQTT."],
"De knop verstuurt één bericht. Een aan/uit-status wordt niet automatisch teruggelezen.": ["The button sends one message. An on/off state is not read back automatically.", "Le bouton envoie un message. Un état marche/arrêt n’est pas lu automatiquement.", "Der Button sendet eine Nachricht. Ein Ein/Aus wird nicht automatisch zurückgelesen.", "El botón envía un mensaje. Un estado de encendido/apagado no se lee automáticamente."],
"Testen verstuurt het bericht direct.": ["Testing sends the message immediately.", "Le test envoie le message immédiatement.", "Testen sendet die Nachricht sofort.", "La prueba envía el mensaje inmediatamente."],
"Controleer het topic om een ontvangen waarde in het voorbeeld te zien.": ["Check the topic to see a received value in the preview.", "Vérifiez le topic pour afficher une valeur reçue dans l’aperçu.", "Überprüfen Sie das Thema, um einen empfangenen Wert in der Vorschau zu sehen.", "Revise el tema para ver un valor recibido en la vista previa."],
"De waarde volgt de gekozen bron. Bij indrukken gebeurt er niets en blijft de led uit.": ["The value follows the selected source. Pressing does nothing and the LED stays off.", "La valeur suit la source choisie. Un appui ne déclenche aucune action et la LED reste éteinte.", "Der Wert folgt der ausgewählten Quelle. Drücken tut nichts und die LED bleibt ausgeschaltet.", "El valor sigue a la fuente seleccionada. La prensa no hace nada y el LED se mantiene apagado."],
"Nog geen bericht ontvangen. Controleer het topic of verstuur een nieuwe waarde.": ["No message received yet. Check the topic or publish a new value.", "Aucun message reçu. Vérifiez le topic ou publiez une nouvelle valeur.", "Noch keine Nachricht erhalten. Überprüfen Sie das Thema oder veröffentlichen Sie einen neuen Wert.", "No se ha recibido ningún mensaje todavía. Revisa el tema o publica un nuevo valor."],
"MQTT is niet verbonden.": ["MQTT is disconnected.", "MQTT est déconnecté.", "MQTT ist getrennt.", "MQTT está desconectado."],
"Het MQTT-topic kon niet worden gelezen.": ["The MQTT topic could not be read.", "Le topic MQTT n’a pas pu être lu.", "Das Thema MQTT konnte nicht gelesen werden.", "El tema del MQTT no podía leerse."],
"De gekozen MQTT-server bestaat niet of is uitgeschakeld.": ["The selected MQTT server does not exist or is disabled.", "Le serveur MQTT choisi n’existe pas ou est désactivé.", "Der ausgewählte MQTT-Server existiert nicht oder ist deaktiviert.", "El servidor MQTT seleccionado no existe o está deshabilitado."],
"Ongeldige MQTT-koppeling.": ["Invalid MQTT binding.", "Liaison MQTT invalide.", "Ungültige MQTT-Bindung.", "Inválido MQTT vinculante."],
"Kies een MQTT-server.": ["Choose an MQTT server.", "Choisissez un serveur MQTT.", "Wählen Sie einen MQTT-Server.", "Elija un servidor MQTT."],
"Vul een exact MQTT-topic in, zonder + of #.": ["Enter an exact MQTT topic without + or #.", "Saisissez un topic MQTT exact sans + ni #.", "Geben Sie ein genaues MQTT-Thema ohne + oder # ein.", "Introduzca un tema MQTT exacto sin + o #."],
"Gebruik maximaal 2000 tekens voor het MQTT-bericht.": ["Use up to 2000 characters for the MQTT message.", "Utilisez au maximum 2000 caractères pour le message MQTT.", "Verwenden Sie bis zu 2000 Zeichen für die MQTT-Nachricht.", "Utilice hasta 2000 caracteres para el mensaje MQTT."],
"Kies klikken of lang indrukken voor de MQTT-actie.": ["Choose click or long press for the MQTT action.", "Choisissez clic ou appui long pour l’action MQTT.", "Wählen Sie Klick oder langen Druck für die MQTT-Aktion.", "Elija clic o larga prensa para la acción MQTT."],
"Kies losse waarde of JSON-bericht.": ["Choose a plain value or JSON message.", "Choisissez une valeur simple ou un message JSON.", "Wählen Sie einen einfachen Wert oder eine JSON-Nachricht.", "Elija un valor llano o mensaje JSON."],
"Vul een JSON-veld in.": ["Enter a JSON field.", "Saisissez un champ JSON.", "Geben Sie ein JSON-Feld ein.", "Entra en un campo JSON."],
"Kies JSON-bericht om een JSON-veld te gebruiken.": ["Choose JSON message to use a JSON field.", "Choisissez message JSON pour utiliser un champ JSON.", "Wählen Sie die JSON-Nachricht aus, um ein JSON-Feld zu verwenden.", "Elija el mensaje JSON para usar un campo JSON."],
"Kies getal of tekst voor de MQTT-waarde.": ["Choose number or text for the MQTT value.", "Choisissez nombre ou texte pour la valeur MQTT.", "Wählen Sie die Zahl oder den Text für den MQTT-Wert.", "Seleccione el número o texto para el valor MQTT."],
"Gebruik een JSON-veld zoals temperature of sensor.temperature.": ["Use a JSON field such as temperature or sensor.temperature.", "Utilisez un champ JSON comme temperature ou sensor.temperature.", "Verwenden Sie ein JSON-Feld wie Temperatur oder sensor.temperature.", "Use un campo JSON como temperatura o sensor.temperatura."],
"Het JSON-veld ontbreekt of het bericht bevat geen geldige JSON.": ["The JSON field is missing or the message is not valid JSON.", "Le champ JSON est absent ou le message ne contient pas de JSON valide.", "Das JSON-Feld fehlt oder die Nachricht ist nicht gültig JSON.", "El campo JSON está desaparecido o el mensaje no es válido JSON."],
"Het MQTT-veld bevat geen losse waarde.": ["The MQTT field does not contain a scalar value.", "Le champ MQTT ne contient pas de valeur simple.", "Das MQTT-Feld enthält keinen skalaren Wert.", "El campo MQTT no contiene un valor escalar."],
"Het MQTT-bericht bevat geen geldig getal.": ["The MQTT message does not contain a valid number.", "Le message MQTT ne contient pas de nombre valide.", "Die MQTT-Nachricht enthält keine gültige Nummer.", "El mensaje MQTT no contiene un número válido."],
"Kies de standaardweergave voor een MQTT-waarde.": ["Choose the default format for an MQTT value.", "Choisissez le format standard pour une valeur MQTT.", "Wählen Sie das Standardformat für einen MQTT-Wert.", "Elija el formato predeterminado para un valor MQTT."],
"Op alle schermen tonen": ["Show on all screens", "Afficher sur tous les écrans", "Auf allen Bildschirmen anzeigen", "Mostrar en todas las pantallas"],
"Dit onderdeel staat op alle hoofdschermen. Zet het vinkje uit om het alleen op dit scherm te tonen.": ["This item appears on all main screens. Uncheck to show it only on this screen.", "Cet élément apparaît sur tous les écrans principaux. Décochez pour l’afficher uniquement sur cet écran.", "Dieses Element erscheint auf allen Hauptbildschirmen und wird deaktiviert, um es nur auf diesem Bildschirm anzuzeigen.", "Este artículo aparece en todas las pantallas principales. Desmarque para mostrarlo sólo en esta pantalla."],
"Zet het vinkje aan om dit onderdeel op alle hoofdschermen te tonen.": ["Check to show this item on all main screens.", "Cochez pour afficher cet élément sur tous les écrans principaux.", "Überprüfen Sie, ob dieses Element auf allen Hauptbildschirmen angezeigt wird.", "Compruebe para mostrar este artículo en todas las pantallas principales."],
"De schermonderdelen zijn niet op de juiste pagina’s teruggelezen.": ["The display items were not read back on the correct pages.", "Les éléments de l’écran n’ont pas été relus sur les bonnes pages.", "Die Anzeigeelemente wurden nicht auf den richtigen Seiten zurückgelesen.", "Los elementos de pantalla no fueron leídos en las páginas correctas."],

"Deze plaatsingsopdracht is niet meer beschikbaar. Open de configuratie opnieuw om de paneelstatus te controleren.": ["This placement request is no longer available. Reopen configuration to check the panel status.", "Cette demande de mise en place n’est plus disponible. Rouvrez la configuration pour vérifier l’état du panneau.", "Diese Platzierungsanfrage ist nicht mehr verfügbar. Konfiguration erneut öffnen, um den Panelstatus zu überprüfen.", "Esta solicitud de colocación ya no está disponible. Configuración de reabrir para comprobar el estado del panel."],
"Ongeldige plaatsingsopdracht.": ["Invalid placement request.", "Demande de mise en place invalide.", "Antrag auf ungültige Platzierung.", "Solicitud de colocación inválida."],
"Het paneel reageerde niet op het plaatsen van de configuratie. Controleer de verbinding en probeer opnieuw.": ["The panel did not respond while placing the configuration. Check the connection and try again.", "Le panneau n’a pas répondu lors de la mise en place de la configuration. Vérifiez la connexion et réessayez.", "Das Panel reagierte nicht, während die Konfiguration platziert wurde. Überprüfen Sie die Verbindung und versuchen Sie es erneut.", "El panel no respondió al colocar la configuración. Revise la conexión e inténtelo de nuevo."],
"Het plaatsen duurt langer dan verwacht. Open de configuratie opnieuw om de status te controleren.": ["Placement is taking longer than expected. Reopen configuration to check the status.", "La mise en place prend plus de temps que prévu. Rouvrez la configuration pour vérifier l’état.", "Die Platzierung dauert länger als erwartet. Konfiguration erneut öffnen, um den Status zu überprüfen.", "La ubicación está tomando más tiempo de lo esperado. Configuración de reabrir para comprobar el estado."],
"De configuratie kon niet op het paneel worden geplaatst.": ["The configuration could not be placed on the panel.", "La configuration n’a pas pu être placée sur le panneau.", "Die Konfiguration konnte nicht auf dem Panel platziert werden.", "La configuración no se puede colocar en el panel."],
"De plaatsing is afgerond, maar de bevestiging ontbreekt. Open de configuratie opnieuw.": ["Placement has finished, but confirmation is missing. Reopen configuration.", "La mise en place est terminée, mais la confirmation manque. Rouvrez la configuration.", "Die Platzierung ist abgeschlossen, aber die Bestätigung fehlt.", "La ubicación ha terminado, pero falta confirmación. Configuración de reabrir."],
"Configuratie op ⟦0⟧ geplaatst en gecontroleerd. Het concept bevat nog wijzigingen.": ["Configuration placed on ⟦0⟧ and verified. The draft still has changes.", "Configuration placée sur ⟦0⟧ et vérifiée. Le brouillon contient encore des modifications.", "Konfiguration auf ⟦0⟧ übertragen und geprüft. Der Entwurf enthält noch Änderungen.", "Configuración aplicada en ⟦0⟧ y verificada. El borrador aún contiene cambios."],
"Configuratie op ⟦0⟧ geplaatst en gecontroleerd.": ["Configuration placed on ⟦0⟧ and verified.", "Configuration placée sur ⟦0⟧ et vérifiée.", "Konfiguration auf ⟦0⟧ platziert und verifiziert.", "Configuración colocada en ⟦0⟧ y verificada."],
"Opslaan en plaatsen op ⟦10⟧": ["Save and place on ⟦10⟧", "Enregistrer et placer sur ⟦10⟧", "Speichern und Platzieren auf ⟦10⟧", "Guardar y colocar en ⟦10⟧"],
"Nu plaatsen op ⟦0⟧": ["Place on ⟦0⟧ now", "Placer sur ⟦0⟧ maintenant", "Platzieren Sie jetzt auf ⟦0⟧", "Lugar en ⟦0⟧ ahora"],
"Plaatsen op": ["Place on", "Placer sur", "Ort am", "Lugar en"],
"Plaatsen en controleren…": ["Placing and verifying…", "Mise en place et vérification…", "Platzierung und Überprüfung…", "Colocando y verificando…"],
"Op paneel plaatsen": ["Place on panel", "Placer sur le panneau", "Auf das Panel übertragen", "Enviar al panel"],
"Plaatsen…": ["Placing…", "Mise en place…", "Platzierung…", "Colocando…"],
"Ontwerp versturen · ⟦0⟧%": ["Sending design · ⟦0⟧%", "Envoi de la configuration · ⟦0⟧%", "Design senden · ⟦0⟧%", "Diseño de envío · ⟦0⟧%"],
"Ontwerp voorbereiden…": ["Preparing design…", "Préparation de la configuration…", "Vorbereitung des Designs…", "Preparando el diseño…"],
"Wachten op paneelbevestiging…": ["Waiting for panel confirmation…", "En attente de la confirmation du panneau…", "Warten auf Panel-Bestätigung…", "Esperando la confirmación del panel…"],
"Wordt geplaatst…": ["Placing…", "Mise en place…", "Platzierung…", "Colocando…"],
"Concept gewijzigd · geplaatst ontwerp actief": ["Draft changed · published design active", "Brouillon modifié · conception publiée active", "Entwurf geändert · Veröffentlichtes Design aktiv", "Proyecto cambiado · diseño publicado activo"],
  "Ander ontwerp op paneel": ["Different design on panel", "Autre conception sur le panneau", "Unterschiedliches Design auf dem Panel", "Diferente diseño en panel"],
  "Studio kan het actieve ontwerp niet koppelen. Plaats een ontwerp om de koppeling te herstellen.": ["Studio cannot match the active design. Publish a design to restore the connection.", "Studio ne peut pas identifier la conception active. Publiez une conception pour rétablir la connexion.", "Studio kann nicht mit dem aktiven Design übereinstimmen. Veröffentlichen Sie ein Design zur Wiederherstellung der Verbindung.", "Studio no puede coincidir con el diseño activo. Publicar un diseño para restaurar la conexión."],
  "Nog niet geïnstalleerd op paneel": ["Not yet installed on panel", "Pas encore installé sur le panneau", "Noch nicht auf dem Panel installiert", "Aún no está instalado en el panel"],
"Deze opbouw heeft meer dan drie knopmodules.": ["This panel has more than three button modules.", "Ce panneau comporte plus de trois modules de boutons.", "Dieses Panel hat mehr als drei Tastenmodule.", "Este panel tiene más de tres módulos de botones."],
"Versturen…": ["Sending…", "Envoi…", "Versenden…", "Enviando…"],
"Naar paneel versturen": ["Send to panel", "Envoyer au panneau", "Senden an Panel", "Enviar al panel"],
"Actief op paneel": ["Active on panel", "Actif sur le panneau", "Auf dem Panel aktiv", "Activo en el panel"],
"Wordt verstuurd…": ["Sending…", "Envoi en cours…", "Versenden…", "Enviando…"],
"Nog te versturen": ["Not yet sent", "À envoyer", "Noch nicht gesendet", "Aún no se ha enviado"],
"Deze paneelconfiguratie bestaat niet meer.": ["This panel configuration no longer exists.", "Cette configuration de panneau n’existe plus.", "Diese Panel-Konfiguration existiert nicht mehr.", "Esta configuración del panel ya no existe."],
"Dit paneel is nog gekoppeld aan Homey. Verwijder eerst het apparaat in Homey.": ["This panel is still paired with Homey. Remove the device in Homey first.", "Ce panneau est toujours associé à Homey. Supprimez d’abord l’appareil dans Homey.", "Dieses Panel ist immer noch mit Homey gekoppelt. Entfernen Sie das Gerät zuerst in Homey.", "Este panel todavía está emparejado con Homey. Quitar el dispositivo en Homey primero."],
"Paneelconfiguratie verwijderd.": ["Panel configuration removed.", "Configuration du panneau supprimée.", "Panel-Konfiguration entfernt.", "Se retira la configuración del panel."],
"Kies een gekoppeld paneel of verwijder hierboven de opgeslagen paneelconfiguratie.": ["Choose a paired panel or remove the saved panel configuration above.", "Choisissez un panneau associé ou supprimez sa configuration enregistrée ci-dessus.", "Wählen Sie ein gepaartes Panel aus oder entfernen Sie die gespeicherte Panel-Konfiguration oben.", "Elija un panel pareado o elimine la configuración del panel guardado arriba."],
"Opnieuw controleren": ["Check again", "Vérifier à nouveau", "Nochmals prüfen", "Mira otra vez."],
"Paneel verwijderen?": ["Remove panel?", "Supprimer le panneau ?", "Panel entfernen?", "¿Retirar el panel?"],
"Paneel verwijderen": ["Remove panel", "Supprimer le panneau", "Fenster entfernen", "Quitar el panel"],
"Het paneel is nog gekoppeld aan Homey. Controleer de stroomvoorziening en netwerkverbinding.": ["The panel is still paired with Homey. Check its power supply and network connection.", "Le panneau est toujours associé à Homey. Vérifiez son alimentation et sa connexion réseau.", "Das Panel ist immer noch mit Homey gepaart. Überprüfen Sie die Stromversorgung und die Netzwerkverbindung.", "El panel sigue emparejado con Homey. Compruebe su fuente de alimentación y conexión de red."],
"Dit paneel is niet meer gekoppeld aan Homey. Je kunt de opgeslagen paneelconfiguratie verwijderen.": ["This panel is no longer paired with Homey. You can remove its saved panel configuration.", "Ce panneau n’est plus associé à Homey. Vous pouvez supprimer sa configuration enregistrée.", "Dieses Panel ist nicht mehr mit Homey gekoppelt. Sie können die gespeicherte Panel-Konfiguration entfernen.", "Este panel ya no está emparejado con Homey. Puede eliminar su configuración de panel guardado."],
"Paneel niet bereikbaar": ["Panel unreachable", "Panneau inaccessible", "Panel nicht erreichbar", "Panel inaccesible"],
"Paneel niet gevonden": ["Panel not found", "Panneau introuvable", "Panel nicht gefunden", "No se encuentra el panel"],
"Vul een geldige stap of doelwaarde in.": ["Enter a valid step or target value.", "Saisissez un pas ou une valeur cible valide.", "Geben Sie einen gültigen Schritt- oder Zielwert ein.", "Ingrese un valor de paso o de destino válido."],
"Ongeldige voorbeeldactie.": ["Invalid example action.", "Action d’exemple invalide.", "Ungültige Beispielaktion.", "Acción de ejemplo inválido."],
"Harder": ["Louder", "Plus fort", "Lautstärke", "Más alto"],
"Zachter": ["Quieter", "Moins fort", "Leise", "Silencio."],
"Dimmer": ["Dimmer", "Variateur", "Dimmer", "Regulador de luz"],
  "Dimmer klassiek": ["Classic dimmer", "Variateur classique", "Klassischer Dimmer", "Dimmer clásico"],
  "Dimmer min": ["Dimmer down", "Variateur moins", "Absinken", "Dimmer hacia abajo"],
  "Dimmer plus": ["Dimmer up", "Variateur plus", "Dimmer nach oben", "Aumentar brillo"],
"Shutter": ["Shutter", "Volet", "Rollladen", "Persiana"],
"Poort": ["Gate", "Portail", "Tor", "Puerta"],
"Lamp rechts": ["Right light", "Lampe droite", "Lampe rechts", "Luz derecha"],
"Lamp links": ["Left light", "Lampe gauche", "Lampe links", "Luz izquierda"],
"Voorbeeldactie: kies een apparaat om deze knop te activeren.": ["Example action: choose a device to activate this button.", "Action d’exemple : choisissez un appareil pour activer ce bouton.", "Beispielaktion: Wählen Sie ein Gerät, um diesen Button zu aktivieren.", "Acción de ejemplo: elija un dispositivo para activar este botón."],
"Voordeur": ["Front door", "Porte d’entrée", "Vordertür", "Puerta frontal"],
"Woonkamer": ["Living room", "Salon", "Wohnzimmer", "Sala de estar"],
"Keuken": ["Kitchen", "Cuisine", "Küche", "Cocina"],
"Slaapkamer": ["Bedroom", "Chambre", "Schlafzimmer", "Dormitorio"],
"Garage": ["Garage", "Garage", "Garage", "Garaje"],
"Bijkeuken": ["Utility room", "Buanderie", "Versorgungsraum", "Lavadero"],
"IP-adres paneel": ["Panel IP address", "Adresse IP du panneau", "Panel IP-Adresse", "Dirección IP del panel"],
"Homey en dit paneel": ["Homey and this panel", "Homey et ce panneau", "Homey und dieses Panel", "Homey y este panel"],
"Datum en tijd":["Date and time", "Date et heure", "Datum und Uhrzeit", "Fecha y hora"],"Voor alle panelen":["For all panels", "Pour tous les panneaux", "Für alle Panels", "Para todos los paneles"],"Deze instellingen gelden voor alle panelen en datumwaarden op je schermen.":["These settings apply to all panels and date values on your screens.", "Ces paramètres s’appliquent à tous les panneaux et aux dates affichées sur vos écrans.", "Diese Einstellungen gelten für alle Panels und Datumswerte auf Ihren Bildschirmen.", "Estos ajustes se aplican a todos los paneles y valores de fecha en sus pantallas."],"Tijdzone van Homey":["Homey time zone", "Fuseau horaire de Homey", "Homey Zeitzone", "Zona horaria Homey"],"Opslaan past de datum- en tijdweergave direct aan.":["Saving updates the date and time display immediately.", "L’enregistrement actualise immédiatement l’affichage de la date et de l’heure.", "Das Speichern aktualisiert die Datums- und Uhrzeitanzeige sofort.", "Ahorro de actualizaciones de la fecha y la pantalla de tiempo inmediatamente."],"Datum en tijd opslaan":["Save date and time", "Enregistrer la date et l’heure", "Speichern Sie Datum und Uhrzeit", "Ahorra fecha y hora"],"Datum en tijd (appinstellingen)":["Date and time (app settings)", "Date et heure (paramètres de l’application)", "Datum und Uhrzeit (App-Einstellungen)", "Fecha y hora (configuración de la aplicación)"],
  "Actueel spelersvolume": [
    "Live player volume",
    "Volume actuel du lecteur",
    "Live-Spielervolumen",
    "Volumen de reproductor en vivo"
  ],
  "Studio leest de speler voor elke volumestap uit.": [
    "Studio reads the player before each volume step.",
    "Studio lit le volume du lecteur avant chaque ajustement.",
    "Studio liest den Player vor jedem Lautstärkeschritt.",
    "Studio lee el reproductor antes de cada paso de volumen."
  ],
  "(kopie)": [
    "(copy)",
    "(copie)",
    "(Kopie)",
    "(copia)"
  ],
  "testen": [
    "test",
    "tester",
    "Test",
    "prueba"
  ],
  "Helderheid moet tussen 0 en 100 procent liggen.": [
    "Brightness must be from 0 to 100%.",
    "La luminosité doit être comprise entre 0 et 100 %.",
    "Die Helligkeit muss zwischen 0 und 100 % liegen.",
    "El brillo debe ser de 0 a 100%."
  ],
  "Ongeldige paneelinstellingen.": [
    "Invalid panel settings.",
    "Réglages du panneau invalides.",
    "Ungültige Paneleinstellungen.",
    "Ajustes de panel inválidos."
  ],
  "Onbekende paneelinstelling.": [
    "Unknown panel setting.",
    "Réglage du panneau inconnu.",
    "Unbekannte Panel-Einstellung.",
    "Escenificación de panel desconocido."
  ],
  "Ongeldige schakelaar.": [
    "Invalid toggle setting.",
    "Réglage de commutateur invalide.",
    "Ungültige Kippeinstellung.",
    "Inválido ajuste de rebote."
  ],
  "Ongeldige waarde voor ⟦0⟧.": [
    "Invalid value for ⟦0⟧.",
    "Valeur invalide pour ⟦0⟧.",
    "Ungültiger Wert für ⟦0⟧.",
    "Valor inválido para ⟦0⟧."
  ],
  "Ongeldige keuze voor ⟦0⟧.": [
    "Invalid choice for ⟦0⟧.",
    "Choix invalide pour ⟦0⟧.",
    "Ungültige Wahl für ⟦0⟧.",
    "Elección inválida para ⟦0⟧."
  ],
  "Gebruik een taalcode van twee letters, bijvoorbeeld nl.": [
    "Use a two-letter code such as en.",
    "Utilisez un code à deux lettres, par exemple fr.",
    "Verwenden Sie einen Zwei-Buchstaben-Code wie en.",
    "Use un código de dos letras como en."
  ],
  "De heldere lichtsterkte moet hoger zijn dan de donkere lichtsterkte.": [
    "The bright-light threshold must exceed the low-light threshold.",
    "Le seuil de forte lumière doit dépasser celui de faible lumière.",
    "Die Helllichtschwelle muss die Helllichtschwelle überschreiten.",
    "El umbral de luz brillante debe superar el umbral de baja luz."
  ],
  "Maximaal tien extra MQTT-servers.": [
    "Up to ten extra MQTT servers.",
    "Dix serveurs MQTT supplémentaires maximum.",
    "Bis zu zehn zusätzliche MQTT-Server.",
    "Hasta diez servidores adicionales de MQTT."
  ],
  "Gebruik een unieke servernaam met letters, cijfers, - of _.": [
    "Use a unique server name with letters, digits, - or _.",
    "Utilisez un nom unique avec des lettres, chiffres, - ou _.",
    "Verwenden Sie einen eindeutigen Servernamen mit Buchstaben, Ziffern, - oder _.",
    "Utilice un nombre único del servidor con letras, dígitos, - o _."
  ],
  "Dubbele of gereserveerde MQTT-servernaam.": [
    "Duplicate or reserved MQTT server name.",
    "Nom de serveur MQTT en double ou réservé.",
    "Doppelter oder reservierter MQTT-Servername.",
    "Duplicar o reservar el nombre del servidor MQTT."
  ],
  "Gebruik alleen mqtt:// of mqtts:// met een hostnaam; vul de poort apart in.": [
    "Use mqtt:// or mqtts:// with a hostname. Enter the port separately.",
    "Utilisez mqtt:// ou mqtts:// avec un nom d’hôte. Saisissez le port séparément.",
    "Verwenden Sie mqtt:// oder mqtts:// mit einem Hostnamen.",
    "Use mqtt:// o mqts:// con un nombre de host. Ingrese el puerto por separado."
  ],
  "Ongeldige MQTT-poort.": [
    "Invalid MQTT port.",
    "Port MQTT invalide.",
    "Ungültiger MQTT-Port.",
    "Puerto MQTT inválido."
  ],
  "Ongeldige WebSocket-poort.": [
    "Invalid WebSocket port.",
    "Port WebSocket invalide.",
    "Ungültiger WebSocket-Port.",
    "Puerto WebSocket inválido."
  ],
  "Ongeldige MQTT-schakelaar.": [
    "Invalid MQTT toggle.",
    "Activation MQTT invalide.",
    "Ungültiger MQTT-Schalter.",
    "Inválido MQTT."
  ],
  "Ongeldige MQTT-inloggegevens.": [
    "Invalid MQTT credentials.",
    "Identifiants MQTT invalides.",
    "Ungültige MQTT-Anmeldeinformationen.",
    "credenciales de MQTT inválidas."
  ],
  "Vul een gebruikersnaam in bij het wachtwoord.": [
    "Enter a username for the password.",
    "Saisissez un identifiant avec le mot de passe.",
    "Geben Sie einen Benutzernamen für das Passwort ein.",
    "Introduzca un nombre de usuario para la contraseña."
  ],
  "⟦0⟧ instellen": [
    "Set ⟦0⟧",
    "Régler ⟦0⟧",
    "Setz ⟦0⟧",
    "Configurar ⟦0⟧"
  ],
  "⟦0⟧ verhogen": [
    "Increase ⟦0⟧",
    "Augmenter ⟦0⟧",
    "Erhöhung ⟦0⟧",
    "Aumentar ⟦0⟧"
  ],
  "⟦0⟧ verlagen": [
    "Decrease ⟦0⟧",
    "Diminuer ⟦0⟧",
    "Verringern ⟦0⟧",
    "Disminuir ⟦0⟧"
  ],
  "Optie niet beschikbaar.": [
    "Option unavailable.",
    "Option indisponible.",
    "Option nicht verfügbar.",
    "Opción no disponible."
  ],
  "⟦0⟧ · ⟦1⟧ — stap uitgevoerd": [
    "⟦0⟧ · ⟦1⟧ — adjusted",
    "⟦0⟧ · ⟦1⟧ — ajusté",
    "⟦0⟧ · ⟦1⟧ — angepasst",
    "⟦0⟧ · ⟦1⟧ — ajustado"
  ],
  "⟦0⟧ · gestart": [
    "⟦0⟧ · started",
    "⟦0⟧ · lancé",
    "⟦0⟧ · gestartet",
    "⟦0⟧ · comenzado"
  ],
  "⟦0⟧ ingebouwde iconen · werken zonder internet": [
    "⟦0⟧ built-in icons · work offline",
    "⟦0⟧ icônes intégrées · disponibles hors ligne",
    "⟦0⟧ eingebaute Icons · Arbeit offline",
    "⟦0⟧ iconos incorporados · trabajo fuera de línea"
  ],
  "⟦0⟧ Paginawissels zie je hier in het voorbeeld.": [
    "⟦0⟧ Page changes appear in this preview.",
    "⟦0⟧ Les changements de page apparaissent dans l’aperçu.",
    "⟦0⟧ Seitenänderungen erscheinen in dieser Vorschau.",
    "Los cambios de página ⟦0⟧ aparecen en esta vista previa."
  ],
  "⟦0⟧ resultaten": [
    "⟦0⟧ results",
    "⟦0⟧ résultats",
    "⟦0⟧ Ergebnisse",
    "Resultados ⟦0⟧"
  ],
  "⟦0⟧ van ⟦1⟧ resultaten": [
    "⟦0⟧ of ⟦1⟧ results",
    "⟦0⟧ résultats sur ⟦1⟧",
    "⟦0⟧ von ⟦1⟧ Ergebnissen",
    "Resultados ⟦0⟧ de ⟦1⟧"
  ],
  "⟦1⟧ · Firmware ⟦2⟧": [
    "⟦1⟧ · Firmware ⟦2⟧",
    "⟦1⟧ · Micrologiciel ⟦2⟧",
    "⟦1⟧ · Firmware ⟦2⟧",
    "⟦1⟧ · Firmware ⟦2⟧"
  ],
  "⟦1⟧ knopmodules · ⟦2⟧ actieve pagina’s": [
    "Modules: ⟦1⟧ · Active pages: ⟦2⟧",
    "Modules : ⟦1⟧ · Pages actives : ⟦2⟧",
    "Module: ⟦1⟧ · Aktive Seiten: ⟦2⟧",
    "Módulos: ⟦1⟧ · Páginas activas: ⟦2⟧"
  ],
  "⟦1⟧Panelen": [
    "⟦1⟧Panels",
    "⟦1⟧Panneaux",
    "⟦1⟧Panels",
    "⟦1⟧Paneles"
  ],
  "⟦15⟧ · pagina ⟦16⟧ van ⟦17⟧": [
    "⟦15⟧ · page ⟦16⟧ of ⟦17⟧",
    "⟦15⟧ · page ⟦16⟧ sur ⟦17⟧",
    "⟦15⟧ · Seite ⟦16⟧ von ⟦17⟧",
    "⟦15⟧ · página ⟦16⟧ de ⟦17⟧"
  ],
  "⟦2⟧ decimalen": [
    "⟦2⟧ decimal places",
    "⟦2⟧ décimales",
    "⟦2⟧ Dezimalstellen",
    "⟦2⟧ lugares decimales"
  ],
  "⟦3⟧ kiezen": [
    "Choose ⟦3⟧",
    "Choisir ⟦3⟧",
    "Wählen Sie ⟦3⟧",
    "Elija ⟦3⟧"
  ],
  "⟦5⟧ · Hoofdscherm⟦6⟧": [
    "⟦5⟧ · Main screen⟦6⟧",
    "⟦5⟧ · Écran principal⟦6⟧",
    "⟦5⟧ · Hauptbildschirm⟦6⟧",
    "⟦5⟧ · Pantalla principal⟦6⟧"
  ],
  "⟦5⟧Configuratie": [
    "⟦5⟧Settings",
    "⟦5⟧Réglages",
    "⟦5⟧Einstellungen",
    "⟦5⟧Configuración"
  ],
  "⟦5⟧De kleur geldt voor het lampje aan de voorkant en de wandverlichting achter de knop.": [
    "⟦5⟧The color applies to the front LED and wall light behind the button.",
    "⟦5⟧La couleur s’applique à la LED avant et au rétroéclairage mural.",
    "⟦5⟧Die Farbe gilt für die vordere LED und das Wandlicht hinter der Taste.",
    "⟦5⟧El color se aplica al LED frontal y a la luz de pared detrás del botón."
  ],
  "⟦7⟧ actieve pagina’s": [
    "Active pages: ⟦7⟧",
    "Pages actives : ⟦7⟧",
    "Aktive Seiten: ⟦7⟧",
    "Páginas activas: ⟦7⟧"
  ],
  "⟦7⟧ onderdelen": [
    "Used by ⟦7⟧ items",
    "Utilisations : ⟦7⟧",
    "Verwendet von ⟦7⟧-Artikeln",
    "Utilizado por elementos ⟦7⟧"
  ],
  "⟦9⟧ openen": [
    "Open ⟦9⟧",
    "Ouvrir ⟦9⟧",
    "⟦9⟧ öffnen",
    "Abrir ⟦9⟧"
  ],
  "+ ⟦0⟧ knopmodules": [
    "+ ⟦0⟧ button modules",
    "+ ⟦0⟧ modules de boutons",
    "+ ⟦0⟧ Tastenmodule",
    "+ módulos de botones ⟦0⟧"
  ],
  "+ Bereik": [
    "+ Range",
    "+ Plage",
    "+ Reichweite",
    "+ Rango"
  ],
  "+ Icoon": [
    "+ Icon",
    "+ Icône",
    "+ Symbol",
    "+ Icono"
  ],
  "+ Kleur toevoegen": [
    "+ Add color",
    "+ Ajouter une couleur",
    "+ Farbe hinzufügen",
    "+ Añadir color"
  ],
  "+ Waarde": [
    "+ Value",
    "+ Valeur",
    "+ Wert",
    "+ Valor"
  ],
  "+ Pagina toevoegen": [
    "+ Add page",
    "+ Ajouter une page",
    "+ Seite hinzufügen",
    "+ Añadir página"
  ],
  "+ Paneel toevoegen": [
    "+ Add panel",
    "+ Ajouter un panneau",
    "+ Panel hinzufügen",
    "+ Añadir panel"
  ],
  "+ Server toevoegen": [
    "+ Add server",
    "+ Ajouter un serveur",
    "+ Server hinzufügen",
    "+ Agregar servidor"
  ],
  "SVG-afbeelding": ["SVG image", "Image SVG", "SVG-Bild", "Imagen SVG"],
  "Speciale indeling gebruiken": ["Use special layout", "Utiliser la disposition spéciale", "Spezielle Anordnung verwenden", "Usar diseño especial"],
  "+ SVG-afbeelding": [
    "+ SVG image",
    "+ Image SVG",
    "+ SVG-Bild",
    "+ imagen SVG"
  ],
  "+ Tekst": [
    "+ Text",
    "+ Texte",
    "+ Text",
    "+ Texto"
  ],
  "1 · Klein": [
    "1 · Small",
    "1 · Petit",
    "1 · Klein",
    "1 · Pequeño"
  ],
  "1 of 2 cijfers (1 of 11)": [
    "1 or 2 digits (1 or 11)",
    "1 ou 2 chiffres (1 ou 11)",
    "1 oder 2 Ziffern (1 oder 11)",
    "1 ó 2 dígitos (1 ó 11)"
  ],
  "1 resultaat": [
    "1 result",
    "1 résultat",
    "1 Ergebnis",
    "1 resultado"
  ],
  "12u": [
    "12h",
    "12 h",
    "12h",
    "12h"
  ],
  "2 · Normaal": [
    "2 · Regular",
    "2 · Normal",
    "2 · Regelmäßig",
    "2 - Regulares"
  ],
  "2 cijfers": [
    "2 digits",
    "2 chiffres",
    "2 Ziffern",
    "2 dígitos"
  ],
  "2 cijfers (01)": [
    "2 digits (01)",
    "2 chiffres (01)",
    "2 Ziffern (01)",
    "2 dígitos (01)"
  ],
  "24u": [
    "24h",
    "24 h",
    "24 Stunden",
    "24 horas"
  ],
  "3 · Groot": [
    "3 · Large",
    "3 · Grand",
    "3 · Groß",
    "3 · Grande"
  ],
  "4 · Extra groot": [
    "4 · XL",
    "4 · XL",
    "4 · XL",
    "4 · XL"
  ],
  "4 cijfers": [
    "4 digits",
    "4 chiffres",
    "4 Ziffern",
    "4 dígitos"
  ],
  "5 · Zeer groot": [
    "5 · XXL",
    "5 · XXL",
    "5 · XXL",
    "5 · XXL"
  ],
  "Aan": [
    "On",
    "Activé",
    "Ein",
    "Encendido"
  ],
  "Aan / uit": [
    "Power",
    "Marche/arrêt",
    "Stromstärke",
    "Poder"
  ],
  "Aan paneel ⟦0⟧": [
    "To panel ⟦0⟧",
    "Au panneau ⟦0⟧",
    "Zum Panel ⟦0⟧",
    "Para panel ⟦0⟧"
  ],
  "Aan/uit": [
    "On/off",
    "Marche/arrêt",
    "Ein/Aus",
    "Encendido/apagado"
  ],
  "Dubbelklik en tripleklik": ["Double and triple click", "Double et triple clic", "Doppel- und Dreifachklick", "Doble y triple clic"],
  "Dubbelklik": ["Double click", "Double clic", "Doppelklick", "Doble clic"],
  "Tripleklik": ["Triple click", "Triple clic", "Dreifacher Klick", "Clic triple"],
  "Geen directe actie": ["No direct action", "Aucune action directe", "Keine direkte Maßnahme", "Ninguna acción directa"],
  "Inschakelen": ["Switch on", "Allumer", "Einschalten", "Encender"],
  "Uitschakelen": ["Switch off", "Éteindre", "Ausschalten", "Apagar"],
  "Aangepaste typografie is beschikbaar voor tekst.": [
    "Custom typography is available for text.",
    "La typographie personnalisée est réservée au texte.",
    "Benutzerdefinierte Typografie ist für Text verfügbar.",
    "La tipografía personalizada está disponible para texto."
  ],
  "Aanraakknoppen in het hoofdscherm worden nog niet ondersteund. Gebruik de fysieke knoppen.": [
    "Main screen touch buttons are unsupported. Use the physical buttons.",
    "Les boutons tactiles ne sont pas pris en charge. Utilisez les boutons physiques.",
    "Die Touch-Tasten des Hauptbildschirms werden nicht unterstützt.",
    "Los botones táctiles de pantalla principal no son compatibles. Utilice los botones físicos."
  ],
  "Aantal knopmodules": [
    "Button modules",
    "Modules de boutons",
    "Tastenmodule",
    "Módulos de botones"
  ],
  "Niet beschikbaar": [
    "Unavailable",
    "Indisponible",
    "Nicht verfügbar",
    "Indisponible"
  ],
  "Accu": [
    "Battery",
    "Batterie",
    "Batterie",
    "Batería"
  ],
  "Actie": [
    "Action",
    "Action",
    "Aktion",
    "Acción"
  ],
  "Actie mislukt. ⟦0⟧": [
    "Action failed. ⟦0⟧",
    "Échec de l’action. ⟦0⟧",
    "Aktion fehlgeschlagen. ⟦0⟧",
    "La acción falló. ⟦0⟧"
  ],
  "Actie uitgevoerd.": [
    "Action completed.",
    "Action effectuée.",
    "Maßnahme abgeschlossen.",
    "Las medidas terminadas."
  ],
  "Actief": [
    "Active",
    "Active",
    "Aktiv",
    "Activo"
  ],
  "Actuele status": [
    "Current state",
    "État actuel",
    "Aktueller Zustand",
    "Estado actual"
  ],
  "Actuele Homey-status": [
    "Live Homey state",
    "État Homey actuel",
    "Homey-Zustand",
    "estado Homey en vivo"
  ],
  "Afbeelding": [
    "Image",
    "Image",
    "Bild",
    "Imagen"
  ],
  "Afronding": [
    "Rounding",
    "Arrondi",
    "Rundung",
    "Redondeo"
  ],
  "Afspelen": [
    "Play",
    "Lire",
    "Spiel",
    "Jugar"
  ],
  "Afstand en snelheid": [
    "Distance and speed",
    "Distance et vitesse",
    "Abstand und Geschwindigkeit",
    "Distancia y velocidad"
  ],
  "Alarm": [
    "Alarm",
    "Alarme",
    "Alarm",
    "Alarma"
  ],
  "Alle categorieën": [
    "All categories",
    "Toutes les catégories",
    "Alle Kategorien",
    "Todas las categorías"
  ],
  "Alle instellingen op één plek, overzichtelijk per paneel en voor de app.": [
    "Panel and app settings in one place.",
    "Tous les réglages des panneaux et de l’app.",
    "Panel- und App-Einstellungen an einem Ort.",
    "Ajustes de panel y aplicación en un solo lugar."
  ],
  "Alle ruimtes": [
    "All rooms",
    "Toutes les pièces",
    "Alle Zimmer",
    "Todas las habitaciones"
  ],
  "Alleen hoofdscherm": [
    "Main screen only",
    "Écran principal seul",
    "Nur Hauptbildschirm",
    "Pantalla principal sólo"
  ],
  "Alleen voor ⟦9⟧": [
    "Only for ⟦9⟧",
    "Pour ⟦9⟧ uniquement",
    "Nur für ⟦9⟧",
    "Sólo para ⟦9⟧"
  ],
  "Ampère": [
    "Ampere",
    "Ampère",
    "Ampere",
    "Amperio"
  ],
  "Ander icoon kiezen": [
    "Choose another icon",
    "Choisir une autre icône",
    "Wählen Sie ein anderes Icon",
    "Elija otro icono"
  ],
  "Ankerpunt": [
    "Anchor",
    "Ancrage",
    "Anker",
    "Ancla"
  ],
  "Annuleren": [
    "Cancel",
    "Annuler",
    "Abbrechen",
    "Cancelar"
  ],
  "App-instellingen": [
    "App settings",
    "Réglages de l’app",
    "App-Einstellungen",
    "Ajustes de la aplicación"
  ],
  "App-instellingen opgeslagen.": [
    "App settings saved.",
    "Réglages enregistrés.",
    "App-Einstellungen gespeichert.",
    "Ajustes de la aplicación guardados."
  ],
  "Apparaat": [
    "Device",
    "Appareil",
    "Vorrichtung",
    "Dispositivo"
  ],
  "Apparaat A–Z": [
    "Device A–Z",
    "Appareil A–Z",
    "Einrichtung A-Z",
    "Dispositivo A–Z"
  ],
  "Apparaat en functie": [
    "Device and function",
    "Appareil et fonction",
    "Vorrichtung und Funktion",
    "Dispositivo y función"
  ],
  "Apparaten → Toevoegen → Button+ Studio → Button+ panel": [
    "Devices → Add → Button+ Studio → Button+ panel",
    "Appareils → Ajouter → Button+ Studio → Panneau Button+",
    "Geräte → Hinzufügen → Button+ Studio → Button+ Panel",
    "Dispositivos → Añadir → Button+ Studio → Panel Button+"
  ],
  "Appversie ⟦1⟧⟦2⟧": [
    "App version ⟦1⟧⟦2⟧",
    "Version de l’app ⟦1⟧⟦2⟧",
    "App Version ⟦1⟧⟦2⟧",
    "Versión de la aplicación ⟦1⟧⟦2⟧"
  ],
  "Audio · Gedempt": [
    "Audio · Muted",
    "Audio · Son coupé",
    "Audio · Stumm",
    "Audio · Silenciado"
  ],
  "Audio · Geluid aan": [
    "Audio · Sound on",
    "Audio · Son activé",
    "Audio · Ton an",
    "Audio · Sonido activado"
  ],
  "Audio · Shuffle aan": [
    "Audio · Shuffle on",
    "Audio · Lecture aléatoire activée",
    "Audio · Zufallswiedergabe an",
    "Audio · Aleatorio activado"
  ],
  "Audio · Shuffle uit": [
    "Audio · Shuffle off",
    "Audio · Lecture aléatoire désactivée",
    "Audio · Zufallswiedergabe aus",
    "Audio · Aleatorio desactivado"
  ],
  "Auto’s": [
    "Cars",
    "Voitures",
    "Autos",
    "Coches"
  ],
  "Auto in kleur": [
    "Car in colour",
    "Voiture en couleur",
    "Auto in Farbe",
    "Coche en color"
  ],
  "Auto · Verwarming": [
    "Car · Heating",
    "Voiture · Chauffage",
    "Auto · Heizung",
    "Coche · Calefacción"
  ],
  "Auto · Koeling": [
    "Car · Cooling",
    "Voiture · Climatisation",
    "Auto · Kühlung",
    "Coche · Refrigeración"
  ],
  "Auto · Opladen": [
    "Car · Charging",
    "Voiture · Recharge",
    "Auto · Laden",
    "Coche · Cargar"
  ],
  "Auto · Stekker": [
    "Car · Plug",
    "Voiture · Prise",
    "Auto · Stecker",
    "Coche · Enchufe"
  ],
  "Auto · Vergrendeld": [
    "Car · Locked",
    "Voiture · Verrouillée",
    "Auto · Verriegelt",
    "Coche · Cerrado"
  ],
  "Auto · Ontgrendeld": [
    "Car · Unlocked",
    "Voiture · Déverrouillée",
    "Auto · Entriegelt",
    "Coche · Abierto"
  ],
  "Auto · Vertrektijd": [
    "Car · Departure time",
    "Voiture · Heure de départ",
    "Auto · Abfahrtszeit",
    "Coche · Hora de salida"
  ],
  "Auto · Agenda": [
    "Car · Calendar",
    "Voiture · Calendrier",
    "Auto · Kalender",
    "Coche · Calendario"
  ],
  "Auto · Accu vol": [
    "Car · Full battery",
    "Voiture · Batterie pleine",
    "Auto · Akku voll",
    "Coche · Batería llena"
  ],
  "Auto · Accu bijna leeg": [
    "Car · Low battery",
    "Voiture · Batterie faible",
    "Auto · Akku fast leer",
    "Coche · Batería baja"
  ],
  "Auto · Locatie": [
    "Car · Location",
    "Voiture · Position",
    "Auto · Standort",
    "Coche · Ubicación"
  ],
  "Auto": [
    "Car",
    "Voiture",
    "Fahrzeug",
    "Carro"
  ],
  "Automatisch": [
    "Auto",
    "Auto",
    "Auto",
    "Auto"
  ],
  "Automatische helderheid": [
    "Auto brightness",
    "Luminosité auto",
    "Autohelligkeit",
    "Luminosidad automática"
  ],
  "Bar": [
    "Bar",
    "Bar",
    "Bar",
    "Bar"
  ],
  "Beaufort": [
    "Beaufort",
    "Beaufort",
    "Beaufort",
    "Beaufort"
  ],
  "Beheer": [
    "Manage",
    "Gestion",
    "Verwaltung",
    "Administración"
  ],
  "Periodieke schakelaarcontrole": [
    "Periodic switch check",
    "Vérification périodique des interrupteurs",
    "Regelmäßige Schalterprüfung",
    "Comprobación periódica de interruptores"
  ],
  "Controleert elke vijf seconden of een paneel nog aan/uit-standen nodig heeft. Het paneel kan daar ook zelf om vragen.": [
    "Checks every five seconds whether a panel still needs on/off states. The panel can also request them.",
    "Vérifie toutes les cinq secondes si un panneau a encore besoin des états marche/arrêt. Le panneau peut aussi les demander.",
    "Prüft alle fünf Sekunden, ob ein Panel noch Ein-/Aus-Zustände benötigt. Das Panel kann diese auch selbst anfordern.",
    "Comprueba cada cinco segundos si un panel aún necesita los estados de encendido y apagado. El panel también puede solicitarlos."
  ],
  "Ongeldige instelling voor de periodieke schakelaarcontrole.": [
    "Invalid periodic switch check setting.",
    "Réglage de la vérification périodique des interrupteurs non valide.",
    "Ungültige Einstellung für die regelmäßige Schalterprüfung.",
    "Ajuste no válido para la comprobación periódica de interruptores."
  ],
  "Beheerinstellingen opslaan": [
    "Save management settings",
    "Enregistrer",
    "Speichern von Management-Einstellungen",
    "Guardar los ajustes de gestión"
  ],
  "Benoemde kleuren voor je knoppen": [
    "Named colors for your buttons",
    "Couleurs nommées pour vos boutons",
    "Benannte Farben für Ihre Buttons",
    "Colores marcados para tus botones"
  ],
  "Bepaal hoe datum en tijd worden weergegeven.": [
    "Set date and time formats.",
    "Réglez l’affichage de la date et de l’heure.",
    "Legen Sie Datums- und Uhrzeitformate fest.",
    "Establecer formatos de fecha y hora."
  ],
  "Bestaande kleur": [
    "Existing color",
    "Couleur actuelle",
    "Vorhandene Farbe",
    "Color existente"
  ],
  "Bestandsformaat": [
    "File format",
    "Format du fichier",
    "Dateiformat",
    "Formato de archivo"
  ],
  "Bestandsformaat ⟦0⟧ wordt niet ondersteund. Deze app ondersteunt formaat ⟦1⟧. Werk de app bij voor een nieuwer formaat.": [
    "Unsupported format ⟦0⟧. This app supports ⟦1⟧. Update the app for newer backups.",
    "Format ⟦0⟧ non pris en charge. L’app accepte ⟦1⟧. Mettez-la à jour pour les sauvegardes récentes.",
    "Nicht unterstütztes Format ⟦0⟧. Diese App unterstützt ⟦1⟧. Aktualisieren Sie die App für neuere Backups.",
    "Formato no compatible ⟦0⟧. Esta aplicación admite ⟦1⟧. Actualizar la aplicación para copias de seguridad más recientes."
  ],
  "Bestandsformaat 1. Ook oudere ontwerpenexports kunnen worden ingelezen. Importeren zet ontwerpen klaar als concept; versturen naar een paneel doe je daarna zelf.": [
    "Format 1 also accepts older design exports. Imports create drafts. Send them to the panels when ready.",
    "Le format 1 accepte les anciens exports. L’import crée des brouillons à envoyer ensuite aux panneaux.",
    "Format 1 akzeptiert auch ältere Designexporte. Importe erstellen Entwürfe. Senden Sie sie an die Panels, wenn sie fertig sind.",
    "El formato 1 también acepta exportaciones de diseño antiguos. Las importaciones crean borradores. Envíenlos a los paneles cuando estén listos."
  ],
  "Bestemming: ⟦0⟧": [
    "Destination: ⟦0⟧",
    "Destination : ⟦0⟧",
    "Bestimmungsort: ⟦0⟧",
    "Destino: ⟦0⟧"
  ],
  "Bevat ook eventuele MQTT-wachtwoorden. Bewaar dit bestand op een eigen plek.": [
    "May contain MQTT passwords. Keep the file private.",
    "Peut contenir des mots de passe MQTT. Gardez le fichier privé.",
    "Kann MQTT-Passwörter enthalten, die Datei privat halten.",
    "Puede contener contraseñas MQTT. Mantenga el archivo privado."
  ],
  "Bevat schermen, knopmodules, kleurenpalet, paneelinstellingen en app-instellingen, inclusief eventuele MQTT-wachtwoorden.": [
    "Includes screens, modules, colors, panel and app settings, and any MQTT passwords.",
    "Inclut les écrans, modules, couleurs, réglages et éventuels mots de passe MQTT.",
    "Enthält Bildschirme, Module, Farben, Panel- und App-Einstellungen sowie alle MQTT-Passwörter.",
    "Incluye pantallas, módulos, colores, panel y configuración de aplicaciones, y cualquier contraseña de MQTT."
  ],
  "Bevestigen": [
    "Confirm",
    "Confirmer",
    "Bestätigung",
    "Confirmación"
  ],
  "Bewaar extra diagnostische informatie in de app.": [
    "Keep extra diagnostic data in the app.",
    "Conserver plus de données de diagnostic.",
    "Halten Sie zusätzliche Diagnosedaten in der App.",
    "Mantenga datos de diagnóstico extra en la aplicación."
  ],
  "Bewaar het palet en verstuur daarna de betrokken panelen om de kleuren daar toe te passen.": [
    "Save the palette and send the affected panels to apply the colors.",
    "Enregistrez la palette puis envoyez-la aux panneaux concernés.",
    "Speichern Sie die Palette und senden Sie die betroffenen Panels, um die Farben anzuwenden.",
    "Guarda la paleta y envía los paneles afectados para aplicar los colores."
  ],
  "Bewaar je volledige Studio-inrichting en zet die later terug.": [
    "Save your Studio setup and restore it later.",
    "Sauvegardez votre configuration Studio et restaurez-la plus tard.",
    "Speichern Sie Ihr Studio-Setup und stellen Sie es später wieder her.",
    "Guarde su configuración de Studio y restaurarlo más tarde."
  ],
  "Bewerken": [
    "Edit",
    "Modifier",
    "Bearbeiten",
    "Editar"
  ],
  "Bewolkt": [
    "Cloudy",
    "Nuageux",
    "trüb",
    "Nublado"
  ],
  "Bibliotheek": [
    "Library",
    "Bibliothèque",
    "Bibliothek",
    "Biblioteca"
  ],
  "Bij aan": [
    "When on",
    "En marche",
    "Wenn am",
    "Cuándo"
  ],
  "Bij een gedeelde grens geldt de kleur van het hogere bereik. Buiten de bereiken geldt de standaardkleur.": [
    "A shared boundary uses the higher range. Outside the ranges, the default color applies.",
    "Une limite commune utilise la plage supérieure. Hors plage, la couleur par défaut s’applique.",
    "Eine gemeinsame Grenze verwendet den höheren Bereich. Außerhalb der Bereiche gilt die Standardfarbe.",
    "Un límite compartido utiliza el rango más alto. Fuera de los rangos, el color predeterminado se aplica."
  ],
  "Bij indrukken": [
    "On press",
    "À l’appui",
    "In der Presse",
    "Sobre la prensa"
  ],
  "Bij ingeschakelde automatische helderheid past de lichtsensor de ingestelde helderheid aan.": [
    "Auto brightness follows ambient light.",
    "La luminosité auto suit la lumière ambiante.",
    "Autohelligkeit folgt Umgebungslicht.",
    "El brillo automático sigue la luz ambiente."
  ],
  "Bij oplichten": [
    "On flash",
    "Au flash",
    "Auf Blitz",
    "En flash"
  ],
  "Bij uit": [
    "When off",
    "À l’arrêt",
    "Wenn ausgeschaltet",
    "Cuando se apaga"
  ],
  "Bijgewerkt": [
    "Up to date",
    "À jour",
    "Aktualität",
    "Hasta la fecha"
  ],
  "Bijv. °C": [
    "E.g. °C",
    "Ex. °C",
    "Z. B. °C",
    "E.g. °C"
  ],
  "Bijv. Keuken, temperatuur of volume": [
    "E.g. kitchen, temperature or volume",
    "Ex. cuisine, température ou volume",
    "z. B. Küche, Temperatur oder Volumen",
    "E.g. cocina, temperatura o volumen"
  ],
  "Bijvoorbeeld volume, volgende of lamp": [
    "E.g. volume, next or lamp",
    "Ex. volume, suivant ou lampe",
    "z. B. Volumen, nächste oder Lampe",
    "E.g. volumen, siguiente o lámpara"
  ],
  "Bijwerken naar ⟦2⟧": [
    "Update to ⟦2⟧",
    "Installer ⟦2⟧",
    "Update auf ⟦2⟧",
    "Actualización en ⟦2⟧"
  ],
  "Blader om te zien hoe scherm": [
    "Browse to see the screen",
    "Parcourez les pages pour voir",
    "Browsen, um den Bildschirm zu sehen",
    "Examinar para ver la pantalla"
  ],
  "Boven": [
    "Top",
    "En haut",
    "Oben",
    "Arriba"
  ],
  "Label": [
    "Label",
    "Libellé",
    "Beschriftung",
    "etiqueta"
  ],
  "Breedte (% van scherm)": [
    "Width (% of screen)",
    "Largeur (% de l’écran)",
    "Breite (% des Bildschirms)",
    "Ancho (% de pantalla)"
  ],
  "Breedte moet tussen 1 en 100 procent liggen.": [
    "Width must be between 1 and 100 percent.",
    "La largeur doit être comprise entre 1 et 100 %.",
    "Die Breite muss zwischen 1 und 100 Prozent liegen.",
    "La anchura debe ser entre 1 y 100 por ciento."
  ],
  "Breedte van onderdeel": [
    "Item width",
    "Largeur",
    "Positionsbreite",
    "Ancho de artículo"
  ],
  "Camera": [
    "Camera",
    "Caméra",
    "Kamera",
    "Cámara"
  ],
  "Categorie": [
    "Category",
    "Catégorie",
    "Kategorie",
    "Categoría"
  ],
  "Centimeter": [
    "Centimeter",
    "Centimètre",
    "Zentimeter",
    "Centir"
  ],
  "Conceptwijzigingen": [
    "Draft changes",
    "Brouillon modifié",
    "Entwürfe von Änderungen",
    "Proyectos de cambio"
  ],
  "Configuratie": [
    "Settings",
    "Réglages",
    "Einstellungen",
    "Configuración"
  ],
  "Configuratie verstuurd naar": [
    "Setup sent to",
    "Configuration envoyée à",
    "Setup gesendet an",
    "Configuración enviada a"
  ],
  "Configuratie wordt geladen…": [
    "Loading settings…",
    "Chargement des réglages…",
    "Ladeeinstellungen…",
    "Cargando ajustes…"
  ],
  "Configuratieonderdelen": [
    "Settings tabs",
    "Onglets des réglages",
    "Tabs Einstellung",
    "Configuración de pestañas"
  ],
  "Controleer je ontwerpen en verstuur daarna de gewenste panelen. De vorige Studio-inrichting is automatisch bewaard.": [
    "Check your designs, then send the panels. Studio backed up the previous setup.",
    "Vérifiez les modèles puis envoyez-les. Studio a sauvegardé la configuration précédente.",
    "Überprüfen Sie Ihre Designs und senden Sie dann die Panels. Studio hat das vorherige Setup gesichert.",
    "Revisa tus diseños y luego envía los paneles. Studio respalda la configuración anterior."
  ],
  "Controleren…": [
    "Checking…",
    "Vérification…",
    "Überprüfung …",
    "Comprobando…"
  ],
  "Dagen": [
    "Days",
    "Jours",
    "Tage",
    "Días"
  ],
  "Dagnotatie": [
    "Day format",
    "Format du jour",
    "Tagesformat",
    "Formato de día"
  ],
  "De actuele schakelstand is niet beschikbaar.": [
    "Current switch state unavailable.",
    "État actuel indisponible.",
    "Aktueller Schaltzustand nicht verfügbar.",
    "Estado de conmutación actual no disponible."
  ],
  "De actuele waarde is niet beschikbaar.": [
    "Current value unavailable.",
    "Valeur actuelle indisponible.",
    "Aktueller Wert nicht verfügbar.",
    "Valor actual no disponible."
  ],
  "De app-instellingen in de reservekopie zijn ongeldig.": [
    "Invalid app settings in the backup.",
    "Réglages de l’app invalides dans la sauvegarde.",
    "Ungültige App-Einstellungen im Backup.",
    "Ajustes de aplicaciones inválidos en la copia de seguridad."
  ],
  "De apparaatfunctie is niet beschikbaar.": [
    "Device function unavailable.",
    "Fonction de l’appareil indisponible.",
    "Funktion des Geräts nicht verfügbar.",
    "Función de dispositivo no disponible."
  ],
  "De basis van je bediening": [
    "Set up your controls",
    "Configurer les commandes",
    "Richten Sie Ihre Kontrollen ein",
    "Configura tus controles"
  ],
  "De basiskleur en lichtsterkte van dit paneel.": [
    "Main color and brightness for this panel.",
    "Couleur principale et luminosité de ce panneau.",
    "Hauptfarbe und Helligkeit für dieses Panel.",
    "Color principal y brillo para este panel."
  ],
  "De beheerde Homey-verbinding blijft actueel. Panelen ontvangen pas wijzigingen wanneer je ze zelf verstuurt.⟦8⟧": [
    "The managed Homey connection is kept. Panels receive changes when you send them.⟦8⟧",
    "La connexion Homey est conservée. Les panneaux reçoivent les changements à l’envoi.⟦8⟧",
    "Die verwaltete Homey-Verbindung wird beibehalten. Panels erhalten Änderungen, wenn Sie sie senden.⟦8⟧",
    "Se mantiene la conexión Homey gestionada. Los paneles reciben cambios cuando los envía.⟦8⟧"
  ],
  "De Bluesound-speler heeft geen geldig IP-adres of poortnummer in Homey.": [
    "The Bluesound player has an invalid IP address or port in Homey.",
    "L’adresse IP ou le port du lecteur Bluesound est invalide dans Homey.",
    "Der Bluesound-Player hat eine ungültige IP-Adresse oder einen ungültigen Port in Homey.",
    "El reproductor Bluesound tiene una dirección IP o un puerto inválido en Homey."
  ],
  "De configuratie is te groot.": [
    "The configuration is too large.",
    "La configuration est trop volumineuse.",
    "Die Konfiguration ist zu groß.",
    "La configuración es demasiado grande."
  ],
  "De configuratie wordt naar dit fysieke paneel verstuurd.": [
    "Send this setup to the physical panel.",
    "Envoyez cette configuration au panneau.",
    "Senden Sie dieses Setup an das physische Panel.",
    "Envíe esta configuración al panel físico."
  ],
  "De download opent buiten het configuratievenster van Homey.": [
    "The download opens outside Homey settings.",
    "Le téléchargement s’ouvre hors des réglages Homey.",
    "Der Download öffnet sich außerhalb der Homey-Einstellungen.",
    "La descarga se abre fuera de la configuración Homey."
  ],
  "De fysieke opbouw heeft ⟦0⟧ knopmodules. Pas de opbouw in Studio aan.": [
    "The panel has ⟦0⟧ button modules. Update its layout in Studio.",
    "Le panneau a ⟦0⟧ modules. Modifiez sa disposition dans Studio.",
    "Das Panel verfügt über ⟦0⟧-Tastenmodule. Aktualisieren Sie das Layout in Studio.",
    "El panel tiene módulos de botones ⟦0⟧. Actualice su diseño en Studio."
  ],
  "De helderheid is niet correct teruggelezen.": [
    "Brightness verification failed.",
    "Échec de la vérification de la luminosité.",
    "Die Helligkeitsprüfung ist fehlgeschlagen.",
    "La verificación de brillo falló."
  ],
  "De huidige tekst of beschikbare ruimte laat geen SVG-weergave toe. Het paneel gebruikt het standaardlettertype.": [
    "The text or available space prevents SVG rendering. The panel uses its standard font.",
    "Le texte ou l’espace disponible empêche le rendu SVG. Le panneau utilise sa police standard.",
    "Der Text oder der verfügbare Speicherplatz verhindert das SVG-Rendering.",
    "El texto o espacio disponible evita la renderización SVG. El panel utiliza su fuente estándar."
  ],
  "De ingebouwde Homey-server is voldoende voor je Studio-panelen.": [
    "The built-in Homey server is enough for Studio panels.",
    "Le serveur intégré Homey suffit pour les panneaux Studio.",
    "Der integrierte Homey-Server reicht für Studio-Panels aus.",
    "El servidor Homey integrado es suficiente para paneles Studio."
  ],
  "De knopmodules kies je daarna per plek.": [
    "Choose button modules for each slot later.",
    "Choisissez ensuite les modules de boutons pour chaque emplacement.",
    "Wählen Sie später Tastenmodule für jeden Slot aus.",
    "Elija los módulos de botones para cada ranura más adelante."
  ],
  "De nieuwe broker is niet teruggelezen.": [
    "The new broker could not be verified.",
    "Le nouveau serveur MQTT n’a pas pu être vérifié.",
    "Der neue Broker konnte nicht verifiziert werden.",
    "El nuevo corredor no podía ser verificado."
  ],
  "De ontwerpen en instellingen uit dit bestand vervangen je huidige inrichting. De vorige inrichting wordt eerst als reservekopie bewaard.": [
    "This file replaces your designs and settings. Studio first backs up the current setup.",
    "Ce fichier remplace vos modèles et réglages. Studio sauvegarde d’abord la configuration actuelle.",
    "Diese Datei ersetzt Ihre Designs und Einstellungen. Studio sichert zuerst das aktuelle Setup.",
    "Este archivo reemplaza tus diseños y ajustes. Studio respalda por primera vez la configuración actual."
  ],
  "De ontwerpen ontbreken in de reservekopie.": [
    "The backup has no designs.",
    "La sauvegarde ne contient aucun modèle.",
    "Das Backup hat keine Designs.",
    "El respaldo no tiene diseños."
  ],
  "De paneelkleur is niet correct teruggelezen.": [
    "Panel color verification failed.",
    "Échec de la vérification de la couleur du panneau.",
    "Panel-Farbüberprüfung fehlgeschlagen.",
    "La verificación del color del panel falló."
  ],
  "De reservekopie kon niet worden opgehaald. Maak een nieuwe export in Studio.": [
    "Backup unavailable. Export it again from Studio.",
    "Sauvegarde indisponible. Exportez-la à nouveau depuis Studio.",
    "Backup nicht verfügbar. Exportieren Sie es erneut aus dem Studio.",
    "Respaldo no disponible. Exportarlo de nuevo desde Studio."
  ],
  "De sensorwaarde die als donkere omgeving wordt beschouwd": [
    "Sensor value for low light.",
    "Valeur du capteur en faible lumière.",
    "Sensorwert für schwaches Licht.",
    "Valor sensor para baja luz."
  ],
  "De sensorwaarde die als heldere omgeving wordt beschouwd": [
    "Sensor value for bright light.",
    "Valeur du capteur en forte lumière.",
    "Sensorwert für helles Licht.",
    "Valor sensor para luz brillante."
  ],
  "De status balk toont het IP adres": [
    "Shows the IP address.",
    "Affiche l’adresse IP.",
    "Zeigt die IP-Adresse an.",
    "Muestra la dirección IP."
  ],
  "De statusbalk is niet correct teruggelezen.": [
    "Status bar verification failed.",
    "Échec de la vérification de la barre d’état.",
    "Die Statusleistenüberprüfung ist fehlgeschlagen.",
    "La verificación de la barra de estado falló."
  ],
  "De waarde volgt Homey. Bij indrukken gebeurt er niets en blijft de led uit.": [
    "The value follows Homey. Pressing does nothing and the LED stays off.",
    "La valeur suit Homey. Appuyer ne déclenche aucune action et la LED reste éteinte.",
    "Der Wert folgt Homey. Drücken tut nichts und die LED bleibt ausgeschaltet.",
    "El valor sigue Homey. La prensa no hace nada y el LED se mantiene apagado."
  ],
  "Decibel": [
    "Decibel",
    "Décibel",
    "Dezimalstelle",
    "Decibelio"
  ],
  "Decimalen": [
    "Decimals",
    "Décimales",
    "Dezimalstellen",
    "Decimales"
  ],
  "Deeltjes per miljard": [
    "Parts per billion",
    "Parties par milliard",
    "Teile pro Milliarde",
    "Piezas por mil millones"
  ],
  "Deeltjes per miljoen": [
    "Parts per million",
    "Parties par million",
    "Teile pro Million",
    "Partes por millón"
  ],
  "Deur": [
    "Door",
    "Porte",
    "Tür",
    "Puerta"
  ],
  "Inrijpoort open": [
    "Driveway gate open",
    "Portail ouvert",
    "Einfahrtstor offen",
    "Portón abierto"
  ],
  "Inrijpoort dicht": [
    "Driveway gate closed",
    "Portail fermé",
    "Einfahrtstor geschlossen",
    "Portón cerrado"
  ],
  "Inrijpoort open (wit)": [
    "Driveway gate open (white)",
    "Portail ouvert (blanc)",
    "Einfahrtstor offen (weiß)",
    "Portón abierto (blanco)"
  ],
  "Inrijpoort dicht (wit)": [
    "Driveway gate closed (white)",
    "Portail fermé (blanc)",
    "Einfahrtstor geschlossen (weiß)",
    "Portón cerrado (blanco)"
  ],
  "Deur dicht": [
    "Door closed",
    "Porte fermée",
    "Tür geschlossen",
    "Puerta cerrada"
  ],
  "Deur open": [
    "Door open",
    "Porte ouverte",
    "Tür offen",
    "Puerta abierta"
  ],
  "Deze apparaatfunctie kan niet worden aangepast.": [
    "This function cannot be adjusted.",
    "Cette fonction ne peut pas être réglée.",
    "Diese Funktion kann nicht angepasst werden.",
    "Esta función no se puede ajustar."
  ],
  "Deze apparaatfunctie kan niet worden geschakeld.": [
    "This function cannot be toggled.",
    "Cette fonction ne peut pas être basculée.",
    "Diese Funktion kann nicht umgeschaltet werden.",
    "Esta función no puede ser removida."
  ],
  "Deze downloadlink is verlopen. Maak een nieuwe export in Studio.": [
    "Download link expired. Export a new backup from Studio.",
    "Lien expiré. Exportez une nouvelle sauvegarde depuis Studio.",
    "Download Link abgelaufen. Exportieren Sie ein neues Backup aus Studio.",
    "Descargar enlace expirado. Exportar una nueva copia de seguridad de Studio."
  ],
  "Deze pagina op het paneel gebruiken": [
    "Use this page on the panel",
    "Afficher cette page sur le panneau",
    "Verwenden Sie diese Seite auf dem Panel",
    "Utilice esta página en el panel"
  ],
  "Deze testversie ondersteunt maximaal 13 panelen.": [
    "This version supports up to 13 panels.",
    "Cette version accepte jusqu’à 13 panneaux.",
    "Diese Version unterstützt bis zu 13 Panels.",
    "Esta versión soporta hasta 13 paneles."
  ],
  "Deze verbinding wordt door Studio beheerd.": [
    "Studio manages this connection.",
    "Studio gère cette connexion.",
    "Studio verwaltet diese Verbindung.",
    "Studio maneja esta conexión."
  ],
  "Dezelfde ontwerpen, een eigen indeling": [
    "Shared designs, your own layout",
    "Mêmes modèles, autre disposition",
    "Shared Designs, dein eigenes Layout",
    "Diseños compartidos, su propio diseño"
  ],
  "Diagnostiek": [
    "Diagnostics",
    "Diagnostic",
    "Diagnose",
    "Diagnósticos"
  ],
  "Diagnostiek en een reservekopie van je ontwerpen.": [
    "Diagnostics and design backups.",
    "Diagnostic et sauvegarde des modèles.",
    "Diagnose und Design-Backups.",
    "Diagnósticos y respaldos de diseño."
  ],
  "Diagnostiek en reservekopie": [
    "Diagnostics and backup",
    "Diagnostic et sauvegarde",
    "Diagnose und Backup",
    "Diagnósticos y respaldo"
  ],
  "Dimmen": [
    "Dim",
    "Atténuer",
    "Dimmen",
    "Atenuar"
  ],
  "Dit is de 2 letter taalcode van de taal die je wil gebruiken voor het datum formaat (bijv. en, nl, de, fr, ...)": [
    "Two-letter language code for dates (e.g. en, nl, de, fr).",
    "Code à deux lettres pour les dates (ex. fr, en, nl, de).",
    "Zwei-Buchstaben-Sprachcode für Daten (z. B. en, nl, de, fr).",
    "Código de dos letras para las fechas (por ejemplo, en, nl, de, fr)."
  ],
  "Dit is geen Button+ Studio-reservekopie.": [
    "This is not a Button+ Studio backup.",
    "Ce fichier n’est pas une sauvegarde Button+ Studio.",
    "Dies ist kein Button+ Studio-Backup.",
    "Esto no es una copia de seguridad Button+ Studio."
  ],
  "Dit is het formaat voor de dag van de maand": [
    "Day of month format.",
    "Format du jour du mois.",
    "Format Tag des Monats.",
    "El formato del día del mes."
  ],
  "Dit is het formaat voor de dag van de week": [
    "Weekday display format.",
    "Format du jour de la semaine.",
    "Wochentagsanzeigeformat.",
    "Formato de visualización del día de semana."
  ],
  "Dit is het formaat voor de maand": [
    "Month display format.",
    "Format d’affichage du mois.",
    "Monatsanzeigeformat.",
    "Formato de pantalla del mes."
  ],
  "Dit is het formaat voor de tijd": [
    "Time display format.",
    "Format d’affichage de l’heure.",
    "Format der Zeitanzeige.",
    "Formato de visualización del tiempo."
  ],
  "Dit is het formaat voor het jaar": [
    "Year display format.",
    "Format d’affichage de l’année.",
    "Jahresanzeigeformat.",
    "Formato de visualización del año."
  ],
  "Dit ontwerp is beschikbaar voor alle panelen.": [
    "Available to all panels.",
    "Disponible sur tous les panneaux.",
    "Erhältlich für alle Panels.",
    "Disponible para todos los paneles."
  ],
  "Dit paneel heeft alleen een hoofdscherm.": [
    "This panel has a main screen only.",
    "Ce panneau a uniquement un écran principal.",
    "Dieses Panel hat nur einen Hauptbildschirm.",
    "Este panel solo tiene una pantalla principal."
  ],
  "Dit paneel is niet gekoppeld aan Button+ Studio.": [
    "This panel is not paired with Button+ Studio.",
    "Ce panneau n’est pas associé à Button+ Studio.",
    "Dieses Panel ist nicht mit Button+ Studio gepaart.",
    "Este panel no está emparejado con Button+ Studio."
  ],
  "Doelwaarde": [
    "Target value",
    "Valeur cible",
    "Zielwert",
    "Valor objetivo"
  ],
  "Dollar": [
    "Dollar",
    "Dollar",
    "US-Dollar",
    "Dólar"
  ],
  "Donkere lichtsterkte": [
    "Low light level",
    "Seuil de faible lumière",
    "Schwachlichtpegel",
    "Nivel de luz bajo"
  ],
  "Download reservekopie": [
    "Download backup",
    "Télécharger la sauvegarde",
    "Download Backup",
    "Descargar copia de seguridad"
  ],
  "Druk": [
    "Pressure",
    "Pression",
    "Druck",
    "Presión"
  ],
  "Dubbele pagina-ID.": [
    "Duplicate page ID.",
    "Identifiant de page en double.",
    "Doppelte Seiten-ID.",
    "Duplicar la identificación de página."
  ],
  "Dupliceren": [
    "Duplicate",
    "Dupliquer",
    "Duplikat",
    "Duplicar"
  ],
  "Knop leegmaken": ["Clear button", "Vider le bouton", "Klarknopf", "Botón despejado"],
  "Eén bibliotheek voor je hele huis.": [
    "One library for your home.",
    "Une bibliothèque pour toute la maison.",
    "Eine Bibliothek für Ihr Zuhause.",
    "Una biblioteca para tu casa."
  ],
  "Een fysiek paneel koppelen": [
    "Pair a panel",
    "Associer un panneau",
    "Panel koppeln",
    "Vincular un panel"
  ],
  "Eén kleurenpalet voor je hele huis": [
    "One palette for your home",
    "Une palette pour toute la maison",
    "Eine Palette für Ihr Zuhause",
    "Una paleta para tu casa"
  ],
  "Een knop die alleen een waarde toont voert geen actie uit.": [
    "A value-only button cannot run an action.",
    "Un bouton de mesure ne peut pas déclencher d’action.",
    "Ein Value-Only-Button kann keine Aktion ausführen.",
    "Un solo botón de valor no puede ejecutar una acción."
  ],
  "Een knop verwijst naar een ontbrekende paletkleur.": [
    "A button refers to a missing palette color.",
    "Un bouton utilise une couleur absente de la palette.",
    "Ein Button bezieht sich auf eine fehlende Palettenfarbe.",
    "Un botón se refiere a un color de paleta que falta."
  ],
  "Een knopmodule heeft twee acties.": [
    "A button module has two actions.",
    "Un module a deux actions.",
    "Ein Button-Modul hat zwei Aktionen.",
    "Un módulo de botones tiene dos acciones."
  ],
  "Een knopmodule heeft twee icoonvelden.": [
    "A button module has two icon fields.",
    "Un module a deux champs d’icône.",
    "Ein Buttonmodul hat zwei Icon-Felder.",
    "Un módulo de botón tiene dos campos de iconos."
  ],
  "Een knopmodule ontbreekt.": [
    "A button module is missing.",
    "Un module de boutons est manquant.",
    "Ein Tastenmodul fehlt.",
    "Falta un módulo de botón."
  ],
  "Een pagina verwijst naar een ontbrekend scherm.": [
    "A page refers to a missing screen.",
    "Une page utilise un écran manquant.",
    "Eine Seite verweist auf einen fehlenden Bildschirm.",
    "Una página se refiere a una pantalla perdida."
  ],
  "Een plek voor je volgende paneel": [
    "Add another panel",
    "Ajouter un panneau",
    "Hinzufügen eines weiteren Panels",
    "Añadir otro panel"
  ],
  "Een waarde die bij de temperatuur meting wordt opgeteld om te corrigeren voor interne warmte": [
    "Offset to compensate for internal heat.",
    "Compense la chaleur interne.",
    "Offset zum Ausgleich der internen Wärme.",
    "Inauguración para compensar el calor interno."
  ],
  "Eenheid": [
    "Unit",
    "Unité",
    "Einheit",
    "Dependencia"
  ],
  "Eenheid en afronding zijn beschikbaar voor numerieke MQTT-waarden.": [
    "Units and rounding are available for numeric MQTT values.",
    "L’unité et l’arrondi sont disponibles pour les valeurs MQTT numériques.",
    "Einheiten und Rundungen sind für numerische MQTT-Werte verfügbar.",
    "Unidades y redondeo están disponibles para los valores numéricos de MQTT."
  ],
  "Eenheid van de bron": [
    "Source unit",
    "Unité de la source",
    "Quelleneinheit",
    "Unidad de origen"
  ],
  "Geen eenheid": [
    "No unit",
    "Aucune unité",
    "Keine Einheit",
    "No hay unidad"
  ],
  "Eenheid kiezen": [
    "Choose unit",
    "Choisir l’unité",
    "Wählen Sie die Einheit",
    "Elija la unidad"
  ],
  "Eenheid kiezen of zelf invullen": [
    "Choose or enter a unit",
    "Choisir ou saisir une unité",
    "Wählen oder geben Sie eine Einheit",
    "Elija o ingrese una unidad"
  ],
  "Eenheid tonen": [
    "Show unit",
    "Afficher l’unité",
    "Ausstellungseinheit",
    "Mostrar unidad"
  ],
  "Eigen eenheid": [
    "Custom unit",
    "Unité personnalisée",
    "Zollstelle",
    "Unidad de aduanas"
  ],
  "Elektrisch": [
    "Electrical",
    "Électricité",
    "Elektrisch",
    "Electricidad"
  ],
  "Elk ontwerp en paneel moet een naam hebben.": [
    "Each design and panel needs a name.",
    "Chaque modèle et panneau doit avoir un nom.",
    "Jedes Design und Panel benötigt einen Namen.",
    "Cada diseño y panel necesita un nombre."
  ],
  "en knoppen samen wisselen.": [
    "and buttons change together.",
    "l’écran et les boutons changer.",
    "Die Buttons wechseln zusammen.",
    "y los botones cambian juntos."
  ],
  "en teruggelezen.": [
    "and verified.",
    "et vérifiée.",
    "und überprüft.",
    "y verificada."
  ],
  "Energie": [
    "Energy",
    "Énergie",
    "Energie",
    "Energía"
  ],
  "Er is een stabiele update beschikbaar van ⟦0⟧ naar ⟦1⟧. Het paneel herstart tijdens de update. Laat de voeding aangesloten.": [
    "Stable update: ⟦0⟧ → ⟦1⟧. The panel restarts during the update. Keep it powered.",
    "Mise à jour stable : ⟦0⟧ → ⟦1⟧. Le panneau redémarre pendant la mise à jour. Laissez-le alimenté.",
    "Stabiles Update: ⟦0⟧ → ⟦1⟧. Das Panel wird während des Updates neu gestartet. Halten Sie es aktiviert.",
    "Actualización estable: ⟦0⟧ → ⟦1⟧. El panel se reinicia durante la actualización. Mantenerlo encendido."
  ],
  "Er is nog geen back-up voor dit paneel.": [
    "This panel has no backup yet.",
    "Ce panneau n’a pas encore de sauvegarde.",
    "Dieses Panel hat noch kein Backup.",
    "Este panel aún no tiene respaldo."
  ],
  "Er is nog geen reservekopie van vóór een import.": [
    "No pre-import backup yet.",
    "Aucune sauvegarde avant import.",
    "Noch kein Pre-Import Backup.",
    "Aún no hay refuerzos de preimportación."
  ],
  "Er loopt al een paneelbewerking.": [
    "A panel operation is already running.",
    "Une opération est déjà en cours sur un panneau.",
    "Ein Panel-Betrieb läuft bereits.",
    "Una operación de panel ya está funcionando."
  ],
  "Er staat onverwacht een gedeeld tekstveld op pagina nul.": [
    "Unexpected shared text on page zero.",
    "Texte partagé inattendu sur la page zéro.",
    "Unerwarteter gemeinsamer Text auf Seite Null.",
    "Texto compartido inesperado en la página cero."
  ],
  "Er wordt naar een paneel verstuurd. Wacht tot dat klaar is.": [
    "A panel is being updated. Wait for the send to finish.",
    "Un envoi est en cours. Attendez la fin de l’opération.",
    "Ein Panel wird aktualisiert. Warten Sie, bis der Versand abgeschlossen ist.",
    "Un panel está siendo actualizado. Espere a que el envío termine."
  ],
  "Euro": [
    "Euro",
    "Euro",
    "Euro",
    "Euro"
  ],
  "Euro per kilowattuur": [
    "Euros per kilowatt-hour",
    "Euros par kilowattheure",
    "Euro pro Kilowattstunde",
    "Euros por kilovatio-hora"
  ],
  "Euro per kubieke meter": [
    "Euros per cubic meter",
    "Euros par mètre cube",
    "Euro pro Kubikmeter",
    "Euros por metro cúbico"
  ],
  "Euro per uur": [
    "Euros per hour",
    "Euros par heure",
    "Euro pro Stunde",
    "Euros por hora"
  ],
  "Extra logging bij het onderzoeken van een probleem.": [
    "Extra logging to investigate a problem.",
    "Journaux détaillés pour examiner un problème.",
    "Zusätzliche Protokollierung, um ein Problem zu untersuchen.",
    "Registro extra para investigar un problema."
  ],
  "Extra MQTT-servers": [
    "Extra MQTT servers",
    "Serveurs MQTT supplémentaires",
    "Zusätzliche MQTT-Server",
    "Servidores extra de MQTT"
  ],
  "Favoriet": [
    "Favorite",
    "Favori",
    "Favorit",
    "Favorito"
  ],
  "Feller": [
    "Brighter",
    "Plus lumineux",
    "heller",
    "Más brillante"
  ],
  "Firmware ⟦0⟧": [
    "Firmware ⟦0⟧",
    "Micrologiciel ⟦0⟧",
    "Firmware ⟦0⟧",
    "Firmware ⟦0⟧"
  ],
  "Flow ontbreekt in ⟦0⟧.": [
    "Missing Flow in ⟦0⟧.",
    "Flow manquant dans ⟦0⟧.",
    "Fehlender Flow in ⟦0⟧.",
    "Faltando Flow en ⟦0⟧."
  ],
  "Flow-triggers voor displayknoppen": [
    "Display button Flows",
    "Flows des boutons d’écran",
    "Anzeigetaste Flows",
    "Botón de visualización Flujos"
  ],
  "Functie": [
    "Function",
    "Fonction",
    "Funktion",
    "Función"
  ],
  "Functie A–Z": [
    "Function A–Z",
    "Fonction A–Z",
    "Funktion A-Z",
    "Función A–Z"
  ],
  "De taal en tijdzone volgen Homey.": [
    "Language and time zone follow Homey.",
    "La langue et le fuseau horaire suivent Homey.",
    "Sprache und Zeitzone folgen Homey.",
    "Idioma y zona horaria seguir Homey."
  ],
  "Gebruik een MQTT-adres zoals mqtt://192.168.1.10.": [
    "Use an MQTT address such as mqtt://192.168.1.10.",
    "Utilisez une adresse MQTT comme mqtt://192.168.1.10.",
    "Verwenden Sie eine MQTT-Adresse wie mqtt://192.168.1.10.",
    "Utilice una dirección del MQTT, como mqtt://192.168.1.10."
  ],
  "Gebruik een reservekopie van maximaal 1 MB.": [
    "Use a backup up to 1 MB.",
    "Utilisez une sauvegarde de 1 Mo maximum.",
    "Verwenden Sie ein Backup bis zu 1 MB.",
    "Use una copia de seguridad de hasta 1 MB."
  ],
  "Gebruik een Studio-reservekopie van maximaal 1 MB.": [
    "Use a Studio backup up to 1 MB.",
    "Utilisez une sauvegarde Studio de 1 Mo maximum.",
    "Verwenden Sie ein Studio-Backup bis zu 1 MB.",
    "Utilice una copia de seguridad de Studio hasta 1 MB."
  ],
  "Gebruik één tot honderd kleuren in het palet.": [
    "Use between 1 and 100 colors.",
    "Utilisez de 1 à 100 couleurs.",
    "Verwenden Sie zwischen 1 und 100 Farben.",
    "Use entre 1 y 100 colores."
  ],
  "Voor meer dan 15 pagina’s is paneelfirmware 0.3.384 of nieuwer nodig.": [
    "More than 15 pages require panel firmware 0.3.384 or later.",
    "Au-delà de 15 pages, le micrologiciel 0.3.384 ou ultérieur est requis.",
    "Mehr als 15 Seiten erfordern Panel-Firmware 0.3.384 oder höher.",
    "Más de 15 páginas requieren firmware del panel 0.3.384 o posterior."
  ],
  "Gebruik 1 tot 64 pagina’s per paneel.": [
    "Use 1 to 64 pages per panel.",
    "Utilisez de 1 à 64 pages par panneau.",
    "Verwenden Sie 1 bis 64 Seiten pro Panel.",
    "Use de 1 a 64 páginas por panel."
  ],
  "Gebruik een zelfstandige SVG zonder scripts of externe inhoud.": [
    "Use a standalone SVG with no scripts or external content.",
    "Utilisez un SVG autonome sans scripts ni contenu externe.",
    "Verwenden Sie ein eigenständiges SVG ohne Skripte oder externe Inhalte.",
    "Utilice un SVG independiente sin scripts ni contenido externo."
  ],
  "Gebruik maximaal 16 tekens voor de eenheid en nul tot zes decimalen.": [
    "Use up to 16 characters for the unit and zero to six decimals.",
    "Limitez l’unité à 16 caractères et choisissez de zéro à six décimales.",
    "Verwenden Sie bis zu 16 Zeichen für die Einheit und null bis sechs Dezimalstellen.",
    "Utilice hasta 16 caracteres para la unidad y cero a seis decimales."
  ],
  "Gebruik twee tekstvelden voor de labels.": [
    "Use two label fields.",
    "Utilisez deux champs de libellé.",
    "Verwenden Sie zwei Labelfelder.",
    "Use dos campos de etiqueta."
  ],
  "Gebruik twee weergavevelden per knopmodule.": [
    "Use two display fields per module.",
    "Utilisez deux champs d’affichage par module.",
    "Verwenden Sie zwei Anzeigefelder pro Modul.",
    "Utilice dos campos de visualización por módulo."
  ],
  "Gebruik van de knop": [
    "Button use",
    "Usage du bouton",
    "Knopfbenutzung",
    "Uso de botones"
  ],
  "Gebruikersnaam": [
    "Username",
    "Identifiant",
    "Benutzername",
    "Nombre de usuario"
  ],
  "Gebruikt op": [
    "Used on",
    "Utilisé sur",
    "Verwendet am",
    "Usado"
  ],
  "Gedeeld voor alle panelen": [
    "Shared across panels",
    "Commun à tous les panneaux",
    "Über Panels hinweg geteilt",
    "Compartido entre paneles"
  ],
  "Gedempt rood": [
    "Muted red",
    "Rouge feutré",
    "gedämpftes Rot",
    "Rojo mudo"
  ],
  "Geef elk ontwerp een naam. Gebruik het waar je wilt.": [
    "Name your designs and use them on any panel.",
    "Nommez vos modèles et réutilisez-les sur tous vos panneaux.",
    "Benennen Sie Ihre Designs und verwenden Sie sie auf einem beliebigen Panel.",
    "Nombra tus diseños y utilízalos en cualquier panel."
  ],
  "Geef elke kleur een unieke naam van maximaal 40 tekens.": [
    "Give each color a unique name of up to 40 characters.",
    "Donnez à chaque couleur un nom unique de 40 caractères maximum.",
    "Geben Sie jeder Farbe einen eindeutigen Namen mit bis zu 40 Zeichen.",
    "Dar a cada color un nombre único de hasta 40 caracteres."
  ],
  "Geef elke pagina een naam.": [
    "Name each page.",
    "Nommez chaque page.",
    "Nennen Sie jede Seite.",
    "Nombra cada página."
  ],
  "Geef je ontwerp een naam.": [
    "Name your design.",
    "Nommez votre modèle.",
    "Benennen Sie Ihr Design.",
    "Nombra tu diseño."
  ],
  "Geef kleuren een herkenbare naam en gebruik ze voor tekst en knoppen op je panelen.": [
    "Name colors and reuse them for text and buttons.",
    "Nommez les couleurs et réutilisez-les pour le texte et les boutons.",
    "Benennen Sie Farben und verwenden Sie sie für Text und Schaltflächen wieder.",
    "Nombre colores y reutilizarlos para texto y botones."
  ],
  "Geen": [
    "None",
    "Aucun",
    "Keine",
    "Ninguno"
  ],
  "Geen actie": [
    "No action",
    "Aucune action",
    "Keine Aktion",
    "Sin acción"
  ],
  "Geen extra servers ingesteld": [
    "No extra servers",
    "Aucun serveur supplémentaire",
    "Keine zusätzlichen Server",
    "No hay servidores adicionales"
  ],
  "Geen iconen gevonden. Probeer een andere zoekterm.": [
    "No icons found. Try another search.",
    "Aucune icône. Essayez une autre recherche.",
    "Keine Icons gefunden. Versuchen Sie eine andere Suche.",
    "No hay iconos encontrados. Prueba otra búsqueda."
  ],
  "Geen licht · uit": [
    "No light · off",
    "Éclairage éteint",
    "Kein Licht; ausgeschaltet",
    "No hay luz · apagado"
  ],
  "Geen passende functies in deze ruimte. Probeer een andere ruimte of zoekterm.": [
    "No matches in this room. Try another room or search.",
    "Aucun résultat dans cette pièce. Essayez une autre pièce ou recherche.",
    "Keine Übereinstimmungen in diesem Raum. Versuchen Sie einen anderen Raum oder suchen Sie.",
    "No hay coincidencias en esta habitación. Prueba otra habitación o busca."
  ],
  "Geen resultaten. Zoek op een andere apparaatnaam of functie.": [
    "No results. Try another device or function.",
    "Aucun résultat. Essayez un autre appareil ou une autre fonction.",
    "Keine Ergebnisse. Versuchen Sie ein anderes Gerät oder eine andere Funktion.",
    "No hay resultados. Prueba otro dispositivo o función."
  ],
  "Geen schermhighlight": [
    "No display flash",
    "Sans flash d’écran",
    "Kein Display-Flash",
    "No pantalla flash"
  ],
  "Geen tekst": [
    "No text",
    "Aucun texte",
    "Kein Text",
    "No hay texto"
  ],
  "Omgevingslicht (lux)": ["Ambient light (lux)", "Luminosité ambiante (lux)", "Umgebungslicht (lux)", "Luz ambiente (lux)"],
  "Actueel": ["Current value", "Valeur actuelle", "Aktueller Wert", "Valor actual"],
  "Zoek een paneelwaarde…": ["Find a panel value…", "Rechercher une valeur du panneau…", "Finden Sie einen Panel-Wert…", "Encuentra un valor de panel…"],
  "Geen paneelwaarden gevonden.": ["No panel values found.", "Aucune valeur du panneau trouvée.", "Keine Panel-Werte gefunden.", "No hay valores de panel encontrados."],
  "IP-adres van dit paneel": ["Panel IP address", "Adresse IP du panneau", "Panel IP-Adresse", "Dirección IP del panel"],
  "MAC-adres": ["MAC address", "Adresse MAC", "MAC-Adresse", "Dirección del MAC"],
  "Intern RAM vrij": ["Free internal RAM", "RAM interne libre", "Freier interner RAM", "RAM interna gratuita"],
  "PSRAM vrij": ["Free PSRAM", "PSRAM libre", "Freies PSRAM", "PSRAM gratis"],
  "Flash oningedeeld": ["Unallocated flash", "Mémoire flash non allouée", "Nicht zugeordneter Flash", "Flash no asignado"],
  "Firmware-slot vrij": ["Free firmware slot space", "Espace libre de la partition du firmware", "Freier Firmware Slot Space", "Espacio de tragaperras de firmware libre"],
  "Instructiecache": ["Instruction cache", "Cache d’instructions", "Anweisungs-Cache", "Caché de instrucciones"],
  "Datacache": ["Data cache", "Cache de données", "Daten-Cache", "Caché de datos"],
  "Apparaatwaarden": ["Device values", "Valeurs des appareils", "Gerätewerte", "Valores de dispositivo"],
  "Homey-variabelen": ["Homey variables", "Variables Homey", "Variablen Homey", "Variables Homey"],
  "Volume": ["Volume", "Volume", "Volumen", "Volumen"],
  "Ja/nee": ["Yes/no", "Oui/non", "Ja/nein", "Sí/no"],
  "Type": ["Type", "Type", "Typ", "Tipo"],
  "Variabele": ["Variable", "Variable", "Variabel", "Variable"],
  "Zoek een Homey-variabele…": ["Search for a Homey variable…", "Rechercher une variable Homey…", "Suche nach einer Homey-Variablen…", "Busque una variable Homey…"],
  "Geen Homey-variabelen gevonden.": ["No Homey variables found.", "Aucune variable Homey trouvée.", "Keine Homey-Variablen gefunden.", "No se han encontrado variables Homey."],
  "Waarden omzetten naar iconen": ["Convert values to icons", "Associer les valeurs à des icônes", "Werte in Icons konvertieren", "Convertir valores en iconos"],
  "Vul per regel de exacte tekst of code van de bron in en kies een icoon.": ["Enter the exact source text or code on each row and choose an icon.", "Saisissez le texte ou le code exact de la source pour chaque ligne et choisissez une icône.", "Geben Sie den genauen Quelltext oder Code in jeder Zeile ein und wählen Sie ein Symbol aus.", "Introduzca el texto o código fuente exactos en cada fila y elija un icono."],
  "Weergave per waarde": ["Appearance by value", "Affichage par valeur", "Aussehen nach Wert", "Apariencia por valor"],
  "Niets tonen": ["Hide", "Ne rien afficher", "Hüllen", "Escóndete"],
  "Eigen tekst": ["Custom text", "Texte personnalisé", "Eigener Text", "Texto personalizado"],
  "Leeg laat de bronwaarde zien": ["Leave empty to show the source value", "Laissez vide pour afficher la valeur source", "Leer lassen, um den Quellwert anzuzeigen", "Dejar vacío para mostrar el valor fuente"],
  "Overige waarden": ["Other values", "Autres valeurs", "Sonstige Werte", "Otros valores"],
  "Vul per regel de exacte tekst of code van de bron in en kies de weergave.": ["Enter the exact source text or code for each rule and choose what to show.", "Saisissez le texte ou le code exact de la source et choisissez quoi afficher pour chaque règle.", "Geben Sie den genauen Quelltext oder Code für jede Regel ein und wählen Sie aus, was angezeigt werden soll.", "Introduzca el texto o código fuente exacto para cada regla y elija qué mostrar."],
  "Gebruik maximaal zestien weergaveregels.": ["Use up to sixteen display rules.", "Utilisez au maximum seize règles d’affichage.", "Verwenden Sie bis zu sechzehn Anzeigeregeln.", "Utilice hasta dieciséis reglas de visualización."],
  "Controleer de weergave van elke regel en van overige waarden.": ["Check what each rule and other values display.", "Vérifiez l’affichage de chaque règle et des autres valeurs.", "Überprüfen Sie, was jede Regel und andere Werte anzeigen.", "Compruebe lo que cada regla y otros valores muestran."],
  "Voor tekst, verborgen regels of eigen kleuren per waarde is paneelfirmware 0.3.72 of nieuwer nodig.": ["Panel firmware 0.3.72 or later is required for text, hidden rules or custom colors by value.", "Le micrologiciel 0.3.72 ou ultérieur est requis pour le texte, les règles masquées ou les couleurs par valeur.", "Panel-Firmware 0.3.72 oder höher wird für Text, versteckte Regeln oder benutzerdefinierte Farben nach Wert benötigt.", "Firmware de panel 0.3.72 o posterior se requiere para texto, reglas ocultas o colores personalizados por valor."],
  "Actuele bronwaarde": ["Current source value", "Valeur actuelle de la source", "Aktueller Quellenwert", "Valor de la fuente actual"],
  "Iconen per waarde": ["Icons by value", "Icônes par valeur", "Icons nach Wert", "Iconos por valor"],
  "Icoon voor overige waarden": ["Icon for other values", "Icône pour les autres valeurs", "Icon für andere Werte", "Icono para otros valores"],
  "Regel toevoegen": ["Add row", "Ajouter une ligne", "Zeile hinzufügen", "Añadir fila"],
  "Bestaande afbeelding": ["Existing image", "Image existante", "Vorhandenes Bild", "Imagen existente"],
  "Voeg één tot zestien icoonregels toe.": ["Add one to sixteen icon rules.", "Ajoutez entre une et seize règles d’icône.", "Fügen Sie ein bis sechzehn Icon-Regeln hinzu.", "Añadir una a dieciséis reglas de icono."],
  "Gebruik per icoonregel 1–48 UTF-8-bytes ondersteunde tekst.": ["Use 1–48 UTF-8 bytes of supported text per icon rule.", "Utilisez entre 1 et 48 octets UTF-8 de texte compatible par règle.", "Verwenden Sie 1–48 UTF-8 Bytes unterstützten Textes pro Icon-Regel.", "Use 1–48 UTF-8 bytes de texto soportado por regla de iconos."],
  "Gebruik elke waarde maar één keer.": ["Use each value only once.", "Utilisez chaque valeur une seule fois.", "Verwenden Sie jeden Wert nur einmal.", "Utilice cada valor sólo una vez."],
  "Kies bij elke regel en voor overige waarden een icoon.": ["Choose an icon for each row and one for other values.", "Choisissez une icône pour chaque ligne et pour les autres valeurs.", "Wählen Sie ein Symbol für jede Zeile und eines für andere Werte.", "Elija un icono para cada fila y uno para otros valores."],
  "Positie van het icoon": ["Icon position", "Position de l’icône", "Icon-Position", "Posición de iconos"],
  "Vóór de tekst": ["Before the text", "Avant le texte", "Vor dem Text", "Antes del texto"],
  "Achter de tekst": ["After the text", "Après le texte", "Nach dem Text", "Después del texto"],
  "Kies een eenkleurig icoon naast de tekst.": ["Choose a single-color icon next to the text.", "Choisissez une icône monochrome à côté du texte.", "Wählen Sie ein einfarbiges Symbol neben dem Text.", "Elija un icono de un solo color junto al texto."],
  "Voor een icoon naast tekst is paneelfirmware 0.3.71 of nieuwer nodig.": ["An icon next to text requires panel firmware 0.3.71 or later.", "Une icône à côté du texte nécessite le micrologiciel 0.3.71 ou une version ultérieure.", "Ein Symbol neben Text erfordert Panel-Firmware 0.3.71 oder höher.", "Un icono junto al texto requiere firmware de panel 0.3.71 o posterior."],
  "Gegevensbron": [
    "Data source",
    "Source",
    "Datenquelle",
    "Fuente de datos"
  ],
  "Gegevensbron ontbreekt op scherm ⟦0⟧.": [
    "Missing data source on ⟦0⟧.",
    "Source manquante sur ⟦0⟧.",
    "Fehlende Datenquelle auf ⟦0⟧.",
    "Fuente de datos perdida en ⟦0⟧."
  ],
  "Gekoppeld": [
    "Paired",
    "Associé",
    "Gekoppelt",
    "Emparejado"
  ],
  "Gekozen functie niet beschikbaar": [
    "Selected function unavailable",
    "Fonction sélectionnée indisponible",
    "Ausgewählte Funktion nicht verfügbar",
    "Función seleccionada no disponible"
  ],
  "Geld": [
    "Money",
    "Monnaie",
    "Geld",
    "Dinero"
  ],
  "Geluid uit": [
    "Mute",
    "Couper le son",
    "Stummschalten",
    "Silenciar"
  ],
  "Gemaakt op ⟦0⟧": [
    "Created ⟦0⟧",
    "Créé le ⟦0⟧",
    "Erstellt ⟦0⟧",
    "Creado ⟦0⟧"
  ],
  "Gereed": [
    "Done",
    "Terminé",
    "Geschehen",
    "Hecho"
  ],
  "Geselecteerd paneel": [
    "Selected panel",
    "Panneau sélectionné",
    "Ausgewähltes Panel",
    "Panel seleccionado"
  ],
  "Gewicht": [
    "Weight",
    "Graisse",
    "Gewicht",
    "Peso"
  ],
  "Gordijn / zonwering": [
    "Curtain / blind",
    "Rideau / store",
    "Vorhang/Blind",
    "Cortina / ciego"
  ],
  "Gordijnen dicht": [
    "Curtains closed",
    "Rideaux fermés",
    "Vorhänge geschlossen",
    "Cortinas cerradas"
  ],
  "Gordijnen open": [
    "Curtains open",
    "Rideaux ouverts",
    "Vorhänge offen",
    "Cortinas abiertas"
  ],
  "Graden Celsius": [
    "Degrees Celsius",
    "Degrés Celsius",
    "Grad Celsius",
    "Grados Celsius"
  ],
  "Graden Fahrenheit": [
    "Degrees Fahrenheit",
    "Degrés Fahrenheit",
    "Grad Fahrenheit",
    "Grados Fahrenheit"
  ],
  "Gram": [
    "Gram",
    "Gramme",
    "Gramm",
    "Gramo"
  ],
  "Grootte (px)": [
    "Size (px)",
    "Taille (px)",
    "Größe (px)",
    "Tamaño (px)"
  ],
  "Hectopascal": [
    "Hectopascal",
    "Hectopascal",
    "Hektopascal",
    "Hectopascal"
  ],
  "Heldere lichtsterkte": [
    "Bright light level",
    "Seuil de forte lumière",
    "Heller Lichtpegel",
    "Nivel de luz brillante"
  ],
  "Helderheid bij donkere lichtsterkte": [
    "Low-light brightness",
    "Luminosité en faible lumière",
    "Helligkeit bei geringem Licht",
    "Luminosidad de baja luz"
  ],
  "Helderheid bij heldere lichtsterkte": [
    "Bright-light brightness",
    "Luminosité en forte lumière",
    "Helle Helligkeit",
    "Brillante brillo de luz brillante"
  ],
  "Helderheid van het paneel": [
    "Brightness",
    "Luminosité",
    "Helligkeit",
    "Brillante"
  ],
  "Herstellen": [
    "Restore",
    "Restaurer",
    "Wiederherstellen",
    "Restaurar"
  ],
  "Hertz": [
    "Hertz",
    "Hertz",
    "Hertz",
    "Hercio"
  ],
  "Het actuele volume is niet beschikbaar. Controleer of de Bluesound-speler bereikbaar is.": [
    "Current volume unavailable. Check that the Bluesound player is reachable.",
    "Volume actuel indisponible. Vérifiez que le lecteur Bluesound est accessible.",
    "Aktuelle Lautstärke nicht verfügbar. Überprüfen Sie, ob der Bluesound-Player erreichbar ist.",
    "Volumen actual no disponible. Compruebe que el jugador de Bluesound es accesible."
  ],
  "Het bestand bevat geen geldige JSON. Kies een Studio-reservekopie.": [
    "Invalid JSON. Choose a Studio backup file.",
    "JSON invalide. Choisissez une sauvegarde Studio.",
    "Invalid JSON: Wählen Sie eine Studio-Backup-Datei.",
    "Invalid JSON. Elija un archivo de copia de seguridad Studio."
  ],
  "Het bestand bevat je Studio-instellingen en eventuele MQTT-wachtwoorden. Bewaar het op een eigen plek. Je kunt dit venster na het downloaden sluiten.": [
    "This file contains Studio settings and any MQTT passwords. Keep it private. Close this window after downloading.",
    "Ce fichier contient les réglages Studio et les éventuels mots de passe MQTT. Gardez-le privé. Fermez la fenêtre après le téléchargement.",
    "Diese Datei enthält Studio-Einstellungen und alle MQTT-Passwörter. Behalten Sie sie privat. Schließen Sie dieses Fenster nach dem Herunterladen.",
    "Este archivo contiene la configuración de Studio y cualquier contraseña de MQTT. Mantenlo privado. Cerrar esta ventana después de descargar."
  ],
  "Het helderheidspercentage van het paneel bij de donkere lichtsterkte of lager": [
    "Panel brightness at or below the low-light threshold.",
    "Luminosité au seuil de faible lumière ou en dessous.",
    "Blendenhelligkeit bei oder unterhalb der Schwachlichtschwelle.",
    "El brillo del panel en o por debajo del umbral de baja luz."
  ],
  "Het helderheidspercentage van het paneel bij de heldere lichtsterkte of hoger": [
    "Panel brightness at or above the bright-light threshold.",
    "Luminosité au seuil de forte lumière ou au-dessus.",
    "Blendenhelligkeit bei oder über der Helllichtschwelle.",
    "El brillo del panel en o por encima del umbral de luz brillante."
  ],
  "Het paneel heeft de update geweigerd (HTTP ⟦0⟧).": [
    "The panel rejected the update (HTTP ⟦0⟧).",
    "Le panneau a refusé la mise à jour (HTTP ⟦0⟧).",
    "Das Panel lehnte das Update ab (HTTP ⟦0⟧).",
    "El panel rechazó la actualización (HTTP ⟦0⟧)."
  ],
  "Het paneel heeft geen geldig IP-adres.": [
    "The panel has no valid IP address.",
    "Le panneau n’a pas d’adresse IP valide.",
    "Das Panel hat keine gültige IP-Adresse.",
    "El panel no tiene una dirección IP válida."
  ],
  "Het paneel of de beschikbare versie is gewijzigd. Controleer opnieuw op updates.": [
    "The panel or available version changed. Check for updates again.",
    "Le panneau ou la version a changé. Relancez la vérification.",
    "Das Panel oder die verfügbare Version wurde geändert. Überprüfen Sie erneut nach Updates.",
    "El panel o la versión disponible cambió. Revisar las actualizaciones de nuevo."
  ],
  "Homey heeft de relatieve actie niet uitgevoerd.": [
    "Homey did not run the relative action.",
    "Homey n’a pas exécuté l’action relative.",
    "Homey hat die relative Aktion nicht ausgeführt.",
    "Homey no ejecutó la acción relativa."
  ],
  "Hoofdkleur": [
    "Main color",
    "Couleur principale",
    "Hauptfarbe",
    "Color principal"
  ],
  "Hoofdkleur van het paneel": [
    "Panel main color",
    "Couleur du panneau",
    "Panel Hauptfarbe",
    "Panel de color principal"
  ],
  "Hoofdscherm tonen": ["Show main screen", "Afficher un écran principal", "Hauptbildschirm anzeigen", "Mostrar pantalla principal"],
  "Kies een hoofdscherm…": ["Choose a main screen…", "Choisir un écran principal…", "Wählen Sie einen Hauptbildschirm…", "Elija una pantalla principal…"],
  "Kies een bestaand hoofdscherm.": ["Choose an existing main screen.", "Choisissez un écran principal existant.", "Wählen Sie einen vorhandenen Hauptbildschirm aus.", "Elija una pantalla principal existente."],
  "De knopbalken blijven op de huidige pagina.": ["The button bars stay on the current page.", "Les barres de boutons restent sur la page actuelle.", "Die Tastenleisten bleiben auf der aktuellen Seite.", "Las barras de botones permanecen en la página actual."],
  "Voor Hoofdscherm tijdelijk tonen is paneelfirmware 0.3.156 of nieuwer nodig.": ["Showing a main screen temporarily requires panel firmware 0.3.156 or later.", "L’affichage temporaire d’un écran principal nécessite le micrologiciel 0.3.156 ou ultérieur.", "Für das vorübergehende Anzeigen eines Hauptbildschirms ist Firmware 0.3.156 oder neuer erforderlich.", "Mostrar temporalmente una pantalla principal requiere el firmware 0.3.156 o posterior."],
  "Knopacties die dit scherm tonen worden gewist.": ["Button actions that show this screen will be cleared.", "Les actions de bouton qui affichent cet écran seront effacées.", "Tastenaktionen, die diesen Bildschirm anzeigen, werden gelöscht.", "Las acciones de Button que muestran esta pantalla serán limpiadas."],
  "Groep toevoegen": ["Add group", "Ajouter un groupe", "Add-Gruppe", "Agregar grupo"],
  "Groepsnaam": ["Group name", "Nom du groupe", "Name der Gruppe", "Nombre del grupo"],
  "Naam wijzigen": ["Rename", "Renommer", "Umbenennung", "Cambiar nombre"],
  "Groep": ["Group", "Groupe", "Gruppe", "Grupo"],
  "Ongeldige hoofdschermgroepen.": ["Invalid main screen groups.", "Groupes d’écrans principaux non valides.", "Ungültige Hauptbildschirmgruppen.", "Grupos de pantalla principal inválidos."],
  "Ongeldige hoofdschermgroep.": ["Invalid main screen group.", "Groupe d’écrans principaux non valide.", "Ungültige Hauptbildschirmgruppe.", "Grupo de pantalla principal inválido."],
  "Een hoofdscherm kan in één bestaande groep staan.": ["A main screen can belong to one existing group.", "Un écran principal peut appartenir à un seul groupe existant.", "Ein Hauptbildschirm kann zu einer bestehenden Gruppe gehören.", "Una pantalla principal puede pertenecer a un grupo existente."],
  "Ongeldige knopmodulegroepen.": ["Invalid button module groups.", "Groupes de modules de boutons non valides.", "Ungültige Tastenmodulgruppen.", "Grupos de módulos de botones no válidos."],
  "Ongeldige knopmodulegroep.": ["Invalid button module group.", "Groupe de modules de boutons non valide.", "Ungültige Tastenmodulgruppe.", "Grupo de módulos de botones no válido."],
  "Een knopmodule kan in één bestaande groep staan.": ["A button module can belong to one existing group.", "Un module de boutons peut appartenir à un seul groupe existant.", "Ein Tastenmodul kann zu einer bestehenden Gruppe gehören.", "Un módulo de botones puede pertenecer a un grupo existente."],
  "Accuniveau toevoegen": ["Add battery level", "Ajouter le niveau de batterie", "Batterie-Ebene hinzufügen", "Añadir nivel de batería"],
  "Accu-icoon wijzigen": ["Change battery icon", "Modifier l’icône de batterie", "Batterie-Icon ändern", "Cambiar el icono de batería"],
  "Kleur accu-icoon": ["Battery icon colour", "Couleur de l’icône de batterie", "Farbe des Batteriesymbols", "Color de icono de batería"],
  "Hoofdscherm": [
    "Main screen",
    "Écran principal",
    "Hauptbildschirm",
    "Pantalla principal"
  ],
  "Hoofdscherm bewerken": [
    "Edit main screen",
    "Modifier l’écran principal",
    "Hauptbildschirm bearbeiten",
    "Editar la pantalla principal"
  ],
  "Schermindeling": ["Display layout", "Disposition de l’écran", "Displaylayout", "Diseño de pantalla"],
  "Waarde-instellingen": ["Value settings", "Réglages de la valeur", "Werteinstellungen", "Ajustes del valor"],
  "Groot scherm ontwerpen": ["Design large screen", "Créer un grand écran", "Großes Display gestalten", "Diseñar pantalla grande"],
  "Groot scherm vervangen": [
    "Replace large screen",
    "Remplacer le grand écran",
    "Großes Display ersetzen",
    "Reemplazar la pantalla grande"
  ],
  "Hoofdscherm⟦1⟧ · ⟦2⟧": [
    "Main screen⟦1⟧ · ⟦2⟧",
    "Écran principal⟦1⟧ · ⟦2⟧",
    "Hauptbildschirm⟦1⟧ · ⟦2⟧",
    "Pantalla principal⟦1⟧ · ⟦2⟧"
  ],
  "Kies een lampbron. Voor MQTT gebruik je tekst: off of #RRGGBB. Stel de bestemming in bij Enkelklik.": [
    "Choose a light source. For MQTT, use text: off or #RRGGBB. Set the destination under Single click.",
    "Choisissez une source lumineuse. Pour MQTT, utilisez le texte off ou #RRGGBB. Définissez la destination sous Clic simple.",
    "Wähle eine Lichtquelle. Verwende für MQTT den Text off oder #RRGGBB. Lege das Ziel unter Einfacher Klick fest.",
    "Elige una fuente de luz. Para MQTT, usa el texto off o #RRGGBB. Define el destino en Solo clic."
  ],
  "Grote schermen": ["Large screens", "Grands écrans", "Große Bildschirme", "Pantallas grandes"],
  "Groot scherm": ["Large screen", "Grand écran", "Großer Bildschirm", "Pantalla grande"],
  "Ontwerpen voor het grote scherm": ["Designs for the large screen", "Compositions pour le grand écran", "Designs für den großen Bildschirm", "Diseños para la pantalla grande"],
  "Stel de inhoud van het grote scherm samen.": ["Design the content of the large screen.", "Composez le contenu du grand écran.", "Gestalte den Inhalt des großen Bildschirms.", "Diseña el contenido de la pantalla grande."],
  "Hoofdschermen": [
    "Main screens",
    "Écrans principaux",
    "Hauptbildschirme",
    "Pantallas principales"
  ],
  "Huidige instellingen blijven behouden": [
    "Current settings are kept",
    "Réglages actuels conservés",
    "Aktuelle Einstellungen werden beibehalten",
    "Ajustes actuales se guardan"
  ],
  "Net": ["Grid", "Réseau", "Stromnetz", "Red eléctrica"],
  "Huis": [
    "Home",
    "Maison",
    "Zuhause",
    "Inicio"
  ],
  "Huis en beveiliging": [
    "Home and security",
    "Maison et sécurité",
    "Haus und Sicherheit",
    "Hogar y seguridad"
  ],
  "Iconenvenster sluiten": [
    "Close icon picker",
    "Fermer le choix d’icône",
    "Schließen Icon Picker",
    "Cierre el ícono del ícono"
  ],
  "Icoon": [
    "Icon",
    "Icône",
    "Symbol",
    "Icono"
  ],
  "Standaardicoon herstellen": ["Restore default icon", "Rétablir l’icône par défaut", "Standard-Icon wiederherstellen", "Restaurar icono predeterminado"],
  "Icoon wijzigen": [
    "Change icon",
    "Changer l’icône",
    "Änderungssymbol",
    "Cambiar icono"
  ],
  "Icoon wijzigen ⟦2⟧": [
    "Change icon ⟦2⟧",
    "Changer l’icône ⟦2⟧",
    "Icon ändern ⟦2⟧",
    "Cambiar icono ⟦2⟧"
  ],
  "Icoonkleur": [
    "Icon color",
    "Couleur de l’icône",
    "Icon-Farbe",
    "Color de icono"
  ],
  "Importeren…": [
    "Importing…",
    "Importation…",
    "Importieren…",
    "Importando…"
  ],
  "Informatie": [
    "Info",
    "Infos",
    "Info",
    "Información"
  ],
  "Ingebouwde Homey-server": [
    "Built-in Homey server",
    "Serveur intégré Homey",
    "Eingebauter Homey Server",
    "Servidor Homey incorporado"
  ],
  "Ingesteld": [
    "Set",
    "Défini",
    "Eingestellt",
    "Configurado"
  ],
  "Inhoud": [
    "Content",
    "Contenu",
    "Inhalt",
    "Contenido"
  ],
  "Instelbare apparaatfunctie ontbreekt in ⟦0⟧.": [
    "Missing adjustable function in ⟦0⟧.",
    "Fonction réglable manquante dans ⟦0⟧.",
    "Fehlende einstellbare Funktion in ⟦0⟧.",
    "Desapareciendo la función ajustable en ⟦0⟧."
  ],
  "Instellingen": [
    "Settings",
    "Réglages",
    "Einstellungen",
    "Configuración"
  ],
  "Instellingen voor": [
    "Settings for",
    "Réglages de",
    "Einstellungen für",
    "Ajustes para"
  ],
  "is gereed. De download start automatisch. Gebruik de knop als je browser nog op een klik wacht.": [
    "is ready. The download starts automatically. Use the button if needed.",
    "est prêt. Le téléchargement démarre automatiquement. Utilisez le bouton au besoin.",
    "Ist fertig. Der Download startet automatisch. Benutzen Sie bei Bedarf den Button.",
    "está listo. La descarga comienza automáticamente. Utilice el botón si es necesario."
  ],
  "Jaarnotatie": [
    "Year format",
    "Format de l’année",
    "Jahresformat",
    "Formato de año"
  ],
  "Je concept is bewaard": [
    "Draft saved",
    "Brouillon enregistré",
    "Entwurf gespeichert",
    "Borrador salvado"
  ],
  "Je hebt wijzigingen klaarstaan": [
    "Changes ready to send",
    "Modifications prêtes",
    "Änderungen bereit zum Senden",
    "Cambios listos para enviar"
  ],
  "Je inrichting staat klaar als concept.": [
    "Your setup is ready as a draft.",
    "Votre configuration est prête en brouillon.",
    "Ihr Setup ist als Entwurf fertig.",
    "Su configuración está lista como un borrador."
  ],
  "Je kleurenpalet": [
    "Your palette",
    "Votre palette",
    "Ihre Palette",
    "Tu paleta"
  ],
  "Je kunt deze tekst ook zelf als een .json-bestand bewaren.": [
    "You can also save this text as a .json file.",
    "Vous pouvez aussi enregistrer ce texte au format .json.",
    "Sie können diesen Text auch als .json-Datei speichern.",
    "También puede guardar este texto como un archivo .json."
  ],
  "Je kunt maximaal honderd kleuren bewaren.": [
    "You can save up to 100 colors.",
    "Vous pouvez enregistrer jusqu’à 100 couleurs.",
    "Sie können bis zu 100 Farben speichern.",
    "Puedes ahorrar hasta 100 colores."
  ],
  "Je omgeving": [
    "Your home",
    "Votre maison",
    "Dein Zuhause",
    "Tu hogar"
  ],
  "Je ontwerpbibliotheek": [
    "Design library",
    "Bibliothèque",
    "Designbibliothek",
    "Biblioteca de diseños"
  ],
  "Je panelen": [
    "Your panels",
    "Vos panneaux",
    "Deine Panels",
    "Tus paneles"
  ],
  "Je reservekopie": [
    "Your backup",
    "Votre sauvegarde",
    "Ihr Backup",
    "Tu respaldo."
  ],
  "Joule": [
    "Joule",
    "Joule",
    "Joule",
    "Julio"
  ],
  "Jouw huis, jouw bediening": [
    "Your home, your controls",
    "Vos commandes à la maison",
    "Ihr Zuhause, Ihre Kontrollen",
    "Tu hogar, tus controles"
  ],
  "Kelvin": [
    "Kelvin",
    "Kelvin",
    "Kelvin",
    "Kelvin"
  ],
  "Kies een apparaatfunctie": [
    "Choose a device function",
    "Choisir une fonction",
    "Wählen Sie eine Gerätefunktion",
    "Elija una función de dispositivo"
  ],
  "Kies een apparaatfunctie en vul een geldige stap of doelwaarde in.": [
    "Choose a function and enter a valid step or target.",
    "Choisissez une fonction et saisissez un pas ou une cible valide.",
    "Wählen Sie eine Funktion und geben Sie einen gültigen Schritt oder ein gültiges Ziel ein.",
    "Elija una función e ingrese un paso o objetivo válido."
  ],
  "Kies een beschikbare firmware-lettergrootte (1 tot 5).": [
    "Choose a firmware font size from 1 to 5.",
    "Choisissez une taille de 1 à 5.",
    "Wählen Sie eine Firmware-Schriftgröße von 1 bis 5.",
    "Elija un tamaño de fuente firmware de 1 a 5."
  ],
  "Kies een bestaande paletkleur voor de tekst.": [
    "Choose an existing palette color for the text.",
    "Choisissez une couleur de texte dans la palette.",
    "Wählen Sie eine vorhandene Palettenfarbe für den Text.",
    "Elija un color de paleta existente para el texto."
  ],
  "Kies een bestaande paletkleur voor het knopscherm.": [
    "Choose an existing palette color for the button display.",
    "Choisissez une couleur d’écran de bouton dans la palette.",
    "Wählen Sie eine vorhandene Palettenfarbe für die Tastenanzeige aus.",
    "Elija un color de paleta existente para la pantalla del botón."
  ],
  "Kies een eenheid…": [
    "Choose a unit…",
    "Choisir une unité…",
    "Wählen Sie eine Einheit…",
    "Elige una unidad…"
  ],
  "Kies een functie bij elke knopactie.": [
    "Choose a function for each action.",
    "Choisissez une fonction pour chaque action.",
    "Wählen Sie für jede Aktion eine Funktion aus.",
    "Elija una función para cada acción."
  ],
  "Kies een hoofdscherm": [
    "Choose a main screen",
    "Choisir un écran principal",
    "Wählen Sie einen Hauptbildschirm",
    "Elija una pantalla principal"
  ],
  "Kies een hoofdscherm en de modules eronder.": [
    "Choose a main screen and the modules below it.",
    "Choisissez l’écran principal et les modules dessous.",
    "Wählen Sie einen Hauptbildschirm und die Module darunter.",
    "Elija una pantalla principal y los módulos a continuación."
  ],
  "Kies een icoon": [
    "Choose an icon",
    "Choisir une icône",
    "Wählen Sie ein Icon",
    "Elija un icono"
  ],
  "Kies een kleur": [
    "Choose a color",
    "Choisir une couleur",
    "Wählen Sie eine Farbe",
    "Elija un color"
  ],
  "Kies een knop": [
    "Choose a button",
    "Choisir un bouton",
    "Taste auswählen",
    "Elige un botón"
  ],
  "Kies een knopmodule": [
    "Choose a button module",
    "Choisir un module de boutons",
    "Wählen Sie ein Button-Modul",
    "Elija un módulo de botón"
  ],
  "Kies een waarde": [
    "Choose a value",
    "Choisir une valeur",
    "Wählen Sie einen Wert",
    "Elija un valor"
  ],
  "Kies een numerieke gegevensbron voor elke waarde.": [
    "Choose a numeric source for each value.",
    "Choisissez une source numérique pour chaque valeur.",
    "Wählen Sie für jeden Wert eine numerische Quelle aus.",
    "Elija una fuente numérica para cada valor."
  ],
  "Kies een pagina of Flow…": [
    "Choose a page or Flow…",
    "Choisir une page ou un Flow…",
    "Wählen Sie eine Seite oder Flow…",
    "Elija una página o Flujo…"
  ],
  "Kies een zelfstandige SVG tot 40 kB, zonder scripts of externe afbeeldingen.": [
    "Choose a standalone SVG up to 40 kB, with no scripts or external images.",
    "Choisissez un SVG autonome de 40 ko maximum, sans scripts ni images externes.",
    "Wählen Sie eine eigenständige SVG mit bis zu 40 kB, ohne Skripte oder externe Bilder.",
    "Elija un SVG independiente hasta 40 kB, sin scripts ni imágenes externas."
  ],
  "Kies eerst een geldige knopactie.": [
    "Choose a valid button action first.",
    "Choisissez d’abord une action valide.",
    "Wählen Sie zuerst eine gültige Button-Aktion.",
    "Elige una acción de botón válida primero."
  ],
  "Kies gegevensbron": [
    "Choose a data source",
    "Choisir une source",
    "Wählen Sie eine Datenquelle",
    "Elija una fuente de datos"
  ],
  "Kies nul tot drie knopmodules.": [
    "Choose zero to three button modules.",
    "Choisissez de zéro à trois modules.",
    "Wählen Sie null bis drei Tastenmodule.",
    "Elija módulos de cero a tres botones."
  ],
  "Kies nul tot zes decimalen, of geen afronding.": [
    "Choose zero to six decimal places, or no rounding.",
    "Choisissez de zéro à six décimales, ou aucun arrondi.",
    "Wählen Sie null bis sechs Dezimalstellen oder keine Rundung.",
    "Elija cero a seis lugares decimales, o sin redondeo."
  ],
  "Kies statuskleuren voor twee knoppen.": [
    "Choose LED colors for two buttons.",
    "Choisissez les couleurs LED des deux boutons.",
    "Wählen Sie LED-Farben für zwei Tasten.",
    "Elija los colores LED para dos botones."
  ],
  "Kiezen": [
    "Choose",
    "Choisir",
    "Wählen Sie",
    "Elija"
  ],
  "Kilo-ohm": [
    "Kilohm",
    "Kilo-ohm",
    "Kilohm",
    "Kiloohmio"
  ],
  "Kilogram": [
    "Kilogram",
    "Kilogramme",
    "Kilogramm",
    "Kilograma"
  ],
  "Kilohertz": [
    "Kilohertz",
    "Kilohertz",
    "Kilohertz",
    "Kilohercio"
  ],
  "Kilojoule": [
    "Kilojoule",
    "Kilojoule",
    "Kilojoule",
    "Kilojulio"
  ],
  "Kilometer": [
    "Kilometer",
    "Kilomètre",
    "Kilometerkilometer",
    "Kilómetro"
  ],
  "Kilometer per uur": [
    "Kilometers per hour",
    "Kilomètres par heure",
    "Kilometer pro Stunde",
    "Kilometros por hora"
  ],
  "Kilopascal": [
    "Kilopascal",
    "Kilopascal",
    "Kilopascal",
    "Kilopascal"
  ],
  "Kilowatt": [
    "Kilowatt",
    "Kilowatt",
    "Kilowatt",
    "Kilovatio"
  ],
  "Kilowattuur": [
    "Kilowatt-hour",
    "Kilowattheure",
    "Kilowattstunde",
    "Kilovatio hora"
  ],
  "Bij een vaste indeling is een icoon maximaal 50 px met label en 72 px zonder label. De knopactie blijft behouden.": [
    "In a fixed layout, icons can be up to 50 px with a label or 72 px without one. The button action stays the same.",
    "Dans une disposition fixe, la taille maximale des icônes est de 50 px avec un libellé et de 72 px sans libellé. L’action du bouton reste inchangée.",
    "Bei festem Layout sind Symbole mit Beschriftung bis zu 50 px groß, ohne Beschriftung bis zu 72 px. Die Tastenaktion bleibt erhalten.",
    "En un diseño fijo, los iconos admiten hasta 50 px con etiqueta y 72 px sin ella. La acción del botón se conserva."
  ],
  "Kleur": [
    "Color",
    "Couleur",
    "Farbe",
    "Color"
  ],
  "Kleur bij aan": [
    "On color",
    "Couleur active",
    "Auf Farbe",
    "En color"
  ],
  "Kleur bij uit": [
    "Off color",
    "Couleur inactive",
    "Off-Farbe",
    "Color desactivado"
  ],
  "Kleur in rust": [
    "Idle color",
    "Couleur au repos",
    "Leerlauffarbe",
    "Color de vela"
  ],
  "Kleur van de highlight": [
    "Flash color",
    "Couleur du flash",
    "Flash-Farbe",
    "Color Flash"
  ],
  "Kleur, helderheid en instellingen": [
    "Color, brightness and settings",
    "Couleur, luminosité et réglages",
    "Farbe, Helligkeit und Einstellungen",
    "Color, brillo y configuración"
  ],
  "Kleur, helderheid en weergave": [
    "Color, brightness and display",
    "Couleur, luminosité et affichage",
    "Farbe, Helligkeit und Anzeige",
    "Color, brillo y pantalla"
  ],
  "Kleurbereik ⟦9⟧ verwijderen": [
    "Remove color range ⟦9⟧",
    "Supprimer la plage ⟦9⟧",
    "Farbbereich entfernen ⟦9⟧",
    "Quitar el rango de color ⟦9⟧"
  ],
  "Kleurbereiken": [
    "Color ranges",
    "Plages de couleur",
    "Farbbereiche",
    "Gamas de color"
  ],
  "Kleurbereiken mogen elkaar alleen op een gedeelde grens raken.": [
    "Ranges may share a boundary only.",
    "Les plages peuvent uniquement partager une borne.",
    "Ranges können nur eine Grenze teilen.",
    "Los rangos pueden compartir un límite solamente."
  ],
  "Kleuren": [
    "Colors",
    "Couleurs",
    "Farben",
    "Colores"
  ],
  "Kleurenpalet": [
    "Color palette",
    "Palette",
    "Farbpalette",
    "Paleta de color"
  ],
  "Kleurenpalet bewaard. Verstuur je paneel om de kleuren toe te passen.": [
    "Palette saved. Send your panel to apply the colors.",
    "Palette enregistrée. Envoyez-la au panneau pour appliquer les couleurs.",
    "Palette gespeichert. Senden Sie Ihr Panel, um die Farben anzuwenden.",
    "Paleta guardada. Envía tu panel para aplicar los colores."
  ],
  "Kleur ⟦1⟧ verwijderen": [
    "Delete color ⟦1⟧",
    "Supprimer la couleur ⟦1⟧",
    "Farbe ⟦1⟧ löschen",
    "Eliminar el color ⟦1⟧"
  ],
  "Kleur verwijderen": [
    "Delete color",
    "Supprimer la couleur",
    "Farbe löschen",
    "Eliminar el color"
  ],
  "Deze kleur is een standaardkleur voor knoppen en blijft in het palet.": [
    "This default button color is kept in the palette.",
    "Cette couleur de bouton par défaut est conservée dans la palette.",
    "Diese Standard-Button-Farbe wird in der Palette beibehalten.",
    "Este color de botón predeterminado se guarda en la paleta."
  ],
  "Deze kleur is nog in gebruik. Kies eerst een andere kleur bij de onderdelen die haar gebruiken.": [
    "This color is still in use. Choose another color for the items that use it first.",
    "Cette couleur est encore utilisée. Choisissez d’abord une autre couleur pour les éléments concernés.",
    "Diese Farbe wird immer noch verwendet. Wählen Sie eine andere Farbe für die Elemente, die sie zuerst verwenden.",
    "Este color todavía está en uso. Elija otro color para los elementos que lo utilizan primero."
  ],
  "Het kleurenpalet moet minstens één kleur bevatten.": [
    "The palette must contain at least one color.",
    "La palette doit contenir au moins une couleur.",
    "Die Palette muss mindestens eine Farbe enthalten.",
    "La paleta debe contener al menos un color."
  ],
  "Datumblok linksboven": [
    "Date block at top left",
    "Bloc date en haut à gauche",
    "Datumsblock oben links",
    "Bloque de fecha en la parte superior izquierda"
  ],
  "Klokblok rechtsboven": [
    "Clock block at top right",
    "Bloc heure en haut à droite",
    "Uhrblock oben rechts",
    "Bloqueo en la parte superior derecha"
  ],
  "Klok en temperatuur linksonder": [
    "Clock and temperature at bottom left",
    "Heure et température en bas à gauche",
    "Uhr und Temperatur unten links",
    "Reloj y temperatura en la parte inferior izquierda"
  ],
  "Datum en temperatuur rechtsonder": [
    "Date and temperature at bottom right",
    "Date et température en bas à droite",
    "Datum und Temperatur unten rechts",
    "Fecha y temperatura en la parte inferior derecha"
  ],
  "Datumstrook bovenaan": [
    "Date strip at the top",
    "Bandeau de date en haut",
    "Datumsstreifen oben",
    "Tira de la fecha en la parte superior"
  ],
  "Klokstrook onderaan": [
    "Clock strip at the bottom",
    "Bandeau horaire en bas",
    "Uhrleiste am Boden",
    "Tira del reloj en la parte inferior"
  ],
  "Tijd en temperatuur naast elkaar": [
    "Time and temperature side by side",
    "Heure et température côte à côte",
    "Zeit und Temperatur Seite an Seite",
    "Tiempo y temperatura lado a lado"
  ],
  "Grote temperatuur met datum": [
    "Large temperature with date",
    "Grande température avec date",
    "Große Temperatur mit Datum",
    "Temperatura grande con fecha"
  ],
  "Tijd met grote weekdag": [
    "Time with large weekday",
    "Heure avec grand jour de la semaine",
    "Zeit mit großem Wochentag",
    "Tiempo con gran día de semana"
  ],
  "Datum onderstreept": [
    "Underlined date",
    "Date soulignée",
    "Unterstrichenes Datum",
    "Fecha fijada"
  ],
  "Kalender en klok in twee kolommen": [
    "Calendar and clock in two columns",
    "Calendrier et horloge en deux colonnes",
    "Kalender und Uhr in zwei Spalten",
    "Calendario y reloj en dos columnas"
  ],
  "Datum, tijd en temperatuur in drie regels": [
    "Date, time and temperature in three rows",
    "Date, heure et température sur trois lignes",
    "Datum, Uhrzeit und Temperatur in drei Reihen",
    "Fecha, hora y temperatura en tres filas"
  ],
  "Eigen eenheden en afronding zijn beschikbaar voor numerieke MQTT-waarden.": [
    "Custom units and rounding are available for numeric MQTT values.",
    "Les unités personnalisées et l’arrondi sont disponibles pour les valeurs MQTT numériques.",
    "Benutzerdefinierte Einheiten und Rundungen sind für numerische MQTT-Werte verfügbar.",
    "Unidades personalizadas y redondeo están disponibles para los valores numéricos de MQTT."
  ],
  "Voor het knipperende tijdscheidingsteken is paneelfirmware 0.3.128 of nieuwer nodig.": [
    "The blinking time separator requires panel firmware 0.3.128 or later.",
    "Le séparateur horaire clignotant exige le firmware 0.3.128 ou ultérieur.",
    "Der blinkende Zeittrenner erfordert Panel-Firmware 0,3.128 oder höher.",
    "El separador de tiempo de parpadeo requiere firmware de panel 0.3.128 o posterior."
  ],
  "Datum- en tijdsjablonen": [
    "Date and time templates",
    "Modèles de date et d’heure",
    "Datums- und Uhrzeitvorlagen",
    "Plantillas de fecha y hora"
  ],
  "Kies een sjabloon om de losse objecten aan je hoofdscherm toe te voegen.": [
    "Choose a template to add editable objects to your main screen.",
    "Choisissez un modèle pour ajouter des objets modifiables à votre écran principal.",
    "Wählen Sie eine Vorlage aus, um editierbare Objekte zu Ihrem Hauptbildschirm hinzuzufügen.",
    "Elija una plantilla para añadir objetos editables a su pantalla principal."
  ],
  "Klok linksboven": [
    "Clock at top left",
    "Horloge en haut à gauche",
    "Uhr oben links",
    "Reloj en la parte superior izquierda"
  ],
  "Klok rechtsboven": [
    "Clock at top right",
    "Horloge en haut à droite",
    "Uhr oben rechts",
    "Reloj en la parte superior derecha"
  ],
  "Kalender linksonder": [
    "Calendar at bottom left",
    "Calendrier en bas à gauche",
    "Kalender unten links",
    "Calendario a la izquierda inferior"
  ],
  "Kalender rechtsonder": [
    "Calendar at bottom right",
    "Calendrier en bas à droite",
    "Kalender unten rechts",
    "Calendario en la parte inferior derecha"
  ],
  "Grote klok": [
    "Large clock",
    "Grande horloge",
    "Große Uhr",
    "Reloj grande"
  ],
  "Kalenderblad": [
    "Calendar page",
    "Page de calendrier",
    "Kalenderseite",
    "Calendario página"
  ],
  "Onderstreepte klok": [
    "Underlined clock",
    "Horloge soulignée",
    "Unterstrichene Uhr",
    "Reloj subrayado"
  ],
  "Datum en tijd naast elkaar": [
    "Date and time side by side",
    "Date et heure côte à côte",
    "Datum und Uhrzeit nebeneinander",
    "Fecha y hora lado a lado"
  ],
  "Agenda met weekdag": [
    "Agenda with weekday",
    "Agenda avec jour de la semaine",
    "Tagesordnung mit Wochentag",
    "Agenda con el día de semana"
  ],
  "Datum in cijfers": [
    "Numeric date",
    "Date numérique",
    "Numerisches Datum",
    "Fecha numérica"
  ],
  "Dag met zon": [
    "Day with sun",
    "Journée ensoleillée",
    "Tag mit Sonne",
    "Día con sol"
  ],
  "Rustige nachtklok": [
    "Night clock",
    "Horloge de nuit",
    "Nachtuhr",
    "Reloj nocturno"
  ],
  "Datum met cijfers": [
    "Numeric date",
    "Date numérique",
    "Numerisches Datum",
    "Fecha numérica"
  ],
  "Datum met maandnaam": [
    "Date with month name",
    "Date avec nom du mois",
    "Datum mit Monatsname",
    "Fecha con nombre del mes"
  ],
  "Dag van de maand": [
    "Day of the month",
    "Jour du mois",
    "Tag des Monats",
    "Día del mes"
  ],
  "Maandnaam": [
    "Month name",
    "Nom du mois",
    "Monatlicher Name",
    "Nombre del mes"
  ],
  "Jaartal": [
    "Year",
    "Année",
    "Jahr",
    "Año"
  ],
  "Kleurenpalet bewaren": [
    "Save palette",
    "Enregistrer la palette",
    "Palette speichern",
    "Guardar la paleta"
  ],
  "Kleurnaam": [
    "Color name",
    "Nom",
    "Farbbezeichnung",
    "Nombre de color"
  ],
  "Kleurwaarde van ⟦3⟧": [
    "Color value for ⟦3⟧",
    "Valeur de couleur de ⟦3⟧",
    "Farbwert für ⟦3⟧",
    "Valor de color para ⟦3⟧"
  ],
  "Klimaat en weer": [
    "Climate and weather",
    "Climat et météo",
    "Klima und Wetter",
    "Clima y clima"
  ],
  "Knop kiezen": [
    "Choose button",
    "Choisir le bouton",
    "Button wählen",
    "Elija botón"
  ],
  "Knopactie ontbreekt in ⟦0⟧.": [
    "Missing button action in ⟦0⟧.",
    "Action manquante dans ⟦0⟧.",
    "Fehlende Tastenaktion in ⟦0⟧.",
    "Desapareciendo la acción del botón en ⟦0⟧."
  ],
  "Knopen": [
    "Knots",
    "Nœuds",
    "Knoten",
    "Nudos"
  ],
  "knopmodule": [
    "button module",
    "module de boutons",
    "Tastenmodul",
    "módulo de botón"
  ],
  "Knopmodule": [
    "Button module",
    "Module de boutons",
    "Tastenmodul",
    "Módulo de botones"
  ],
  "Knopmodule ontwerpen": [
    "Design button module",
    "Créer un module de boutons",
    "Tastenmodul gestalten",
    "Diseñar módulo de botones"
  ],
  "Knopmodule vervangen": [
    "Replace button module",
    "Remplacer le module de boutons",
    "Tastenmodul ersetzen",
    "Reemplazar el módulo de botones"
  ],
  "knopmodules": [
    "button modules",
    "modules de boutons",
    "Tastenmodule",
    "módulos de botones"
  ],
  "Knopmodules": [
    "Button modules",
    "Modules de boutons",
    "Tastenmodule",
    "Módulos de botones"
  ],
  "Schermindeling": ["Screen layout", "Disposition de l’écran", "Bildschirmlayout", "Diseño de pantalla"],
  "Knopscherm": [
    "Button display",
    "Écran du bouton",
    "Tastendisplay",
    "Pantalla de botón"
  ],
  "Knopstatus kon niet worden gelezen.": [
    "Button state unavailable.",
    "État du bouton indisponible.",
    "Tastenstatus konnte nicht gelesen werden.",
    "No se pudo leer el estado del botón."
  ],
  "Knoptekst mag maximaal 80 tekens bevatten.": [
    "Button text can contain up to 80 characters.",
    "Le texte du bouton est limité à 80 caractères.",
    "Knopftext kann bis zu 80 Zeichen enthalten.",
    "El texto de botón puede contener hasta 80 caracteres."
  ],
  "Rechtstreeks bijwerken via Home Assistant vereist paneelfirmware 0.3.242 of nieuwer.": ["Direct updates from Home Assistant require panel firmware 0.3.242 or later.", "La mise à jour directe depuis Home Assistant exige le micrologiciel 0.3.242 ou ultérieur.", "Direkte Updates aus Home Assistant erfordern Panel-Firmware 0.3.242 oder neuer.", "Las actualizaciones directas desde Home Assistant requieren firmware 0.3.242 o posterior."],
  "Koppel eerst een paneel via Panelen.": [
    "Pair a panel under Panels first.",
    "Associez d’abord un panneau dans Panneaux.",
    "Pair ein Panel unter Panels zuerst.",
    "Par un panel bajo Paneles primero."
  ],
  "Koppel elk paneel één keer aan Button+ Studio.": [
    "Pair each panel with Button+ Studio once.",
    "Associez chaque panneau à Button+ Studio une seule fois.",
    "Kopple jedes Panel einmal mit Button+ Studio.",
    "Vincula cada panel una sola vez con Button+ Studio."
  ],
  "kort (jan)": [
    "Short (Jan)",
    "Court (janv.)",
    "Kurz (Jan)",
    "Corto (Jan)"
  ],
  "Kort (ma)": [
    "Short (Mon)",
    "Court (lun.)",
    "Kurz (Mon)",
    "Corto (lun)"
  ],
  "Kort oplichten bij indrukken": [
    "Flash on press",
    "Flash à l’appui",
    "Flash auf Druck",
    "Flash en la prensa"
  ],
  "Kubieke meter": [
    "Cubic meter",
    "Mètre cube",
    "Kubikmeter",
    "Medidor cúbico"
  ],
  "Kubieke meter per uur": [
    "Cubic meters per hour",
    "Mètres cubes par heure",
    "Kubikmeter pro Stunde",
    "Medidores cúbicos por hora"
  ],
  "Laadpaal": [
    "EV charger",
    "Borne de recharge",
    "Ladegerät für EV",
    "Cargador EV"
  ],
  "Laat de ingebouwde lichtsensor het paneel dimmen.": [
    "Dim the panel using its light sensor.",
    "Adaptez la luminosité grâce au capteur.",
    "Dimmen Sie das Panel mit seinem Lichtsensor.",
    "Dim el panel usando su sensor de luz."
  ],
  "Laat de twee knoppen onder het hoofdscherm ook Flow-gebeurtenissen versturen.": [
    "Let the two buttons below the main screen trigger Flows.",
    "Les deux boutons sous l’écran peuvent déclencher des Flows.",
    "Lassen Sie die beiden Tasten unterhalb des Hauptbildschirms Flows auslösen.",
    "Deje que los dos botones debajo de la pantalla principal activan Flujos."
  ],
  "Laatst naar paneel verstuurd:": [
    "Last sent at:",
    "Dernier envoi :",
    "Zuletzt gesendet bei:",
    "El último enviado a:"
  ],
  "Label boven de tekst of waarde": [
    "Label above text or value",
    "Libellé supérieur",
    "Beschriftung über Text oder Wert",
    "Etiqueta sobre texto o valor"
  ],
  "Label tonen": [
    "Show label",
    "Afficher le libellé",
    "Etikettierung",
    "Mostrar etiqueta"
  ],
  "Laden starten": [
    "Start charging",
    "Démarrer la recharge",
    "Startgebühren",
    "Comienzo de carga"
  ],
  "Laden stoppen": [
    "Stop charging",
    "Arrêter la recharge",
    "Stop-Charge",
    "Deja de cargar."
  ],
  "Lamp": [
    "Bulb",
    "Ampoule",
    "Lampe",
    "Bombilla"
  ],
  "lang (januari)": [
    "Long (January)",
    "Long (janvier)",
    "Long (Januar)",
    "Long (enero)"
  ],
  "Lang (maandag)": [
    "Long (Monday)",
    "Long (lundi)",
    "Lang (Montag)",
    "Larga (lunes)"
  ],
  "Later toegevoegde panelen blijven behouden.": [
    "Panels added later are kept.",
    "Les panneaux ajoutés ensuite sont conservés.",
    "Panels, die später hinzugefügt wurden, werden beibehalten.",
    "Los paneles añadidos más tarde se mantienen."
  ],
  "Lavendel": [
    "Lavender",
    "Lavande",
    "Lavendel",
    "Lavanda"
  ],
  "Leeg laten om te behouden": [
    "Leave blank to keep",
    "Laisser vide pour conserver",
    "Leerzeichen aufbewahren",
    "Deja en blanco para mantener"
  ],
  "Lees een geldig paneel uit.": [
    "Read a valid panel.",
    "Lisez un panneau valide.",
    "Lesen Sie ein gültiges Panel.",
    "Lea un panel válido."
  ],
  "Lege module": [
    "Empty module",
    "Module vide",
    "leeres Modul",
    "Módulo vacío"
  ],
  "Leigrijs": [
    "Slate gray",
    "Gris ardoise",
    "Schiefergrau",
    "Pizarra gris"
  ],
  "Hoogte van het waardevak (px)": ["Value box height (px)", "Hauteur du champ de valeur (px)", "Höhe der Wertbox (px)", "Altura de la caja de valor (px)"],
  "Gebruik automatisch of 1–320 pixels als lettergrootte.": ["Use automatic sizing or 1–320 pixels.", "Utilisez la taille automatique ou 1 à 320 pixels.", "Verwenden Sie die automatische Größe oder 1-320 Pixel.", "Utilice el tamaño automático o 1-320 píxeles."],
  "Gebruik 1–240 pixels voor de hoogte van het waardevak.": ["Use 1–240 pixels for the value box height.", "Utilisez 1 à 240 pixels pour la hauteur du champ de valeur.", "Verwenden Sie 1–240 Pixel für die Höhe der Wertbox.", "Use 1–240 píxeles para la altura de la caja de valor."],
  "Kies een positie voor het icoon bij de waarde.": ["Choose a position for the value icon.", "Choisissez une position pour l’icône de la valeur.", "Wählen Sie eine Position für das Wertsymbol.", "Elija una posición para el icono de valor."],
  "Lettergrootte": [
    "Font size",
    "Taille du texte",
    "Schriftgröße",
    "Tamaño de la fuente"
  ],
  "Licht, geluid en overig": [
    "Light, sound and other",
    "Lumière, son et autres",
    "Licht, Schall und andere",
    "Luz, sonido y otros"
  ],
  "Linker knop": [
    "Left button",
    "Bouton gauche",
    "linker Knopf",
    "Botón izquierdo"
  ],
  "Linkerknop": [
    "Left button",
    "Bouton gauche",
    "linker Knopf",
    "Botón izquierdo"
  ],
  "Linksboven": [
    "Top left",
    "Haut gauche",
    "Oben links",
    "Parte superior izquierda"
  ],
  "Linksmidden": [
    "Center left",
    "Centre gauche",
    "Mitte links",
    "Centro izquierdo"
  ],
  "Linksonder": [
    "Bottom left",
    "Bas gauche",
    "Unten links",
    "A la izquierda"
  ],
  "Liter": [
    "Liter",
    "Litre",
    "Liter",
    "Litro"
  ],
  "Liter per minuut": [
    "Liters per minute",
    "Litres par minute",
    "Liter pro Minute",
    "Liters por minuto"
  ],
  "Lumen": [
    "Lumen",
    "Lumen",
    "Lumen",
    "Lumen"
  ],
  "Lux": [
    "Lux",
    "Lux",
    "Lux",
    "Lux"
  ],
  "Maak hoofdschermen en knopmodules één keer en gebruik ze op meerdere panelen.": [
    "Create main screens and button modules once and reuse them across panels.",
    "Créez vos écrans principaux et modules de boutons, puis réutilisez-les sur plusieurs panneaux.",
    "Erstellen Sie einmal Hauptbildschirme und Schaltflächenmodule und verwenden Sie sie in allen Panels wieder.",
    "Crear pantallas principales y módulos de botones una vez y reutilizarlos a través de paneles."
  ],
  "Maandnotatie": [
    "Month format",
    "Format du mois",
    "Monatliches Format",
    "Formato del mes"
  ],
  "Maximaal 40 onderdelen per hoofdscherm.": [
    "Up to 40 items per main screen.",
    "40 éléments maximum par écran principal.",
    "Bis zu 40 Elemente pro Hauptbildschirm.",
    "Hasta 40 elementos por pantalla principal."
  ],
  "Media": [
    "Media",
    "Média",
    "Medien",
    "Medios"
  ],
  "Meer resultaten tonen": [
    "Show more",
    "Voir plus",
    "Mehr anzeigen",
    "Mostrar más"
  ],
  "Waarde": [
    "Value",
    "Valeur",
    "Wert",
    "Valor"
  ],
  "Megawatt": [
    "Megawatt",
    "Mégawatt",
    "Megawatt",
    "Megavatio"
  ],
  "Megawattuur": [
    "Megawatt-hour",
    "Mégawattheure",
    "Megawattstunde",
    "Megavatio hora"
  ],
  "Menu": [
    "Menu",
    "Menu",
    "Menü",
    "Menú"
  ],
  "Meter": [
    "Meter",
    "Mètre",
    "Meter",
    "Metro"
  ],
  "Meter per seconde": [
    "Meters per second",
    "Mètres par seconde",
    "Meter pro Sekunde",
    "Medidores por segundo"
  ],
  "Midden": [
    "Center",
    "Centre",
    "Mitte",
    "Centro"
  ],
  "Middenboven": [
    "Top center",
    "Haut centre",
    "Oberes Zentrum",
    "Arriba en el centro"
  ],
  "Middenonder": [
    "Bottom center",
    "Bas centre",
    "untere Mitte",
    "Centro de base"
  ],
  "Mijn huis": [
    "My home",
    "Ma maison",
    "Mein Zuhause",
    "Mi casa"
  ],
  "Mijn knop": [
    "My button",
    "Mon bouton",
    "Mein Button",
    "Mi botón"
  ],
  "Mijn nieuwe scherm": [
    "My new screen",
    "Mon nouvel écran",
    "Mein neuer Bildschirm",
    "Mi nueva pantalla"
  ],
  "Milliampère": [
    "Milliampere",
    "Milliampère",
    "Milliampere",
    "Miliamperio"
  ],
  "Millibar": [
    "Millibar",
    "Millibar",
    "Millibar",
    "Milibar"
  ],
  "Milliliter": [
    "Milliliter",
    "Millilitre",
    "Milliliter",
    "Mililitro"
  ],
  "Millimeter": [
    "Millimeter",
    "Millimètre",
    "Millimeter",
    "Milímetro"
  ],
  "Milliseconden": [
    "Milliseconds",
    "Millisecondes",
    "Millisekunden",
    "Milisegundos"
  ],
  "Millivolt": [
    "Millivolt",
    "Millivolt",
    "Millivolt",
    "Milivoltio"
  ],
  "Min": [
    "Minus",
    "Moins",
    "Minus",
    "Menos"
  ],
  "Minuten": [
    "Minutes",
    "Minutes",
    "Protokoll",
    "Minutos"
  ],
  "module": [
    "module",
    "module",
    "Modul",
    "módulo"
  ],
  "Module leegmaken": [
    "Clear module",
    "Vider le module",
    "Klares Modul",
    "Módulo claro"
  ],
  "MQTT verzorgt de communicatie tussen Homey en de panelen.": [
    "MQTT connects Homey and the panels.",
    "MQTT relie Homey aux panneaux.",
    "MQTT verbindet Homey und die Panels.",
    "MQTT conecta Homey y los paneles."
  ],
  "MQTT-instellingen opslaan": [
    "Save MQTT settings",
    "Enregistrer MQTT",
    "MQTT-Einstellungen speichern",
    "Guardar configuración de MQTT"
  ],
  "MQTT-instellingen voor de app": [
    "App MQTT settings",
    "Réglages MQTT de l’app",
    "App MQTT Einstellungen",
    "Ajustes de la aplicación MQTT"
  ],
  "MQTT-poort": [
    "MQTT port",
    "Port MQTT",
    "MQTT-Hafen",
    "puerto MQTT"
  ],
  "MQTT-verbindingen": [
    "MQTT connections",
    "Connexions MQTT",
    "MQTT-Verbindungen",
    "MQTT conexiones"
  ],
  "Muziek": [
    "Music",
    "Musique",
    "Musik",
    "Música"
  ],
  "Na 0,6 seconde keert het lampje terug naar de actuele statuskleur.": [
    "The LED returns to its status color after 0.6 seconds.",
    "La LED retrouve sa couleur d’état après 0,6 seconde.",
    "Die LED kehrt nach 0,6 Sekunden in ihre Statusfarbe zurück.",
    "El LED vuelve a su color de estado después de 0.6 segundos."
  ],
  "Naam in de bibliotheek": [
    "Library name",
    "Nom dans la bibliothèque",
    "Bibliotheksname",
    "Nombre de la biblioteca"
  ],
  "Nacht": [
    "Night",
    "Nuit",
    "Nacht",
    "Buenas noches."
  ],
  "Navigatie": [
    "Navigation",
    "Navigation",
    "Navigation",
    "Navegación"
  ],
  "Niet afronden": [
    "No rounding",
    "Sans arrondi",
    "Keine Rundung",
    "Sin redondeo"
  ],
  "Niet ingesteld": [
    "Unset",
    "Non défini",
    "Nicht eingestellt",
    "Sin configurar"
  ],
  "Niet opgeslagen:": [
    "Save failed:",
    "Échec de l’enregistrement :",
    "Speichern fehlgeschlagen:",
    "No se pudo guardar:"
  ],
  "Niet te controleren": [
    "Check unavailable",
    "Vérification impossible",
    "Check nicht verfügbar",
    "Check indisponible"
  ],
  "Niet verbonden": [
    "Disconnected",
    "Déconnecté",
    "Getrennt",
    "Desconectado"
  ],
  "Niet weergegeven": [
    "Hidden",
    "Masqué",
    "Versteckt",
    "Oculto"
  ],
  "Nieuw hoofdscherm": [
    "New main screen",
    "Nouvel écran principal",
    "Neuer Hauptbildschirm",
    "Nueva pantalla principal"
  ],
  "Nieuw wachtwoord": [
    "New password",
    "Nouveau mot de passe",
    "Neues Passwort",
    "Nueva contraseña"
  ],
  "Nieuwe kleur": [
    "New color",
    "Nouvelle couleur",
    "Neue Farbe",
    "Nuevo color"
  ],
  "Nieuwe knopmodule": [
    "New button module",
    "Nouveau module de boutons",
    "Neues Tastenmodul",
    "Nuevo módulo de botón"
  ],
  "Nieuwe MQTT-server": [
    "New MQTT server",
    "Nouveau serveur MQTT",
    "Neuer MQTT-Server",
    "Nuevo servidor MQTT"
  ],
  "Nieuwe pagina": [
    "New page",
    "Nouvelle page",
    "Neue Seite",
    "Nueva página"
  ],
  "Nieuwe tekst": [
    "New text",
    "Nouveau texte",
    "Neuer Text",
    "Nuevo texto"
  ],
  "Nog niet aan een paneel gekoppeld": [
    "Unused on panels",
    "Inutilisé sur les panneaux",
    "Noch keinem Panel zugeordnet",
    "Sin vincular a un panel"
  ],
  "Verbindt bij gebruik": ["Connects when used", "Se connecte lors de l’utilisation", "Steckverbinder bei Verwendung", "Se conecta cuando se utiliza"],
  "Nog niet verbonden": [
    "Not connected yet",
    "Connexion en attente",
    "Noch nicht verbunden",
    "Aún no conectados"
  ],
  "Normaal": [
    "Regular",
    "Normal",
    "Regelmäßig",
    "Recursos ordinarios"
  ],
  "Nu versturen naar ⟦0⟧": [
    "Send to ⟦0⟧ now",
    "Envoyer à ⟦0⟧",
    "Jetzt an ⟦0⟧ senden",
    "Enviar a ⟦0⟧ ahora"
  ],
  "Numerieke gegevensbron ontbreekt in ⟦0⟧.": [
    "Missing numeric source in ⟦0⟧.",
    "Source numérique manquante dans ⟦0⟧.",
    "Fehlende numerische Quelle in ⟦0⟧.",
    "Fuente numérica desaparecida en ⟦0⟧."
  ],
  "Of typ een eigen eenheid": [
    "Or enter a custom unit",
    "Ou saisir une unité",
    "Oder geben Sie eine Custom Unit ein",
    "O introduzca una unidad personalizada"
  ],
  "Off": [
    "Off",
    "Arrêt",
    "Ausgeschaltet",
    "Fuera."
  ],
  "Ohm": [
    "Ohm",
    "Ohm",
    "Ohm",
    "Ohmio"
  ],
  "Omhoog": [
    "Up",
    "Monter",
    "Aufwärts",
    "Arriba"
  ],
  "Omlaag": [
    "Down",
    "Descendre",
    "nach unten",
    "Abajo."
  ],
  "Omwentelingen per minuut": [
    "Revolutions per minute",
    "Tours par minute",
    "Umdrehungen pro Minute",
    "Revoluciones por minuto"
  ],
  "onbekend": [
    "unknown",
    "inconnu",
    "unbekannt",
    "desconocido"
  ],
  "Onbekend configuratieonderdeel.": [
    "Unknown settings section.",
    "Section inconnue.",
    "Unbekannter Einstellungsabschnitt.",
    "Sección de configuración desconocida."
  ],
  "Onbekend icoon.": [
    "Unknown icon.",
    "Icône inconnue.",
    "unbekanntes Icon.",
    "Icono desconocido."
  ],
  "Onbekend knopicoon.": [
    "Unknown button icon.",
    "Icône de bouton inconnue.",
    "Unbekanntes Button-Icon.",
    "ícono de botón desconocido."
  ],
  "Onbekende configuratieversie.": [
    "Unknown configuration version.",
    "Version de configuration inconnue.",
    "Unbekannte Konfigurationsversion.",
    "Versión de configuración desconocida."
  ],
  "Onder": [
    "Bottom",
    "En bas",
    "Unten",
    "Abajo"
  ],
  "Onderdeel valt buiten het scherm.": [
    "Item outside the screen.",
    "Élément hors écran.",
    "Item außerhalb des Bildschirms.",
    "El artículo fuera de la pantalla."
  ],
  "Geselecteerde onderdelen verwijderen": ["Remove selected items", "Supprimer les éléments sélectionnés", "Ausgewählte Elemente entfernen", "Eliminar los elementos seleccionados"],
  "Onderdeel verwijderen": [
    "Remove item",
    "Supprimer l’élément",
    "Entfernt Artikel",
    "Quitar el artículo"
  ],
  "Onderlijn tonen": [
    "Underline",
    "Souligner",
    "Unterstriche",
    "Subsidio"
  ],
  "Onderlijninstellingen zijn niet correct teruggelezen.": [
    "Underline verification failed.",
    "Échec de la vérification du soulignement.",
    "Unterstrich-Überprüfung fehlgeschlagen.",
    "La verificación subrayada falló."
  ],
  "Ongeldig ankerpunt.": [
    "Invalid anchor.",
    "Ancrage invalide.",
    "Ungültiger Anker.",
    "Ancla inválida."
  ],
  "Ongeldig label.": [
    "Invalid label.",
    "Libellé invalide.",
    "Ungültiges Label.",
    "Etiqueta no válida."
  ],
  "Ongeldig of dubbel ID in ⟦0⟧.": [
    "Invalid or duplicate ID in ⟦0⟧.",
    "Identifiant invalide ou en double dans ⟦0⟧.",
    "Ungültige oder doppelte ID in ⟦0⟧.",
    "ID inválido o duplicado en ⟦0⟧."
  ],
  "Ongeldig of dubbel kleur-ID.": [
    "Invalid or duplicate color ID.",
    "Identifiant de couleur invalide ou en double.",
    "Ungültige oder doppelte Farb-ID.",
    "ID de color inválido o duplicado."
  ],
  "Ongeldige ⟦0⟧.": [
    "Invalid ⟦0⟧.",
    "⟦0⟧ invalide.",
    "Ungültiges ⟦0⟧.",
    "Inválido ⟦0⟧."
  ],
  "Ongeldige doelwaarde.": [
    "Invalid target value.",
    "Valeur cible invalide.",
    "Ungültiger Zielwert.",
    "Valor objetivo inválido."
  ],
  "Ongeldige downloadlink.": [
    "Invalid download link.",
    "Lien de téléchargement invalide.",
    "Ungültiger Download-Link.",
    "Enlace de descarga inválido."
  ],
  "Ongeldige grootte of dikte voor knoptekst.": [
    "Invalid button font size or weight.",
    "Taille ou graisse du bouton invalide.",
    "Schriftgröße oder -gewicht der ungültigen Schaltfläche.",
    "Tamaño o peso de la fuente del botón inválido."
  ],
  "Ongeldige grootte of dikte voor schermtekst.": [
    "Invalid font size or weight.",
    "Taille ou graisse invalide.",
    "Ungültige Schriftgröße oder -gewicht.",
    "Tamaño o peso de la fuente inválida."
  ],
  "Ongeldige highlight-instelling.": [
    "Invalid flash setting.",
    "Réglage du flash invalide.",
    "Ungültige Blitzeinstellung.",
    "Ajuste inválido de flash."
  ],
  "Ongeldige icoongrootte.": [
    "Invalid icon size.",
    "Taille d’icône invalide.",
    "Ungültige Symbolgröße.",
    "Tamaño de icono inválido."
  ],
  "Ongeldige icoonkleur.": [
    "Invalid icon color.",
    "Couleur d’icône invalide.",
    "Ungültige Icon Farbe.",
    "Color de icono inválido."
  ],
  "Ongeldige knopactie.": [
    "Invalid button action.",
    "Action de bouton invalide.",
    "Ungültige Button-Aktion.",
    "Inválido botón de acción."
  ],
  "Ongeldige loginstelling.": [
    "Invalid logging setting.",
    "Réglage des journaux invalide.",
    "Einstellung ungültige Protokollierung.",
    "Ajuste de registro inválido."
  ],
  "Ongeldige onderlijninstelling.": [
    "Invalid underline setting.",
    "Réglage du soulignement invalide.",
    "Ungültige Unterstreichung Einstellung.",
    "Escenificación inválida."
  ],
  "Ongeldige pagina.": [
    "Invalid page.",
    "Page invalide.",
    "Ungültige Seite.",
    "Página inválida."
  ],
  "Ongeldige paletkleur.": [
    "Invalid palette color.",
    "Couleur de palette invalide.",
    "Ungültige Palettenfarbe.",
    "Color de paleta inválida."
  ],
  "Ongeldige paneelkleur.": [
    "Invalid panel color.",
    "Couleur du panneau invalide.",
    "Ungültige Panelfarbe.",
    "Color de panel inválido."
  ],
  "Ongeldige statuskleuren.": [
    "Invalid LED colors.",
    "Couleurs LED invalides.",
    "Ungültige LED-Farben.",
    "Colores LED inválidos."
  ],
  "Ongeldige testactie.": [
    "Invalid test action.",
    "Action de test invalide.",
    "Ungültige Prüfwirkung.",
    "Acción de prueba inválida."
  ],
  "Ongeldige volumewaarde.": [
    "Invalid volume.",
    "Volume invalide.",
    "Ungültiges Volumen.",
    "Volumen inválido."
  ],
  "Ongeldige zichtbaarheid van label of eenheid.": [
    "Invalid label or unit visibility.",
    "Visibilité du libellé ou de l’unité invalide.",
    "Ungültige Sichtbarkeit des Etiketts oder der Einheit.",
    "Etiqueta inválida o visibilidad de la unidad."
  ],
  "Ontwerp bewaren": [
    "Save design",
    "Enregistrer",
    "Design speichern",
    "Guardar diseño"
  ],
  "Ontwerpbibliotheek": [
    "Design library",
    "Bibliothèque de modèles",
    "Designbibliothek",
    "Biblioteca de diseños"
  ],
  "Ontwerpen voor de twee kleine knopschermen": [
    "Designs for the two button displays",
    "Modèles des deux écrans de bouton",
    "Designs für die zwei Tastenanzeigen",
    "Diseños para las dos pantallas de botones"
  ],
  "Ontwerpen voor het hoofdscherm": [
    "Main screen designs",
    "Modèles d’écran principal",
    "Design des Hauptbildschirms",
    "Diseños de pantalla principal"
  ],
  "Ontwerpen worden als concept op Homey bewaard.": [
    "Homey stores designs as drafts.",
    "Homey conserve les modèles en brouillon.",
    "Homey speichert Designs als Entwürfe.",
    "Homey almacena diseños como borradores."
  ],
  "Oorspronkelijke indeling herstellen": [
    "Restore original layout",
    "Restaurer la disposition initiale",
    "Originallayout wiederherstellen",
    "Restaurar el diseño original"
  ],
  "Op slot": [
    "Locked",
    "Verrouillé",
    "Verriegelt",
    "Cerrado"
  ],
  "Open de download vanuit Configuratie → Beheer in Studio.": [
    "Open the download from Settings → Manage in Studio.",
    "Ouvrez le téléchargement depuis Réglages → Gestion dans Studio.",
    "Öffnen Sie den Download aus Einstellungen → Verwalten in Studio.",
    "Abra la descarga desde Ajustes → Gestionar en Studio."
  ],
  "Open downloadvenster": [
    "Open download",
    "Ouvrir le téléchargement",
    "Offener Download",
    "Descarga abierta"
  ],
  "Open een paneel om het aan te passen. ⟦0⟧": [
    "Open a panel to edit it. ⟦0⟧",
    "Ouvrez un panneau pour le modifier. ⟦0⟧",
    "Öffnen Sie ein Panel zum Bearbeiten. ⟦0⟧",
    "Abra un panel para editarlo. ⟦0⟧"
  ],
  "Open eerst Studio om je ontwerpen te laden.": [
    "Open Studio to load your designs first.",
    "Ouvrez d’abord Studio pour charger vos modèles.",
    "Öffnen Sie Studio, um Ihre Designs zuerst zu laden.",
    "Open Studio para cargar tus diseños primero."
  ],
  "Open in Homey": [
    "In Homey, open",
    "Dans Homey, ouvrez",
    "Öffne in Homey",
    "Abre en Homey"
  ],
  "Open slot": [
    "Unlocked",
    "Déverrouillé",
    "Entsperrt",
    "Desbloqueado"
  ],
  "Op paneel": ["On panel", "Sur le panneau", "Auf dem Panel", "En el panel"],
  "Opgeslagen": [
    "Saved",
    "Enregistré",
    "Gerettet",
    "Guardado"
  ],
  "Opgeslagen wachtwoord wissen": [
    "Clear saved password",
    "Effacer le mot de passe",
    "Klar gespeichertes Passwort",
    "Clara contraseña guardada"
  ],
  "Opnieuw proberen": [
    "Try again",
    "Réessayer",
    "Versuchen Sie es noch einmal",
    "Inténtalo de nuevo."
  ],
  "Opslaan": ["Save", "Enregistrer", "Speichern", "Guardar"],
  "Plaatsen": ["Deploy", "Déployer", "Übertragen", "Enviar al panel"],
  "Ontwerp opgeslagen.": ["Design saved.", "Modèle enregistré.", "Design gespeichert.", "Diseño guardado."],
  "Ontwerp opgeslagen. Plaatsen mislukt: ⟦0⟧": ["Design saved. Deployment failed: ⟦0⟧", "Modèle enregistré. Échec du déploiement : ⟦0⟧", "Design gespeichert. Einsatz fehlgeschlagen: ⟦0⟧", "Diseño guardado. Fallo del despliegue: ⟦0⟧"],
  "Opslaan en versturen naar": [
    "Save and send to",
    "Enregistrer et envoyer à",
    "Speichern und senden an",
    "Guardar y enviar a"
  ],
  "Opslaan en versturen naar ⟦10⟧": [
    "Save and send to ⟦10⟧",
    "Enregistrer et envoyer à ⟦10⟧",
    "Speichern und Senden an ⟦10⟧",
    "Guardar y enviar a ⟦10⟧"
  ],
  "Opslaan en versturen naar ⟦24⟧": [
    "Save and send to ⟦24⟧",
    "Enregistrer et envoyer à ⟦24⟧",
    "Speichern und Senden an ⟦24⟧",
    "Guardar y enviar a ⟦24⟧"
  ],
  "Opslaan verbindt de app met ingeschakelde extra servers. Verstuur daarna je paneel om de serverlijst ook daar bij te werken.": [
    "Saving connects the enabled servers. Send the panel to update its server list.",
    "L’enregistrement connecte les serveurs activés. Envoyez au panneau pour mettre sa liste à jour.",
    "Speichern verbindet die aktivierten Server. Senden Sie das Panel, um seine Serverliste zu aktualisieren.",
    "Guardar conecta los servidores habilitados. Envíe el panel para actualizar su lista de servidores."
  ],
  "Oude indeling herstellen": [
    "Restore old layout",
    "Restaurer l’ancienne disposition",
    "Altes Layout wiederherstellen",
    "Restaurar el diseño antiguo"
  ],
  "Oude ontwerpenexport": [
    "Legacy design export",
    "Ancien export de modèles",
    "Legacy Design Export",
    "Exportación de diseño de Legacy"
  ],
  "Oudroze": [
    "Dusty pink",
    "Rose poudré",
    "Dustrosa",
    "Dusty rosa"
  ],
  "Pagina ⟦0⟧ ontbreekt bij teruglezen.": [
    "Page ⟦0⟧ was missing on verification.",
    "Page ⟦0⟧ manquante lors de la vérification.",
    "Seite ⟦0⟧ fehlte bei der Verifizierung.",
    "La página ⟦0⟧ faltaba en la verificación."
  ],
  "Pagina ⟦3⟧ selecteren": [
    "Select page ⟦3⟧",
    "Choisir la page ⟦3⟧",
    "Seite ⟦3⟧ auswählen",
    "Seleccionar página ⟦3⟧"
  ],
  "Pagina of Flow": [
    "Page or Flow",
    "Page ou Flow",
    "Seite oder Flow",
    "Página o flujo"
  ],
  "Pagina omhoog": [
    "Move page up",
    "Monter la page",
    "Seite nach oben verschieben",
    "Mover página arriba"
  ],
  "Pagina omlaag": [
    "Move page down",
    "Descendre la page",
    "Seite nach unten verschieben",
    "Mover página abajo"
  ],
  "Pagina toevoegen": [
    "Add page",
    "Ajouter une page",
    "Seite hinzufügen",
    "Añadir página"
  ],
  "Pagina verwijderen": [
    "Remove page",
    "Supprimer la page",
    "Seite entfernen",
    "Quitar página"
  ],
  "Pagina verwijderen?": [
    "Remove page?",
    "Supprimer la page ?",
    "Seite entfernen?",
    "¿Retirar la página?"
  ],
  "Pagina’s op dit paneel": [
    "Panel pages",
    "Pages du panneau",
    "Panelseiten",
    "Páginas de panel"
  ],
  "Algemeen": ["General", "Général", "Allgemein", "General"],
  "Indeling paginaknop": ["Page button layout", "Disposition du bouton de page", "Layout der Seitentaste", "Diseño del botón de página"],
  "Voeg een object toe met de plusknop.": ["Use the plus button to add an object.", "Ajoutez un objet avec le bouton plus.", "Füge mit der Plustaste ein Objekt hinzu.", "Usa el botón más para añadir un objeto."],
  "Objectenlijst": ["Object list", "Liste des objets", "Objektliste", "Lista de objetos"],
  "Paginaknop bewerken": ["Edit page button", "Modifier le bouton de page", "Seitentaste bearbeiten", "Editar botón de página"],
  "Paginaknop": ["Page button", "Bouton de page", "Seitentaste", "Botón de página"],
  "Paginanaam": [
    "Page name",
    "Nom de la page",
    "Seitenbezeichnung",
    "Nombre de página"
  ],
  "Paneel": [
    "Panel",
    "Panneau",
    "Panel",
    "Panel"
  ],
  "Paneel “⟦0⟧” is niet gekoppeld aan deze Homey. Koppel dat paneel voordat je deze reservekopie importeert.": [
    "Panel “⟦0⟧” is not paired with this Homey. Pair it before importing.",
    "Le panneau « ⟦0⟧ » n’est pas associé à ce Homey. Associez-le avant l’import.",
    "Panel \"⟦0⟧\" ist nicht mit diesem Homey gepaart.",
    "Panel “⟦0⟧” no está emparejado con este Homey. Parlo antes de importar."
  ],
  "Paneel bestaat niet.": [
    "Panel not found.",
    "Panneau introuvable.",
    "Panel nicht gefunden.",
    "No se encuentra el panel."
  ],
  "Paneel inrichten": [
    "Arrange panel",
    "Organiser le panneau",
    "Panel einrichten",
    "Configurar panel"
  ],
  "Paneel kiezen": [
    "Choose panel",
    "Choisir un panneau",
    "Panel auswählen",
    "Elegir panel"
  ],
  "Paneel kon niet betrouwbaar worden geïdentificeerd. Er is niets verstuurd.": [
    "Panel identity could not be verified. Nothing was sent.",
    "Panneau non identifié. Aucun envoi effectué.",
    "Die Panel-Identität konnte nicht überprüft werden, es wurde nichts gesendet.",
    "No se pudo verificar la identidad del panel. No se envió nada."
  ],
  "Paneelvoorbeeld · ⟦0⟧": [
    "Panel preview · ⟦0⟧",
    "Aperçu · ⟦0⟧",
    "Panelvorschau · ⟦0⟧",
    "Avance del panel · ⟦0⟧"
  ],
  "Panelen": [
    "Panels",
    "Panneaux",
    "Panels",
    "Paneles"
  ],
  "Panelen vernieuwen": [
    "Refresh panels",
    "Actualiser les panneaux",
    "Panels aktualisieren",
    "Actualizar paneles"
  ],
  "Pas de helderheid aan op basis van de ingebouwde lichtsensor.": [
    "Adjust brightness using the light sensor.",
    "Adapte la luminosité avec le capteur.",
    "Helligkeit mit dem Lichtsensor einstellen.",
    "Ajuste el brillo usando el sensor de luz."
  ],
  "Pascal": [
    "Pascal",
    "Pascal",
    "Pascal",
    "Pascal"
  ],
  "Pauze": [
    "Pause",
    "Pause",
    "Pause",
    "Pausa"
  ],
  "Percentage": [
    "Percentage",
    "Pourcentage",
    "Prozentsatz",
    "Porcentaje"
  ],
  "Perzik": [
    "Peach",
    "Pêche",
    "Pfirsich",
    "Melocotón"
  ],
  "Plus": [
    "Plus",
    "Plus",
    "Plus",
    "Más"
  ],
  "Pond": [
    "Pound",
    "Livre",
    "Pfund",
    "Libra"
  ],
  "procentpunt": [
    "percentage points",
    "points de pourcentage",
    "Prozentpunkte",
    "Porcentaje de puntos"
  ],
  "Raam dicht": [
    "Window closed",
    "Fenêtre fermée",
    "Fenster geschlossen",
    "Ventana cerrada"
  ],
  "Raam open": [
    "Window open",
    "Fenêtre ouverte",
    "Fenster offen",
    "Ventana abierta"
  ],
  "Rechter knop": [
    "Right button",
    "Bouton droit",
    "rechter Knopf",
    "Botón derecho"
  ],
  "Rechterknop": [
    "Right button",
    "Bouton droit",
    "rechter Knopf",
    "Botón derecho"
  ],
  "Rechtsboven": [
    "Top right",
    "Haut droite",
    "Oben rechts",
    "Top derecho"
  ],
  "Rechtsmidden": [
    "Center right",
    "Centre droite",
    "Mitte rechts",
    "Centro derecho"
  ],
  "Rechtsonder": [
    "Bottom right",
    "Bas droite",
    "Rechts unten rechts",
    "En el fondo derecho"
  ],
  "Regen": [
    "Rain",
    "Pluie",
    "Regen",
    "La lluvia"
  ],
  "Relatieve Homey-actie": [
    "Relative Homey action",
    "Action relative Homey",
    "Relative Homey Aktion",
    "Acción relativa Homey"
  ],
  "Relatieve luchtvochtigheid": [
    "Relative humidity",
    "Humidité relative",
    "Relative Luftfeuchtigkeit",
    "Humedad relativa"
  ],
  "Reservekopie als JSON": [
    "Backup JSON",
    "Sauvegarde JSON",
    "Sicherung als JSON",
    "Copia de seguridad en JSON"
  ],
  "Reservekopie als tekst bekijken": [
    "View backup as text",
    "Voir la sauvegarde en texte",
    "Backup als Text ansehen",
    "Ver la copia de seguridad como texto"
  ],
  "Reservekopie controleren": [
    "Review backup",
    "Vérifier la sauvegarde",
    "Backup überprüfen",
    "Revisión de la copia de seguridad"
  ],
  "Reservekopie downloaden": [
    "Download backup",
    "Télécharger la sauvegarde",
    "Download Backup",
    "Descargar copia de seguridad"
  ],
  "Reservekopie en herstellen": [
    "Backup and restore",
    "Sauvegarde et restauration",
    "Backup und Wiederherstellung",
    "Respaldo y restauración"
  ],
  "Reservekopie geïmporteerd": [
    "Backup imported",
    "Sauvegarde importée",
    "Backup importiert",
    "Copia de seguridad importada"
  ],
  "Reservekopie gereed": [
    "Backup ready",
    "Sauvegarde prête",
    "Backup bereit",
    "Retrocede listo"
  ],
  "Reservekopie importeren": [
    "Import backup",
    "Importer une sauvegarde",
    "Sicherung importieren",
    "Importar copia de seguridad"
  ],
  "Reservekopie ophalen…": [
    "Loading backup…",
    "Chargement de la sauvegarde…",
    "Backup laden…",
    "Cargando copias de seguridad…"
  ],
  "Reservekopie van vóór import downloaden": [
    "Download pre-import backup",
    "Télécharger la sauvegarde avant import",
    "Download Pre-Import-Backup",
    "Descargar copia de seguridad de preimport"
  ],
  "Richting": [
    "Direction",
    "Sens",
    "Richtung",
    "Dirección"
  ],
  "Rolluik dicht / shutter dicht": [
    "Shutter closed",
    "Volet fermé",
    "Verschluss geschlossen",
    "Cierre cerrado"
  ],
  "Rolluik volledig open": [
    "Shutter fully open",
    "Volet entièrement ouvert",
    "Rollladen vollständig geöffnet",
    "Persiana totalmente abierta"
  ],
  "Rolluik half open": [
    "Shutter half open",
    "Volet mi-ouvert",
    "Rollladen halb geöffnet",
    "Persiana a medio abrir"
  ],
  "Ruimte": [
    "Room",
    "Pièce",
    "Zimmer",
    "13 horas reunión privada Sala 5"
  ],
  "Rustig blauw": [
    "Soft blue",
    "Bleu doux",
    "Weichblau",
    "Azul suave"
  ],
  "Rustig blauw is standaard de kleur bij aan. Bij uit blijft het lampje standaard donker.": [
    "Soft blue is the default on color. The LED is off by default when inactive.",
    "Le bleu doux est la couleur active par défaut. Au repos, la LED est éteinte.",
    "Soft Blue ist die Standardfarbe. Die LED ist standardmäßig ausgeschaltet, wenn sie inaktiv ist.",
    "Suave azul es el predeterminado en color. El LED está apagado por defecto cuando está inactivo."
  ],
  "Schakel": [
    "Toggle",
    "Basculer",
    "Umschalter",
    "Alternar"
  ],
  "Schakel eerst een pagina in.": [
    "Enable a page first.",
    "Activez d’abord une page.",
    "Aktivieren Sie zuerst eine Seite.",
    "Enable una página primero."
  ],
  "Schakel minimaal één pagina in.": [
    "Enable at least one page.",
    "Activez au moins une page.",
    "Aktivieren Sie mindestens eine Seite.",
    "Permite al menos una página."
  ],
  "Icoonkleur kort na indrukken": [
    "Icon color briefly after pressing",
    "Couleur de l’icône après un appui",
    "Icon Farbe kurz nach dem Pressen",
    "Color de icono brevemente después de presionar"
  ],
  "Schermkleur kort na indrukken": [
    "Flash display color",
    "Couleur du flash de l’écran",
    "Flash-Anzeigefarbe",
    "Color de pantalla Flash"
  ],
  "Schermstandaard": [
    "Screen default",
    "Réglage de l’écran",
    "Bildschirmstandard",
    "Por defecto de pantalla"
  ],
  "Seconden": [
    "Seconds",
    "Secondes",
    "Sekunden",
    "Segundos"
  ],
  "Selecteer een echte Homey-gegevensbron bij iedere waarde.": [
    "Choose a Homey source for each value.",
    "Choisissez une source Homey pour chaque valeur.",
    "Wählen Sie für jeden Wert eine Homey-Quelle.",
    "Elija una fuente Homey para cada valor."
  ],
  "Selecteer een onderdeel.": [
    "Select an item.",
    "Choisissez un élément.",
    "Wählen Sie ein Element aus.",
    "Seleccione un elemento."
  ],
  "Selecteer module": [
    "Select module",
    "Choisir un module",
    "Auswählmodul",
    "Seleccione el módulo"
  ],
  "Server ingeschakeld": [
    "Server enabled",
    "Serveur activé",
    "Server aktiviert",
    "Servidor habilitado"
  ],
  "Server verwijderen": [
    "Remove server",
    "Supprimer le serveur",
    "Server entfernen",
    "Eliminar el servidor"
  ],
  "Serveradres": [
    "Server address",
    "Adresse du serveur",
    "Serveradresse",
    "Dirección del servidor"
  ],
  "Serveradres (mqtt:// of mqtts://)": [
    "Address (mqtt:// or mqtts://)",
    "Adresse (mqtt:// ou mqtts://)",
    "Anschrift (mqtt:// oder mqtts://)",
    "Address (mqtt:// or mqts://)"
  ],
  "Servernaam": [
    "Server name",
    "Nom du serveur",
    "Servername",
    "Nombre del servidor"
  ],
  "Servers en verbindingen": [
    "Servers and connections",
    "Serveurs et connexions",
    "Server und Verbindungen",
    "Servidores y conexiones"
  ],
  "Signaalsterkte": [
    "Signal strength",
    "Force du signal",
    "Signalstärke",
    "Fuerza de señalización"
  ],
  "Sleep het onderdeel om het te verplaatsen. Sleep de groene randgreep voor de breedte; het percentage loopt mee.": [
    "Drag to move. Use the green handle to resize.",
    "Glissez pour déplacer. Utilisez la poignée verte pour redimensionner.",
    "Ziehen Sie, um sich zu bewegen. Verwenden Sie den grünen Griff, um die Größe zu ändern.",
    "Arrastre para moverse. Utilice el mango verde para cambiar el tamaño."
  ],
  "Sleep om de breedte aan te passen": [
    "Drag to resize",
    "Glisser pour redimensionner",
    "Ziehen zur Größenänderung",
    "Arrastre para redimensionar"
  ],
  "Sleep ze in de gewenste volgorde.": [
    "Drag to reorder.",
    "Glissez pour réordonner.",
    "Ziehen, um die Reihenfolge zu ändern.",
    "Arrastra para cambiar el orden."
  ],
  "Sluiten": [
    "Close",
    "Fermer",
    "Schließen",
    "Cerrar"
  ],
  "Sneeuw": [
    "Snow",
    "Neige",
    "Schnee",
    "Nieve"
  ],
  "Sorteren op": [
    "Sort by",
    "Trier par",
    "Sortieren nach",
    "Ordenar por"
  ],
  "Opmaak": ["Formatting", "Mise en forme", "Formatierung", "Formateo"],
  "Positie": [
    "Position",
    "Position",
    "Position",
    "Posición"
  ],
  "Standaard": [
    "Default",
    "Par défaut",
    "Standard",
    "Predeterminado"
  ],
  "Standaardkleur van de waarde": [
    "Default value color",
    "Couleur par défaut",
    "Standardfarbe",
    "Color de valor predeterminado"
  ],
  "Standaardstand": [
    "Preset",
    "Préréglage",
    "Voreinstellung",
    "Preajuste"
  ],
  "Standaardtekst": [
    "Standard text",
    "Texte standard",
    "Standardtext",
    "Texto estándar"
  ],
  "Standaardtekst als alternatief": [
    "Standard text fallback",
    "Texte standard en secours",
    "Standardtext-Fallback",
    "Retroceso de texto estándar"
  ],
  "Standaardverbinding": [
    "Default connection",
    "Connexion par défaut",
    "Standardanschluss",
    "Conexión predeterminada"
  ],
  "Stap berekenen": [
    "Calculate step",
    "Calculer le pas",
    "Berechnungsschritt",
    "Cálculo paso"
  ],
  "Stap per herhaling bij vasthouden": ["Step per repeat while held", "Pas par répétition pendant le maintien", "Schritt pro Wiederholung während des Haltens", "Paso por repetición mientras se celebra"],
  "Begint na 1 seconde en herhaalt elke 0,5 seconde. Laat leeg om herhalen uit te zetten.": ["Starts after 1 second and repeats every 0.5 seconds. Leave empty to turn off repeats.", "Commence après 1 seconde et se répète toutes les 0,5 secondes. Laissez vide pour désactiver la répétition.", "Beginnt nach 1 Sekunde und wiederholt sich alle 0,5 Sekunden. Leer lassen, um Wiederholungen auszuschalten.", "Empieza después de 1 segundo y repite cada 0,5 segundos. Deja vacío para apagar las repeticiones."],
  "Vul een positieve stap bij vasthouden in of laat het veld leeg.": ["Enter a positive hold step or leave it empty.", "Saisissez un pas positif pour le maintien ou laissez le champ vide.", "Geben Sie einen positiven Halteschritt ein oder lassen Sie ihn leer.", "Ingrese un paso positivo o déjelo vacío."],
  "Vul een positieve stap bij vasthouden in voor een knop die verhoogt of verlaagt.": ["Enter a positive hold step for a button that increases or decreases a value.", "Saisissez un pas positif pour un bouton qui augmente ou diminue une valeur.", "Geben Sie einen positiven Halteschritt für eine Schaltfläche ein, die einen Wert erhöht oder verringert.", "Introduzca un paso positivo de retención para un botón que aumenta o disminuye un valor."],
  "Voor herhaalde stappen bij vasthouden is paneelfirmware 0.3.80 of nieuwer nodig.": ["Repeating steps while held requires panel firmware 0.3.80 or later.", "La répétition pendant le maintien nécessite le micrologiciel 0.3.80 ou ultérieur.", "Das Wiederholen von Schritten während des Haltens erfordert eine Panel-Firmware von 0,3.80 oder höher.", "Los pasos repetidos mientras se celebran requieren firmware de panel 0.3.80 o posterior."],
  "Stap per druk": [
    "Step per press",
    "Pas par appui",
    "Schritt pro Presse",
    "Paso por prensa"
  ],
  "Start Flow:": [
    "Run Flow:",
    "Lancer le Flow :",
    "Lauffluss:",
    "Corre Flow:"
  ],
  "Start Flow: ⟦0⟧": [
    "Run Flow: ⟦0⟧",
    "Lancer le Flow : ⟦0⟧",
    "Flow ausführen: ⟦0⟧",
    "Ejecutar Flow: ⟦0⟧"
  ],
  "Statusbalk": [
    "Status bar",
    "Barre d’état",
    "Statusleiste",
    "Barra de estado"
  ],
  "Bij een waarde blijft het statuslampje uit.": [
    "The status LED stays off when displaying a reading.",
    "Le voyant reste éteint quand une mesure est affichée.",
    "Die Status-LED bleibt ausgeschaltet, wenn eine Anzeige angezeigt wird.",
    "El estado LED se mantiene apagado cuando se muestra una lectura."
  ],
  "Statuslampje": [
    "Status LED",
    "LED d’état",
    "Status-LED",
    "Estado LED"
  ],
  "Slimme stekkers": ["Smart plugs", "Prises intelligentes", "Smart Plugs", "Enchufes inteligentes"],
  "Stekkers": ["Plugs", "Prises", "Steckdosen", "Enchufes"],
  "Stekker ⟦0⟧": ["Plug ⟦0⟧", "Prise ⟦0⟧", "Steckdose ⟦0⟧", "Enchufe ⟦0⟧"],
  "Stekker toevoegen": ["Add plug", "Ajouter une prise", "Steckdose hinzufügen", "Añadir enchufe"],
  "Kies een stekker": ["Choose a plug", "Choisir une prise", "Steckdose auswählen", "Elegir un enchufe"],
  "Stekker": [
    "Plug",
    "Prise",
    "Stecker",
    "Enchufe"
  ],
  "Stel de inhoud van het hoofdscherm samen.": [
    "Design your main screens.",
    "Créez vos écrans principaux.",
    "Gestalten Sie Ihre Hauptbildschirme.",
    "Diseña tus pantallas principales."
  ],
  "Stel je pagina samen": [
    "Build your page",
    "Composer la page",
    "Erstellen Sie Ihre Seite",
    "Construya su página"
  ],
  "Stop": [
    "Stop",
    "Arrêt",
    "Stoppen",
    "Para."
  ],
  "Stop eerst de oorspronkelijke Button+-app in Homey om dubbele aansturing te voorkomen. Je instellingen blijven bewaard.": [
    "Stop the original Button+ app in Homey first to prevent double control. Settings are kept.",
    "Arrêtez l’app Button+ d’origine dans Homey pour éviter les doubles commandes. Les réglages sont conservés.",
    "Beenden Sie zuerst die ursprüngliche Button+-App in Homey, um Doppelkontrolle zu verhindern.",
    "Parar la aplicación Button+ original en Homey primero para evitar el doble control."
  ],
  "Studio gebruikt deze beheerde verbinding voor de schermen, waarden en knopacties. Adres en poorten worden hier alleen getoond.": [
    "Studio uses this connection for screens, values and button actions. Address and ports are read-only here.",
    "Studio utilise cette connexion pour les écrans, valeurs et boutons. L’adresse et les ports sont en lecture seule.",
    "Studio verwendet diese Verbindung für Bildschirme, Werte und Button-Aktionen. Adresse und Ports sind hier nur lesbar.",
    "Studio utiliza esta conexión para pantallas, valores y acciones de botones. La dirección y los puertos son sólo lectura aquí."
  ],
  "Studio geeft de stap door aan Homey.": [
    "Studio sends the step to Homey.",
    "Studio transmet le pas à Homey.",
    "Studio sendet den Schritt an Homey.",
    "Studio envía el paso a Homey."
  ],
  "Studio kon niet laden:": [
    "Studio could not load:",
    "Impossible d’ouvrir Studio :",
    "Studio konnte nicht laden:",
    "Studio no podía cargar:"
  ],
  "Studio maakt eerst een back-up en leest de configuratie na versturen terug. Je ontwerpen en paneelinstellingen worden samen toegepast.": [
    "Studio backs up and checks the panel after sending. Designs and settings are applied together.",
    "Studio sauvegarde puis vérifie le panneau après l’envoi. Les modèles et réglages sont appliqués ensemble.",
    "Studio sichert und überprüft das Panel nach dem Senden. Designs und Einstellungen werden zusammen angewendet.",
    "Studio retrocede y comprueba el panel después del envío. Los diseños y ajustes se aplican juntos."
  ],
  "Studio telt de stap op bij de laatst beschikbare waarde.": [
    "Studio applies the step to the latest available value.",
    "Studio applique le pas à la dernière valeur disponible.",
    "Studio wendet den Schritt auf den neuesten verfügbaren Wert an.",
    "Studio aplica el paso al último valor disponible."
  ],
  "Studio verstuurt de tekst als afbeelding. Het paneel bewaart zowel het SVG-bestand als de getekende afbeelding in het geheugen. Grotere afbeeldingen nemen meer geheugen in.": [
    "Studio sends an image. The panel stores both the SVG and its rendered image. Larger images use more memory.",
    "Studio envoie une image. Le panneau conserve le SVG et le rendu en mémoire. Les grandes images occupent plus de mémoire.",
    "Studio sendet ein Bild. Das Panel speichert sowohl das SVG als auch sein gerendertes Bild. Größere Bilder verbrauchen mehr Speicher.",
    "Studio envía una imagen. El panel almacena tanto el SVG como su imagen renderizada. Las imágenes más grandes usan más memoria."
  ],
  "Studio-reservekopie downloaden": [
    "Download Studio backup",
    "Télécharger la sauvegarde Studio",
    "Download Studio Backup",
    "Descargar Studio backup"
  ],
  "Stuks": [
    "Items",
    "Pièces",
    "Positionen",
    "Temas"
  ],
  "SVG afhankelijk van waarde": [
    "SVG depends on value",
    "SVG selon la valeur",
    "SVG ist vom Wert abhängig",
    "SVG depende del valor"
  ],
  "SVG bij versturen": [
    "Sends as SVG",
    "Envoi en SVG",
    "Sendet als SVG",
    "Manda como SVG"
  ],
  "Taal, datum en tijd": [
    "Language, date and time",
    "Langue, date et heure",
    "Sprache, Datum und Uhrzeit",
    "Idioma, fecha y hora"
  ],
  "Taalcode": [
    "Language code",
    "Code de langue",
    "Sprachcode",
    "Código de idioma"
  ],
  "Tekst": [
    "Text",
    "Texte",
    "Text",
    "Texto"
  ],
  "Tekst is te lang.": [
    "Text is too long.",
    "Texte trop long.",
    "Der Text ist zu lang.",
    "El texto es demasiado largo."
  ],
  "Tekst vervangen door icoon": [
    "Replace text with icon",
    "Remplacer le texte par une icône",
    "Text durch Icon ersetzen",
    "Reemplazar texto con icono"
  ],
  "Tekstkleur": [
    "Text color",
    "Couleur du texte",
    "Textfarbe",
    "Color de texto"
  ],
  "Televisie": [
    "TV",
    "Télévision",
    "TV",
    "TV"
  ],
  "Paneeltemperatuur": ["Panel temperature", "Température du panneau", "Paneltemperatur", "Temperatura del panel"],
  "Correctie (°C)": ["Correction (°C)", "Correction (°C)", "Korrektur (°C)", "Corrección (°C)"],
  "Studio telt deze correctie op bij de gemeten paneeltemperatuur.": ["Studio adds this correction to the measured panel temperature.", "Studio ajoute cette correction à la température mesurée par le panneau.", "Studio fügt diese Korrektur der gemessenen Paneltemperatur hinzu.", "Studio añade esta corrección a la temperatura del panel medido."],
  "Gemeten: ⟦0⟧ · Gecorrigeerd: ⟦1⟧": ["Measured: ⟦0⟧ · Corrected: ⟦1⟧", "Mesurée : ⟦0⟧ · Corrigée : ⟦1⟧", "Gemessen: ⟦0⟧ · korrigiert: ⟦1⟧", "Medido: ⟦0⟧ · Corregido: ⟦1⟧"],
  "Vul een waarde van −30,0 tot +30,0 °C in met maximaal één decimaal.": ["Enter a value from −30.0 to +30.0 °C with at most one decimal place.", "Saisissez une valeur de −30,0 à +30,0 °C avec au maximum une décimale.", "Geben Sie einen Wert von -30,0 bis +30,0 °C mit höchstens einer Dezimalstelle ein.", "Introduzca un valor de −30.0 a +30.0 °C con en la mayoría de un lugar decimal."],
  "Plaats het ontwerp opnieuw": ["Place the design again", "Déployez de nouveau la composition", "Entwurf erneut übertragen", "Vuelve a enviar el diseño"],
  "Temperatuurcorrectie opgeslagen.": ["Temperature correction saved.", "Correction de température enregistrée.", "Temperaturkorrektur eingespart.", "Corrección de temperatura guardada."],
  "Temperatuur": [
    "Temperature",
    "Température",
    "Temperatur",
    "Temperatura"
  ],
  "Temperatuurcorrectie": [
    "Temperature correction",
    "Correction de température",
    "Temperaturkorrektur",
    "Corrección de temperatura"
  ],
  "Terug": [
    "Back",
    "Retour",
    "Zurück",
    "Atrás"
  ],
  "Test de samenhang tussen het hoofdscherm en de knopmodules.": [
    "Preview the main screen and button modules together.",
    "Voyez ensemble l’écran principal et les modules de boutons.",
    "Vorschau des Hauptbildschirms und der Schaltflächenmodule zusammen.",
    "Previsualizar los módulos de pantalla y botones principales juntos."
  ],
  "Test paginawissels in het voorbeeld van een samengesteld paneel.": [
    "Test page changes in the full panel preview.",
    "Testez les changements de page dans l’aperçu du panneau assemblé.",
    "Änderungen der Testseite in der vollständigen Panel-Vorschau.",
    "La página de prueba cambia en la vista previa del panel completo."
  ],
  "Tien rustige basiskleuren, alle ruimte voor je eigen kleuren": [
    "Ten base colors, plus your own",
    "Dix couleurs de base, complétées par les vôtres",
    "Zehn Grundfarben, plus deine eigenen",
    "Diez colores de base, más su propio"
  ],
  "26 November": ["26 November", "26 novembre", "26. November", "26 de noviembre"],
  "Tijd": [
    "Time",
    "Temps",
    "Uhrzeit",
    "Hora"
  ],
  "Tijdnotatie": [
    "Time format",
    "Format de l’heure",
    "Zeitformat",
    "Formato de tiempo"
  ],
  "Ton": [
    "Tonne",
    "Tonne",
    "Tonne",
    "Tonelada"
  ],
  "Tot": [
    "To",
    "À",
    "bis",
    "A"
  ],
  "Uit": [
    "Off",
    "Désactivé",
    "Aus",
    "Apagado"
  ],
  "Uiterlijk en helderheid": [
    "Appearance and brightness",
    "Apparence et luminosité",
    "Aussehen und Helligkeit",
    "Apariencia y brillo"
  ],
  "Uitgebreide logging": [
    "Verbose logging",
    "Journaux détaillés",
    "Verbose-Protokollierung",
    "Registro de verbos"
  ],
  "Uitgeschakeld": [
    "Disabled",
    "Désactivée",
    "Behinderte",
    "Discapacitados"
  ],
  "Update bezig": [
    "Updating",
    "Mise à jour en cours",
    "Aktualisierung",
    "Actualización"
  ],
  "Update naar": [
    "Update to",
    "Mettre à jour vers",
    "Aktualisierung bis",
    "Actualización"
  ],
  "Update starten…": [
    "Starting update…",
    "Démarrage…",
    "Update starten…",
    "Comenzando actualización…"
  ],
  "Uren": [
    "Hours",
    "Heures",
    "Stunden",
    "Horas"
  ],
  "Van": [
    "From",
    "De",
    "von",
    "Desde"
  ],
  "Van boven naar beneden": [
    "Top to bottom",
    "De haut en bas",
    "Von oben nach unten",
    "Arriba a abajo"
  ],
  "Open en Dicht omwisselen": [
    "Swap Open and Close",
    "Inverser Ouvrir et Fermer",
    "Öffnen und Schließen vertauschen",
    "Intercambiar Abrir y Cerrar"
  ],
  "Keert de richting van deze zonwering op het paneel om.": [
    "Reverses the direction of this covering on the panel.",
    "Inverse le sens de ce store sur le panneau.",
    "Kehrt die Richtung dieser Beschattung am Bedienpanel um.",
    "Invierte el sentido de esta protección solar en el panel."
  ],
  "Omgewisseld": [
    "Swapped",
    "Inversé",
    "Vertauscht",
    "Intercambiado"
  ],
  "Vaste waarde instellen": [
    "Set fixed value",
    "Valeur fixe",
    "Festwert",
    "Valor fijo"
  ],
  "Venster sluiten": [
    "Close window",
    "Fermer la fenêtre",
    "Fenster schließen",
    "Cerrar ventana"
  ],
  "Ventilatie": [
    "Fan",
    "Ventilation",
    "Lüftung",
    "Ventilación"
  ],
  "Verbinden met Homey…": [
    "Connecting to Homey…",
    "Connexion à Homey…",
    "Verbindung zu Homey…",
    "Conectando a Homey…"
  ],
  "Verbonden": [
    "Connected",
    "Connecté",
    "Verbunden",
    "Conectado"
  ],
  "Verder bewerken": [
    "Keep editing",
    "Continuer",
    "Keep Edited",
    "Sigue editando"
  ],
  "Verhogen": [
    "Increase",
    "Augmenter",
    "Erhöhung",
    "Aumento"
  ],
  "Verhogen of verlagen": [
    "Adjust value",
    "Ajuster la valeur",
    "Wert anpassen",
    "Valor ajustado"
  ],
  "Verhouding en luchtkwaliteit": [
    "Ratio and air quality",
    "Proportions et qualité de l’air",
    "Verhältnis und Luftqualität",
    "Relación y calidad del aire"
  ],
  "Verlagen": [
    "Decrease",
    "Diminuer",
    "Abnahme",
    "Disminución"
  ],
  "Verlichting en stroom": [
    "Lights and power",
    "Éclairage et courant",
    "Licht und Strom",
    "Luces y poder"
  ],
  "Vermogen en energie": [
    "Power and energy",
    "Puissance et énergie",
    "Strom und Energie",
    "Energía y energía"
  ],
  "Vernieuwen": [
    "Refresh",
    "Actualiser",
    "Aktualisieren",
    "Actualizar"
  ],
  "Versturen en controleren…": [
    "Sending and checking…",
    "Envoi et vérification…",
    "Senden und Prüfen…",
    "Mandando y comprobando…"
  ],
  "Versturen naar": [
    "Send to",
    "Envoyer à",
    "Senden an",
    "Enviar a"
  ],
  "Versturen past alleen dit fysieke paneel aan.": [
    "Sending applies to this panel only.",
    "L’envoi s’applique uniquement à ce panneau.",
    "Das Senden gilt nur für dieses Panel.",
    "El envío sólo se aplica a este panel."
  ],
  "Koelen": ["Cool", "Refroidir", "Kühlen", "Enfriar"],
  "Comfort": ["Comfort", "Confort", "Komfort", "Confort"],
  "Overig": ["Other", "Autre", "Sonstige", "Otros"],
  "Boost": ["Boost", "Boost", "Boost", "Impulso"],
  "Verwarming/airco": ["Heating/AC","Chauffage/climatisation","Heizung/Klimaanlage","Calefacción/aire acondicionado"],
  "Verwarming": [
    "Heating",
    "Chauffage",
    "Heizung",
    "Calefacción"
  ],
  "Verwerpen en sluiten": [
    "Discard and close",
    "Abandonner et fermer",
    "Verwerfen und Schließen",
    "Discusión y cierre"
  ],
  "Verwijderen": [
    "Remove",
    "Supprimer",
    "Entfernen",
    "Retirar"
  ],
  "Knopmodule verwijderen?": [
    "Remove button module?",
    "Supprimer le module de boutons ?",
    "Tastenmodul entfernen?",
    "¿Retirar el módulo de botón?"
  ],
  "Geen hoofdscherm": [
    "No main screen",
    "Aucun écran principal",
    "Kein Hauptbildschirm",
    "No hay pantalla principal"
  ],
  "Het hoofdscherm blijft leeg op deze pagina.": [
    "The main screen will stay blank on this page.",
    "L’écran principal restera vide sur cette page.",
    "Der Hauptbildschirm bleibt auf dieser Seite leer.",
    "La pantalla principal permanecerá en blanco en esta página."
  ],
  "De plekken voor deze knopmodule worden leeggemaakt.": [
    "Slots using this button module will be cleared.",
    "Les emplacements de ce module de boutons seront libérés.",
    "Slots, die dieses button-modul verwenden, werden gelöscht.",
    "Las ranuras usando este módulo de botón serán limpiadas."
  ],
  "Vet": [
    "Bold",
    "Gras",
    "Fett",
    "Negrita"
  ],
  "Vochtigheid": [
    "Humidity",
    "Humidité",
    "Luftfeuchtigkeit",
    "Humedad"
  ],
  "Volgend nummer": [
    "Next track",
    "Piste suivante",
    "Nächster Track",
    "Siguiente pista"
  ],
  "Volgende": [
    "Next",
    "Suivant",
    "Nächster Artikel",
    "Siguiente"
  ],
  "Volgende pagina": [
    "Next page",
    "Page suivante",
    "Nächste Seite",
    "Página siguiente"
  ],
  "Volgens stand": [
    "Use preset",
    "Selon le préréglage",
    "Gebrauchsvorgabe",
    "Usar preset"
  ],
  "Volt": [
    "Volt",
    "Volt",
    "Volt",
    "Volt."
  ],
  "Volume en gewicht": [
    "Volume and weight",
    "Volume et poids",
    "Volumen und Gewicht",
    "Volumen y peso"
  ],
  "Volume hoger": [
    "Volume up",
    "Volume +",
    "Volumen nach oben",
    "Volumen arriba"
  ],
  "Volume lager": [
    "Volume down",
    "Volume −",
    "Volumen nach unten",
    "Volumen baja"
  ],
  "Volume ophalen mislukt.": [
    "Could not read volume.",
    "Impossible de lire le volume.",
    "Das Volumen konnte ich nicht lesen.",
    "No podía leer volumen."
  ],
  "Voor": [
    "For",
    "Pour",
    "für",
    "Para"
  ],
  "Voor ⟦0⟧ · ⟦1⟧⟦2⟧": [
    "For ⟦0⟧ · ⟦1⟧⟦2⟧",
    "Pour ⟦0⟧ · ⟦1⟧⟦2⟧",
    "Für ⟦0⟧ · ⟦1⟧⟦2⟧",
    "⟦0⟧ · ⟦1⟧⟦2⟧"
  ],
  "Voor aanvullende MQTT-integraties.": [
    "For additional MQTT integrations.",
    "Pour d’autres intégrations MQTT.",
    "Für zusätzliche MQTT-Integrationen.",
    "Para integraciones adicionales de MQTT."
  ],
  "Voor labels en accenten op het hele paneel. SVG-iconen gebruiken hun eigen kleur.": [
    "For labels and accents. SVG icons use their own colors.",
    "Pour les libellés et accents. Les icônes SVG gardent leurs couleurs.",
    "Für Labels und Akzente. SVG-Icons verwenden ihre eigenen Farben.",
    "Para etiquetas y acentos. Los iconos SVG usan sus propios colores."
  ],
  "Voorbeeld testen": [
    "Test preview",
    "Tester l’aperçu",
    "Testvorschau",
    "Prueba de la vista previa"
  ],
  "Voorbeeldstatus van de knoppen": [
    "Preview state",
    "État de l’aperçu",
    "Preview-Zustand",
    "Previsualización del estado"
  ],
  "Voorbeeldwaarde": [
    "Sample value",
    "Valeur d’exemple",
    "Probenwert",
    "Valor de muestra"
  ],
  "Vorig nummer": [
    "Previous track",
    "Piste précédente",
    "Vorherige Strecken",
    "Cargo anterior"
  ],
  "Vorige": [
    "Previous",
    "Précédent",
    "Vorherig",
    "Anterior"
  ],
  "Vorige pagina": [
    "Previous page",
    "Page précédente",
    "Vorherige Seite",
    "Página anterior"
  ],
  "Vul het serveradres in zonder poortnummer.": [
    "Enter the server address without its port.",
    "Saisissez l’adresse sans le port.",
    "Geben Sie die Serveradresse ohne ihren Port ein.",
    "Introduzca la dirección del servidor sin su puerto."
  ],
  "Vul voor elk kleurbereik een geldige ondergrens, bovengrens en kleur in.": [
    "Choose valid lower and upper bounds and a color for each range.",
    "Indiquez des bornes valides et une couleur pour chaque plage.",
    "Wählen Sie gültige Unter- und Obergrenzen und eine Farbe für jeden Bereich.",
    "Elija límites inferiores y superiores válidos y un color para cada rango."
  ],
  "Waarde tonen": [
    "Show value",
    "Afficher une valeur",
    "Anzeigewert",
    "Mostrar valor"
  ],
  "Waarschuwing": [
    "Warning",
    "Avertissement",
    "Warnung",
    "Advertencia"
  ],
  "Wacht tot de paneelbewerking is afgerond.": [
    "Wait for the panel operation to finish.",
    "Attendez la fin de l’opération sur le panneau.",
    "Warten Sie, bis die Panel-Operation abgeschlossen ist.",
    "Espera a que termine la operación del panel."
  ],
  "Wacht tot de paneelbewerking klaar is.": [
    "Wait for the panel operation to finish.",
    "Attendez la fin de l’opération sur le panneau.",
    "Warten Sie, bis die Panel-Operation abgeschlossen ist.",
    "Espera a que termine la operación del panel."
  ],
  "Wachtwoord": [
    "Password",
    "Mot de passe",
    "Passwort",
    "Contraseña"
  ],
  "Warmwit": [
    "Warm white",
    "Blanc chaud",
    "Warmes Weiß",
    "Blanco cálido"
  ],
  "Watt": [
    "Watt",
    "Watt",
    "Watt",
    "Vatio"
  ],
  "Watt uitgeschreven": [
    "Watt, spelled out",
    "Watt en toutes lettres",
    "Watt, ausgeschrieben",
    "Watt, deletreado"
  ],
  "Wattuur": [
    "Watt-hour",
    "Wattheure",
    "Wattstunde",
    "Vatio hora"
  ],
  "WebSocket-poort": [
    "WebSocket port",
    "Port WebSocket",
    "WebSocket Port",
    "Puerto WebSocket"
  ],
  "WebSocket-poort (0 = uit)": [
    "WebSocket port (0 = off)",
    "Port WebSocket (0 = désactivé)",
    "WebSocket-Port (0 = aus)",
    "Puerto WebSocket (0 = off)"
  ],
  "Weekdag": [
    "Weekday",
    "Jour de la semaine",
    "Wochentag",
    "Día de semana"
  ],
  "Weergave": [
    "Display",
    "Affichage",
    "Anzeige",
    "Visualización"
  ],
  "Weerstation · Buitentemperatuur": [
    "Weather station · Outdoor temperature",
    "Station météo · Température extérieure",
    "Wetterstation · Außentemperatur",
    "Estación meteorológica · Temperatura exterior"
  ],
  "Wijzigen": [
    "Change",
    "Changer",
    "Änderung",
    "Cambio"
  ],
  "Wijzigingen ten opzichte van het paneel": [
    "Changes compared with the panel",
    "Modifications par rapport au panneau",
    "Änderungen im Vergleich zum Panel",
    "Cambios en comparación con el panel"
  ],
  "Wijzigingen sinds het laden van het voorbeeld": [
    "Changes since the preview was loaded",
    "Modifications depuis le chargement de l’aperçu",
    "Änderungen seit dem Laden der Vorschau",
    "Cambios desde que la vista previa fue cargada"
  ],
  "Wijzigingen nog niet bewaard": [
    "Unsaved changes",
    "Modifications non enregistrées",
    "Nicht gespeicherte Änderungen",
    "Cambios no salvos"
  ],
  "Wijzigingen worden als concept bewaard. Versturen past het gekozen paneel aan.": [
    "Changes are saved as drafts. Send them to apply them to this panel.",
    "Les modifications restent en brouillon. Envoyez-les pour les appliquer au panneau.",
    "Änderungen werden als Entwürfe gespeichert. Senden Sie sie, um sie auf dieses Panel anzuwenden.",
    "Los cambios se guardan como borradores. Envíenlos para aplicarlos a este panel."
  ],
  "Wil je ze verwerpen en dit venster sluiten?": [
    "Discard changes and close?",
    "Abandonner les modifications et fermer ?",
    "Verändern und schließen?",
    "¿Cambiar de opinión y cerrar?"
  ],
  "Wind": [
    "Wind",
    "Vent",
    "Wind",
    "Viento"
  ],
  "Worden teruggezet": [
    "Restored from backup",
    "Restaurés depuis la sauvegarde",
    "Wiederhergestellt aus dem Backup",
    "Restaurado de respaldo"
  ],
  "X-offset (%)": [
    "X offset (%)",
    "Décalage X (%)",
    "X Offset (%)",
    "Desplazamiento X (%)"
  ],
  "Y-offset (%)": [
    "Y offset (%)",
    "Décalage Y (%)",
    "Y Offset (%)",
    "Desplazamiento Y (%)"
  ],
  "Zachtgroen": [
    "Soft green",
    "Vert doux",
    "Weichgrün",
    "verde suave"
  ],
  "Zandgeel": [
    "Sand yellow",
    "Jaune sable",
    "Sandgelb",
    "Amarillo"
  ],
  "Zeegroen": [
    "Sea green",
    "Vert marin",
    "Meergrün",
    "Mar verde"
  ],
  "Zo ziet ⟦13⟧ eruit": [
    "⟦13⟧ preview",
    "Aperçu de ⟦13⟧",
    "⟦13⟧ Vorschau",
    "⟦13⟧ vista previa"
  ],
  "Zoek een apparaat of functie…": [
    "Find a device or function…",
    "Chercher un appareil ou une fonction…",
    "Finden Sie ein Gerät oder eine Funktion…",
    "Encuentra un dispositivo o función…"
  ],
  "Zoeken": [
    "Search",
    "Rechercher",
    "Suchen",
    "Búsqueda"
  ],
  "Zoekvenster sluiten": [
    "Close search",
    "Fermer la recherche",
    "Nähere Angaben",
    "Búsqueda cercana"
  ],
  "Zon": [
    "Sun",
    "Soleil",
    "Sonne",
    "Sol"
  ],
  "Zonder ruimte": [
    "Unassigned",
    "Sans pièce",
    "Nicht zugewiesen",
    "No asignados"
  ],
  "Zonnestraling": [
    "Solar radiation",
    "Rayonnement solaire",
    "Sonnenstrahlung",
    "Radiación solar"
  ],
  "Dit paneel pauzeren": [
    "Pause this panel",
    "Mettre ce panneau en pause",
    "Pause dieses Panels",
    "Pausa este panel"
  ],
  "Lokaal paneeladres": [
    "Local panel address",
    "Adresse locale du panneau",
    "Adresse des lokalen Panels",
    "Dirección de panel local"
  ],
  "Hardwareadres van het paneel": [
    "Panel hardware address",
    "Adresse matérielle du panneau",
    "Panel-Hardwareadresse",
    "Dirección de hardware del Grupo"
  ],
  "Updates voor het paneel": ["Panel updates","Mises à jour du panneau", "Panel-Updates", "Actualizaciones del Grupo"],
  "Installeer eerst de Studio-firmware met updatefunctie via USB.": ["Install the Studio firmware with update support via USB first.","Installez d’abord via USB le micrologiciel Studio compatible avec les mises à jour.", "Installieren Sie zuerst die Studio-Firmware mit Update-Unterstützung über USB.", "Instale el firmware Studio con soporte de actualización vía USB primero."],
  "Studio verstuurt het pakket via de beveiligde paneelverbinding.": ["Studio sends the package over the secure panel connection.", "Studio envoie le paquet via la connexion sécurisée du panneau.", "Studio sendet das Paket über die sichere Panel-Verbindung.", "Studio envía el paquete sobre la conexión de panel seguro."],
  "Bewaar vóór de netwerkupdate desgewenst je Studio-ontwerpen en instellingen. Voor een volledige paneelback-up heb je Studio Desktop en een USB-kabel nodig.": ["Before updating over the network, you can save your Studio designs and settings. A full panel backup requires Studio Desktop and a USB cable.", "Avant la mise à jour réseau, vous pouvez sauvegarder vos modèles et réglages Studio. Une sauvegarde complète du panneau nécessite Studio Desktop et un câble USB.", "Bevor Sie über das Netzwerk aktualisieren, können Sie Ihre Studio-Designs und -Einstellungen speichern.Ein vollständiges Panel-Backup erfordert Studio Desktop und ein USB-Kabel.", "Antes de actualizar sobre la red, puede guardar sus diseños y configuraciones de Studio. Una copia de seguridad de panel completo requiere Studio Desktop y un cable USB."],
  "Studio-reservekopie opslaan": ["Save Studio backup…", "Enregistrer la sauvegarde Studio…", "Speichern Sie Studio-Backup…", "Guardar copia de seguridad de Studio…"],
  "Installeer een nieuwer, ondertekend Studio-firmwarepakket (.bpf) via het netwerk.": ["Install a newer, signed Studio firmware package (.bpf) over the network.", "Installez une version signée plus récente du micrologiciel Studio (.bpf) via le réseau.", "Installieren Sie ein neueres, signiertes Studio-Firmware-Paket (.bpf) über das Netzwerk.", "Instale un nuevo paquete de firmware Studio (.bpf) firmado sobre la red."],
  "Firmwarepakket klaarzetten · ⟦0⟧%": ["Preparing firmware package · ⟦0⟧%", "Préparation du micrologiciel · ⟦0⟧ %", "Vorbereitung des Firmware-Pakets · ⟦0⟧%", "Preparación de paquete de firmware · ⟦0⟧%"],
  "Firmware updaten": ["Update firmware", "Mettre à jour le micrologiciel", "Firmware aktualisieren", "Actualizar firmware"],
  "Firmware bijwerken": ["Update firmware", "Mettre à jour le micrologiciel", "Firmware aktualisieren", "Actualizar firmware"],
  "Kies een ondertekend Studio-firmwarepakket.": ["Choose a signed Studio firmware package.", "Choisissez un paquet de micrologiciel Studio signé.", "Wählen Sie ein signiertes Studio-Firmwarepaket.", "Elija un paquete de firmware de Studio firmado."],
  "Bijwerken via netwerk": ["Update over the network", "Mettre à jour via le réseau", "Über das Netzwerk aktualisieren", "Actualizar por red"],
  "Meegeleverde firmware": ["Bundled firmware", "Micrologiciel fourni", "Mitgelieferte Firmware", "Firmware incluido"],
  "Het scherm kan tijdens de herstart ongeveer een minuut zwart blijven. Laat het paneel aan en houd deze pagina open tot Studio de update bevestigt.": ["The display may go blank for about a minute during the restart. Keep the panel powered and this page open until Studio confirms the update.", "L’écran peut rester noir pendant environ une minute au redémarrage. Laissez le panneau sous tension et cette page ouverte jusqu’à la confirmation de Studio.", "Der Bildschirm kann beim Neustart etwa eine Minute lang schwarz bleiben. Lassen Sie das Panel eingeschaltet und diese Seite geöffnet, bis Studio das Update bestätigt.", "La pantalla puede quedarse en negro durante aproximadamente un minuto durante el reinicio. Mantén el panel encendido y esta página abierta hasta que Studio confirme la actualización."],
  "Firmwarepakket": ["Firmware package", "Paquet de micrologiciel", "Firmwarepaket", "Paquete de firmware"],
  "Het paneel herstart voor een proefstart.": ["The panel restarts to test the update.", "Le panneau redémarre pour tester la mise à jour.", "Das Panel wird neu gestartet, um das Update zu testen.", "El panel se reinicia para probar la actualización."],
  "Update starten": ["Start update", "Démarrer la mise à jour", "Startaktualisierung", "Inicio de actualización"],
  "Bijwerken": ["Update", "Mettre à jour", "Aktualisieren", "Actualizar"],
  "Kies de map met de oorspronkelijke leveranciersback-up van dit paneel.": ["Choose the folder containing this panel’s original vendor backup.", "Choisissez le dossier contenant la sauvegarde d’origine du fabricant pour ce panneau.", "Wählen Sie den Ordner mit der Original-Herstellersicherung dieses Panels.", "Elige la carpeta con la copia original del fabricante de este panel."],
  "De gekozen map bevat geen geldige, oorspronkelijke leveranciersback-up.": ["The selected folder does not contain a valid original vendor backup.", "Le dossier sélectionné ne contient pas de sauvegarde d’origine valide du fabricant.", "Der ausgewählte Ordner enthält keine gültige Original-Herstellersicherung.", "La carpeta seleccionada no contiene una copia original válida del fabricante."],
  "Paneel controleren…": ["Checking panel…", "Vérification du panneau…", "Panel wird geprüft…", "Comprobando el panel…"],
  "De actieve paneelfirmware is nieuwer dan het meegeleverde pakket (⟦0⟧).": ["The active panel firmware is newer than the bundled package (⟦0⟧).", "Le micrologiciel actif du panneau est plus récent que celui du paquet fourni (⟦0⟧).", "Die aktive Panel-Firmware ist neuer als das mitgelieferte Paket (⟦0⟧).", "El firmware activo del panel es más reciente que el paquete incluido (⟦0⟧)."],
  "Dit paneel heeft de meegeleverde firmware al.": ["This panel already has the bundled firmware.", "Ce panneau dispose déjà du micrologiciel fourni.", "Das Panel verwendet bereits die mitgelieferte Firmware.", "Este panel ya tiene el firmware incluido."],
  "Flashindeling aanpassen · het paneel herstart automatisch…": ["Updating flash layout · the panel restarts automatically…", "Modification du partitionnement flash · le panneau redémarre automatiquement…", "Flash-Partitionen werden angepasst · das Panel startet automatisch neu…", "Actualizando las particiones flash · el panel se reinicia automáticamente…"],
  "Eigen firmwarepakket kiezen": ["Choose a firmware package", "Choisir un paquet de micrologiciel", "Eigenes Firmwarepaket auswählen", "Elegir un paquete de firmware"],
  "Kies een geldig Studio-firmwarepakket.": ["Choose a valid Studio firmware package.", "Choisissez un paquet de micrologiciel Studio valide.", "Wählen Sie ein gültiges Studio-Firmwarepaket.", "Elija un paquete de firmware de Studio válido."],
  "De firmware-upload is onderbroken.": ["The firmware upload was interrupted.", "Le transfert du micrologiciel a été interrompu.", "Der Firmware-Upload wurde unterbrochen.", "La carga de firmware fue interrumpida."],
  "Pakket naar Homey · ⟦0⟧%": ["Package to Homey · ⟦0⟧%", "Paquet vers Homey · ⟦0⟧ %", "Paket zu Homey · ⟦0⟧%", "Paquete a Homey · ⟦0⟧%"],
  "Verstuurd naar paneel · ⟦0⟧%": ["Sent to panel · ⟦0⟧%", "Envoyé au panneau · ⟦0⟧ %", "An Panel gesendet · ⟦0⟧%", "Enviado al panel · ⟦0⟧%"],
  "Firmwareblok opnieuw versturen · ⟦0⟧%": ["Resending firmware block · ⟦0⟧%", "Renvoi du bloc de micrologiciel · ⟦0⟧ %", "Firmware-Block zurücksenden · ⟦0⟧%", "Bloque de firmware de reenviamiento · ⟦0⟧%"],
  "Firmware controleren en naar flash schrijven…": ["Verifying and writing firmware to flash…", "Vérification et écriture du micrologiciel en mémoire flash…", "Verifizieren und Schreiben von Firmware zum Flash…", "Verificando y escribiendo firmware para flash…"],
  "Proefstart controleren…": ["Checking the test boot…", "Vérification du démarrage de test…", "Prüfen des Testboots…", "Comprobando la bota de prueba…"],
  "De firmware-update is mislukt.": ["The firmware update failed.", "La mise à jour du micrologiciel a échoué.", "Das Firmware-Update ist fehlgeschlagen.", "La actualización del firmware falló."],
  "Firmware ⟦0⟧ is actief en bevestigd.": ["Firmware ⟦0⟧ is active and confirmed.", "Le micrologiciel ⟦0⟧ est actif et confirmé.", "Firmware ⟦0⟧ ist aktiv und bestätigt.", "Firmware ⟦0⟧ es activo y confirmado."],
  "Geïnstalleerde paneelfirmware": [
    "Installed panel firmware",
    "Micrologiciel installé du panneau",
    "Installierte Panel Firmware",
    "Firmware de panel instalado"
  ],
  "Netwerkstatusbalk": [
    "Network status strip",
    "Bandeau d’état du réseau",
    "Netzstatusstreifen",
    "Banda de estado de la red"
  ],
  "Helderheid aanpassen aan het omgevingslicht": [
    "Adjust brightness with room light",
    "Adapter la luminosité à la lumière ambiante",
    "Helligkeit mit Raumlicht einstellen",
    "Ajuste el brillo con la luz de la habitación"
  ],
  "Grens voor weinig licht": [
    "Low-light threshold",
    "Seuil de faible lumière",
    "Schwachlichtschwelle",
    "Umbral de baja luz"
  ],
  "Helderheid bij weinig licht": [
    "Brightness in low light",
    "Luminosité en faible lumière",
    "Helligkeit bei schwachem Licht",
    "Brillo en baja luz"
  ],
  "Grens voor veel licht": [
    "High-light threshold",
    "Seuil de forte lumière",
    "Grenzwert für Fernlicht",
    "Umbral de alto nivel"
  ],
  "Helderheid bij veel licht": [
    "Brightness in high light",
    "Luminosité en forte lumière",
    "Helligkeit bei hohem Licht",
    "Brillo en alta luz"
  ],
  "Weergave van het dagnummer": [
    "Day number style",
    "Format du numéro du jour",
    "Art der Tageszahl",
    "Estilo de número de día"
  ],
  "Maandweergave": [
    "Month style",
    "Format du mois",
    "Monatsstil",
    "Estilo del mes"
  ],
  "Jaarweergave": [
    "Year style",
    "Format de l’année",
    "Jahresstil",
    "Estilo de año"
  ],
  "Klokweergave": [
    "Clock style",
    "Format de l’heure",
    "Uhrenstil",
    "Estilo de reloj"
  ],
  "Weekdagweergave": [
    "Weekday style",
    "Format du jour de la semaine",
    "Wochentagsstil",
    "Estilo de semana"
  ],
  "Taal voor datum en tijd": [
    "Date and time language",
    "Langue de la date et de l’heure",
    "Datums- und Zeitsprache",
    "Lenguaje de fecha y hora"
  ],
  "Stopt actuele waarden en knopbediening voor dit paneel totdat je het weer inschakelt.": [
    "Stops this panel’s live updates and button handling until you enable it again.",
    "Arrête les mises à jour et la gestion des boutons de ce panneau jusqu’à sa réactivation.",
    "Stoppt die Live-Updates und die Button-Handhabung dieses Panels, bis Sie es wieder aktivieren.",
    "Detiene las actualizaciones en vivo de este panel y el manejo de botones hasta que lo active de nuevo."
  ],
  "Gebruik het actuele IP-adres van het paneel in je lokale netwerk.": [
    "Use the panel’s current IP address on your local network.",
    "Utilisez l’adresse IP actuelle du panneau sur votre réseau local.",
    "Verwenden Sie die aktuelle IP-Adresse des Panels in Ihrem lokalen Netzwerk.",
    "Utilice la dirección IP actual del panel en su red local."
  ],
  "Hardware-identificatie die het paneel doorgeeft.": [
    "Hardware identifier reported by the panel.",
    "Identifiant matériel signalé par le panneau.",
    "vom Panel gemeldete Hardware-Kennung.",
    "Identificador de hardware reportado por el panel."
  ],
  "Studio leest deze versie uit het paneel.": [
    "Studio reads this version from the panel.",
    "Studio lit cette version sur le panneau.",
    "Studio liest diese Version aus dem Panel.",
    "Studio lee esta versión del panel."
  ],
  "Kies of en waar het paneel zijn netwerkstatus toont.": [
    "Choose whether and where the panel displays its network status.",
    "Choisissez si le panneau affiche l’état du réseau et à quel endroit.",
    "Wählen Sie aus, ob und wo das Panel seinen Netzwerkstatus anzeigt.",
    "Elija si el panel muestra su estado de red y dónde."
  ],
  "Wordt bij de ingebouwde temperatuurmeting opgeteld, in graden Celsius.": [
    "Added to the built-in temperature reading, in degrees Celsius.",
    "Valeur ajoutée à la température du capteur intégré, en degrés Celsius.",
    "Hinzu kommt die eingebaute Temperaturmessung in Grad Celsius.",
    "Se agregó a la lectura de temperatura incorporada, en grados Celsius."
  ],
  "Gebruik de ingebouwde lichtsensor en onderstaande grenzen voor de paneelhelderheid.": [
    "Use the built-in light sensor and the thresholds below to set panel brightness.",
    "Utilise le capteur de lumière intégré et les seuils ci-dessous pour régler la luminosité.",
    "Verwenden Sie den eingebauten Lichtsensor und die Schwellenwerte unten, um die Panelhelligkeit einzustellen.",
    "Utilice el sensor de luz incorporado y los umbrales debajo para fijar el brillo del panel."
  ],
  "Gebruik bij deze lichtsterkte of lager de helderheid voor weinig licht.": [
    "At or below this light level, use the low-light brightness.",
    "À ce niveau de lumière ou en dessous, applique la luminosité de faible lumière.",
    "Bei oder unter diesem Lichtpegel verwenden Sie die Helligkeit bei geringem Licht.",
    "En o debajo de este nivel de luz, utilice el brillo de baja luz."
  ],
  "Paneelhelderheid bij de grens voor weinig licht, van 0 tot 100 procent.": [
    "Panel brightness at the low-light threshold, from 0 to 100 percent.",
    "Luminosité au seuil de faible lumière, de 0 à 100 pour cent.",
    "Panel-Helligkeit bei der Low-Light-Schwelle, von 0 bis 100 Prozent.",
    "El brillo del panel en el umbral de baja luz, de 0 a 100 por ciento."
  ],
  "Moet hoger zijn dan de grens voor weinig licht.": [
    "Must be higher than the low-light threshold.",
    "Doit être supérieur au seuil de faible lumière.",
    "Muss höher als die Low-Light-Schwelle sein.",
    "Debe ser más alto que el umbral de baja luz."
  ],
  "Paneelhelderheid bij de grens voor veel licht, van 0 tot 100 procent.": [
    "Panel brightness at the high-light threshold, from 0 to 100 percent.",
    "Luminosité au seuil de forte lumière, de 0 à 100 pour cent.",
    "Panel Helligkeit bei der High-Light-Schwelle, von 0 bis 100 Prozent.",
    "El brillo del panel en el umbral de alta luz, de 0 a 100 por ciento."
  ],
  "Vul een taalcode van twee letters in, zoals nl, en of fr.": [
    "Enter a two-letter language code, such as en, nl or fr.",
    "Saisissez un code de langue à deux lettres, comme fr, en ou nl.",
    "Geben Sie einen zweistelligen Sprachcode ein, z. B. en, nl oder fr.",
    "Introduzca un código de dos letras, como en, nl o fr."
  ],
  "Verborgen": [
    "Hidden",
    "Masqué",
    "Versteckt",
    "Oculto"
  ],
  "Boven het scherm": [
    "Above the screen",
    "Au-dessus de l’écran",
    "Über dem Bildschirm",
    "Sobre la pantalla"
  ],
  "Onder het scherm": [
    "Below the screen",
    "Sous l’écran",
    "Unterhalb des Bildschirms",
    "Debajo de la pantalla"
  ],
  "Twee cijfers: 01": [
    "Two digits: 01",
    "Deux chiffres : 01",
    "Zweistellig: 01",
    "Dos dígitos: 01"
  ],
  "Zonder voorloopnul: 1": [
    "Natural width: 1",
    "Sans zéro initial : 1",
    "Natürliche Breite: 1",
    "Ancho natural: 1"
  ],
  "Korte naam: nov": [
    "Short name: Nov",
    "Nom abrégé : nov.",
    "Kurzname: Nov",
    "Nombre corto: Nov"
  ],
  "Volledige naam: november": [
    "Full name: November",
    "Nom complet : novembre",
    "Vollständiger Name: November",
    "Nombre completo: noviembre"
  ],
  "Nummer: 1": [
    "Number: 1",
    "Numéro : 1",
    "Zahl: 1",
    "Número: 1"
  ],
  "Twee cijfers: 26": [
    "Two digits: 26",
    "Deux chiffres : 26",
    "Zweistellig: 26",
    "Dos dígitos: 26"
  ],
  "Volledig jaar: 2026": [
    "Full year: 2026",
    "Année complète : 2026",
    "Gesamtjahr: 2026",
    "Año completo: 2026"
  ],
  "24-uursklok": [
    "24-hour clock",
    "Horloge sur 24 heures",
    "24 Stunden Uhr",
    "Reloj las 24 horas"
  ],
  "12-uursklok": [
    "12-hour clock",
    "Horloge sur 12 heures",
    "12-Stunden-Uhr",
    "Reloj de 12 horas"
  ],
  "Weekdag niet tonen": [
    "Do not show the weekday",
    "Ne pas afficher le jour",
    "Zeigen Sie nicht den Wochentag",
    "No mostrar el día de semana"
  ],
  "Volledige naam: maandag": [
    "Full name: Monday",
    "Nom complet : lundi",
    "Vollständiger Name: Montag",
    "Nombre completo: lunes"
  ],
  "Korte naam: ma": [
    "Short name: Mon",
    "Nom abrégé : lun.",
    "Kurzname: Mon",
    "Nombre corto: Mon"
  ],
  "Deze configuratie hoort niet bij dit paneel.": [
    "This layout does not belong to this panel.",
    "Cette disposition n’appartient pas à ce panneau.",
    "Dieses Layout gehört nicht zu diesem Panel.",
    "Este diseño no pertenece a este panel."
  ],
  "Dit is een ander paneel.": [
    "This address belongs to another panel.",
    "Cette adresse correspond à un autre panneau.",
    "Diese Adresse gehört zu einem anderen Panel.",
    "Esta dirección pertenece a otro panel."
  ],
  "Een gekoppelde apparaatfunctie is niet beschikbaar.": [
    "A linked device function is unavailable.",
    "Une fonction d’appareil liée est indisponible.",
    "Eine verknüpfte Gerätefunktion ist nicht verfügbar.",
    "Una función de dispositivo conectada no está disponible."
  ],
  "Er is nog geen indeling naar dit paneel verstuurd.": [
    "No layout has been sent to this panel yet.",
    "Aucune disposition n’a encore été envoyée à ce panneau.",
    "Es wurde noch kein Layout an dieses Panel gesendet.",
    "Todavía no se ha enviado ninguna disposición a este panel."
  ],
  "Gebruik zelfstandige SVG.": [
    "Use a self-contained SVG image.",
    "Utilisez une image SVG autonome.",
    "Verwenden Sie ein in sich geschlossenes SVG-Bild.",
    "Use una imagen SVG autocontenida."
  ],
  "Helderheid moet tussen 0 en 100 liggen.": [
    "Brightness must be between 0 and 100.",
    "La luminosité doit être comprise entre 0 et 100.",
    "Die Helligkeit muss zwischen 0 und 100 liegen.",
    "El brillo debe estar entre 0 y 100."
  ],
  "Het geselecteerde paneel is niet beschikbaar.": [
    "The selected panel is unavailable.",
    "Le panneau sélectionné est indisponible.",
    "Das ausgewählte Panel ist nicht verfügbar.",
    "El panel seleccionado no está disponible."
  ],
  "Het paneel heeft de configuratie geweigerd.": [
    "The panel rejected the configuration.",
    "Le panneau a refusé la configuration.",
    "Das Panel lehnte die Konfiguration ab.",
    "El panel rechazó la configuración."
  ],
  "Homey heeft geen lokaal IP-adres.": [
    "Homey has no local IP address.",
    "Homey ne dispose pas d’adresse IP locale.",
    "Homey hat keine lokale IP-Adresse.",
    "Homey no tiene dirección IP local."
  ],
  "Kies de Studio-indeling van dit paneel.": [
    "Choose this panel’s Studio layout.",
    "Choisissez la disposition Studio de ce panneau.",
    "Wählen Sie das Studio-Layout dieses Panels.",
    "Elija el diseño Studio de este panel."
  ],
  "Kies de Studio-knopmodule van deze aansluiting.": [
    "Choose the Studio button layout assigned to this connection.",
    "Choisissez la disposition de boutons Studio attribuée à cette connexion.",
    "Wählen Sie das Studio-Button-Layout, das dieser Verbindung zugewiesen ist.",
    "Elija el diseño de botones Studio asignado a esta conexión."
  ],
  "Kies een geldige Flow.": [
    "Choose a valid Flow.",
    "Choisissez un Flow valide.",
    "Wählen Sie einen gültigen Flow.",
    "Elige un flujo válido."
  ],
  "MQTT is niet verbonden. De opdracht is niet verstuurd.": [
    "MQTT is disconnected. The command was not sent.",
    "MQTT est déconnecté. La commande n’a pas été envoyée.",
    "MQTT ist getrennt. Der Befehl wurde nicht gesendet.",
    "MQTT está desconectado, el comando no fue enviado."
  ],
  "Onbekende waardeweergave.": [
    "Unknown value display format.",
    "Format d’affichage de valeur inconnu.",
    "Unbekanntes Anzeigeformat.",
    "Formato de visualización de valor desconocido."
  ],
  "Ongeldige LED-kleur.": [
    "Invalid LED color.",
    "Couleur de LED invalide.",
    "Ungültige LED-Farbe.",
    "Color LED inválido."
  ],
  "Ongeldige LED.": [
    "Invalid LED selection.",
    "Sélection de LED invalide.",
    "Ungültige LED-Auswahl.",
    "Selección LED inválida."
  ],
  "Ongeldige helderheid.": [
    "Invalid brightness.",
    "Luminosité invalide.",
    "Ungültige Helligkeit.",
    "Brillante inválido."
  ],
  "Ongeldige knopstatus.": [
    "Invalid button state.",
    "État du bouton invalide.",
    "Status des ungültigen Buttons.",
    "Estado de botón inválido."
  ],
  "Ongeldige knopzijde.": [
    "Invalid button side.",
    "Côté du bouton invalide.",
    "Ungültige Knopfseite.",
    "Botón inválido."
  ],
  "Ongeldige paginakeuze.": [
    "Invalid page command.",
    "Commande de page invalide.",
    "Befehl ungültige Seite.",
    "Comando de página inválido."
  ],
  "Op dit IP-adres staat een ander Button+-paneel.": [
    "This IP address belongs to another Button+ panel.",
    "Cette adresse IP correspond à un autre panneau Button+.",
    "Diese IP-Adresse gehört zu einem anderen Button+-Panel.",
    "Esta dirección IP pertenece a otro panel Button+."
  ],
  "Paneel lezen mislukt (HTTP ⟦0⟧).": [
    "Could not read the panel (HTTP ⟦0⟧).",
    "Lecture du panneau impossible (HTTP ⟦0⟧).",
    "Konnte das Panel nicht lesen (HTTP ⟦0⟧).",
    "No podía leer el panel (HTTP ⟦0⟧)."
  ],
  "Paneel opslaan mislukt (HTTP ⟦0⟧).": [
    "Could not save to the panel (HTTP ⟦0⟧).",
    "Enregistrement sur le panneau impossible (HTTP ⟦0⟧).",
    "Konnte nicht auf dem Panel gespeichert werden (HTTP ⟦0⟧).",
    "No se puede guardar en el panel (HTTP ⟦0⟧)."
  ],
  "Selecteer een aangesloten knopmodule.": [
    "Select a connected button module.",
    "Sélectionnez un module de boutons connecté.",
    "Wählen Sie ein angeschlossenes Tastenmodul aus.",
    "Seleccione un módulo de botón conectado."
  ],
  "Dit paneel is al gekoppeld.": [
    "This panel is already paired.",
    "Ce panneau est déjà associé.",
    "Dieses Panel ist bereits gepaart.",
    "Este panel ya está emparejado."
  ],
  "Het paneel is niet verbonden.": [
    "The panel is disconnected.",
    "Le panneau est déconnecté.",
    "Das Panel ist getrennt.",
    "El panel está desconectado."
  ],
  "Het paneel is uitgeschakeld.": [
    "This panel is paused.",
    "Ce panneau est en pause.",
    "Dieses Panel wird angehalten.",
    "Este panel se detuvo."
  ],
  "Alle pagina’s": [
    "All pages",
    "Toutes les pages",
    "Alle Seiten",
    "Todas las páginas"
  ],
  "Thuisoverzicht": [
    "Home overview",
    "Vue de la maison",
    "Hausübersicht",
    "Vista general del hogar"
  ],
  "Welkom thuis": [
    "Welcome home",
    "Bienvenue chez vous",
    "Willkommen zu Hause",
    "Bienvenido a casa"
  ],
  "Kies een weersensor in de editor": [
    "Choose a weather sensor in the editor",
    "Choisissez un capteur météo dans l’éditeur",
    "Wählen Sie einen Wettersensor im Editor",
    "Elija un sensor de tiempo en el editor"
  ],
  "Navigatie met de knoppen onder het scherm": [
    "Use the buttons below the screen to change pages",
    "Changez de page avec les boutons sous l’écran",
    "Verwenden Sie die Schaltflächen unter dem Bildschirm, um Seiten zu ändern",
    "Utilice los botones debajo de la pantalla para cambiar páginas"
  ],
  "Een waarde die op je paneel past": [
    "A value that fits your panel",
    "Une valeur adaptée à votre panneau",
    "Ein Wert, der zu Ihrem Panel passt",
    "Un valor que se ajusta a tu panel"
  ],
  "Voorbeeldmodule": [
    "Sample module",
    "Module d’exemple",
    "Mustermodul",
    "Módulo de muestra"
  ],
  "Kies een apparaat": [
    "Choose a device",
    "Choisissez un appareil",
    "Wählen Sie ein Gerät",
    "Elija un dispositivo"
  ],
  "Mijn paneel": [
    "My panel",
    "Mon panneau",
    "Mein Panel",
    "Mi panel"
  ],
  "Handmatig verbinden": [
    "Connect manually",
    "Connexion manuelle",
    "Verbinden Sie manuell",
    "Conectar manualmente"
  ],
  "Homey Flow of geen directe actie": [
    "Homey Flow or no direct action",
    "Homey Flow ou aucune action directe",
    "Homey Flow oder keine direkte Aktion",
    "Homey Flow o ninguna acción directa"
  ],
  "Koppel deze knop in Homey met een Flow-triggerkaart. Kies daarbij dit paneel, de knopmodule, de pagina en links of rechts. Hiervoor is geen extra aanmelding nodig.": [
    "Connect this button in Homey using a Flow trigger card. Select this panel, the button module, the page and the left or right side. No additional sign-in is required.",
    "Associez ce bouton dans Homey avec une carte de déclenchement Flow. Sélectionnez ce panneau, le module, la page et le côté gauche ou droit. Aucune connexion supplémentaire n’est nécessaire.",
    "Verbinden Sie diese Schaltfläche in Homey mit einer Flow-Triggerkarte. Wählen Sie dieses Feld, das Schaltflächenmodul, die Seite und die linke oder rechte Seite aus. Es ist keine zusätzliche Anmeldung erforderlich.",
    "Conecte este botón en Homey con una tarjeta de activación Flow. Seleccione este panel, el módulo de botón, la página y el lado izquierdo o derecho. No se requiere registro adicional."
  ],
  "Kies een pagina…": [
    "Choose a page…",
    "Choisissez une page…",
    "Wählen Sie eine Seite…",
    "Elige una página…"
  ],
  "Oude directe Flow-koppeling: gebruik een Homey Flow-triggerkaart": [
    "Old direct Flow link: use a Homey Flow trigger card",
    "Ancien lien Flow direct : utilisez une carte de déclenchement Homey Flow",
    "Alte direkte Flow-Verbindung: Verwenden Sie eine Homey Flow-Triggerkarte",
    "Antiguo enlace de flujo directo: use una tarjeta de activación Homey Flow"
  ],
  "Koppel deze knop in Homey aan een Flow-triggerkaart met paneel, knopmodule, pagina en links/rechts. Direct starten via een Flow-ID wordt niet ondersteund.": [
    "Connect this button to a Homey Flow trigger card using the panel, button module, page and side. Starting directly with a Flow ID is not supported.",
    "Associez ce bouton à une carte de déclenchement Homey Flow avec le panneau, le module, la page et le côté. Le démarrage direct avec un identifiant Flow n’est pas pris en charge.",
    "Verbinden Sie diese Schaltfläche mit einer Homey Flow-Triggerkarte über das Panel, das Schaltflächenmodul, die Seite und die Seite. Direkt mit einer Flow-ID zu beginnen wird nicht unterstützt.",
    "Conecte este botón a una tarjeta de activación Homey Flow usando el panel, el módulo de botón, la página y el lado."
  ],
  "Thuis": [
    "Home",
    "Accueil",
    "Zuhause",
    "Inicio"
  ],
  "Buiten": [
    "Outside",
    "Extérieur",
    "Außen",
    "Afuera"
  ],
  "Weer": [
    "Weather",
    "Météo",
    "Wetter",
    "El tiempo"
  ],
  "Gebruik de knoppen onder het hoofdscherm om te bladeren": [
    "Browse with the buttons below the main screen",
    "Parcourez les pages avec les boutons sous l’écran principal",
    "Browsen mit den Buttons unterhalb des Hauptbildschirms",
    "Examine con los botones debajo de la pantalla principal"
  ],
  "Mijn bediening": [
    "My controls",
    "Mes commandes",
    "Meine Kontrollen",
    "Mis controles"
  ],
  "BEDIENING": [
    "CONTROLS",
    "COMMANDES",
    "KONTROLLEN",
    "CONTROL"
  ],
  "PAGINA": [
    "PAGE",
    "PAGE",
    "POSITION",
    "PÁGINA"
  ],
  "Welkom": [
    "Welcome",
    "Bienvenue",
    "Willkommen",
    "Bienvenido."
  ],
  "Pagina’s kiezen": [
    "Choose pages",
    "Choisir les pages",
    "Seiten auswählen",
    "Elegir páginas"
  ],
  "Pagina wisselen": [
    "Change page",
    "Changer de page",
    "Seite wechseln",
    "Cambiar de página"
  ],
  "Kies hoe deze waarde op het paneel verschijnt.": [
    "Choose how this value appears on the panel.",
    "Choisissez l’affichage de cette valeur sur le panneau.",
    "Wählen Sie aus, wie dieser Wert auf dem Panel angezeigt wird.",
    "Elija cómo aparece este valor en el panel."
  ],
  "Deze directe Flow-start is niet beschikbaar met de apprechten. Koppel de knop via een Homey Flow-triggerkaart.": [
    "Direct Flow starts are unavailable with this app’s permissions. Connect the button using a Homey Flow trigger card.",
    "Le démarrage direct de Flow n’est pas disponible avec les autorisations de cette app. Associez le bouton avec une carte de déclenchement Homey Flow.",
    "Direkte Flow-Starts sind mit den Berechtigungen dieser App nicht verfügbar. Verbinden Sie die Schaltfläche mit einer Homey Flow-Triggerkarte.",
    "Direct Flow comienza sin estar disponible con los permisos de esta aplicación. Conecte el botón con una tarjeta de activación Homey Flow."
  ],
  "Test directe apparaatbediening en paginanavigatie met de voorbeeldknoppen. Koppel fysieke knoppen aan Flows in Homey.": [
    "Use the preview buttons to test direct device controls and page navigation. Connect physical buttons to Flows in Homey.",
    "Testez les commandes directes et la navigation avec les boutons d’aperçu. Associez les boutons physiques aux Flows dans Homey.",
    "Verwenden Sie die Vorschautasten, um direkte Gerätesteuerungen und Seitennavigation zu testen; verbinden Sie physische Tasten mit Flows in Homey.",
    "Utilice los botones de vista previa para probar los controles directos del dispositivo y la navegación de la página. Conecte botones físicos a Flujos en Homey."
  ],
  "Kalibreer de temperatuurmeting en kies welke knoppen Flow-gebeurtenissen doorgeven.": [
    "Calibrate the temperature reading and choose which buttons send Flow events.",
    "Étalonnez la mesure de température et choisissez les boutons qui transmettent les événements Flow.",
    "Kalibrieren Sie die Temperaturmessung und wählen Sie aus, welche Tasten Flow-Ereignisse senden.",
    "Calibrar la lectura de temperatura y elegir qué botones envían eventos Flow."
  ],
  "⟦0⟧ knopmodules": [
    "⟦0⟧ button modules",
    "⟦0⟧ modules de boutons",
    "⟦0⟧ Tastenmodule",
    "Módulos de botones ⟦0⟧"
  ],
  "Achtergrond": ["Background","Arrière-plan","Hintergrund","Fondo"],
  "Test": ["Test","Tester","Test","Prueba"],
  "Knopverlichting": ["Button lighting","Éclairage du bouton","Tastenbeleuchtung","Iluminación de los botones"],
  "Lampje vooraan": ["Front light","Voyant avant","Frontlicht","Luz delantera"],
  "Highlightkleur van het paneel": ["Panel highlight colour","Couleur de mise en évidence du panneau","Panel-Highlight-Farbe","Panel resaltar el color"],
  "De korte highlight duurt 0,6 seconde. Het paneel gebruikt één highlightkleur voor zijn hoofdschermknoppen.": ["The highlight lasts 0.6 seconds. The panel uses one highlight colour for its main-screen buttons.","La mise en évidence dure 0,6 seconde. Le panneau utilise une seule couleur pour ses boutons d’écran principal.","Das Highlight dauert 0,6 Sekunden. Das Panel verwendet eine Highlight-Farbe für seine Hauptbildschirm-Tasten.","El punto culminante dura 0,6 segundos. El panel utiliza un color destacado para sus botones de pantalla principal."],
  "Homey Flow": ["Homey Flow","Flow Homey","Homey Fluss","Homey Flow"],
  "Kies een Flow…": ["Choose a Flow…","Choisir un Flow…","Wählen Sie einen Flow…","Elige un Flujo…"],
  "Voeg dit hoofdscherm toe aan een paneel om paginawissels te testen.": ["Add this main screen to a panel to test page changes.","Ajoutez cet écran principal à un panneau pour tester les changements de page.","Fügen Sie diesen Hauptbildschirm zu einem Panel hinzu, um Seitenänderungen zu testen.","Añadir esta pantalla principal a un panel para probar cambios de página."],
  "Lettertype": ["Font","Police","Schriftzug","Fuente"],
  "Ja": ["Yes","Oui","Ja","Sí"],
  "Nee": ["No","Non","Nein","No"],
  "Knopactie": ["Button action","Action du bouton","Tastenaktion","Acción del botón"],
  "Tekst en iconen op het knopscherm laten mee oplichten": ["Highlight text and icons on the button display","Mettre en évidence le texte et les icônes de l’écran du bouton","Markieren Sie Text und Symbole auf dem Button Display","Destacar texto e iconos en la pantalla del botón"],
  "Ook het label en tekst-iconen krijgen 0,6 seconde de highlightkleur. Vereist paneelfirmware 0.3.119 of nieuwer.": ["The label and inline icons also use the highlight colour for 0.6 seconds. Requires panel firmware 0.3.119 or later.","Le libellé et les icônes intégrées utilisent aussi cette couleur pendant 0,6 seconde. Nécessite le firmware 0.3.119 ou ultérieur.","Das Label und die Inline-Symbole verwenden auch die Highlight-Farbe für 0,6 Sekunden. Erfordert Panel-Firmware 0,3.119 oder höher.","La etiqueta y los iconos de inline también utilizan el color destacado durante 0.6 segundos. Requiere firmware de panel 0.3.119 o posterior."],
  "Links of rechts schakelt ook Meerdere regels in.": ["Left or right also enables wrapping.","Gauche ou droite active aussi le retour à la ligne.","Links oder rechts aktiviert auch den Zeilenumbruch.","Izquierda o derecha también activa varias líneas."],
  "Verticale tekstuitlijning": ["Vertical text alignment","Alignement vertical du texte","Vertikale Textausrichtung","Alineación vertical del texto"],
  "Voor verticale tekstuitlijning is paneelfirmware 0.3.387 of nieuwer nodig.": ["Vertical text alignment requires panel firmware 0.3.387 or later.","L’alignement vertical du texte nécessite le micrologiciel 0.3.387 ou ultérieur.","Vertikale Textausrichtung erfordert Firmware 0.3.387 oder höher.","La alineación vertical requiere firmware 0.3.387 o posterior."],
  "Tekstuitlijning": ["Text alignment","Alignement du texte","Textausrichtung","Alineación de texto"],
  "Object naar achteren": ["Send object to back","Placer l’objet à l’arrière-plan","Objekt nach hinten","Enviar objeto al fondo"],
  "Object dupliceren": ["Duplicate object","Dupliquer l’objet","Dupliziertes Objekt","Objeto duplicado"],
  "Object naar achteren": ["Send object backward", "Reculer l’objet", "Objekt nach hinten", "Mover objeto hacia atrás"],
  "Dupliceren naar": ["Duplicate to","Dupliquer vers","Duplizieren nach","Duplicar a"],
  "Dit scherm": ["This screen","Cet écran","Dieser Bildschirm","Esta pantalla"],
  "De kopie is een zelfstandig object op het gekozen scherm. Kopieën worden bewaard met Opslaan.": ["The copy is an independent object on the selected screen. Use Save to keep copies.","La copie est un objet indépendant sur l’écran sélectionné. Utilisez Enregistrer pour conserver les copies.","Die Kopie ist ein unabhängiges Objekt auf dem ausgewählten Bildschirm.","La copia es un objeto independiente en la pantalla seleccionada. Use Guardar para guardar copias."],
  "Object gedupliceerd.": ["Object duplicated.","Objet dupliqué.","Objekt dupliziert.","Objeto duplicado."],
  "Kopie naar ⟦0⟧ staat klaar. Bewaar het ontwerp om de kopie te behouden.": ["A copy is ready on ⟦0⟧. Save the design to keep it.","Une copie est prête sur ⟦0⟧. Enregistrez le design pour la conserver.","Eine Kopie ist auf ⟦0⟧ bereit. Speichern Sie das Design, um es zu behalten.","Una copia está lista en ⟦0⟧. Guarda el diseño para mantenerlo."],
  "Weersjablonen": ["Weather templates","Modèles météo","Wettervorlagen","Plantillas meteorológicas"],
  "geselecteerd object": ["selected object","objet sélectionné","Ausgewähltes Objekt","objeto seleccionado"],
  "Op alle pagina’s zichtbaar": ["Visible on all pages","Visible sur toutes les pages","Sichtbar auf allen Seiten","Visible en todas las páginas"],
  "Verbergen op de huidige pagina": ["Hide on the current page","Masquer sur la page actuelle","Verstecken auf der aktuellen Seite","Ocultar en la página actual"],
  "Waardeopmaak": ["Value formatting","Mise en forme de la valeur","Wertformatierung","Formato del valor"],
  "Waardeweergave": ["Value display","Affichage de la valeur","Wertanzeige","Visualización del valor"],
  "Icoon toevoegen": ["Add icon","Ajouter une icône","Icon hinzufügen","Agregar icono"],
  "Links": ["Left","Gauche","Links","Izquierda"],
  "Rechts": ["Right","Droite","rechts","Bien."],
  "Dagnamen": ["Day names","Noms des jours","Tagsnamen","Nombres del día"],
  "Alle dagen afgekort": ["Abbreviate all days","Abréger tous les jours","Abkürzen Sie alle Tage","Abreviatura todos los días"],
  "Weerbron": ["Weather source","Source météo","Wetterquelle","Fuente meteorológica"],
  "Kies een weerbron en een voorbeeld. De objecten worden automatisch gekoppeld.": ["Choose a weather source and a preview. Studio links the objects automatically.","Choisissez une source météo et un aperçu. Studio associe les objets automatiquement.","Wählen Sie eine Wetterquelle und eine Vorschau. Studio verbindet die Objekte automatisch.","Elija una fuente del tiempo y una vista previa. Studio vincula los objetos automáticamente."],
  "Deze bron mist nog de velden voor een weersjabloon.": ["This source does not yet have the fields required for a weather template.","Il manque à cette source les champs nécessaires à un modèle météo.","Diese Quelle verfügt noch nicht über die für eine Wettervorlage erforderlichen Felder.","Esta fuente aún no tiene los campos necesarios para una plantilla meteorológica."],
  "pagina’s": ["pages","pages","Seiten","páginas"],
  "hoofdschermen": ["main screens","écrans principaux","Hauptbildschirme","pantallas principales"],
  "Paneel niet gevonden.": ["Panel not found.","Panneau introuvable.","Panel nicht gefunden.","No se encuentra el panel."],
  "Gebruik statische SVG Tiny 1.2-iconen tot 4 KiB. De gekozen paletkleur kleurt het icoon in.": ["Use static SVG Tiny 1.2 icons up to 4 KiB. The selected colour tints the icon.","Utilisez des icônes SVG Tiny 1.2 statiques de 4 Kio maximum. La couleur choisie teinte l’icône.","Verwende statische SVG-Tiny-1.2-Symbole bis 4 KiB. Die gewählte Palettenfarbe färbt das Symbol ein.","Usa iconos SVG Tiny 1.2 estáticos de hasta 4 KiB. El icono tomará el color seleccionado."],
  "Kies een SVG-bestand van maximaal 4 KiB.": ["Choose an SVG file up to 4 KiB.","Choisissez un fichier SVG de 4 Kio maximum.","Wähle eine SVG-Datei bis 4 KiB.","Elige un archivo SVG de hasta 4 KiB."],
  "Open een paneel om het aan te passen. Test directe apparaatbediening en paginanavigatie met de voorbeeldknoppen. Koppel fysieke knoppen aan Flows in Homey.": ["Open a panel to edit it. Use the preview buttons to test direct device control and page navigation. Link physical buttons to Flows in Homey.","Ouvrez un panneau pour le modifier. Utilisez les boutons d’aperçu pour tester les commandes et la navigation. Associez les boutons physiques à des Flows dans Homey.","Öffne ein Panel, um es zu bearbeiten. Teste Gerätesteuerung und Seitenwechsel mit den Vorschautasten. Verknüpfe physische Tasten mit Flows in Homey.","Abre un panel para editarlo. Usa los botones de vista previa para probar el control directo y la navegación. Vincula los botones físicos a Flows en Homey."],
  "De kleur geldt voor het lampje aan de voorkant en de wandverlichting achter de knop.": ["Sets the front and rear button lights.","Définit la couleur du voyant avant et de l’éclairage arrière du bouton.","Legt die Farbe der vorderen und hinteren Tastenbeleuchtung fest.","Define el color de la luz delantera y trasera del botón."],
  "Gebruik de knoppen in het voorbeeld om de indeling te testen.": ["Use the preview buttons to test your layout.","Utilisez les boutons d’aperçu pour tester la disposition.","Teste das Layout mit den Vorschautasten.","Usa los botones de vista previa para probar la distribución."],
  "Test Home Assistant-acties en paginanavigatie in het voorbeeld.": ["Test Home Assistant actions and page navigation in the preview.","Testez les actions Home Assistant et la navigation dans l’aperçu.","Teste Home Assistant-Aktionen und Seitenwechsel in der Vorschau.","Prueba las acciones de Home Assistant y la navegación en la vista previa."],
  "Apparaat- en paneelwaarden": ["Device and panel values","Valeurs des appareils et panneaux","Geräte- und Panelwerte","Valores de dispositivos y paneles"],
  "Button+ Studio voor Home Assistant, versie ⟦0⟧": ["Button+ Studio for Home Assistant, version ⟦0⟧","Button+ Studio pour Home Assistant, version ⟦0⟧","Button+ Studio für Home Assistant, Version ⟦0⟧","Button+ Studio para Home Assistant, versión ⟦0⟧"],
  "Entiteitsbronnen en acties": ["Entity sources and actions","Entités sources et actions","Entitäten als Quellen und Aktionen","Entidades como fuentes y acciones"],
  "Button+ koppelen": ["Pair a Button+","Associer un Button+","Button+ koppeln","Emparejar un Button+"],
  "Beveiligde koppeling met Home Assistant": ["Secure pairing with Home Assistant","Association sécurisée avec Home Assistant","Sichere Kopplung mit Home Assistant","Emparejamiento seguro con Home Assistant"],
  "Het paneel gebruikt ⟦0⟧ voor beveiligd HTTP en TCP ⟦1⟧ voor knopacties.": ["The panel uses ⟦0⟧ for secure HTTP and TCP ⟦1⟧ for button actions.","Le panneau utilise ⟦0⟧ pour HTTP sécurisé et TCP ⟦1⟧ pour les actions des boutons.","Das Panel verwendet ⟦0⟧ für gesichertes HTTP und TCP ⟦1⟧ für Tastenaktionen.","El panel usa ⟦0⟧ para las conexiones HTTP seguras y TCP ⟦1⟧ para las acciones de los botones."],
  "Zoek Button+-panelen": ["Find Button+ panels", "Rechercher des panneaux Button+", "Button+-Panels suchen", "Buscar paneles Button+"],
  "Zoeken naar Button+-panelen…": ["Looking for Button+ panels…", "Recherche de panneaux Button+…", "Suche nach Button+-Panels…", "Buscando paneles Button+…"],
  "Kies een gevonden paneel": ["Choose a discovered panel", "Choisissez un panneau détecté", "Gefundenes Panel auswählen", "Elige un panel detectado"],
  "Gevonden panelen": ["Discovered panels", "Panneaux détectés", "Gefundene Panels", "Paneles detectados"],
  "Geen panelen in koppelmodus gevonden.": ["No panels in pairing mode were found.", "Aucun panneau en mode d’appairage n’a été trouvé.", "Keine Panels im Kopplungsmodus gefunden.", "No se han encontrado paneles en modo de emparejamiento."],
  "IP-adres van het paneel": ["Panel IP address","Adresse IP du panneau","IP-Adresse des Panels","Dirección IP del panel"],
  "Ik bevestig dat koppelen een bestaande paneelcontroller kan vervangen.": ["I confirm that pairing may replace an existing panel controller.","Je confirme que cette association peut remplacer le contrôleur actuel du panneau.","Ich bestätige, dass die Kopplung den bisherigen Panel-Controller ersetzen kann.","Confirmo que el emparejamiento puede sustituir al controlador actual del panel."],
  "Studio vervangt het actieve ontwerp op dit paneel en controleert de plaatsing.": ["Studio replaces the active design on this panel and verifies the deployment.","Studio remplace le design actif sur ce panneau et vérifie le déploiement.","Studio ersetzt das aktive Design auf diesem Panel und überprüft die Übertragung.","Studio sustituye el diseño activo en este panel y verifica el envío."],
  "Houd het paneel en Home Assistant bereikbaar voor meetwaarden en knopacties.": ["Keep the panel and Home Assistant connected for readings and button actions.","Gardez le panneau et Home Assistant connectés pour les mesures et les actions des boutons.","Lass das Panel und Home Assistant für Messwerte und Tastenaktionen verbunden.","Mantén el panel y Home Assistant conectados para las lecturas y las acciones de los botones."],
  "Gebruik Home Assistant-entiteiten voor schermwaarden en knopacties.": ["Use Home Assistant entities for display values and button actions.","Utilisez les entités Home Assistant pour les valeurs affichées et les actions des boutons.","Verwende Home Assistant-Entitäten für Anzeigewerte und Tastenaktionen.","Usa entidades de Home Assistant para mostrar valores y ejecutar acciones de los botones."],
  "Deel een back-up van je ontwerpen.": ["Share a backup of your designs.","Partagez une sauvegarde de vos designs.","Teile eine Sicherung deiner Designs.","Comparte una copia de seguridad de tus diseños."],
  "Back-up downloaden": ["Download backup","Télécharger la sauvegarde","Sicherung herunterladen","Descargar copia de seguridad"],
  "Ongeldige USB-installatielink.": ["Invalid USB installation link.","Lien d’installation USB non valide.","Ungültiger Link für die USB-Installation.","Enlace de instalación por USB no válido."],
  "Bevestig eerst de controllerwisseling.": ["Confirm the controller change first.","Confirmez d’abord le changement de contrôleur.","Bestätige zuerst den Controller-Wechsel.","Confirma primero el cambio de controlador."],
  "Wachten op de beveiligde verbinding…": ["Waiting for the secure connection…","En attente de la connexion sécurisée…","Warten auf die sichere Verbindung…","Esperando la conexión segura…"],
  "Paneel gekoppeld.": ["Panel paired.","Panneau associé.","Panel gekoppelt.","Panel emparejado."],
  "Paneelhardware": ["Panel hardware", "Matériel du panneau", "Panel-Hardware", "Hardware del panel"],
  "Paneelhardware uitlezen": ["Read panel hardware", "Lire le matériel du panneau", "Panel-Hardware auslesen", "Leer el hardware del panel"],
  "Paneelhardware uitlezen…": ["Reading panel hardware…", "Lecture du matériel du panneau…", "Panel-Hardware wird ausgelesen…", "Leyendo el hardware del panel…"],
  "Opnieuw uitlezen": ["Read again", "Relire", "Erneut auslesen", "Volver a leer"],
  "V2-basis met V1-modules": ["V2 base with V1 modules", "Base V2 avec modules V1", "V2-Basis mit V1-Modulen", "Base V2 con módulos V1"],
  "V2-basis met V1- en V2-modules": ["V2 base with V1 and V2 modules", "Base V2 avec modules V1 et V2", "V2-Basis mit V1- und V2-Modulen", "Base V2 con módulos V1 y V2"],
  "V2-configuratie": ["V2 configuration", "Configuration V2", "V2-Konfiguration", "Configuración V2"],
  "V2-basisprofiel": ["V2 base profile", "Profil de base V2", "V2-Basisprofil", "Perfil de base V2"],
  "Herkenning op basis van de aangesloten modules.": ["Identified from the connected modules.", "Identification d’après les modules connectés.", "Erkannt anhand der angeschlossenen Module.", "Identificación según los módulos conectados."],
  "Module": ["Module", "Module", "Modul", "Módulo"],
  "LCD-driverprofiel": ["LCD driver profile", "Profil du pilote LCD", "LCD-Treiberprofil", "Perfil del controlador LCD"],
  "Het gekozen paneel heeft geen RGB-leds.": ["The selected panel has no RGB LEDs.", "Le panneau sélectionné ne possède aucune LED RVB.", "Das ausgewählte Panel hat keine RGB-LEDs.", "El panel seleccionado no tiene LED RGB."],
  "De RGB-modules van dit paneel konden niet worden vastgesteld.": ["The RGB modules of this panel could not be identified.", "Impossible d’identifier les modules RVB de ce panneau.", "Die RGB-Module dieses Panels konnten nicht erkannt werden.", "No se pudieron identificar los módulos RGB de este panel."],
  "RGB-leds": ["RGB LEDs", "LED RVB", "RGB-LEDs", "LED RGB"],
  "Status": ["Status", "État", "Status", "Estado"],
  "Knoppenbalk": ["Button bar", "Barre de boutons", "Tastenleiste", "Barra de botones"],
  "Leeg": ["Empty", "Vide", "Leer", "Vacío"],
  "Processor": ["Processor", "Processeur", "Prozessor", "Procesador"],
  "Firmware": ["Firmware", "Micrologiciel", "Firmware", "Firmware"],
  "Onbekend": ["Unknown", "Inconnu", "Unbekannt", "Desconocido"],
  "Onbekende module": ["Unknown module", "Module inconnu", "Unbekanntes Modul", "Módulo desconocido"],
  "Geïnitialiseerd": ["Initialised", "Initialisé", "Initialisiert", "Inicializado"],
  "Niet geïnitialiseerd": ["Not initialised", "Non initialisé", "Nicht initialisiert", "Sin inicializar"],
  "Lichtsterkte": ["Light level", "Éclairement", "Beleuchtungsstärke", "Nivel de luz"],
  "Actief firmwareslot": ["Active firmware slot", "Emplacement actif du micrologiciel", "Aktiver Firmware-Slot", "Ranura activa de firmware"],
  "CPU-klok": ["CPU clock", "Fréquence du processeur", "CPU-Takt", "Frecuencia de CPU"],
  "PSRAM-klok": ["PSRAM clock", "Fréquence de la PSRAM", "PSRAM-Takt", "Frecuencia de PSRAM"],
  "Modulebus (I²C)": ["Module bus (I²C)", "Bus des modules (I²C)", "Modulbus (I²C)", "Bus de módulos (I²C)"],
  "Schermbus (SPI)": ["Display bus (SPI)", "Bus d’affichage (SPI)", "Displaybus (SPI)", "Bus de pantalla (SPI)"],
  "Diagnose op het paneel": ["On-panel diagnostics", "Diagnostic du panneau", "Panel-Diagnose", "Diagnóstico del panel"],
  "Moduleposities": ["Module slots", "Emplacements des modules", "Modulsteckplätze", "Posiciones de módulo"],
  "grootste vrije blok": ["largest free block", "plus grand bloc libre", "größter freier Block", "mayor bloque libre"],
  "RAM vrij / totaal": ["RAM free / total", "RAM libre / totale", "RAM frei / gesamt", "RAM libre / total"],
  "PSRAM vrij / totaal": ["PSRAM free / total", "PSRAM libre / totale", "PSRAM frei / gesamt", "PSRAM libre / total"],
  "Flash oningedeeld / totaal": ["Flash unassigned / total", "Flash non allouée / totale", "Flash nicht zugeordnet / gesamt", "Flash sin asignar / total"],
  "Firmwareslot vrij / totaal": ["Firmware slot free / total", "Emplacement du micrologiciel libre / total", "Firmware-Slot frei / gesamt", "Ranura de firmware libre / total"],
  "Actief sinds opstarten": ["Uptime", "Temps de fonctionnement", "Laufzeit", "Tiempo en funcionamiento"],
  "Het driverprofiel komt uit de moduleherkenning. De behuizing en de LCD-chip-ID zijn niet uitleesbaar.": ["The driver profile comes from module detection. The housing and LCD chip ID cannot be read.", "Le profil du pilote dépend du module détecté. Le boîtier et l’identifiant de la puce LCD ne peuvent pas être lus.", "Das Treiberprofil folgt aus der Modulerkennung. Gehäuse und LCD-Chip-ID sind nicht auslesbar.", "El perfil del controlador proviene del módulo detectado. No se pueden leer la carcasa ni el identificador del chip LCD."],
  "Het paneel gaf geen geldige hardware-inventaris terug.": ["The panel returned an invalid hardware inventory.", "Le panneau a renvoyé un inventaire matériel non valide.", "Das Panel hat eine ungültige Hardwareliste zurückgegeben.", "El panel devolvió un inventario de hardware no válido."],
  "De controller kon de hardware van dit paneel niet uitlezen.": ["The controller could not read this panel’s hardware.", "Le contrôleur n’a pas pu lire le matériel de ce panneau.", "Der Controller konnte die Hardware dieses Panels nicht auslesen.", "El controlador no pudo leer el hardware de este panel."],
  "Bevat ontwerpen, kleuren, eigen iconen, weerlocaties en Studio-instellingen.": ["Includes designs, colors, custom icons, weather locations, and Studio settings.", "Inclut les designs, les couleurs, les icônes personnalisées, les lieux météo et les réglages de Studio.", "Enthält Designs, Farben, eigene Symbole, Wetterorte und Studio-Einstellungen.", "Incluye diseños, colores, iconos personalizados, ubicaciones meteorológicas y ajustes de Studio."],
  "Paneelkoppelingen blijven actief. Panelen ontvangen wijzigingen zodra je het ontwerp plaatst.⟦8⟧": ["Panel pairings stay active. Panels receive changes when you deploy the design.⟦8⟧", "Les associations des panneaux restent actives. Les panneaux reçoivent les modifications lors du déploiement.⟦8⟧", "Panel-Kopplungen bleiben aktiv. Die Panels erhalten Änderungen, wenn du das Design überträgst.⟦8⟧", "Las vinculaciones siguen activas. Los paneles reciben los cambios al aplicar el diseño.⟦8⟧"],
  "Gebruik de MQTT-integratie van Home Assistant voor schermwaarden en knopacties.": ["Use the Home Assistant MQTT integration for display values and button actions.", "Utilisez l’intégration MQTT de Home Assistant pour les valeurs à l’écran et les actions des boutons.", "Nutze die MQTT-Integration von Home Assistant für Anzeigewerte und Tastenaktionen.", "Usa la integración MQTT de Home Assistant para mostrar valores y ejecutar acciones de botón."],
  "Verbind eerst de MQTT-integratie van Home Assistant met een broker.": ["Connect the Home Assistant MQTT integration to a broker first.", "Connectez d’abord l’intégration MQTT de Home Assistant à un broker.", "Verbinde zuerst die MQTT-Integration von Home Assistant mit einem Broker.", "Conecta primero la integración MQTT de Home Assistant a un bróker."],
  "Integraties in Home Assistant": ["Integrations in Home Assistant", "Intégrations dans Home Assistant", "Integrationen in Home Assistant", "Integraciones en Home Assistant"],
  "PIN-scherm": ["PIN screen", "Écran PIN", "PIN-Bildschirm", "Pantalla de PIN"],
  "Schermtekst": ["Prompt text", "Texte de saisie", "Eingabeaufforderung", "Texto de entrada"],
  "Voer je pincode in": ["Enter your PIN", "Saisissez votre code PIN", "PIN eingeben", "Introduce tu PIN"],
  "Pincode": ["PIN", "Code PIN", "PIN", "PIN"],
  "Lengte": ["Length", "Longueur", "Länge", "Longitud"],
  "Pincode toevoegen": ["Add PIN", "Ajouter un code PIN", "PIN hinzufügen", "Añadir PIN"],
  "Gebruik dezelfde pincodes voor de beveiligde verbindingen van dit paneel.": ["Use these PINs for the protected connections on this panel.", "Utilisez ces codes PIN pour les liaisons protégées de ce panneau.", "Diese PINs gelten für die geschützten Verbindungen auf diesem Panel.", "Usa estos PIN para las conexiones protegidas de este panel."],
  "Gebruik 3 tot 6 cijfers. Laat een ingestelde pincode leeg om die te behouden. Plaats het ontwerp opnieuw na een wijziging.": ["Use 3 to 6 digits. Leave a saved PIN blank to keep it. Deploy the design again after changes.", "Utilisez de 3 à 6 chiffres. Laissez vide un PIN déjà configuré pour le conserver. Redéployez après une modification.", "Verwende 3 bis 6 Ziffern. Lass eine gespeicherte PIN leer, um sie beizubehalten. Übertrage das Design nach Änderungen erneut.", "Usa de 3 a 6 dígitos. Deja en blanco un PIN guardado para conservarlo. Vuelve a aplicar el diseño tras los cambios."],
  "Gebruik maximaal 80 UTF-8-bytes voor de schermtekst.": ["Use up to 80 UTF-8 bytes for the prompt text.", "Utilisez au maximum 80 octets UTF-8 pour le texte.", "Verwende höchstens 80 UTF-8-Bytes für die Eingabeaufforderung.", "Usa hasta 80 bytes UTF-8 para el texto de entrada."],
  "Vul een naam van maximaal 48 UTF-8-bytes in.": ["Enter a name of up to 48 UTF-8 bytes.", "Saisissez un nom de 48 octets UTF-8 maximum.", "Gib einen Namen mit höchstens 48 UTF-8-Bytes ein.", "Introduce un nombre de hasta 48 bytes UTF-8."],
  "Gebruik een pincode van 3 tot 6 cijfers.": ["Use a 3 to 6 digit PIN.", "Utilisez un code PIN de 3 à 6 chiffres.", "Verwende eine PIN mit 3 bis 6 Ziffern.", "Usa un PIN de 3 a 6 dígitos."],
  "Elke pincode moet uniek zijn op dit paneel.": ["Each PIN on this panel must be unique.", "Chaque code PIN doit être unique sur ce panneau.", "Jede PIN auf diesem Panel muss eindeutig sein.", "Cada PIN de este panel debe ser único."],
  "Gebruik maximaal acht pincodes per paneel.": ["Use up to eight PINs per panel.", "Utilisez huit codes PIN maximum par panneau.", "Verwende höchstens acht PINs pro Panel.", "Usa hasta ocho PIN por panel."],
};
if(typeof module==='object'&&module.exports)module.exports=StudioMessages;
