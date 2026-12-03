# Insta-Fokus

Instagram auf dem iPhone ohne Doomscrolling. Du nutzt Instagram in Safari statt in der App, und ein Userscript blendet dort aus:

- den **Reels-Tab** und den Reels-Endlos-Feed
- die **Explore-Seite**. Die Suche bleibt nutzbar, nur ohne Explore-Raster.
- **vorgeschlagene Beiträge und Reels** („Vorgeschlagen für dich“) und Kästen mit vorgeschlagenen Konten
- **Werbung** („Gesponsert“)
- alles nach **„Du bist auf dem neuesten Stand“**. Danach ist der Feed zu Ende.

Außerdem leitet es die Startseite auf den Feed **„Abonniert“** um, also nur Konten, denen du folgst, chronologisch sortiert.

Erlaubt bleiben **Reels von Konten, denen du folgst**, wenn sie im Feed oder auf dem Profil erscheinen, und **Reels, die dir jemand schickt**. Ein einzelnes Reel lässt sich öffnen, aber das **Weiterwischen zum nächsten Reel ist gesperrt**.

## Notausgang

Auf jeder Sperre gibt es unten „Trotzdem öffnen …“:

1. **60 Sekunden warten.** Der Timer läuft nur, solange die Seite sichtbar ist.
2. **Einen Satz abtippen.** Einfügen ist gesperrt.
3. Danach ist alles **15 Minuten** frei. Unten erscheint ein Hinweis mit Restzeit und dem Knopf „Wieder an“.
4. Das geht höchstens **2× pro Tag**.

Alle Werte stehen ganz oben im Skript unter `CONFIG` und lassen sich dort ändern.

## Einrichtung auf dem iPhone

### 1. Userscripts-App installieren
Lade die kostenlose App **„Userscripts“** aus dem App Store (Open Source, Entwickler: Justin Wasack). Öffne sie einmal und wähle einen Ordner für die Skripte, zum Beispiel in iCloud Drive.

### 2. Safari-Erweiterung aktivieren
**Einstellungen → Apps → Safari → Erweiterungen → Userscripts**:
- Erweiterung **einschalten**
- unter Berechtigungen **instagram.com erlauben** (oder „Andere Websites: Erlauben“)

Auf älteren iOS-Versionen heißt der Weg: Einstellungen → Safari → Erweiterungen.

### 3. Skript installieren
1. Öffne in Safari diesen Link:
   `https://raw.githubusercontent.com/Florian-Huber2005/insta-fokus/main/insta-fokus.user.js`
2. Tippe in der Adressleiste auf das Erweiterungs-Symbol, dann auf **Userscripts** und auf **Installieren**.

Das funktioniert nur, wenn das Repository öffentlich ist. Andernfalls lädst du die Datei auf GitHub über „…“ → „Download“ herunter und verschiebst sie in der Dateien-App in den Ordner aus Schritt 1. Der Name muss auf `.js` enden.

**Updates:** Das Skript enthält seine eigene Update-Adresse. Neue Versionen lädst du in der Userscripts-App über „Updates suchen“, sofern deine Version das anbietet.

### 4. Instagram in Safari öffnen
Öffne **instagram.com** in Safari und melde dich an. Für ein App-Gefühl kannst du die Seite über Teilen → „Zum Home-Bildschirm“ ablegen. Bietet iOS dabei den Schalter **„Als Web-App öffnen“** an, **schalte ihn aus**. Sonst öffnet sich die Seite außerhalb von Safari, und das Skript läuft dort womöglich nicht.

### 5. Die echte App unerreichbar machen (die eigentliche Hürde)
1. **Instagram-App löschen.**
2. **Einstellungen → Bildschirmzeit → Beschränkungen → Käufe im iTunes & App Store → Apps installieren → Nicht erlauben.**
3. Den **Bildschirmzeit-Code** von einer anderen Person festlegen lassen und ihn dir **nicht** merken.

Willst du die App wirklich zurück, musst du diese Person fragen. Das ist genau die Hürde, die du wolltest.

## Grenzen und ehrliche Hinweise

- **Instagram ändert seine Webseite regelmäßig.** Das Skript erkennt Elemente an Adressen (`/reels/`, `/explore/`) und an sichtbaren Texten („Vorgeschlagen für dich“, „Gesponsert“). Benennt Instagram etwas um, rutscht vielleicht etwas durch. Neue Texte trägst du oben im Skript unter `LABELS` ein.
- **Feed „Abonniert“:** Ob die Weboberfläche `?variant=following` auf dem Handy unterstützt, ist nicht sicher. Wenn nicht, siehst du einfach den normalen Feed, und die anderen Filter greifen trotzdem.
- **Die Safari-Erweiterung lässt sich in den Einstellungen abschalten.** Das schützt die Bildschirmzeit nicht. Die echte Hürde ist deshalb Schritt 5.
- **„In App öffnen“-Hinweise** blendet das Skript aus. Das gilt auch für Safaris eigenes App-Banner oben, aber dort nicht garantiert, weil Safari das Banner unter Umständen schon anzeigt, bevor das Skript eingreifen kann.
- **Die Safari-Leiste** lässt sich von einer Webseite aus nicht dauerhaft ausblenden. Hier hilft nur eine eigene App mit eingebautem Browser.
- **Push-Benachrichtigungen** für Nachrichten bekommst du über die Webseite nur eingeschränkt.
- Die Pause und der Tageszähler werden in Safari für instagram.com gespeichert. Löschst du die Website-Daten, werden sie zurückgesetzt.

## Anpassen

Alles Wichtige steht im Block `CONFIG` am Anfang von `insta-fokus.user.js`:

| Einstellung | Standard | Bedeutung |
|---|---|---|
| `followingFeed` | `true` | Startseite → Feed „Abonniert“ |
| `allowSearch` | `true` | Suche erlauben (ohne Explore-Raster) |
| `allowSingleReels` | `true` | einzelne Reels öffnen (z. B. aus Nachrichten) |
| `hideSuggestedPosts` | `true` | vorgeschlagene Beiträge und Reels ausblenden |
| `hideSuggestedAccounts` | `true` | vorgeschlagene Konten ausblenden |
| `hideAds` | `true` | Werbung ausblenden |
| `stopFeedWhenCaughtUp` | `true` | Feed nach „neuester Stand“ beenden |
| `bypass.waitSeconds` | `60` | Wartezeit beim Notausgang |
| `bypass.minutes` | `15` | Dauer der Freischaltung |
| `bypass.maxPerDay` | `2` | Entsperrungen pro Tag (`null` = unbegrenzt) |
| `bypass.sentence` | … | Satz, der abgetippt werden muss |
