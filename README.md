# Live ontwerpen in VR met Claude

**Talk to Claude while you stand inside your own 3D design.** A WebXR world for the Meta Quest (or any WebXR headset), connected to a Claude Code session on your own pc. [English summary below](#english).

**▶ [Bekijk de video: Claude bouwt nu in 3D. Ik ga erin staan.](https://www.youtube.com/watch?v=mH6L_7T8NTk)** (6 minuten, Nederlands gesproken / Dutch, with Dutch subtitles)

Je staat met een VR-bril in je ontwerp, zegt wat er anders moet, en Claude past het aan terwijl je kijkt. Niet alleen het 3D-model: ook de VR-omgeving zelf. Vraag om een knop, een meetlint of een ander handmenu, en het staat er zonder dat je de bril afzet.

![De Pi-behuizing op de werktafel, met het handmenu](docs/ontwerpen.png)

![De Studio met de behuizing, vijf keer vergroot](docs/studio.png)

## Hoe het werkt

```
 VR-bril (browser)                    je eigen pc                       Claude Code
 ─────────────────                    ───────────                       ───────────
 knop inhouden, praten  ── https ──►  server.py  ──►  data/inbox/  ──►  tools/praat.py volg
                                                                        (spraak wordt tekst, lokaal met Whisper)
 beeld verandert        ◄── versie ─  web/live/*.js, data/studio.json ◄──  past bestanden aan
                                      ontwerpen/*.json
```

De pagina kijkt telkens of er bestanden zijn veranderd en laadt alleen die opnieuw. Je blijft dus in de sessie. Er is geen aparte API-sleutel nodig: Claude is de Claude Code-sessie die je op je pc hebt openstaan.

Er zijn vier ruimtes:

| Ruimte | Wat je er doet |
|---|---|
| Plein | beginpunt met poorten naar de rest |
| Studio | lege zwarte ruimte: muren, schermen en meubels tekenen, ontwerpen op ware grootte of vergroot neerzetten |
| Ontwerpen | werktafel: een 3D-model uit elkaar halen, opmeten, er iets bij tekenen en een spraaknotitie op een plek achterlaten |
| Regenhut | even zitten |

## Beginnen

Nodig: Python 3.10 of nieuwer, een VR-bril met WebXR (gemaakt en gebruikt met een Quest 2) en [Claude Code](https://claude.com/claude-code). Voor spraak ook [ffmpeg](https://ffmpeg.org).

```
pip install -r requirements.txt
pip install -r requirements-spraak.txt      # alleen voor praten; getypte wensen werken zonder
python server.py
```

1. De server toont het adres, bijvoorbeeld `https://<ip-van-je-pc>:8455`. Open dat in de browser van de bril, op hetzelfde wifi-netwerk.
2. De browser waarschuwt voor het certificaat. Dat klopt: de server maakt zelf een certificaat, omdat WebXR alleen op https werkt.
3. Vul de code van zes cijfers in. Die staat in `data/.code`.
4. Kies **Start in VR**. Zonder bril kun je met **Kijk op het scherm** op de pc rondkijken.

Komt de bril er niet op, laat dan poort 8455 door in de firewall van je pc, alleen voor je privénetwerk.

## Claude laten luisteren

Open Claude Code in deze map en zeg: *"start de luisteraar"*. In [CLAUDE.md](CLAUDE.md) staat wat Claude dan doet. Houd in VR de rechtertrigger ingedrukt terwijl je naar de vloer of in het niets wijst, zeg wat je wilt en laat los. Een schermafbeelding en de plek waar je naar wees gaan mee. Op de pc houd je de toets P ingedrukt.

Voorbeelden:

- "Zet de Pi-behuizing voor me neer, tien keer zo groot."
- "Haal het deksel eraf en maak de kast groen."
- "Ik wil een knop waarmee ik het licht kan dimmen."

De eerste keer laadt Whisper het spraakmodel (standaard `medium`). Met `VR_WHISPER=small` gaat het sneller en met `VR_TAAL=en` praat je Engels.

## Je eigen ontwerp

Exporteer elk onderdeel als STL uit je CAD-programma en zet ze om:

```
python tools/stl.py mijn-kast kast.stl deksel.stl --titel "Mijn kast" --z-omhoog
```

Het staat daarna in **Ontwerpen**. Als voorbeeld zit er een behuizing voor een Raspberry Pi bij, waarvan de Pi, het deksel en de kast los te pakken zijn.

Vormen verplaatsen, verbergen en kleuren doet Claude meteen in VR. Een echte maatwijziging gebeurt in je CAD-bron; daarna zet je de STL opnieuw om.

## Wat staat waar

| Map | Inhoud |
|---|---|
| `server.py`, `stream.py` | https-server en het doorgeefluik naar Claude |
| `web/js/` | de VR-wereld (three.js, gewone scripts zonder bouwstap) |
| `web/live/` | losse functies die tijdens het gebruik bij komen of veranderen |
| `tools/` | wat Claude gebruikt: luisteren, antwoorden, studio, ontwerp tonen, STL omzetten |
| `ontwerpen/` | 3D-modellen |
| `test/` | schermafbeeldingen in een nagebootste Quest |
| `data/` | ontstaat vanzelf: code, certificaat, gesprek en opnames. Staat niet in git |

## Veiligheid

- Gebruik dit op je eigen netwerk en zet de poort niet open naar internet.
- Wie de code heeft, kan opdrachten geven aan de Claude-sessie op je pc. Laat Claude Code dus om toestemming vragen voor dingen die je niet wilt weggeven.
- Het venster **Claude aan het werk** toont wat de sessie in deze map doet. Bekende sleutelvormen worden onleesbaar gemaakt, maar let op als je je scherm deelt.
- Je stem wordt op je pc uitgeschreven. De tekst en foto's gaan daarna naar Claude, zoals alles in Claude Code.

## Testen

```
VR_HTTP=8480 python server.py
node --experimental-websocket test/shot.mjs                                    # elke ruimte, op de pc
VR=1 EVAL="$(cat test/studio.js)" node --experimental-websocket test/shot.mjs nu   # tekenen en pakken met een nagebootste Quest
```

De plaatjes komen in `shots/`. De test gebruikt Edge; met `BROWSER=<pad>` kies je een andere Chromium-browser.

## English

Live 3D design in VR with [Claude Code](https://claude.com/claude-code). You put on a headset, open a web page served by your own pc, hold the trigger and say what should change. Claude edits the 3D model, the room, or the code of the VR world itself, and the change appears while you are still standing in it.

- **No app, no build step:** plain WebXR with three.js, and a small Python server (aiohttp) with a self-signed certificate.
- **No separate API key:** your wishes go to the Claude Code session that is open on your pc.
- **Speech to text runs locally** with faster-whisper. Set `VR_TAAL=en` for English.
- **Bring your own design:** convert STL files with `python tools/stl.py my-case case.stl lid.stl --z-omhoog`. A Raspberry Pi enclosure is included as an example.
- **Start:** `pip install -r requirements.txt`, then `python server.py`, open the address it prints in the headset browser and enter the code from `data/.code`. Then open Claude Code in this folder and ask it to start the listener (see [CLAUDE.md](CLAUDE.md)).

Built and used with a Quest 2. The interface and the code comments are in Dutch. Use it on your own network only: anyone with the code can give instructions to your Claude session.

## Licentie

[MIT](LICENSE): je mag dit gebruiken, aanpassen en verspreiden, ook commercieel, zolang de licentietekst erbij blijft.

## Van anderen

Dit project bevat [three.js](https://threejs.org) en de [Immersive Web Emulation Runtime](https://github.com/meta-quest/immersive-web-emulation-runtime). Zie [THIRD-PARTY.md](THIRD-PARTY.md).
