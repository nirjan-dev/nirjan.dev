#!/bin/sh
set -eu

# SQLite needs local file locks. The checkout can be shared between host and guest.
state="${XDG_STATE_HOME:-$HOME/.local/state}/nirjan-newsletter"
umask 077
mkdir -p "$state"
wrangler d1 execute nirjan-newsletter --local --persist-to "$state" --file schema.sql
exec wrangler dev --local --persist-to "$state" --ip 127.0.0.1 --port 8787 \
  --assets ../dist --var LOCAL_PREVIEW:true
