"""Compatibility re-export — use schemas.UserInputAiJson for strict AI JSON."""

from __future__ import annotations

import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from schemas import UserInputAiJson

__all__ = ["UserInputAiJson"]
