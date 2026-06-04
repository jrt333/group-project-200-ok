#!/usr/bin/env python3
"""Minimal subprocess for harness smoke: reads stdin, prints JSON, exits 0."""

import json
import sys

if __name__ == "__main__":
    _ = sys.stdin.read()
    print(json.dumps({"ok": True}))
