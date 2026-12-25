import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Linking, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import {
	TRAILER_GIVE_UP_MS,
	TRAILER_PLAYER_ORIGIN,
	TrailerEvent,
	YOUTUBE_ANDROID_PACKAGE,
	YOUTUBE_EMBED_URL,
} from "../enums";
import { colors, themedStyles } from "../theme";
import { openService } from "../utils/openService";
import { TRAILER_EXIT_FULLSCREEN, TRAILER_PAUSE, trailerPage } from "../utils/trailer";

interface Props {
	videoKey: string;
	/** YouTube refused the video (its owner doesn't allow it in apps, removed…) */
	onFail: () => void;
	/** The player itself never came up */
	onBlock: () => void;
}

/** Links inside the player (its logo, the title): YouTube's app, else the browser */
function openOutside(url: string) {
	if (!url.startsWith("https://")) return;
	if (/^https:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//.test(url)) openService(url, YOUTUBE_ANDROID_PACKAGE);
	else Linking.openURL(url).catch(() => {});
}

/** YouTube's player in a web view, in the thumbnail's place. YouTube allows nothing drawn over it */
export default function TrailerPlayer({ videoKey, onFail, onBlock }: Readonly<Props>) {
	const web = useRef<WebView>(null);
	const [ready, setReady] = useState(false);
	const fullscreen = useRef(false);
	const source = useMemo(() => {
		const html = trailerPage(videoKey);
		return html ? { html, baseUrl: TRAILER_PLAYER_ORIGIN } : null;
	}, [videoKey]);

	useEffect(() => {
		if (!source) onFail();
	}, [source, onFail]);

	useEffect(() => {
		if (ready) return;
		const t = setTimeout(onBlock, TRAILER_GIVE_UP_MS);
		return () => clearTimeout(t);
	}, [ready, onBlock]);

	useEffect(() => {
		// The web view plays on behind a closed app
		const app = AppState.addEventListener("change", (s) => {
			if (s === "background") web.current?.injectJavaScript(TRAILER_PAUSE);
		});
		// Back in full screen leaves full screen, not the page
		const back = BackHandler.addEventListener("hardwareBackPress", () => {
			if (!fullscreen.current) return false;
			web.current?.injectJavaScript(TRAILER_EXIT_FULLSCREEN);
			return true;
		});
		return () => {
			app.remove();
			back.remove();
		};
	}, []);

	const onMessage = ({ nativeEvent }: WebViewMessageEvent) => {
		switch (nativeEvent.data) {
			case TrailerEvent.READY:
				return setReady(true);
			case TrailerEvent.ERROR:
				return onFail();
			case TrailerEvent.OFFLINE:
				return onBlock();
			case TrailerEvent.FULLSCREEN:
				fullscreen.current = true;
				return;
			case TrailerEvent.INLINE:
				fullscreen.current = false;
		}
	};

	if (!source) return null;
	return (
		<View style={styles.fill}>
			{!ready && <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.onImage} />}
			<WebView
				ref={web}
				source={source}
				style={styles.web}
				onMessage={onMessage}
				onError={onBlock}
				// The system ended the web view's process: without this the whole app goes with it
				onRenderProcessGone={onBlock}
				onContentProcessDidTerminate={onBlock}
				allowsFullscreenVideo
				allowsInlineMediaPlayback
				mediaPlaybackRequiresUserAction={false}
				scrollEnabled={false}
				overScrollMode="never"
				setBuiltInZoomControls={false}
				onOpenWindow={({ nativeEvent }) => openOutside(nativeEvent.targetUrl)}
				onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
					if (isTopFrame === false || url === "about:blank") return true;
					if (url.startsWith(TRAILER_PLAYER_ORIGIN) || url.startsWith(YOUTUBE_EMBED_URL)) return true;
					openOutside(url);
					return false;
				}}
			/>
		</View>
	);
}

const styles = themedStyles(() =>
	StyleSheet.create({
		fill: { ...StyleSheet.absoluteFill, backgroundColor: "#000" },
		// Just short of opaque: a fully opaque web view crashes some Androids when its screen slides away
		web: { flex: 1, backgroundColor: "transparent", opacity: 0.99 },
	}),
);
