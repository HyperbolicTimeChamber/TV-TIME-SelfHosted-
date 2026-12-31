const { withMainActivity } = require("expo/config-plugins");

/**
 * Phones stay upright (app.json `orientation: portrait`). An open foldable or a tablet turns freely: locked to
 * portrait, a screen that is naturally landscape (Pixel Fold) showed the app letterboxed. Decided per window in
 * MainActivity, again on every fold / unfold (the activity isn't restarted for it).
 *
 * A full screen video (the trailer) turns freely on a phone too: react-native-webview unlocks the rotation and sets
 * FLAG_LAYOUT_NO_LIMITS while it shows. Turning is a configuration change as well, so deciding again there would
 * snap the video straight back upright. Decided again once it closes, as the phone may have been folded meanwhile
 */
const MARKER = "applyFoldableRotation";
/** Same limit as WIDE_MIN_DP (src/enums) */
const WIDE_MIN_DP = 600;

const METHODS = `
  /** Free rotation on an open foldable / tablet, upright on a phone (plugins/withFoldableRotation.js) */
  private fun ${MARKER}(smallestWidthDp: Int) {
    val wanted =
      if (smallestWidthDp >= ${WIDE_MIN_DP}) android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      else android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    if (requestedOrientation != wanted) requestedOrientation = wanted
  }

  private var fullscreenVideo = false

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    if (!fullscreenVideo) ${MARKER}(newConfig.smallestScreenWidthDp)
  }

  override fun onWindowAttributesChanged(params: android.view.WindowManager.LayoutParams) {
    super.onWindowAttributesChanged(params)
    val showing = params.flags and android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS != 0
    if (showing == fullscreenVideo) return
    fullscreenVideo = showing
    // Posted: the web view puts its own, maybe outdated, rotation back right after clearing the flag
    if (!showing) window.decorView.post {
      if (!fullscreenVideo) ${MARKER}(resources.configuration.smallestScreenWidthDp)
    }
  }
`;

module.exports = function withFoldableRotation(config) {
	return withMainActivity(config, (cfg) => {
		let src = cfg.modResults.contents;
		if (cfg.modResults.language !== "kt") throw new Error("withFoldableRotation: MainActivity isn't Kotlin");
		if (src.includes(MARKER)) return cfg;
		const created = /super\.onCreate\((null|savedInstanceState)\)\n/;
		if (!created.test(src) || src.includes("onConfigurationChanged"))
			throw new Error("withFoldableRotation: MainActivity has changed, update the plugin");
		src = src.replace(created, (m) => `${m}    ${MARKER}(resources.configuration.smallestScreenWidthDp)\n`);
		const end = src.lastIndexOf("}");
		cfg.modResults.contents = `${src.slice(0, end)}${METHODS}}\n`;
		return cfg;
	});
};
