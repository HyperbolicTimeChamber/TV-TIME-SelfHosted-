const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// App code's Firebase imports go through Mixpanel wrappers: Firestore op counting
// (firestore_ops) and callable tagging (caller_platform). The wrappers themselves and
// node_modules still get the real packages
const WRAPPED = {
	"@react-native-firebase/firestore": path.resolve(__dirname, "src/platform/firestore.ts"),
	"@react-native-firebase/functions": path.resolve(__dirname, "src/platform/functions.ts"),
};

// FAKE_DATA=1: a build for Test Lab / stress runs on a made-up account. Firebase, Mixpanel and Google sign-in become
// stand-ins (testlab/fake), for node_modules too, so it can't reach the real project. Never for a release
const FAKE_DATA = process.env.FAKE_DATA === "1";
if (FAKE_DATA && process.env.EXPO_PUBLIC_RELEASE_CHANNEL) {
	throw new Error("FAKE_DATA is set for a release channel build");
}
// Its own transform cache: values inlined from the environment never cross over
if (FAKE_DATA) config.cacheVersion = "fake-data";
const fake = (file) => path.resolve(__dirname, "testlab/fake", file);
const FAKE_FILES = {
	"@react-native-firebase/firestore": fake("firestore.ts"),
	"@react-native-firebase/functions": fake("functions.ts"),
	"@react-native-firebase/auth": fake("auth.ts"),
};
const SILENT = /^(@react-native-firebase\/|@react-native-google-signin\/|mixpanel-react-native)/;
const fakeFor = (name) => FAKE_FILES[name] ?? (SILENT.test(name) ? fake("silent.ts") : null);

const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
	const wrapper = WRAPPED[moduleName];
	const origin = context.originModulePath;
	if (wrapper && origin !== wrapper && !origin.includes(`${path.sep}node_modules${path.sep}`)) {
		return { type: "sourceFile", filePath: wrapper };
	}
	const stand = FAKE_DATA ? fakeFor(moduleName) : null;
	if (stand) return { type: "sourceFile", filePath: stand };
	return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
