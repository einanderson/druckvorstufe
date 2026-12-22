# Druckvorstufe-Werkzeuge – Installation auf dem Webserver

Die Werkzeuge sind **statische Dateien** (HTML, JavaScript, JSON). Es gibt keinen eigenen Dienst, keine Datenbank, keine
Laufzeitumgebung und keine Pakete – der vorhandene Webserver liefert die Dateien nur aus. Gerechnet wird im Browser.

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Startseite mit Links zu den Werkzeugen |
| `sammelform.html` | Sammelform-Optimierer |
| `nutzenrechner.html` | Nutzenrechner |
| `maschinen.js` | gemeinsame Maschinen-Vorlagen (wird von beiden Werkzeugen geladen) |
| `xlsx.js`, `pdfinfo.js` | Lesen von Excel-Auftragslisten und PDF-Seitenrahmen im Browser (Sammelform-Optimierer) |
| `maschinen.json` | **zentrale Maschinen-Vorlagen** – nur auf dem Server, im Betrieb gepflegt (nicht im Git-Repo) |
| `formate.json` | **zentraler Beschnitt je Endformat** (Kopf/Fuß/Seite) – nur auf dem Server, im Betrieb gepflegt (nicht im Git-Repo) |
| `maschinen.beispiel.json`, `formate.beispiel.json` | Beispiele für den Aufbau (werden nicht geladen) |
| `README.md`, `INSTALL.md`, `LICENSE` | Beschreibung, Anleitung, Lizenz (`.md` werden nicht ausgeliefert) |

## Installation per Git (empfohlen)

1. Holen und die zentralen Vorlagen anlegen (leer; die Werkzeuge laufen auch ohne Einträge):
   ```
   git clone https://github.com/einanderson/druckvorstufe.git /var/www/druckvorstufe
   cd /var/www/druckvorstufe
   echo '{"maschinen": []}' > maschinen.json
   echo '{"formate": []}' > formate.json
   ```
2. Rechte und Webserver wie unten (Schritte 2 und 3 der Installation ohne Git).

Wer eine eigene, private Kopie (Fork) mit Änderungen holt: auf dem Server einen SSH-Schlüssel ohne Schreibrecht als „Deploy key“
im Repo eintragen und per SSH klonen.

**Update:** `cd /var/www/druckvorstufe && git pull`. `maschinen.json` und `formate.json` stehen in `.gitignore` – ein Update
überschreibt sie nie. Danach die Seite im Browser neu laden.

Ohne Git auf dem Server: auf GitHub „Code → Download ZIP“ (oder `git archive -o druckvorstufe.zip HEAD`), das ZIP auf den Server
kopieren und dort entpacken (enthält die beiden Vorlagedateien ebenfalls nicht).

## Installation ohne Git

1. Verzeichnis auf dem Server anlegen, z. B. `/var/www/druckvorstufe`, und die Dateien oben hineinkopieren
   (z. B. `rsync -av index.html sammelform.html nutzenrechner.html maschinen.js xlsx.js pdfinfo.js server:/var/www/druckvorstufe/`)
   und dort `maschinen.json` / `formate.json` anlegen wie in Schritt 1 oben.
2. Rechte: lesbar für den Webserver, schreibbar nur für den, der die Vorlagen pflegt, z. B.
   `chown -R root:www-data /var/www/druckvorstufe && chmod -R u=rwX,g=rX,o= /var/www/druckvorstufe`.
3. Den Webserver das Verzeichnis ausliefern lassen (Beispiele unten). Aufruf dann z. B. `http://<server>/druckvorstufe/`.

Bei einem Update nur die geänderten Dateien kopieren – **`maschinen.json` und `formate.json` dabei nicht überschreiben**, sonst
sind die gepflegten Vorlagen weg.

### nginx

```nginx
location /druckvorstufe/ {
    alias /var/www/druckvorstufe/;
    index index.html;
    # immer beim Server nachfragen, damit Updates und neue Vorlagen sofort ankommen (Antwort meist 304, also billig)
    add_header Cache-Control "no-cache";
    # nur lesen; versteckte Dateien (.git, .gitignore), Beispiele und Doku nicht ausliefern
    limit_except GET HEAD { deny all; }
    location ~ (^|/)\.|\.beispiel\.json$|\.md$ { deny all; }
}
```

`maschinen.json`/`formate.json` werden als `application/json` ausgeliefert, wenn `mime.types` eingebunden ist (Standard).

### Apache

```apache
Alias /druckvorstufe /var/www/druckvorstufe
# das Git-Verzeichnis nie ausliefern
RedirectMatch 404 "^/druckvorstufe/\.git"
<Directory /var/www/druckvorstufe>
    Options -Indexes
    AllowOverride None
    Require all granted
    DirectoryIndex index.html
    Header set Cache-Control "no-cache"
    # versteckte Dateien (.gitignore), Beispiele und Doku nicht ausliefern
    <FilesMatch "^\.|\.beispiel\.json$|\.md$">
        Require all denied
    </FilesMatch>
</Directory>
```

`Header` braucht `mod_headers` (`a2enmod headers`), `RedirectMatch` braucht `mod_alias` (Standard). Wer nur aus dem eigenen Netz zugreifen soll: `Require ip 192.168.0.0/16`
(bzw. in nginx `allow`/`deny`) statt `Require all granted`.

## Maschinen-Vorlagen pflegen

- `maschinen.json` enthält die Liste `"maschinen"`; jeder Eintrag hat `name` und `values` (Aufbau siehe `maschinen.beispiel.json`).
- Am einfachsten: im Werkzeug die Maschine einstellen → **„Als Vorlage kopieren“** → Namen eingeben → den erzeugten Eintrag in
  `maschinen.json` in die Liste einfügen (Einträge mit Komma trennen). Nach dem Speichern sehen alle die Vorlage beim nächsten
  Laden der Seite.
- Prüfen, ob die Datei gültig ist: `python3 -m json.tool maschinen.json`. Bei einem Fehler zeigt das Werkzeug unter der
  Maschinen-Auswahl „maschinen.json ist fehlerhaft“ und rechnet ohne zentrale Vorlagen weiter.
- Erlaubte Felder in `values`: `sheetW`, `sheetH`, `sheetGrain` (`"w"` = Laufrichtung parallel zur Bogenbreite, `"h"` = zur Höhe),
  `mGripper`, `mTail`, `mLeft`, `mRight`, `strip` (`"none"`, `"front"`, `"gripper"`, `"tail"`), `stripH`, `stripGap`, `stripZone`
  (% der Bogenhöhe ab Greiferkante), `platePrice`, `makeready`, `wastePct`, `wasteFix`, `pressRate` (Druck € je 1000 Bogen).
  Maße in mm, Preise in €.
  Andere Felder werden ignoriert; ein Feld darf fehlen (bleibt dann wie eingestellt).

## Beschnitt je Endformat pflegen (`formate.json`)

- Liste `"formate"`, je Eintrag `breite`, `hoehe` (Endformat in mm, so wie es in der Auftragsliste steht – hoch und quer sind
  verschiedene Einträge), `kopf`, `fuss`, `seite` (mm), optional `name`. Aufbau siehe `formate.beispiel.json`.
- Bedeutung: Mindest-Beschnitt der PDF an der jeweiligen Kante (Kopf = obere Kante, wie die PDF sie zeigt) und zugleich die
  Zugabe um den Nutzen auf dem Bogen. Endformate ohne Eintrag bekommen den „Standard-Beschnitt rundum“.
- Am einfachsten: im Sammelform-Optimierer unter „Beschnitt je Endformat“ eintragen → „Als Vorlage kopieren“ → Inhalt als
  ganze `formate.json` speichern. Eigene Einträge im Browser ersetzen einen zentralen Eintrag gleicher Größe.

## Excel und PDFs

- Excel-Auftragslisten (.xlsx; altes .xls bitte als .xlsx speichern) und PDFs werden **nur im Browser** gelesen; nichts wird
  auf den Server hochgeladen, es gibt also keine Größenbegrenzung und keine Ablage auf dem Server.
- Gelesen wird aus den PDFs nur, was zur Prüfung nötig ist: Seitenzahl, TrimBox, BleedBox, MediaBox, Drehung.

## Was wo gespeichert wird

- **Zentral (Server):** die Maschinen-Vorlagen (`maschinen.json`) und der Beschnitt je Endformat (`formate.json`).
- **Im Browser des Arbeitsplatzes:** die letzten Eingaben je Werkzeug (inkl. Auftragsliste mit PDF-Dateinamen), selbst
  gespeicherte Maschinen („Speichern …“) und eigene Beschnitt-Einträge. Geladene PDFs nicht – nach dem Neuladen der Seite erneut wählen.
  Andere Kollegen sehen sie nicht. Die Werkzeuge senden nichts an den Server.

## Ohne Server

Die HTML-Dateien lassen sich auch lokal per Doppelklick öffnen (alle Dateien im selben Ordner). Dann fehlen nur die zentralen
Vorlagen, weil Browser lokale Dateien nicht nachladen.
