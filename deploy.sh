#!/usr/bin/env bash
# Development helper: build the plugin and install it on your own Jellyfin server through
# Jellyfin's package API, so no sudo is needed on the server. Releases for everyone else are
# built by .github/workflows/release.yml.
#
# How: the zip and a one-entry repository manifest are served from the server's localhost
# for a few minutes; Jellyfin is told to install from that repository, the repository list
# is put back exactly as it was, and Jellyfin is restarted through the API.
#
# Needs, in .env next to this script: DEPLOY_HOST (SSH host running Jellyfin as the systemd
# service "jellyfin"), JELLYFIN_URL and an admin JELLYFIN_API_KEY.
# The version in build.yaml must be higher than the installed one.
set -euo pipefail

cd "$(dirname "$0")"
set -a; . ./.env; set +a

: "${DEPLOY_HOST:?set DEPLOY_HOST in .env to the SSH host running Jellyfin}"
: "${JELLYFIN_URL:?set JELLYFIN_URL in .env}"
: "${JELLYFIN_API_KEY:?set JELLYFIN_API_KEY in .env (Dashboard > API Keys)}"
PORT="${DEPLOY_PORT:-8765}"
JF="${JELLYFIN_URL%/}"
NAME="Music Rating"
GUID="d158638f-f8c3-4172-acfe-487de4292d2c"
VERSION="$(sed -n 's/^version: "\(.*\)"/\1/p' build.yaml)"
CHANGELOG="$(sed -n '/^changelog: >/,$p' build.yaml | tail -n +2 | sed 's/^  //' | tr '\n' ' ')"

jf() { # METHOD PATH [curl args...]
    local method=$1 path=$2; shift 2
    curl -sf -X "$method" -H "X-Emby-Token: $JELLYFIN_API_KEY" "$JF$path" "$@"
}

grep -q "<AssemblyVersion>$VERSION</AssemblyVersion>" Jellyfin.Plugin.MusicRating/Jellyfin.Plugin.MusicRating.csproj \
    || { echo "AssemblyVersion in the .csproj does not match build.yaml version $VERSION" >&2; exit 1; }

echo "Building $VERSION..."
dotnet build -c Release --nologo -v q
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
zip -qj "$work/musicrating_$VERSION.zip" Jellyfin.Plugin.MusicRating/bin/Release/net9.0/Jellyfin.Plugin.MusicRating.dll

python3 - "$work" "$VERSION" "$PORT" "$GUID" "$NAME" "$CHANGELOG" <<'EOF'
import datetime, hashlib, json, sys
work, version, port, guid, name, changelog = sys.argv[1:]
zip_name = f"musicrating_{version}.zip"
md5 = hashlib.md5(open(f"{work}/{zip_name}", "rb").read()).hexdigest()
json.dump([{
    "guid": guid, "name": name, "owner": "HallowDance", "category": "General",
    "description": "Rate songs on melody, instrumentation, storytelling and atmosphere.",
    "overview": "Rate songs on melody, instrumentation, storytelling and atmosphere",
    "versions": [{
        "version": version, "changelog": changelog.strip(), "targetAbi": "10.11.0.0",
        "sourceUrl": f"http://127.0.0.1:{port}/{zip_name}", "checksum": md5,
        "timestamp": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }],
}], open(f"{work}/manifest.json", "w"), indent=2)
EOF

echo "Serving the package on $DEPLOY_HOST:127.0.0.1:$PORT..."
ssh "$DEPLOY_HOST" 'rm -rf ~/.musicrating-deploy && mkdir ~/.musicrating-deploy' 2>/dev/null
scp -q "$work"/* "$DEPLOY_HOST":~/.musicrating-deploy/ 2>/dev/null
# timeout keeps the server from outliving a failed deploy.
ssh "$DEPLOY_HOST" "cd ~/.musicrating-deploy && (nohup timeout 600 python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1 &)" 2>/dev/null
cleanup_remote() {
    ssh "$DEPLOY_HOST" "pkill -f '[h]ttp.server $PORT --bind 127.0.0.1'; rm -rf ~/.musicrating-deploy" 2>/dev/null || true
}

repos="$(jf GET /Repositories)"
restore_repos() {
    jf POST /Repositories -H 'Content-Type: application/json' -d "$repos" >/dev/null
}
trap 'restore_repos; cleanup_remote; rm -rf "$work"' EXIT

temp_repo="http://127.0.0.1:$PORT/manifest.json"
jf POST /Repositories -H 'Content-Type: application/json' \
    -d "$(python3 -c 'import json,sys; r=json.loads(sys.argv[1]); r.append({"Name":"Music Rating (deploy)","Url":sys.argv[2],"Enabled":True}); print(json.dumps(r))' "$repos" "$temp_repo")"

echo "Installing $NAME $VERSION..."
enc_name="${NAME// /%20}"
enc_repo="$(python3 -c 'import sys,urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$temp_repo")"
jf POST "/Packages/Installed/$enc_name?assemblyGuid=$GUID&version=$VERSION&repositoryUrl=$enc_repo"
for _ in $(seq 1 30); do
    [ "$(jf GET /Packages/Installing 2>/dev/null || echo '[]')" = "[]" ] && break
    sleep 2
done

restore_repos
cleanup_remote
trap 'rm -rf "$work"' EXIT

echo "Restarting Jellyfin..."
jf POST /System/Restart
sleep 5
for _ in $(seq 1 60); do
    if curl -sf "$JF/System/Info/Public" | grep -q '"Version"'; then
        break
    fi
    sleep 2
done

loaded="$(ssh "$DEPLOY_HOST" "journalctl -u jellyfin --since '-3min' --no-pager | grep -c 'Loaded plugin: $NAME $VERSION'" 2>/dev/null || true)"
if [ "${loaded:-0}" -gt 0 ] && curl -sf "$JF/web/" | grep -q 'data-music-rating'; then
    echo "Deployed $NAME $VERSION."
else
    echo "Jellyfin is up, but could not confirm $NAME $VERSION loaded; check: journalctl -u jellyfin" >&2
    exit 1
fi
