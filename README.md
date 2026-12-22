# Druckvorstufe-Werkzeuge

Kleine Web-Werkzeuge für die Druckvorstufe im Bogenoffset. Sie laufen komplett im Browser und brauchen keine Installation,
keinen Server-Dienst und keine Bibliotheken. Die Oberfläche ist deutsch.

*English: browser-only tools for offset prepress. The gang-run optimiser spreads jobs of different sizes and quantities over
press forms at the lowest cost (plates, makeready, paper, press time) and checks the job PDFs (TrimBox/BleedBox) against an
Excel job list. German UI, no dependencies, MIT licence.*

## Sammelform-Optimierer (`sammelform.html`)

Verteilt mehrere Aufträge (gleiche oder gemischte Endformate, unterschiedliche Auflagen) so auf Sammelformen, dass Platten,
Rüsten, Papier und Druckzeit zusammen am günstigsten sind. Jeder Auftrag bekommt mindestens seine Auflage.

- **Varianten nach Anzahl Formen** mit Kosten (Platten, Papier, Rüsten, Druck), Überdruck und Bogenbedarf inkl. Zuschuss
- **Grafik je Form** mit Nutzen, Positionsnummern, Kopf-Markierung, Farbkontrollstreifen, Greiferkante und Laufrichtung
- **Farbkontrollstreifen** an Greifer- oder Hinterkante oder „frei“ (bester Platz, auch zwischen Nutzenreihen), beschränkt auf
  einen einstellbaren Bereich ab Greiferkante (z. B. vordere zwei Drittel)
- **Beschnitt je Endformat** getrennt nach Kopf, Fuß und Seite: zugleich Zugabe auf dem Bogen und Mindest-Beschnitt der PDF
- **Gruppen:** nur Aufträge mit gleichem Papier/gleicher Gruppe und gleicher Farbigkeit kommen auf eine Form; „allein“ = eigene Form
- **Überdruck-Grenze** in Prozent je Auftrag, Laufrichtung je Auftrag, Steg, Ränder
- **Excel-Auftragsliste** (.xlsx/.csv) mit automatischer Spaltenerkennung; **PDFs** werden über den Dateinamen zugeordnet und
  geprüft (Endformat = TrimBox, Beschnitt je Kante aus der BleedBox, Drehung, Seitenzahl)
- **Zuordnungsliste** je Form (Position, Auftrag, PDF, Lage, Koordinaten) als Tabelle und CSV für die Montage im eigenen
  Ausschießprogramm
- **Maschinen-Vorlagen** und **Hausformate** zentral als JSON-Datei auf dem Webserver oder lokal im Browser

Gerechnet wird mit einer Heuristik: Aufträge nach Auflage sortiert, zusammenhängende Gruppen je Form, dynamische Programmierung
über die Aufteilung, Guillotine-Packen bei gemischten Formaten. Das Ergebnis ist gut, aber nicht garantiert optimal. Ein Auftrag
wird nicht auf mehrere Formen verteilt.

Ausschießen, Falzbogen, Schneidfolge und die Druck-PDF macht das Werkzeug bewusst **nicht** – dafür gibt es Ausschießprogramme.
Es liefert den Plan, die Prüfung und die Zuordnung.

## Nutzenrechner (`nutzenrechner.html`)

Wie viele Nutzen eines Endformats passen auf einen Druckbogen (ungedreht, gedreht, gemischt), mit Beschnitt, Steg, Rändern,
Farbkontrollstreifen, Laufrichtung und Bogenbedarf.

## Benutzen

- **Lokal:** Ordner herunterladen und `index.html` im Browser öffnen. Alles funktioniert, nur zentrale Vorlagen
  (`maschinen.json`, `formate.json`) werden ohne Webserver nicht geladen.
- **Für mehrere Arbeitsplätze:** die Dateien auf einen vorhandenen Webserver legen (nginx, Apache …). Anleitung: [INSTALL.md](INSTALL.md).

Excel-Listen und PDFs werden nur im Browser gelesen und nirgends hochgeladen. Eingaben bleiben im Browser des Arbeitsplatzes.

**Selbsttest:** `sammelform.html#selftest` bzw. `nutzenrechner.html#selftest` im Browser öffnen.

Entwickelt und getestet mit Firefox. Benötigt `DecompressionStream` (zum Lesen von .xlsx und komprimierten PDFs), das alle
aktuellen Browser können.

## Lizenz

MIT – siehe [LICENSE](LICENSE). Keine Gewähr: Ergebnisse vor dem Druck prüfen.
