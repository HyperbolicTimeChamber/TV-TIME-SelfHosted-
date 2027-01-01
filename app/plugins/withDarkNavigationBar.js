const { withMainActivity } = require("expo/config-plugins");

/**
 * Before Android 10 the navigation bar isn't see-through: React Native colours it after the phone's light / dark mode,
 * which those phones mostly don't have, so the dark app stood on a white bar. Dark there, whatever the app's theme
 */
const MARKER = "darkNavigationBar";

const METHOD = `
  /** Dark navigation bar before Android 10 (plugins/withDarkNavigationBar.js) */
  @Suppress("DEPRECATION")
  private fun ${MARKER}() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return
    window.navigationBarColor = android.graphics.Color.argb(0xe6, 0, 0, 0)
    androidx.core.view.WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightNavigationBars = false
  }
`;

const darkNavigationBar = (source) => {
	if (source.includes(MARKER)) return source;
	const created = /super\.onCreate\((null|savedInstanceState)\)\n/;
	if (!created.test(source)) throw new Error("withDarkNavigationBar: MainActivity has changed, update the plugin");
	const src = source.replace(created, (m) => `${m}    ${MARKER}()\n`);
	const end = src.lastIndexOf("}");
	return `${src.slice(0, end)}${METHOD}}\n`;
};

module.exports = function withDarkNavigationBar(config) {
	return withMainActivity(config, (cfg) => {
		if (cfg.modResults.language !== "kt") throw new Error("withDarkNavigationBar: MainActivity isn't Kotlin");
		cfg.modResults.contents = darkNavigationBar(cfg.modResults.contents);
		return cfg;
	});
};
module.exports.darkNavigationBar = darkNavigationBar;
