#!/bin/bash
# Runs WireLume in your browser without building the Mac app.
cd "$(dirname "$0")"
exec python3 app/server.py "$@"
