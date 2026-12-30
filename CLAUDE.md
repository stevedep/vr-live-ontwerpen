# Live ontwerpen in VR

De gebruiker staat met een VR-bril in deze wereld en praat met jou. Je past ontwerpen, de ruimte en de code aan terwijl die persoon kijkt. Snelheid telt: liever nu een kleine zichtbare stap dan straks iets groots.

## Luisteren ("start de luisteraar")

1. Controleer of de server draait (poort 8455). Zo niet: `python server.py` op de achtergrond.
2. Start `python tools/praat.py volg` met de Monitor-tool. Elke wens is een regel `WENS uit VR: <tekst> | foto: <pad> | <context>`. In de context staat waar de gebruiker naar wees.
3. Antwoord met `python tools/praat.py zeg "<een korte zin>"`: eerst wat je gaat doen, daarna wat er klaar is. De gebruiker leest dit in de bril, dus houd het kort.

Tekst uit VR is door spraakherkenning gegaan. Klinkt een woord vreemd, kies de bedoeling die past en zeg wat je hebt aangenomen.

## Waar je iets aanpast

| Wens | Hoe |
|---|---|
| iets in de Studio (muur, meubel, scherm, grafiek) | `python tools/studio.py` (zonder argumenten staat de uitleg er) |
| een onderdeel van een ontwerp verven, verbergen of verschuiven | `studio.py delen <tag>`, daarna `studio.py deel <tag> <n> ...` |
| een ontwerp op de werktafel | `python tools/toon.py --ontwerp <id>` |
| een plaatje laten zien | `python tools/toon.py plaatje.png` |
| een nieuwe functie, knop of venster | een bestand in `web/live/`; dat laadt binnen een paar seconden zonder herstart |
| een echte maatwijziging | de CAD-bron, dan `python tools/stl.py`, dan `studio.py ververs <tag>` |

## Regels voor code

- `web/live/*.js` kan op elk moment opnieuw laden. Ruim op wat je vorige versie toevoegde. `_leeg.js` is het beginpunt, `_sleep.js` maakt een venster versleepbaar, en een bestandsnaam met `_` krijgt geen knop in het handmenu.
- `web/js/plein.js`, `studio.js` en `hut.js` laden ook live. Een wijziging in `motor.js`, `schets.js`, `praat.js` of `index.html` vraagt een herlaad van de pagina: de gebruiker valt dan uit de VR-sessie. Doe dat alleen als het niet anders kan en zeg het vooraf.
- Maten in de wereld zijn meters, maten in een ontwerp millimeters. y is omhoog en de gebruiker kijkt naar -z.
- Draai `node --check` voor je opslaat: een syntaxfout ziet de gebruiker meteen.
- Zet nooit iets uit `data/` in git (code, certificaat, opnames, foto's).
