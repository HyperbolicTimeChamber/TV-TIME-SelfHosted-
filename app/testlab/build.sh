#!/bin/bash
# Builds the fake-data app (app.apk) and its test driver (driver.apk) into testlab/out. See docs/claude/testing.md.
#   testlab/build.sh [abis]     default: arm64-v8a,armeabi-v7a
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/testlab/out"
mkdir -p "$OUT/res/xml"
[ -f testlab/fake/fixture.js ] || { echo "testlab/fake/fixture.js is missing: run testlab/make-fixture.mjs"; exit 1; }

# No .env file is read: nothing of the real project can be inlined into the bundle
export FAKE_DATA=1 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1
export EXPO_PUBLIC_TMDB_API_BASE=https://api.themoviedb.org/3 EXPO_PUBLIC_WEB_BASE_URL=https://example.web.app
unset EXPO_PUBLIC_RELEASE_CHANNEL EXPO_PUBLIC_MIXPANEL_TOKEN EXPO_PUBLIC_MIXPANEL_SERVER_URL EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN

# The app's manifest without the share-link domain, with Firebase switched off and only picture / video hosts trusted
python3 - "$OUT" <<'PY'
import re, sys
out = sys.argv[1]
s = open("android/app/src/main/AndroidManifest.xml").read()
s = re.sub(r'<intent-filter android:autoVerify.*?</intent-filter>', "", s, flags=re.S)
off = "".join(f'<meta-data android:name="{n}" android:value="{v}" tools:replace="android:value"/>' for n, v in {
    "firebase_analytics_collection_deactivated": "true", "firebase_crashlytics_collection_enabled": "false",
    "firebase_messaging_auto_init_enabled": "false", "firebase_data_collection_default_enabled": "false",
    "firebase_performance_collection_deactivated": "true"}.items())
s = s.replace("</application>", off + "</application>")
s = s.replace("<application ", '<application android:networkSecurityConfig="@xml/fake_network" ', 1)
s = s.replace('tools:replace="android:resource"', 'tools:replace="android:resource"')
open(f"{out}/AndroidManifest.xml", "w").write(s)
hosts = ["image.tmdb.org", "youtube.com", "youtube-nocookie.com", "ytimg.com", "googlevideo.com", "ggpht.com", "gstatic.com"]
domains = "".join(f'<domain includeSubdomains="true">{h}</domain>' for h in hosts)
open(f"{out}/res/xml/fake_network.xml", "w").write(
    f'<?xml version="1.0" encoding="utf-8"?><network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors/></base-config>'
    f'<domain-config>{domains}<trust-anchors><certificates src="system"/></trust-anchors></domain-config></network-security-config>')
open(f"{out}/google-services.json", "w").write('''{"project_info":{"project_number":"1","project_id":"fake-data","storage_bucket":"fake-data.invalid"},
"client":[{"client_info":{"mobilesdk_app_id":"1:1:android:0000000000000000","android_client_info":{"package_name":"com.tvtimerevived.app.fake"}},
"oauth_client":[],"api_key":[{"current_key":"fake"}],"services":{"appinvite_service":{"other_platform_oauth_client":[]}}}],"configuration_version":"1"}''')
PY

cd android
./gradlew -I ../testlab/fake.gradle -PfakeOut="$OUT" -PreactNativeArchitectures="${1:-arm64-v8a,armeabi-v7a}" :app:assembleRelease
cp "$OUT/build/outputs/apk/release/app-release.apk" "$OUT/app.apk"
(cd ../testlab/driver && ../../android/gradlew -PdriverOut="$OUT/driver-build" assembleDebug && cp "$OUT/driver-build/outputs/apk/debug/"*.apk "$OUT/driver.apk")
./gradlew --stop >/dev/null
../testlab/check.sh
