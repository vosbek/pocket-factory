#!/bin/sh
# Chromium inside a container: no setuid sandbox there, and /dev/shm is small.
exec /usr/bin/chromium --no-sandbox --disable-dev-shm-usage --disable-gpu "$@"
