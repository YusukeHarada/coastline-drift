#!/bin/bash
# Makes the browser version: build/web/index.html, one file that needs nothing else.
# Needs Emscripten (emcc) and Node.js 20.11 or later.
set -euo pipefail
cd "$(dirname "$0")/.."

CORE=Source/CarGame/RaceCore
OUT=build/web
FLAGS=(-std=c++17 -O2 -fno-exceptions -fno-rtti -I"$CORE" --no-entry -sSTANDALONE_WASM=1)
command -v emcc >/dev/null || { echo "Emscripten (emcc) is missing: https://emscripten.org/" >&2; exit 1; }

mkdir -p "$OUT"
[ -d Web/node_modules ] || npm --prefix Web ci --no-audit --no-fund
emcc "${FLAGS[@]}" -sALLOW_MEMORY_GROWTH=1 -o "$OUT/core.wasm" Web/bridge.cpp \
	"$CORE"/{TrackModel,CarSim,RaceSim,CourseMesh}.cpp &
CORE_JOB=$!
emcc "${FLAGS[@]}" -o "$OUT/synth.wasm" Web/synth.cpp
wait "$CORE_JOB"
(cd Web && node -e "import('sharp').then(({ default: sharp }) =>
	sharp('../Assets/Course/T_Trees.png').webp({ quality: 82, alphaQuality: 90 }).toFile('../$OUT/T_Trees.webp'))")
node Web/build.mjs
