# Timeline + Palette – wexC HS26, Gruppe 5

Workshop «Web Experience» (FHNW, HS26) bei Prof. Dierk König und Fabian Affolter.
Team: Larissa Tharshan, Elena Henrici.

Unsere Auswahlkomponente zeigt die Werke einer Künstler:in auf einem Zeitstrahl.
Ein Klick auf einen Punkt legt das Werk in eine Malerpalette. Im Hintergrund bleibt es
ein `<select multiple>`: Das versteckte Select hält die Auswahl, Zeitstrahl und Palette zeigen sie nur an.

## Starten

ES-Module brauchen einen lokalen Server. Im Hauptordner des Repos:

```
python -m http.server 8000
```

| Was | Adresse |
|---|---|
| App | http://localhost:8000/app/client/indexDev.html |
| Tests | http://localhost:8000/app/client/AllTests.html |
| Skizzen | http://localhost:8000/sketches/ |

Im Dev-Modus liegen die Daten nur im Speicher (`memoryDB.js`). Nach dem Neuladen ist alles wieder im Ausgangszustand.

## Bedienung

1. Im Workbench eine Künstler:in öffnen, z. B. Botticelli.
2. Beim Feld «Artist's Artworks» den Knopf **Werke auf der Timeline wählen** anklicken.
3. Im Dialog:
   - Punkt anklicken: Das Werk kommt in die Palette, nochmals anklicken nimmt es wieder heraus.
   - Werk einer anderen Künstler:in anklicken: Es wechselt beim Speichern zur aktuellen Künstler:in, weil ein Werk genau eine Künstler:in hat.
   - Werke aus «Noch nicht zugeordnet» oder aus der Palette auf eine Zeile ziehen: Das ändert die Künstler:in, nicht das Jahr.
   - Epoche wählen: Das Band zeigt die Zeitspanne, Künstler:innen anderer Epochen werden blass.
   - Palette drehen: mit ‹ ›, dem Mausrad oder den Pfeiltasten.
   - Andere Zeile anklicken: Der Dialog wählt nun für diese Künstler:in.
4. Das **×** (oder Escape) schliesst den Dialog und speichert, aber nur wenn sich etwas geändert hat.

## Aufbau

| Datei | Inhalt |
|---|---|
| `app/client/js/appProjectors.js` | Weiche: Für die Beziehung Artist → Artworks (auf der Seite der Künstler:in) kommt unsere Timeline, für alle anderen Beziehungen der Standard-Connector |
| `app/client/js/timelineConnection.js` | Die Komponente: FAB, Dialog, Zeitstrahl, Epochen, Palette, Speichern |
| `app/client/css/timeline.css` | Gestaltung der Komponente |
| `app/client/js/timelineConnectionTest.js` | Tests der Komponente (eingebunden über `allAppTests.js`) |
| `sketches/` | Die zwei Skizzen vor der App: Tabelle und Timeline, siehe `sketches/README.md` |
| `framework/` | Framework des Kurses, von uns nicht verändert |

So kommt die Timeline in die App:

```
indexDev.html         setProjectors(appProjectors)
  → workbenchProjector  fragt für jede Beziehung den Connector-Projektor
  → appProjectors.js    Artist → Artworks? Dann projectTimelineConnection(...)
  → timelineConnection.js  gibt wie jeder Connector [Beschriftung, Inhalt] zurück
```

## Entscheidungen

- **Jahre als Tabelle in der Komponente:** Die Kursdaten haben für Werke kein Jahr. Wir ändern die Daten nicht, darum stehen die Jahre in `ARTWORK_YEARS`.
- **Eine Beziehung:** Die Timeline gibt es für Artist → Artworks, weil Künstler:innen und Werke beide Jahreszahlen haben.
- **Ein RelationService pro Beziehung:** `DevRelationService` beginnt seine ID-Zählung bei jedem neuen Service mit der Anzahl Einträge. Das kann doppelte IDs ergeben. Wir verwenden deshalb pro Beziehung immer denselben Service.
- **Speichern wie im Kursbeispiel:** zuerst die alten Beziehungen entfernen, dann die neuen hinzufügen (ohne Transaktion).

## Hinweise

- Den Dialog öffnen und schliessen wir mit Invoker Commands (`commandfor`/`command`). Diese laufen nur in aktuellen Browsern.
- Auf Touch-Geräten öffnet Antippen den Tooltip eines Punkts, Ziehen funktioniert dort nicht zuverlässig.
- Design: Figma-Datei der Gruppe, Seite «Timeline v2».
