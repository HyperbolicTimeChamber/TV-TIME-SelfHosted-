package fake.driver;

import android.app.Instrumentation;
import android.graphics.Point;
import android.graphics.Rect;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;

import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.BySelector;
import androidx.test.uiautomator.Configurator;
import androidx.test.uiautomator.StaleObjectException;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileWriter;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** The phone: opens the app in a given state, touches it, and writes down what it saw. Nothing here ends the run. */
final class Phone {
	static final String APP = "com.tvtimerevived.app.fake";
	private static final String ACTIVITY = APP + "/com.tvtimerevived.app.MainActivity";
	static final Instrumentation TEST = InstrumentationRegistry.getInstrumentation();
	static final UiDevice ui = UiDevice.getInstance(TEST);
	static final File OUT = new File(TEST.getTargetContext().getExternalFilesDir(null), "out");
	static final long STARTED = SystemClock.elapsedRealtime();

	static {
		OUT.mkdirs();
		Configurator.getInstance().setWaitForIdleTimeout(0).setWaitForSelectorTimeout(0).setActionAcknowledgmentTimeout(0).setScrollAcknowledgmentTimeout(0);
	}

	private final String step;
	private final List<String> problems = new ArrayList<>();
	private int shots;

	Phone(String step) {
		this.step = step;
		shell("logcat -c");
		shell("dumpsys gfxinfo " + APP + " reset");
		write("== " + step);
	}

	/** Seconds since the run began: where to look in the recording */
	static String clock() {
		return String.format(java.util.Locale.US, "%.1f", (SystemClock.elapsedRealtime() - STARTED) / 1000.0);
	}

	static synchronized void append(String file, String text) {
		try (FileWriter w = new FileWriter(new File(OUT, file), true)) {
			w.write(text + "\n");
		} catch (Exception e) {
			Log.e("driver", "write", e);
		}
	}

	void write(String line) {
		Log.i("driver", step + " " + line);
		append("results.txt", clock() + "\t" + step + "\t" + line);
	}

	void problem(String what) {
		problems.add(what);
		write("PROBLEM " + what);
		shot("problem");
	}

	boolean check(boolean ok, String what) {
		if (ok) write("ok " + what);
		else problem(what);
		return ok;
	}

	static String shell(String command) {
		try {
			return ui.executeShellCommand(command);
		} catch (Exception e) {
			return "";
		}
	}

	void shot(String name) {
		ui.takeScreenshot(new File(OUT, step + "_" + (++shots) + "_" + name + ".png"), 0.5f, 80);
		write("shot " + shots + " " + name);
	}

	static void sleep(long ms) {
		SystemClock.sleep(ms);
	}

	// --- The app ---

	static void link(String url) {
		shell("am start -n " + ACTIVITY + " -a android.intent.action.VIEW -d " + url);
	}

	static void animations(boolean on) {
		for (String scale : new String[] { "window_animation_scale", "transition_animation_scale", "animator_duration_scale" })
			shell("settings put global " + scale + (on ? " 1" : " 0"));
	}

	static void stop() {
		shell("am force-stop " + APP);
	}

	/** Opens the app from scratch; `fresh`: as just installed. Says how long the first card took */
	boolean open(String settings, boolean fresh) {
		stop();
		if (fresh) shell("pm clear " + APP);
		if (Build.VERSION.SDK_INT >= 33) shell("pm grant " + APP + " android.permission.POST_NOTIFICATIONS");
		long from = SystemClock.elapsedRealtime();
		String said = shell("am start -W -n " + ACTIVITY + " -a android.intent.action.VIEW -d fakedata://set?" + settings);
		for (String line : said.split("\n")) if (line.contains("TotalTime")) write("window " + line.trim());
		boolean there = waitFor(CARD, settings.contains("slow") ? 30_000 : 20_000);
		write("first card after " + (SystemClock.elapsedRealtime() - from) + " ms");
		if (!there) problem("the Watch List never showed a card");
		return there;
	}

	// --- Looking ---

	/** A card's episode line: "S02 | E01" */
	static final BySelector CARD = By.pkg(APP).text(Pattern.compile("S\\d+ \\| E\\d+.*"));

	static BySelector text(String text) {
		return By.pkg(APP).text(Pattern.compile(Pattern.quote(text), Pattern.CASE_INSENSITIVE));
	}

	static BySelector textLike(String regex) {
		return By.pkg(APP).text(Pattern.compile(regex, Pattern.CASE_INSENSITIVE | Pattern.DOTALL));
	}

	static BySelector label(String regex) {
		return By.pkg(APP).desc(Pattern.compile(regex, Pattern.CASE_INSENSITIVE | Pattern.DOTALL));
	}

	static boolean waitFor(BySelector what, long ms) {
		long until = SystemClock.elapsedRealtime() + ms;
		do {
			if (ui.hasObject(what)) return true;
			sleep(60);
		} while (SystemClock.elapsedRealtime() < until);
		return false;
	}

	static boolean waitGone(BySelector what, long ms) {
		long until = SystemClock.elapsedRealtime() + ms;
		while (SystemClock.elapsedRealtime() < until) {
			if (!ui.hasObject(what)) return true;
			sleep(60);
		}
		return !ui.hasObject(what);
	}

	/** Where the first match is; null when there's none */
	static Rect bounds(BySelector what) {
		for (int i = 0; i < 3; i++) {
			try {
				UiObject2 found = ui.findObject(what);
				return found == null ? null : found.getVisibleBounds();
			} catch (StaleObjectException e) {
				sleep(50);
			}
		}
		return null;
	}

	static int width() {
		return ui.getDisplayWidth();
	}

	static int height() {
		return ui.getDisplayHeight();
	}

	static float dp() {
		return TEST.getTargetContext().getResources().getDisplayMetrics().density;
	}

	/** The cards' round mark buttons on screen, top first, found by size */
	static List<Rect> markButtons() {
		List<Rect> found = new ArrayList<>();
		float size = 38 * dp();
		try {
			for (UiObject2 o : ui.findObjects(By.pkg(APP).clickable(true))) {
				Rect r = o.getVisibleBounds();
				if (Math.abs(r.width() - size) > 4 * dp() || Math.abs(r.height() - size) > 4 * dp()) continue;
				if (r.top > height() / 6 && r.bottom < height() * 0.9 && r.centerX() > width() / 4) found.add(r);
			}
		} catch (StaleObjectException e) {
			return found;
		}
		found.sort((a, b) -> a.top - b.top);
		return found;
	}

	/** The mark buttons, once there are this many: a slow phone still shows the last marks' green cards */
	static List<Rect> waitForMarks(int count) {
		List<Rect> found = markButtons();
		for (int i = 0; i < 20 && found.size() < count; i++) {
			sleep(400);
			found = markButtons();
		}
		return found;
	}

	// --- Touching ---

	static void tap(int x, int y) {
		ui.click(x, y);
	}

	boolean tap(BySelector what, String name) {
		// A slow phone is still drawing the page
		waitFor(what, 10_000);
		Rect r = bounds(what);
		if (r == null || r.isEmpty()) {
			problem("nothing to tap: " + name);
			return false;
		}
		tap(r.centerX(), r.centerY());
		return true;
	}

	/** Fast drag; steps of 5 ms */
	static void fling(float fromX, float fromY, float toX, float toY) {
		Point a = new Point((int) (fromX * width()), (int) (fromY * height()));
		Point b = new Point((int) (toX * width()), (int) (toY * height()));
		ui.swipe(a.x, a.y, b.x, b.y, 16);
	}

	static void down(int times) {
		for (int i = 0; i < times; i++) {
			fling(.45f, .78f, .45f, .25f);
			sleep(350);
		}
	}

	static void up(int times) {
		for (int i = 0; i < times; i++) {
			fling(.45f, .3f, .45f, .8f);
			sleep(350);
		}
	}

	/** One of the four pages in the bottom bar: 0 Home, 1 Calendar, 2 Search, 3 Profile */
	static void page(int n) {
		Point p = bar(n);
		tap(p.x, p.y);
	}

	private static Point bar(int n) {
		int inset = 0;
		int id = TEST.getTargetContext().getResources().getIdentifier("navigation_bar_height", "dimen", "android");
		if (id > 0) inset = TEST.getTargetContext().getResources().getDimensionPixelSize(id);
		// The display's height leaves out a button bar on older phones
		int bottom = Math.max(height(), realHeight()) - inset;
		return new Point(width() * (2 * n + 1) / 8, bottom - (int) (26 * dp()));
	}

	private static int realHeight() {
		String size = shell("wm size");
		try {
			String[] wh = size.substring(size.lastIndexOf(":") + 1).trim().split("x");
			int a = Integer.parseInt(wh[0]), b = Integer.parseInt(wh[1]);
			return width() > height() ? Math.min(a, b) : Math.max(a, b);
		} catch (Exception e) {
			return height();
		}
	}

	// --- Afterwards ---

	/** Frames drawn since the last call, as Android counts them */
	void frames(String name) {
		String all = shell("dumpsys gfxinfo " + APP);
		StringBuilder short_ = new StringBuilder();
		for (String line : all.split("\n")) {
			String l = line.trim();
			if (l.startsWith("Total frames") || l.startsWith("Janky frames:") || l.startsWith("50th") || l.startsWith("90th") || l.startsWith("95th") || l.startsWith("99th") || l.startsWith("Number Frame deadline missed:"))
				short_.append(l).append("; ");
			if (l.startsWith("99th gpu") || l.startsWith("99th")) break;
		}
		write("frames " + name + ": " + short_);
		append("gfx_" + step + "_" + name + ".txt", all);
		shell("dumpsys gfxinfo " + APP + " reset");
	}

	/** Crashes, freezes and errors of this step; then whether it passed */
	void end() {
		if (shell("pidof " + APP).trim().isEmpty()) problem("the app is not running");
		if (ui.hasObject(By.textContains("isn't responding")) || ui.hasObject(By.textContains("keeps stopping"))) {
			problem("Android says the app froze or crashed");
			ui.pressBack();
		}
		String log = shell("logcat -d -v time -s ReactNativeJS:V AndroidRuntime:E ActivityManager:E libc:F DEBUG:F");
		append("log_" + step + ".txt", log);
		if (log.contains("FATAL EXCEPTION") && log.contains(APP)) problem("crash in the log");
		if (log.contains("reported error")) problem("the app reported an error");
		int worst = 0;
		java.util.regex.Matcher m = Pattern.compile("js busy (\\d+) ms").matcher(log);
		while (m.find()) worst = Math.max(worst, Integer.parseInt(m.group(1)));
		write("longest js stall " + worst + " ms");
		if (!problems.isEmpty()) throw new AssertionError(step + ": " + String.join("; ", problems));
	}
}
