# Foldables and tablets (app)

An open foldable or a tablet shows two pages side by side. Agreed designs: the "Watchloom on foldables" canvas.

- **When:** `isWideWindow` (`utils/layout.ts`): the window is at least `WIDE_MIN_DP` (600) in both directions. A phone turned sideways, a closed foldable and a split screen stay one-sided. Web keeps its own responsive layout.
- **Hooks (`hooks/useLayout.ts`):** `useWide()`; `usePaneWidth()` = the width of the page a component is on (half the window when there are two), use it wherever a component sizes itself by the screen's width; `useSheetInsets` / `useSheetMargins(visible)` = room to leave so a sheet or popup sits on the half that was tapped (`noteTouch`, reported by the root view in App.tsx, picked once per opening).
- **Never at load:** `Dimensions.get("window")` in a constant or a StyleSheet keeps the size of the screen the app started on. Read it in the component.
- **Same tree when folding:** switch styles, don't swap components, where a list must keep its place (Home keeps both lists mounted; `width` is 0 there when wide, so nothing slides and the pan is off).
- **Screens:** Home = Watch List | Upcoming. Info page = banner, title, info, trailer | seasons (movies: credits), cast grid, studios; each side scrolls by itself. Calendar = full-height month with titled days | the picked day's list; no week strip, resize or day popup. Search = one bar across, 4 columns (list view 2), suggestions | recent. The info modal's card sizes come from `useCarouselSize`.
- **Rotation:** `app.json` stays `portrait`; `plugins/withFoldableRotation.js` lets a window of 600 dp and up turn freely, decided in MainActivity at start and on every fold / unfold. It throws at prebuild when MainActivity's template changes.
- **Looking at it without a foldable:** resize an emulator window (`adb shell wm size 1812x2176`, `wm density 420`; `wm size reset` / `wm density reset` after), or the Pixel Fold emulator.
