#!/bin/bash
# Checks build/web/index.html. Needs a C++ compiler and Playwright with Chromium.
set -euo pipefail
cd "$(dirname "$0")/../.."
CORE=Source/CarGame/RaceCore
c++ -std=c++17 -O2 -w -I"$CORE" Web/test/reference.cpp "$CORE"/{TrackModel,CarSim,RaceSim,CourseMesh}.cpp -o build/web/reference
build/web/reference > build/web/reference.txt
node Web/test/check.cjs &
COMPUTER=$!
node Web/test/phone.cjs
wait "$COMPUTER"
