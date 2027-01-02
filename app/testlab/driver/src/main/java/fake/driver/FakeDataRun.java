package fake.driver;

import static fake.driver.Phone.*;

import android.graphics.Rect;
import android.os.SystemClock;

import androidx.test.uiautomator.By;

import org.junit.Assume;
import org.junit.FixMethodOrder;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TestName;
import org.junit.runners.MethodSorters;

import java.util.List;

/**
 * One pass over the app on made-up data. Each step starts the app itself and stands alone: a failed one is noted and
 * the next still runs. Most important first, so a slow phone that runs out of time only drops the last ones.
 */
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
public class FakeDataRun {
	/** Test Lab stops at 5 minutes: leave time to save */
	private static final long LIMIT_MS = 265_000;
	@Rule public TestName name = new TestName();

	private interface Step {
		void run(Phone p) throws Exception;
	}

	private void step(Step body) {
		String id = name.getMethodName();
		if (SystemClock.elapsedRealtime() - STARTED > LIMIT_MS) {
			append("results.txt", clock() + "\t" + id + "\tSKIPPED no time left");
			Assume.assumeTrue("no time left", false);
		}
		Phone p = new Phone(id);
		// Test Lab turns animations off on most phones: nothing would be seen of them
		Phone.animations(!id.contains("noAnimations"));
		try {
			body.run(p);
		} catch (Exception e) {
			p.problem("script: " + e);
		}
		p.end();
	}

	private static final String NEXT = "WHAT'S UP NEXT";

	private static int headingY() {
		Rect r = bounds(text(NEXT));
		return r == null ? -1 : r.top;
	}

	/** After a mark: the heading is back where it was and the first card isn't cut off under it */
	private static void checkRest(Phone p, int before, String what) {
		sleep(2600);
		int now = headingY();
		p.check(now >= 0 && Math.abs(now - before) <= 3, what + ": heading rests where it was (" + before + " -> " + now + ")");
		List<Rect> marks = markButtons();
		float size = 38 * dp();
		p.check(!marks.isEmpty() && marks.get(0).height() > size * .95f, what + ": first card is whole");
	}

	@Test public void s01_coldStart() {
		step(p -> {
			p.open("net=fast", true);
			sleep(1200);
			p.shot("home");
			p.frames("start");
			down(6);
			p.frames("scroll");
			p.shot("scrolled");
			up(3);
			p.frames("back");
		});
	}

	@Test public void s02_marks() {
		step(p -> {
			p.open("net=fast", false);
			sleep(1500);
			int y = headingY();
			List<Rect> marks = markButtons();
			if (!p.check(y >= 0 && marks.size() >= 3, "heading and mark buttons found (" + marks.size() + ")")) return;
			p.write("mark 1 now");
			tap(marks.get(0).centerX(), marks.get(0).centerY());
			checkRest(p, y, "mark");
			p.shot("marked");
			p.frames("mark");
			marks = markButtons();
			p.write("two quick marks now");
			tap(marks.get(0).centerX(), marks.get(0).centerY());
			sleep(250);
			tap(marks.get(1).centerX(), marks.get(1).centerY());
			checkRest(p, y, "two quick marks");
			p.shot("marked2");
			p.frames("quick");
			// With some of the history showing above
			ui.swipe(width() * 2 / 5, height() / 2, width() * 2 / 5, height() / 2 + (int) (110 * dp()), 60);
			sleep(900);
			y = headingY();
			marks = markButtons();
			if (y < 0 || marks.isEmpty()) {
				p.problem("no heading with the history showing");
				return;
			}
			for (Rect m : marks) {
				if (m.top < y) continue;
				p.write("mark with history showing now");
				tap(m.centerX(), m.centerY());
				break;
			}
			sleep(2600);
			p.shot("history_mark");
			p.frames("history");
		});
	}

	@Test public void s03_finale() {
		step(p -> {
			p.open("net=fast", false);
			sleep(1200);
			int y = headingY();
			Rect finale = null;
			for (int i = 0; i < 9 && finale == null; i++) {
				finale = bounds(text("FINALE"));
				if (finale != null && finale.bottom > height() * .85f) finale = null;
				if (finale == null) {
					ui.swipe(width() * 2 / 5, height() * 3 / 5, width() * 2 / 5, height() * 2 / 5, 40);
					sleep(700);
				}
			}
			if (finale == null) {
				p.problem("no finale card near the top");
				return;
			}
			for (Rect m : markButtons()) {
				if (Math.abs(m.centerY() - finale.centerY()) > 60 * dp()) continue;
				p.write("finale mark now");
				tap(m.centerX(), m.centerY());
				break;
			}
			sleep(700);
			p.shot("during");
			sleep(2600);
			p.shot("after");
			p.frames("finale");
			int now = headingY();
			p.write("heading " + y + " -> " + now);
			List<Rect> marks = markButtons();
			p.check(!marks.isEmpty() && marks.get(0).height() > 36 * dp(), "first card is whole");
		});
	}

	@Test public void s04_carousel() {
		step(p -> {
			p.open("net=fast", false);
			sleep(1000);
			List<Rect> marks = markButtons();
			if (marks.size() < 2) {
				p.problem("no card to open");
				return;
			}
			Rect card = marks.get(1);
			long from = SystemClock.elapsedRealtime();
			tap(card.left - (int) (24 * dp()), card.centerY());
			boolean opened = waitFor(textLike("Mark (as|\\d).*"), 6000);
			p.check(opened, "episode card opens");
			if (!opened) {
				// Once more, so a lost tap doesn't cost the whole carousel check
				tap(card.left - (int) (24 * dp()), card.centerY());
				if (!p.check(waitFor(textLike("Mark (as|\\d).*"), 6000), "episode card opens on the second tap")) return;
			}
			p.write("card open after " + (SystemClock.elapsedRealtime() - from) + " ms");
			sleep(150);
			String first = centred();
			fling(.8f, .5f, .2f, .5f);
			sleep(1100);
			String second = centred();
			p.check(first != null && !first.equals(second), "first swipe moves on (" + first + " -> " + second + ")");
			p.shot("swiped");
			for (int i = 0; i < 5; i++) {
				fling(.8f, .5f, .2f, .5f);
				sleep(220);
			}
			sleep(900);
			p.shot("fast");
			p.write("after five fast swipes " + centred());
			p.frames("swipes");
			ui.pressBack();
			p.check(waitGone(textLike("Mark (as|\\d).*"), 2500), "card closes");
			p.shot("closed");
		});
	}

	/** The episode line in the middle of the carousel */
	private static String centred() {
		try {
			for (androidx.test.uiautomator.UiObject2 o : ui.findObjects(CARD)) {
				Rect r = o.getVisibleBounds();
				if (r.left > width() * .05f && r.centerX() < width() * .7f && r.top > height() * .3f && r.width() > 30 * dp() && o.getText().length() < 12) return o.getText();
			}
		} catch (Exception e) {
			return null;
		}
		return null;
	}

	/** Last: each request takes seconds, so this one alone can eat a minute */
	@Test public void s13_slowServer() {
		step(p -> {
			p.open("net=slow", true);
			p.shot("first_card");
			sleep(1500);
			int y = headingY();
			List<Rect> marks = markButtons();
			if (!marks.isEmpty()) {
				p.write("slow mark now");
				tap(marks.get(0).centerX(), marks.get(0).centerY());
				sleep(700);
				p.shot("saving");
				sleep(6500);
				p.shot("saved");
				p.write("heading " + y + " -> " + headingY());
			}
			page(2);
			sleep(500);
			p.shot("search_loading");
			page(3);
			sleep(500);
			p.shot("profile_loading");
			p.frames("slow");
		});
	}

	/** The phone's "Remove animations" setting: one mark after the other, each row as tall as the last */
	@Test public void s05_noAnimations() {
		step(p -> {
			p.open("net=fast", false);
			sleep(1500);
			for (int i = 1; i <= 2; i++) {
				List<Rect> marks = waitForMarks(2);
				int y = headingY();
				if (!p.check(y >= 0 && marks.size() >= 2, "heading and mark buttons found")) return;
				tap(marks.get(0).centerX(), marks.get(0).centerY());
				if (i == 2) {
					sleep(250);
					tap(marks.get(1).centerX(), marks.get(1).centerY());
				}
				checkRest(p, y, i == 1 ? "no animations" : "no animations, two quick marks");
				p.shot("marks" + i);
			}
		});
	}

	/** Marks while the phone is busy with something else */
	@Test public void s05_busyPhone() {
		step(p -> {
			p.open("net=fast&busy=1", false);
			sleep(2500);
			for (int i = 0; i < 2; i++) {
				List<Rect> marks = waitForMarks(2);
				int y = headingY();
				if (!p.check(y >= 0 && marks.size() >= 2, "heading and mark buttons found")) return;
				p.write("two marks on a busy phone now");
				tap(marks.get(0).centerX(), marks.get(0).centerY());
				sleep(250);
				tap(marks.get(1).centerX(), marks.get(1).centerY());
				sleep(2500);
				checkRest(p, y, "busy phone");
				p.shot("busy" + i);
			}
			link("fakedata://set?net=fast");
			sleep(300);
		});
	}

	@Test public void s06_refusedWrites() {
		step(p -> {
			p.open("net=fast", false);
			sleep(1000);
			// The refusal lands before, while and after the marked card's row joins the history
			for (int wait : new int[] { 0, 150, 350, 900 }) {
				link("fakedata://set?net=refuse&wait=" + wait);
				sleep(300);
				List<Rect> marks = waitForMarks(2);
				int y = headingY();
				if (!p.check(y >= 0 && !marks.isEmpty(), "heading and mark buttons found")) break;
				tap(marks.get(0).centerX(), marks.get(0).centerY());
				waitFor(By.text("OK"), 5000);
				Rect ok = bounds(By.text("OK"));
				p.check(ok != null, "message after a mark refused after " + wait + " ms");
				p.shot("refused" + wait);
				if (ok != null) tap(ok.centerX(), ok.centerY());
				checkRest(p, y, "mark refused after " + wait + " ms");
			}
			link("fakedata://set?net=hang");
			sleep(300);
			link("watchloom://show/tv/37854");
			sleep(1500);
			p.shot("no_answer");
			ui.pressBack();
			sleep(500);
		});
	}

	@Test public void s07_themes() {
		step(p -> {
			p.open("net=fast", false);
			sleep(800);
			long from = SystemClock.elapsedRealtime();
			link("fakedata://set?theme=light");
			sleep(400);
			p.shot("switching");
			boolean back = waitFor(CARD, 8000);
			p.write("cards back after " + (SystemClock.elapsedRealtime() - from) + " ms");
			p.check(back, "Watch List is back after the switch");
			sleep(700);
			p.shot("light_home");
			for (int i = 1; i < 4; i++) {
				page(i);
				sleep(1300);
				p.shot("light_page" + i);
			}
			if (p.tap(text("Hall of Shame"), "Hall of Shame")) {
				sleep(1800);
				p.shot("light_history");
				p.frames("themes");
				down(6);
				p.frames("history");
				p.shot("light_history_far");
			}
			link("fakedata://set?theme=dark");
			sleep(700);
		});
	}

	@Test public void s08_seasons() {
		step(p -> {
			p.open("net=fast", false);
			link("watchloom://show/tv/37854");
			p.check(waitFor(text("Episodes"), 6000), "show page opens");
			sleep(1200);
			p.shot("show");
			down(2);
			sleep(500);
			// One with many episodes, clear of the page's edges
			Rect season = null;
			for (int n : new int[] {21, 19, 17, 18, 16, 15, 13, 9, 8, 6, 7, 10, 11, 12, 14, 4, 3}) {
				Rect r = bounds(text("Season " + n));
				if (r != null && r.top > height() * .2f && r.bottom < height() * .75f) {
					season = r;
					break;
				}
			}
			if (season != null) {
				tap(season.centerX(), season.centerY());
				sleep(1300);
				p.shot("season_open");
				p.frames("open");
				down(5);
				p.frames("scroll");
				p.shot("season_far");
			} else p.problem("no season to open");
		});
	}

	@Test public void s09_pages() {
		step(p -> {
			p.open("net=fast", false);
			sleep(600);
			for (int round = 0; round < 2; round++) {
				for (int i = 1; i <= 4; i++) {
					page(i % 4);
					sleep(round == 0 ? 700 : 180);
				}
			}
			sleep(800);
			p.check(waitFor(CARD, 2000), "Home after fast page changes");
			p.frames("pages");
			p.tap(text("Upcoming"), "Upcoming");
			sleep(900);
			p.shot("upcoming");
			down(4);
			p.frames("upcoming");
			fling(.1f, .5f, .9f, .5f);
			sleep(700);
			p.shot("swiped_back");
			page(1);
			sleep(900);
			fling(.85f, .35f, .15f, .35f);
			sleep(900);
			p.shot("next_month");
			p.frames("calendar");
		});
	}

	@Test public void s10_search() {
		step(p -> {
			p.open("net=fast", false);
			page(2);
			sleep(1500);
			p.shot("trending");
			if (!p.tap(textLike("Search Shows.*"), "search field")) return;
			sleep(900);
			shell("input text the");
			sleep(500);
			ui.pressEnter();
			sleep(2200);
			p.shot("results");
			down(5);
			p.frames("results");
			p.shot("results_far");
		});
	}

	@Test public void s11_turnAndText() {
		step(p -> {
			p.open("net=fast", false);
			sleep(500);
			ui.setOrientationLeft();
			sleep(2200);
			p.shot("turned");
			ui.setOrientationNatural();
			sleep(1200);
			ui.unfreezeRotation();
			p.shot("upright");
			shell("settings put system font_scale 1.3");
			sleep(300);
			p.open("net=fast", false);
			sleep(900);
			p.shot("big_text");
			page(3);
			sleep(1000);
			p.shot("big_text_profile");
			shell("settings put system font_scale 1.0");
		});
	}

	@Test public void s12_trailer() {
		step(p -> {
			p.open("net=fast", false);
			link("watchloom://show/movie/693134");
			sleep(2500);
			Rect play = null;
			for (int i = 0; i < 4 && play == null; i++) {
				play = bounds(label("Play .*trailer"));
				if (play == null || play.centerY() > height() * .9f) {
					play = null;
					ui.swipe(width() / 2, height() * 3 / 4, width() / 2, height() * 2 / 5, 30);
					sleep(500);
				}
			}
			if (play == null) {
				p.problem("no trailer on the page");
				return;
			}
			// A tap on a page that still coasts only stops it
			for (int i = 0; i < 2; i++) {
				sleep(900);
				play = bounds(label("Play .*trailer"));
				if (play == null) break;
				p.write("trailer tap " + (i + 1));
				tap(play.centerX(), play.centerY());
				sleep(1200);
				if (bounds(label("Play .*trailer")) == null) break;
			}
			p.check(bounds(label("Play .*trailer")) == null, "trailer opens");
			sleep(3300);
			p.shot("trailer");
			ui.setOrientationLeft();
			sleep(2000);
			p.shot("trailer_turned");
			ui.setOrientationNatural();
			sleep(300);
			p.shot("trailer_upright_at_once");
			sleep(1500);
			p.shot("trailer_upright");
			ui.unfreezeRotation();
		});
	}
}
