# Airing notifications

Loaded on demand. Android only; web shows a notice in Settings → Notifications.

## Design
- On-device alarms are primary: the planner reads the saved tracking pages and the cached catalog (no network), 30-day horizon, at most 60 scheduled notifications, stable ids so a re-plan is idempotent.
- Episode alerts only for titles the user is caught up on: status watching / rewatching, tracking `nextEpisode` not yet aired, episodes from `nextEpisode` onward. Movies: release alert + 7-day reminder for tracked, unwatched movies.
- Quiet hours 22:00-08:00: overnight alerts wait for 09:00 and several titles are grouped into one alert ("4 Episodes to Watch Today", body = the show names, expanded = one row per episode).
- Rich Android styles come from the expo-notifications patch (docs/claude/patches.md, `WatchloomAlertCards.kt`), custom views inside `DecoratedCustomViewStyle`. Android cuts an expanded card at 256dp, button row included, so every size there is a budget: measure before adding anything. Two cards:
  - **Picture card** (`bigPicture`, `bigPictureLogo`, `bigPictureCaption`): one episode (still), premiere, finale, whole season at once, movie out today (backdrop). Title logo (else the title in letters) and caption at the bottom left on a dark fade. Collapsed: 80x45 still on the right.
  - **List card** (`list` = JSON rows `{code,name,detail}`, `listText`, `listPoster`): several episodes, movie reminder, pictures off, and what a picture card becomes when its picture can't be downloaded. Collapsed: 32x48 cover on the right. At most `ALERT_LIST_ROWS` (3) rows, fewer at large font sizes.
  - **Season bar** (`bar`, letters `SEASON_BAR`): w = before the tracking pointer, n = in this alert, o = the rest. None for specials, alerts across seasons, seasons over `SEASON_BAR_MAX`.
  - Data `lines` → InboxStyle: the morning group and the digests. Nothing drawable → plain text.
- **"Mark watched" button** (episodes that have aired, movies out today): a notification category per label (`markCategory`), `opensAppToForeground: false`. Android runs `ALERT_ACTION_TASK` (`services/alertActionTask.ts`, expo-task-manager) with the app in the background or closed, and the App.tsx response listener when it's alive; one tap can reach both. `services/alertActions.ts` does the write: reads the tracking doc from the server, decides with `utils/alertMark.ts`, then `markEpisodeWatched` with `onlyIfNext` (pointer re-checked inside the transaction, so late, double and cross-device taps never count twice or move the pointer back). Then `patchSavedTracking`: the planner reads the saved pages, and a stale pointer would make the show look like a backlog and drop its next alerts. Failure or offline → the alert is replaced by one that says so and keeps the button. Alerts carry the `uid` they were planned for; another account's are refused.
- **Feedback on the tap (Android):** with the app closed JS takes seconds to start, so the tap itself is answered natively (`WatchloomMarkFeedback.kt`, called in the patched `NotificationsService`): the alert turns into "Marking S1 E7 as watched…" with a running bar, no button and a short vibration (only when its channel vibrates). `alertActionTask.ts` then replaces it: "✓ S1 E7 marked as watched" (data `markState: done` → silent, gone after 4 s), or the failure text with the button. No answer within 40 s (`EXPIRE_MS`, must stay above `ALERT_MARK_TIMEOUT_MS`; an inexact alarm, so it can come later) → the original alert comes back with its button. Every path through `handleAlertAction` for a mark tap must end in a replaced or dismissed alert. iOS removes a tapped alert itself: nothing extra is shown there.
- **Sample alerts use real titles:** they carry `sample: "1"` and their button only dismisses. Never drop that flag.
- Movie, reminder, digest and untimed-episode alerts fire at 09:00 local. Weekly digest on Sunday 09:00. 25-day reopen nudge after the last app open.
- A daily `expo-background-task` re-plans with the app closed. Re-plans also run after launch, tracking changes, catalog cache writes, switch changes and on return to the app.
- Per-title FCM topics `title-{docId}` plus the `notifyAirings` function (00:30 UTC) send a day-ahead correction push (changed air times, newly announced episodes); `airDates14` is stamped on catalog docs by addShow / syncCatalog / refreshShow / `backfillAirDates`.

## Settings (Settings → Notifications, per device)
All settings are one JSON object (`NotifyPrefs`, `app/src/utils/notifyConfig.ts`, `CacheKey.NOTIFY_PREFS`); the planner and scheduler read it, the screens edit a copy and save the whole object (then a re-plan is requested). The old five-boolean save migrates on parse.
- **Pause:** snooze (1 day / 3 days / 1 week) or off until turned back on; vacation = a local date range. A snooze or vacation drops the alerts that fall inside it; "off for good" plans nothing.
- **Presets:** Essential / Balanced (defaults) / Everything / Custom. A preset only sets the alert-type switches; `presetOf` detects which one the switches match, so it is never stored.
- **Alert types:** new episodes (scope: caught up / watching / all tracked, skip specials, lead time 0–60 min for timed episodes), season premieres (+ day-before heads-up), season / series finales (the last episode of a season in the cached catalog; series finale when TMDB status is Ended / Canceled), show ended, new season announced, air date changed, movie releases, movie reminders (any of 1 / 3 / 7 / 14 days before), weekly digest (weekday, hour, window), daily digest, catch-up (weekly count of aired unwatched episodes), reopen nudge (days).
- **One-off alerts** (`notifyEvents.ts`): "ended" and "new season" come from diffing the cached catalog against the last snapshot (`CacheKey.NOTIFY_SEEN`; a first run only records); "air date changed" compares a pushed correction with what the device knew. They post now, or at the quiet-hours morning (`oneOffTime`). Ids `evt-…` are outside `OUR_PREFIXES`, so a re-plan leaves them alone.
- **Quiet hours:** start / end / morning hour, active weekdays, mode (hold till morning / let premieres, finales and movie releases through / skip).
- **Timing & grouping:** default hour for date-only alerts, look-ahead (7–60 days), max alerts per day (extras fold into one `overflow-` alert), overnight grouping, combine or split episodes of one show, rows per expanded alert.
- **Look & sound:** picture on / off, spoiler-safe (no episode name, no still), importance, lock-screen visibility, sound, vibration. Android freezes a channel's settings once created, except the lock-screen choice, which it ignores on an app's channel: alerts carry `lock` and the patched builder sets it on each. Silent alerts never sound or vibrate, so those switches are hidden then. Each combination is its own channel `airings-{priority}-{sound}{vibrate}-{visibility}`; old variants are deleted and alerts store `data.channel`, so a change re-schedules them onto the new one.
- **Number settings use a slider** (`NumberSlider` over `components/TickSlider`, `sliderMath.ts`, limits in `LIMITS` of `notifyConfig.ts`): snooze / vacation / reminder / digest-window days 1–14, reopen nudge and look-ahead 1–30, alerts per day 0–10 (0 = no limit), rows 2–10. No typing. Older versions let a larger value be typed, up to `custom`: one saved then still counts and shows in the knob, at the slider's end, until the slider is moved. The parser clamps saved values to the same `min`–`custom`. Movie reminders are one or two "days before" values. Selected chips, switches and the slider use `colors.primary` (the brand red), not the accent.
- **Titles:** mute a title for a week / month / for good, or "only chosen titles" (`muted`, `solo`; the Choose titles screen).
- Not built: a Mute button on alerts, a time-zone override, movie release types.

## Files
- `app/src/utils/notifyConfig.ts` settings shape, defaults, presets, parsing; `notifyEvents.ts` one-off alert diffing
- `app/src/utils/airingPlan.ts` pure planner (tests in `app/tests/airingPlan.test.ts`, `notifySettings.test.ts`, `notifyEvents.test.ts`), `airingPush.ts`, `airingReplanSignal.ts`
- `app/src/screens/ProfileScreen/NotificationsScreen.tsx`, its pages `NotificationTitlesScreen.tsx` / `NotificationSummariesScreen.tsx` / `QuietHoursScreen.tsx` (all edit through `hooks/useNotifyPrefs`, one shared store: a page with its own copy undid another's save), `NotificationControls.tsx`
- `app/src/services/airingScheduler.ts`, `airingTask.ts`, `titleTopics.ts`, `notifyPrefs.ts`
- `app/src/services/alertActionTask.ts` (tap → outcome), `alertActions.ts` (the write), `app/src/utils/alertMark.ts` (rules), `app/src/hooks/useAlertMarks.ts` (open app's lists)
- `app/src/hooks/useAiringReplan.ts`, `app/index.ts` (background handler)
- `functions/src/cloudFunctions/notifyAirings.ts`, `functions/src/shared/airDates.ts`

## Known limits
- Force-stopped app or aggressive OEM task killers: no alarms or pushes until the app is reopened.
- Switches are per device. Old builds get nothing. iOS is not covered.
- Alerts use titles in the saved tracking pages and the cached catalog; nothing is fetched. Android groups notifications automatically, no explicit summary.

## Testing
- Settings → Updates (test) → "Send Sample Alerts" posts one alert of every kind at once (from the saved titles) to check the styles.
- Settings → Updates (test) → "Schedule Fake Airing In 2 Min", swipe the app away, the alert fires. Reboot the emulator: it still fires. `adb shell am force-stop` means no delivery by design.
- `npm run test:emulator` (repo root, needs the Firebase CLI): "Mark watched" against the Auth + Firestore emulators with the real `firestore.rules`. Skipped in a plain `npm test`.
- `app/tests/alertChaos.test.ts`: random libraries, settings and button data. `app/tests/alertActionTask.test.ts`: the tap handler.
