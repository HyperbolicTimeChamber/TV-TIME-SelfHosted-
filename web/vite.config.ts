/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";

const APP_SRC = path.resolve(import.meta.dirname, "../app/src");
const PLATFORM = path.resolve(import.meta.dirname, "src/platform");
// Web ships with the app's version (app_version on analytics events)
const APP_VERSION: string = JSON.parse(
	readFileSync(path.resolve(import.meta.dirname, "../app/app.json"), "utf8"),
).expo.version;

/**
 * The web app reuses the mobile app's platform-neutral logic (hooks, services,
 * utils, types, enums, theme) straight from ../app/src. React Native-only
 * modules are swapped for web shims here, so app changes reach web for free.
 */
const nativeModuleShims: Record<string, string> = {
	"@react-native-firebase/firestore": `${PLATFORM}/firestore.ts`,
	"@react-native-firebase/functions": `${PLATFORM}/functions.ts`,
	"@react-native-firebase/analytics": `${PLATFORM}/analytics.ts`,
	"@react-native-firebase/auth": `${PLATFORM}/auth.ts`,
	"@react-native-firebase/crashlytics": `${PLATFORM}/crashlytics.ts`,
	"@react-native-google-signin/google-signin": `${PLATFORM}/googleSignin.ts`,
	"@react-native-async-storage/async-storage": `${PLATFORM}/asyncStorage.ts`,
	"react-native": `${PLATFORM}/reactNative.ts`,
	"expo-file-system": `${PLATFORM}/expoFileSystem.ts`,
	"mixpanel-react-native": `${PLATFORM}/mixpanel.ts`,
};

/** App files replaced wholesale on web (native-only implementations) */
const appFileOverrides: Record<string, string> = {
	[`${APP_SRC}/stores/index.ts`]: `${PLATFORM}/stores.ts`,
};

function appOverrides(): Plugin {
	return {
		name: "app-file-overrides",
		enforce: "pre",
		async resolveId(source, importer, options) {
			if (!importer?.startsWith(APP_SRC)) return null;
			const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
			if (!resolved) return null;
			return appFileOverrides[resolved.id] ?? null;
		},
	};
}

// Packages imported by shared app files must resolve from web/node_modules
// (app/node_modules isn't installed in the web CI job, and React must be a singleton)
const SHARED_DEPS = [
	"react",
	"react-dom",
	"@tanstack/react-query",
	"axios",
	"zustand",
	"jszip",
	"papaparse",
];

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, import.meta.dirname, "VITE_");
	return {
		plugins: [appOverrides(), react(), tailwindcss()],
		// Transform every file — including shared ../app/src — with the web tsconfig.
		// Otherwise Vite picks app/tsconfig.json, which extends "expo/tsconfig.base"
		// and fails in CI where app/node_modules isn't installed.
		tsconfig: "./tsconfig.app.json",
		resolve: {
			alias: {
				"@app": APP_SRC,
				...nativeModuleShims,
			},
			dedupe: SHARED_DEPS,
		},
		// Shared app code reads EXPO_PUBLIC_* — feed it the web's VITE_* values
		define: {
			"process.env.EXPO_PUBLIC_WEB_BASE_URL": JSON.stringify(env.VITE_WEB_BASE_URL ?? ""),
			"process.env.EXPO_PUBLIC_TMDB_API_BASE": JSON.stringify(env.VITE_TMDB_API_BASE ?? ""),
			"process.env.EXPO_PUBLIC_TMDB_PROXY_BASE": JSON.stringify(env.VITE_TMDB_PROXY_BASE ?? ""),
			"process.env.EXPO_PUBLIC_APP_VERSION": JSON.stringify(APP_VERSION),
			// Mixpanel: unset token → no tracking (forks never report into this project, nor do tests: a
			// local .env has the real token)
			"process.env.EXPO_PUBLIC_MIXPANEL_TOKEN": JSON.stringify(
				mode === "test" ? "" : (env.VITE_MIXPANEL_TOKEN ?? ""),
			),
			"process.env.EXPO_PUBLIC_MIXPANEL_SERVER_URL": JSON.stringify(env.VITE_MIXPANEL_SERVER_URL ?? ""),
		},
		server: {
			fs: { allow: [path.resolve(import.meta.dirname, "..")] },
			// Dev: guest TMDB requests go to the deployed proxy
			proxy: { "/api/tmdb": { target: env.VITE_WEB_BASE_URL, changeOrigin: true } },
		},
		build: {
			// firebase vendor chunk is ~650kB raw / ~190kB gzip, cached long-term
			chunkSizeWarningLimit: 700,
			rolldownOptions: {
				output: {
					// Long-lived vendor chunks: app deploys don't bust the big libraries. None for antd: one
					// group puts every component any screen uses into the first load
					codeSplitting: {
						groups: [
							{ name: "firebase", test: /node_modules[\\/](@firebase|firebase)[\\/]/ },
							{ name: "react", test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
						],
					},
				},
			},
		},
		test: {
			// Placeholder Firebase web config: tests never use real project values (CI has
			// no .env.local), and getAuth() throws on an empty API key at import time
			env: {
				VITE_FIREBASE_API_KEY: "test-api-key",
				VITE_FIREBASE_AUTH_DOMAIN: "test.firebaseapp.com",
				VITE_FIREBASE_PROJECT_ID: "test-project",
				VITE_FIREBASE_STORAGE_BUCKET: "test-project.appspot.com",
				VITE_FIREBASE_MESSAGING_SENDER_ID: "0",
				VITE_FIREBASE_APP_ID: "1:0:web:test",
				VITE_FIREBASE_MEASUREMENT_ID: "",
			},
			globals: true,
			css: false,
			// One VM context per file: isolated like a process, without starting one per file
			pool: "vmThreads",
			projects: [
				{
					// Plain logic (.test.ts): no fake browser
					extends: true,
					test: {
						name: "unit",
						environment: "node",
						include: ["tests/**/*.test.ts"],
						exclude: ["tests/emulator/**"],
						setupFiles: ["./tests/setup/offline.ts"],
					},
				},
				{
					// Components, hooks and screens (.test.tsx)
					extends: true,
					test: {
						name: "dom",
						environment: "jsdom",
						// antd as one file instead of hundreds, loaded anew by every test file
						deps: { optimizer: { client: { enabled: true, include: ["antd"] } } },
						include: ["tests/**/*.test.tsx"],
						exclude: ["tests/emulator/**"],
						setupFiles: ["./tests/setup/dom.ts", "./tests/setup/offline.ts"],
					},
				},
				{
					// Needs the Firebase emulators: npm run test:emulator (repo root)
					extends: true,
					test: {
						name: "emulator",
						environment: "jsdom",
						include: ["tests/emulator/**/*.test.{ts,tsx}"],
						setupFiles: ["./tests/setup/dom.ts"],
						pool: "forks",
						fileParallelism: false,
					},
				},
			],
		},
	};
});
