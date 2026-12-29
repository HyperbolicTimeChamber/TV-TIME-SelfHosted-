const { withMainActivity } = require("expo/config-plugins");

/**
 * Phones stay upright (app.json `orientation: portrait`). An open foldable or a tablet turns freely: locked to
 * portrait, a screen that is naturally landscape (Pixel Fold) showed the app letterboxed. Decided per window in
 * MainActivity, again on every fold / unfold (the activity isn't restarted for it)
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

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    ${MARKER}(newConfig.smallestScreenWidthDp)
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
