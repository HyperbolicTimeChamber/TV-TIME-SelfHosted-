import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { AppState, View, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CommonActions, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import Animated, {
	interpolateColor,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
	type SharedValue,
} from "react-native-reanimated";
import { colors, themedStyles } from "../../theme";
import { HomeStackParamList, Route } from "../../types";
import { HomeList } from "../../enums";
import { useWide } from "../../hooks/useLayout";
import { glideEdges } from "../../utils/pillGlide";
import { useAppPrefsStore } from "../../stores/appPrefsStore";
import { useMediaFilterStore } from "../../stores/mediaFilterStore";
import FilterButton from "../../components/FilterButton";
import WatchlistTab from "./WatchlistTab";
import UpcomingTab from "./UpcomingTab";

type HomeTab = Route.WATCHLIST | Route.UPCOMING;

const TABS: { key: HomeTab; label: string }[] = [
	{ key: Route.WATCHLIST, label: "Watch List" },
	{ key: Route.UPCOMING, label: "Upcoming" },
];
const SLIDE_MS = 250;
/** On Upcoming a rightward drag is claimed this early, inside the bottom pager's 16dp paging slop —
 *  any later and the pager (swipeable there, for Calendar) intercepts it first */
const UPCOMING_BACK_PX = 6;
/** On Watch List every horizontal drag is claimed at this distance: past the cards' own swipes
 *  (10dp, so a card swipe always wins) and inside the bottom pager's paging slop (ViewPager2:
 *  2 × touch slop = 16dp) — the pager stays swipeable on all of Home, so it must never get one */
const WATCHLIST_CLAIM_PX = 12;
const TURN_SHARE = 0.3;
const FLICK_VELOCITY = 500;
const PRELOAD_TABS = [Route.CALENDAR, Route.SEARCH, Route.PROFILE];
const PRELOAD_START_MS = 4000;
const PRELOAD_GAP_MS = 1500;
/** Upcoming pre-mounts this long after Home, once JS is idle — mounting it mid-drag janked the slide */
const UPCOMING_MOUNT_MS = 1500;

const REPAINT_AFTER_SLIDE_MS = 100;
const REPAINT_NUDGE_PX = 0.5;
const REPAINT_MS = 50;

/**
 * Sends the row's position to its views again. The page and underline's transforms go through
 * Reanimated's synchronous update, and one can be lost (seen after a resume and on Home's first
 * mount: the label, updated by the commit path, moved while they stayed). Assigning the same value
 * writes nothing, so the position steps off by half a pixel and eases back over a few frames
 */
function repaintRow(pos: SharedValue<number>, to: number) {
	pos.value = to + REPAINT_NUDGE_PX;
	pos.value = withTiming(to, { duration: REPAINT_MS });
}

/** The tab being pressed (its label dims), NO_TAB otherwise */
const NO_TAB = -1;
const PRESSED_OPACITY = 0.7;

/**
 * A tab's label: active colour from the row's position, on the UI thread like the row and the
 * underline. Read from React state it stayed on the old tab for as long as JS was busy, under an
 * underline and page that had already moved
 */
function TabLabel({
	label,
	tabIndex,
	pos,
	width,
	both,
	pressedTab,
}: Readonly<{
	label: string;
	tabIndex: number;
	pos: SharedValue<number>;
	width: number;
	/** Both pages on screen: every label is the active one */
	both: boolean;
	pressedTab: SharedValue<number>;
}>) {
	// Plain strings: a worklet must not capture the mutable `colors` palette (Reanimated freezes
	// captured objects in dev, and the next theme switch then fails to assign into it)
	const { primary, textSecondary } = colors;
	const animated = useAnimatedStyle(() => ({
		color: both
			? primary
			: interpolateColor(
					pos.value,
					// A zero width would divide by zero and crash the worklet
					[0, Math.max(1, width)],
					tabIndex === 0 ? [primary, textSecondary] : [textSecondary, primary],
				),
		opacity: pressedTab.value === tabIndex ? PRESSED_OPACITY : 1,
	}));
	return (
		<Animated.Text allowFontScaling={false} style={[styles.tabLabel, animated]}>
			{label}
		</Animated.Text>
	);
}

export default function HomeScreen() {
	const { top } = useSafeAreaInsets();
	const { width: windowW } = useWindowDimensions();
	// Side by side pages: both show, nothing slides. The tree stays the same, so folding and unfolding
	// keeps the lists where they were
	const wide = useWide();
	const pageW = wide ? windowW / TABS.length : windowW;
	/** How far the row moves per tab */
	const width = wide ? 0 : windowW;
	const navigation = useNavigation();
	const route = useRoute<RouteProp<HomeStackParamList, Route.HOME_TABS>>();
	// A cold start opens on the tab chosen in Settings -> Home, unless a link / alert asks for one
	const [tab, setTab] = useState<HomeTab>(
		() => route.params?.screen ?? useAppPrefsStore.getState().prefs.homeTab,
	);
	// Upcoming mounts once Home has settled (it fetches), or the first time it's shown if sooner
	const [upcomingOpened, setUpcomingOpened] = useState(tab === Route.UPCOMING || wide);

	// Bottom tab bar / links ask for a tab through params — consume them so a repeat works
	const requested = route.params?.screen;
	useEffect(() => {
		if (!requested) return;
		setTab((cur) => (cur === requested ? cur : requested));
		navigation.setParams({ screen: undefined } as never);
	}, [requested, navigation]);

	useEffect(() => {
		if (tab === Route.UPCOMING || wide) setUpcomingOpened(true);
	}, [tab, wide]);

	// Mirror for the pan worklet — a gesture rebuilt mid-drag would cut the drag off
	const upcomingMounted = useSharedValue(upcomingOpened);
	// Pre-mount Upcoming while nothing's happening, so the first swipe slides over a built page
	useEffect(() => {
		upcomingMounted.value = upcomingOpened;
		if (upcomingOpened) return;
		let idle: number | undefined;
		const timer = setTimeout(() => {
			idle = requestIdleCallback(() => setUpcomingOpened(true));
		}, UPCOMING_MOUNT_MS);
		return () => {
			clearTimeout(timer);
			if (idle !== undefined) cancelIdleCallback(idle);
		};
	}, [upcomingOpened, upcomingMounted]);

	const index = TABS.findIndex((t) => t.key === tab);
	// `index` on the UI thread. Written the moment a tab change *starts* (this pan's onEnd, a
	// tab tap) rather than when React re-renders: a second swipe begun during the 250ms slide
	// otherwise read the old tab, and a swipe back to Watch List did nothing at all.
	const indexSV = useSharedValue(index);
	useEffect(() => {
		indexSV.value = index;
	}, [index, indexSV]);
	// Row position in px (0 = Watch List, width = Upcoming); follows the finger while dragging
	const pos = useSharedValue(index * width);
	const dragging = useSharedValue(false);
	// Where the finger went down, for the manual activation below
	const downX = useSharedValue(0);
	const downY = useSharedValue(0);
	// Where the row is sliding to — a swipe / tap sets it with its slide, so the `tab` re-render
	// that follows doesn't restart the slide mid-flight (the hitch at the end of a swipe)
	const settle = useSharedValue(index * width);
	// translationX at activation — the pan only starts after its claim distance, else the row jumps
	const grab = useSharedValue(0);
	const placedW = useRef(width);
	useEffect(() => {
		const to = index * width;
		// Folded, unfolded or turned: straight to its new place
		if (placedW.current !== width) {
			placedW.current = width;
			dragging.value = false;
			settle.value = to;
			pos.value = to;
			return;
		}
		if (dragging.value || settle.value === to) return;
		settle.value = to;
		pos.value = withTiming(to, { duration: SLIDE_MS });
	}, [index, width, pos, dragging, settle]);

	// Back from background the row can come back at Watch List while `tab` still says Upcoming
	// (view restored / gesture cut off mid-drag) — snap it back to the tab state
	const target = useRef(index);
	target.current = index;
	useEffect(() => {
		const sub = AppState.addEventListener("change", (state) => {
			// Leaving the app puts Home back on its start tab (Settings -> Home). Done on the way out,
			// so it's already there on return and a tapped alert / link arriving then still wins
			if (state === "background") {
				const start = useAppPrefsStore.getState().prefs.homeTab;
				if (start === Route.UPCOMING) setUpcomingOpened(true);
				target.current = TABS.findIndex((t) => t.key === start);
				setTab(start);
				return;
			}
			if (state !== "active") return;
			dragging.value = false;
			indexSV.value = target.current;
			settle.value = target.current * width;
			repaintRow(pos, target.current * width);
		});
		return () => sub.remove();
	}, [pos, dragging, settle, indexSV, width]);

	// Once a tab change has settled, send its position again (see repaintRow)
	useEffect(() => {
		const timer = setTimeout(() => {
			const to = index * width;
			if (!dragging.value && settle.value === to) repaintRow(pos, to);
		}, SLIDE_MS + REPAINT_AFTER_SLIDE_MS);
		return () => clearTimeout(timer);
	}, [index, width, pos, dragging, settle]);

	const calendarEnabled = useAppPrefsStore((s) => s.prefs.calendarEnabled);
	useEffect(() => {
		const parent = navigation.getParent();
		if (!parent) return;
		const tabs = PRELOAD_TABS.filter((name) => calendarEnabled || name !== Route.CALENDAR);
		const timers = tabs.map((name, i) =>
			setTimeout(
				() => parent.dispatch(CommonActions.preload(name)),
				PRELOAD_START_MS + i * PRELOAD_GAP_MS,
			),
		);
		return () => timers.forEach(clearTimeout);
	}, [navigation, calendarEnabled]);

	// Upcoming → Calendar belongs to the bottom pager, the one thing that can slide Calendar in
	// under the finger (this pan, clamped at Upcoming, moved nothing and jumped on release). The
	// pager's swipe is on for all of Home (SwipeTabsScreen): switching it on from here once
	// Upcoming showed waited on a React render, so a quick swipe on to Calendar right after
	// landing found it still off. Which drags it gets is decided on the UI thread instead — the
	// pan below claims every horizontal drag on Watch List (WATCHLIST_CLAIM_PX) and rightward
	// ones on Upcoming (UPCOMING_BACK_PX) before the pager's slop, so it only ever gets leftward
	// drags on Upcoming.

	// What a tab change needs from React; the slide itself never waits for it
	const applyTab = useCallback((key: HomeTab) => {
		if (key === Route.UPCOMING) setUpcomingOpened(true);
		setTab(key);
	}, []);

	// Tab taps are recognised on the UI thread: with touchables a busy JS thread swallowed them
	const pressedTab = useSharedValue(NO_TAB);
	const tabTaps = useMemo(
		() =>
			TABS.map((t, i) =>
				Gesture.Tap()
					.onBegin(() => {
						"worklet";
						pressedTab.value = i;
					})
					.onEnd((_e, success) => {
						"worklet";
						if (!success) return;
						indexSV.value = i;
						settle.value = i * width;
						pos.value = withTiming(i * width, { duration: SLIDE_MS });
						runOnJS(applyTab)(t.key);
					})
					.onFinalize(() => {
						"worklet";
						pressedTab.value = NO_TAB;
					}),
			),
		[applyTab, indexSV, pos, pressedTab, settle, width],
	);

	// Built once. Rebuilding a gesture the moment a drag ends (which `index` in the deps did)
	// re-configures the detector mid-finalise and drops the handler's callbacks — the same
	// trap the Calendar's pagers call out. Which direction this pan claims therefore can't be
	// baked into activeOffsetX any more; it's decided per touch against `indexSV` instead.
	const pan = useMemo(
		() =>
			Gesture.Pan()
				.enabled(!wide)
				.manualActivation(true)
				.onTouchesDown((e) => {
					"worklet";
					downX.value = e.allTouches[0].absoluteX;
					downY.value = e.allTouches[0].absoluteY;
				})
				.onTouchesMove((e, state) => {
					"worklet";
					const touch = e.allTouches[0];
					const dx = touch.absoluteX - downX.value;
					const dy = touch.absoluteY - downY.value;
					// Up / down belongs to the list (the old failOffsetY([-15, 15]))
					if (Math.abs(dy) > 15) {
						state.fail();
						return;
					}
					// Upcoming: rightward → Watch List, claimed early (see UPCOMING_BACK_PX); leftward
					// is the bottom pager's, on to Calendar. Watch List claims both ways before the
					// pager can (see WATCHLIST_CLAIM_PX): leftward slides to Upcoming, rightward is
					// held so the pager doesn't overscroll Home (the row stays clamped at 0).
					if (indexSV.value === 1) {
						if (dx < -UPCOMING_BACK_PX) state.fail();
						else if (dx > UPCOMING_BACK_PX && dx > Math.abs(dy) * 2) state.activate();
						return;
					}
					if (Math.abs(dx) > WATCHLIST_CLAIM_PX) state.activate();
				})
				.onStart((e) => {
					"worklet";
					dragging.value = true;
					grab.value = e.translationX;
					// Not pre-mounted yet (swiped right away) — mount now
					if (indexSV.value === 0 && !upcomingMounted.value) {
						upcomingMounted.value = true;
						runOnJS(setUpcomingOpened)(true);
					}
				})
				.onUpdate((e) => {
					"worklet";
					const from = indexSV.value * width;
					pos.value = Math.min(width, Math.max(0, from - (e.translationX - grab.value)));
				})
				.onEnd((e) => {
					"worklet";
					const current = indexSV.value;
					let next = current;
					if (
						current === 0 &&
						(e.translationX < -width * TURN_SHARE || e.velocityX < -FLICK_VELOCITY)
					)
						next = 1;
					if (
						current === 1 &&
						(e.translationX > width * TURN_SHARE || e.velocityX > FLICK_VELOCITY)
					)
						next = 0;
					indexSV.value = next;
					settle.value = next * width;
					pos.value = withTiming(next * width, { duration: SLIDE_MS });
					if (next !== current) runOnJS(setTab)(TABS[next].key);
				})
				// Cancelled drags (the system back gesture, a parent claiming the touch) never
				// reach onEnd — without this the row stays stuck wherever the finger left it
				.onFinalize(() => {
					"worklet";
					if (!dragging.value) return;
					dragging.value = false;
					const to = indexSV.value * width;
					if (settle.value !== to) {
						settle.value = to;
						pos.value = withTiming(to, { duration: SLIDE_MS });
					}
				}),
		[wide, width, pos, dragging, settle, grab, upcomingMounted, indexSV, downX, downY],
	);

	// The filter button: once a list has loaded, unless neither has anything at all
	const hasTitles = useMediaFilterStore((s) => s.hasTitles);
	const showFilter =
		hasTitles[HomeList.WATCHLIST] !== null &&
		!!(hasTitles[HomeList.WATCHLIST] || hasTitles[HomeList.UPCOMING]);
	// Its pills close on a tab change and on leaving Home
	const closeFilter = useCallback(() => useMediaFilterStore.getState().setMenuOpen(false), []);
	useEffect(closeFilter, [tab, closeFilter]);
	useEffect(() => {
		const offs = [
			navigation.addListener("blur", closeFilter),
			navigation.getParent()?.addListener("blur", closeFilter),
		];
		return () => offs.forEach((off) => off?.());
	}, [navigation, closeFilter]);

	// Tab trees don't depend on HomeScreen state — keep them out of its re-renders
	const watchlist = useMemo(() => <WatchlistTab />, []);
	const upcoming = useMemo(() => (upcomingOpened ? <UpcomingTab /> : null), [upcomingOpened]);

	const pages = useAnimatedStyle(() => ({ transform: [{ translateX: -pos.value }] }));
	// The underline's front edge leads the page, the back one follows (glideEdges). Transforms only, as the pages
	const tabW = windowW / TABS.length;
	const indicator = useAnimatedStyle(() => {
		const { start, end } = glideEdges(width > 0 ? pos.value / width : 0);
		return {
			transform: [{ translateX: ((start + end - 1) / 2) * tabW }, { scaleX: end - start }],
		};
	});

	return (
		<View style={styles.container}>
			<View style={[styles.tabBar, { paddingTop: top }]}>
				{TABS.map((t, i) => (
					<GestureDetector key={t.key} gesture={tabTaps[i]}>
						<View
							style={styles.tab}
							accessible
							accessibilityRole="tab"
							accessibilityLabel={t.label}
							accessibilityState={{ selected: wide || t.key === tab }}
							onAccessibilityTap={() => applyTab(t.key)}
						>
							<TabLabel
								label={t.label}
								tabIndex={i}
								pos={pos}
								width={width}
								both={wide}
								pressedTab={pressedTab}
							/>
						</View>
					</GestureDetector>
				))}
				<Animated.View
					style={[styles.indicator, { width: wide ? windowW : windowW / TABS.length }, indicator]}
				/>
			</View>
			<GestureDetector gesture={pan}>
				<View style={styles.clip}>
					<Animated.View style={[styles.pages, { width: pageW * TABS.length }, pages]}>
						<View style={[wide && styles.page, { width: pageW }]}>{watchlist}</View>
						<View style={[wide && styles.page, { width: pageW }]}>{upcoming}</View>
					</Animated.View>
				</View>
			</GestureDetector>
			{/* Outside the pan: a swipe starting beside the button is still the list's */}
			{showFilter && <FilterButton />}
		</View>
	);
}

const styles = themedStyles(() => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background },
	tabBar: { flexDirection: "row", backgroundColor: colors.background },
	tab: { flex: 1, alignItems: "center", paddingVertical: 14 },
	tabLabel: {
		fontWeight: "900",
		fontSize: 16,
		textTransform: "uppercase",
		letterSpacing: 1,
		color: colors.textSecondary,
	},
	indicator: {
		position: "absolute",
		bottom: 0,
		left: 0,
		height: 2,
		backgroundColor: colors.primary,
	},
	clip: { flex: 1, overflow: "hidden" },
	pages: { flex: 1, flexDirection: "row" },
	// A swiped card leaves its own page only, not over the one beside it
	page: { overflow: "hidden" },
}));
