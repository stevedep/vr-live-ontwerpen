"""Iets in VR laten zien, in de wereld waar je nu bent.
  python tools/toon.py shots/nu.png                    een plaatje (png of jpg)
  python tools/toon.py --ontwerp pi-behuizing-v1        een 3D-ontwerp op de werktafel in Ontwerpen (id: zie studio.py ontwerpen)
"""
import json
import shutil
import sys
import time
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
if len(sys.argv) < 2:
    sys.exit(__doc__)
if sys.argv[1] == "--ontwerp":
    (WEB / "ontwerp-nu.json").write_text(json.dumps({"id": sys.argv[2], "tijd": int(time.time())}), encoding="utf-8")
else:
    shutil.copyfile(sys.argv[1], WEB / "claude-beeld.png")
