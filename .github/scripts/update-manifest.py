"""Add a release to manifest.json, the plugin repository file Jellyfin reads.

Usage: update-manifest.py MANIFEST VERSION SOURCE_URL CHECKSUM TARGET_ABI CHANGELOG
Replaces an existing entry for the same version, newest first.
"""
import datetime
import json
import sys

manifest_path, version, source_url, checksum, target_abi, changelog = sys.argv[1:]

with open(manifest_path) as f:
    manifest = json.load(f)

plugin = manifest[0]
plugin["versions"] = [v for v in plugin["versions"] if v["version"] != version]
plugin["versions"].insert(0, {
    "version": version,
    "changelog": changelog.strip(),
    "targetAbi": target_abi,
    "sourceUrl": source_url,
    "checksum": checksum,
    "timestamp": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
})

with open(manifest_path, "w") as f:
    json.dump(manifest, f, indent=2)
    f.write("\n")
