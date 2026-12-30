"""De pc-kant van "Praat met Claude". Draaien met een python waarin faster-whisper staat (zie requirements-spraak.txt).

  python tools/praat.py volg          wacht op wensen uit de headset; een regel per wens (voor de Monitor-tool van Claude Code)
  python tools/praat.py zeg "tekst"   een kort bericht terug, zichtbaar in VR

VR_TAAL (standaard nl) en VR_WHISPER (standaard medium) kiezen taal en spraakmodel; alles draait op je eigen pc.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

DATA = Path(os.environ.get("VR_DATA", Path(__file__).resolve().parent.parent / "data"))
INBOX, GESPREK = DATA / "inbox", DATA / "gesprek.json"
_model = None


def laad_model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        _model = WhisperModel(os.environ.get("VR_WHISPER", "medium"), device="cpu", compute_type="int8")


def transcribeer(pad):
    try:
        import numpy as np
        laad_model()
        ffmpeg = shutil.which("ffmpeg") or "ffmpeg"
        ruw = subprocess.run([ffmpeg, "-v", "error", "-i", str(pad), "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                             capture_output=True, check=True).stdout
        seg, _ = _model.transcribe(np.frombuffer(ruw, dtype=np.float32), language=os.environ.get("VR_TAAL", "nl"), vad_filter=True)
        return " ".join(s.text.strip() for s in seg).strip() or "(niets verstaan)"
    except Exception as e:  # noqa: BLE001 - het geluidsbestand blijft dan bewaard
        return f"(uitschrijven mislukt: {e})"


def zeg(wie, tekst):
    try:
        d = json.loads(GESPREK.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = []
    DATA.mkdir(parents=True, exist_ok=True)
    GESPREK.write_text(json.dumps((d + [{"wie": wie, "tekst": tekst}])[-20:], ensure_ascii=False, indent=1), encoding="utf-8")


def volg():
    sys.stdout.reconfigure(encoding="utf-8")   # anders komen é en ë als rommel aan
    INBOX.mkdir(parents=True, exist_ok=True)
    klaar = INBOX / "gehoord"
    klaar.mkdir(exist_ok=True)
    try:                      # het spraakmodel vast laden: anders betaalt de eerste wens dat
        laad_model()
    except Exception:  # noqa: BLE001 - transcribeer() meldt de fout later
        pass
    while True:
        (DATA / "luistert.json").write_text(str(time.time()))
        for f in sorted(INBOX.glob("*.json")):
            b = json.loads(f.read_text(encoding="utf-8"))
            tekst = b.get("tekst") or transcribeer(INBOX / b["audio"])
            zeg("jij", tekst)
            klaar.mkdir(exist_ok=True)
            for x in INBOX.glob(f.stem + ".*"):
                x.replace(klaar / x.name)
            extra = "".join([f" | foto: {klaar / b['foto']}" if b.get("foto") else "",
                             f" | {json.dumps(b['context'])}" if b.get("context") else ""])
            print(f"WENS uit VR: {tekst}{extra}", flush=True)
        time.sleep(0.5)


if __name__ == "__main__":
    opdracht = sys.argv[1] if len(sys.argv) > 1 else ""
    if opdracht == "volg":
        volg()
    elif opdracht == "zeg":
        zeg("claude", sys.argv[2])
    else:
        sys.exit(__doc__)
