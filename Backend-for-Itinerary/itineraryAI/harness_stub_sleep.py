#!/usr/bin/env python3
"""Used only by Node harness timeout tests: blocks until killed by SIGTERM/SIGKILL."""

import time

if __name__ == "__main__":
    while True:
        time.sleep(60)
