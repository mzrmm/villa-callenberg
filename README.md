# Villa Callenberg

Begehbare 3D-Rekonstruktion einer Villa, die 1904 für Sonnenberg bei Wiesbaden entworfen wurde. Dazu gehört ein gerenderter Film.

**[Villa im Browser öffnen / Open the villa in the browser](https://mzrmm.github.io/villa-callenberg/)** (lädt rund 14 MB, danach 7 MB im Hintergrund / loads about 14 MB, then 7 MB in the background)

*English version below.*

## Inhalt

- `index.html`: interaktive Seite. Man geht durch den Garten und vier eingerichtete Geschosse, springt über den Grundriss von Raum zu Raum und sieht, was belegt und was ergänzt ist. Deutsch und Englisch.
- [`film/villa-callenberg-rundgang.mp4`](film/villa-callenberg-rundgang.mp4): Rundgang als Film, 1:55 Minuten, Full HD, ohne Ton. GitHub zeigt Dateien dieser Größe nicht im Browser an, bitte herunterladen.

## Seite lokal starten

Auf dem eigenen Rechner braucht die Seite einen Webserver, ein Doppelklick auf `index.html` genügt nicht. Im heruntergeladenen Ordner:

```
python3 -m http.server 8000
```

Danach <http://localhost:8000> öffnen. Beim Start werden rund 14 MB geladen, danach 7 MB im Hintergrund.

## Was belegt ist

Das Haus folgt sechs Entwurfsblättern von 1904 im Maßstab 1:100. Dachziegel, Farben, Vordach, Mauer und die beiden großen Nadelbäume folgen späteren Fotos. Einrichtung, Oberflächen im Haus, Garten und Nachbarhäuser sind ergänzt. Einzelheiten stehen auf der Seite unter „Pläne, Fotos, Annahmen“.

## Fremde Bestandteile

- Texturen, Himmel und einige Möbel: [Poly Haven](https://polyhaven.com), CC0
- [three.js](https://threejs.org), [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) und [meshoptimizer](https://github.com/zeux/meshoptimizer), MIT-Lizenz, Lizenztexte in `vendor/`

---

## English

A walkable 3D reconstruction of a villa designed in 1904 for Sonnenberg near Wiesbaden, with a rendered film.

- `index.html`: the interactive page. Walk through the garden and four furnished floors, jump between rooms on the floor plan, and see what is documented and what is added. German and English.
- [`film/villa-callenberg-rundgang.mp4`](film/villa-callenberg-rundgang.mp4): the tour as a film, 1:55 minutes, Full HD, no sound. GitHub does not preview files of this size, so please download it.

To run the page on your own computer you need a web server; double-clicking `index.html` is not enough. Run `python3 -m http.server 8000` in the downloaded folder and open <http://localhost:8000>. About 14 MB load at the start, then 7 MB in the background.

The house follows six design sheets from 1904 at a scale of 1:100. Roof tiles, colours, entrance canopy, wall and the two large conifers follow later photos. Furnishing, interior finishes, garden (including the dense shrubs beside the path) and neighbouring houses are added. The page explains this under "Plans, photos, assumptions".

Textures, sky and some furniture are from [Poly Haven](https://polyhaven.com) (CC0). [three.js](https://threejs.org), [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) and [meshoptimizer](https://github.com/zeux/meshoptimizer) are under the MIT licence; see `vendor/`.
