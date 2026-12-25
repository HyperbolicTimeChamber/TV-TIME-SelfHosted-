import {
	TRAILER_KEY,
	TRAILER_PLAYER_ORIGIN,
	TRAILERS_EMPTY_RECHECK_MS,
	TrailerEvent,
	YOUTUBE_IFRAME_API_URL,
} from "../enums";
import type { TrailerFields } from "../types";

export const trailerWatchUrl = (key: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(key)}`;

/** YouTube's stills, best first: old videos have no HD one, and only that one is always 16:9 */
export const trailerThumbs = (key: string) =>
	["maxresdefault", "hqdefault"].map((size) => `https://i.ytimg.com/vi/${encodeURIComponent(key)}/${size}.jpg`);

/** YouTube's stand-in picture for a missing still is this wide (served with its 404) */
export const MISSING_THUMB_WIDTH = 120;

/** Whether the title's trailers still have to be asked for: never were, or there were none a while ago */
export const trailersStale = (data: TrailerFields | undefined, now = Date.now()) =>
	!data?.trailers ||
	(data.trailers.length === 0 && now - (data.trailersCheckedAt ?? 0) > TRAILERS_EMPTY_RECHECK_MS);

/**
 * The page the app's web view plays a trailer in: YouTube's own player, nothing over it. It reports what the
 * card needs to know (TrailerEvent) and starts by itself, as the tap on the thumbnail was the "play".
 * null for anything that isn't a video id
 */
export function trailerPage(key: string): string | null {
	if (!TRAILER_KEY.test(key)) return null;
	return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p,iframe{width:100%;height:100%;border:0;display:block}</style></head>
<body><div id="p"></div><script>
function say(e){window.ReactNativeWebView.postMessage(e)}
var player;
function onYouTubeIframeAPIReady(){player=new YT.Player("p",{videoId:"${key}",width:"100%",height:"100%",
playerVars:{autoplay:1,playsinline:1,rel:0,origin:"${TRAILER_PLAYER_ORIGIN}"},
events:{onReady:function(e){say("${TrailerEvent.READY}");e.target.playVideo()},onError:function(){say("${TrailerEvent.ERROR}")}}})}
document.addEventListener("fullscreenchange",function(){say(document.fullscreenElement?"${TrailerEvent.FULLSCREEN}":"${TrailerEvent.INLINE}")});
</script><script src="${YOUTUBE_IFRAME_API_URL}" onerror="say('${TrailerEvent.OFFLINE}')"></script></body></html>`;
}

/** Run in that page: the app went to the background / Android's back button in full screen */
export const TRAILER_PAUSE = "window.player&&player.pauseVideo&&player.pauseVideo();true";
export const TRAILER_EXIT_FULLSCREEN = "document.fullscreenElement&&document.exitFullscreen();true";
