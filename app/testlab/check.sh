#!/bin/bash
# The fake-data app must not hold anything of the real project. Run by build.sh; run again before any upload.
set -euo pipefail
cd "$(dirname "$0")/.."
APK=testlab/out/app.apk
DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT
unzip -q "$APK" assets/index.android.bundle resources.arsc AndroidManifest.xml -d "$DIR"
node - "$DIR" <<'JS'
const fs = require("fs");
const dir = process.argv[2];
const env = Object.fromEntries(["app/.env", "app/.env.local"].flatMap((f) => {
	try {
		return fs.readFileSync("../" + f, "utf8").split("\n").map((l) => l.match(/^([A-Z_]+)=(.+)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]);
	} catch { return []; }
}));
const real = JSON.parse(fs.readFileSync("google-services.json", "utf8"));
const secrets = {
	"Mixpanel token": env.EXPO_PUBLIC_MIXPANEL_TOKEN,
	"web app host": env.EXPO_PUBLIC_WEB_BASE_URL && new URL(env.EXPO_PUBLIC_WEB_BASE_URL).host,
	"project id": real.project_info.project_id,
	"API key": real.client[0].api_key[0].current_key,
	"app id": real.client[0].client_info.mobilesdk_app_id,
};
let bad = false;
for (const file of ["assets/index.android.bundle", "resources.arsc", "AndroidManifest.xml"]) {
	const bytes = fs.readFileSync(`${dir}/${file}`);
	for (const [name, value] of Object.entries(secrets)) {
		if (!value) { console.error(`no real ${name} to compare with`); bad = true; continue; }
		if (bytes.includes(Buffer.from(value)) || bytes.includes(Buffer.from(value, "utf16le"))) { console.error(`FOUND the real ${name} in ${file}`); bad = true; }
	}
}
if (!fs.readFileSync(`${dir}/assets/index.android.bundle`).includes("fakedata://")) { console.error("the stand-ins aren't in the bundle"); bad = true; }
console.log(bad ? "NOT SAFE" : "safe: nothing of the real project in the APK");
process.exit(bad ? 1 : 0);
JS
