import { YOUTUBE_IFRAME_API_URL } from "@app/enums";

interface YouTubePlayer {
	destroy: () => void;
}
interface YouTubeApi {
	Player: new (
		el: HTMLElement,
		options: {
			videoId: string;
			width: string;
			height: string;
			playerVars: Record<string, string | number>;
			events: { onReady: (e: { target: { playVideo: () => void } }) => void; onError: () => void };
		},
	) => YouTubePlayer;
}
declare global {
	interface Window {
		YT?: Partial<YouTubeApi>;
		onYouTubeIframeAPIReady?: () => void;
	}
}

let loading: Promise<YouTubeApi> | null = null;

/** YouTube's player script, once per visit and only when a trailer is played */
export function loadYouTubeApi(): Promise<YouTubeApi> {
	if (window.YT?.Player) return Promise.resolve(window.YT as YouTubeApi);
	loading ??= new Promise<YouTubeApi>((resolve, reject) => {
		window.onYouTubeIframeAPIReady = () => resolve(window.YT as YouTubeApi);
		const script = document.createElement("script");
		script.src = YOUTUBE_IFRAME_API_URL;
		script.onerror = () => {
			// The next tap tries again
			loading = null;
			script.remove();
			reject(new Error("YouTube player unavailable"));
		};
		document.head.appendChild(script);
	});
	return loading;
}
