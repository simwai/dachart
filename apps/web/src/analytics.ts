import { from } from 'super-result'

// Anonymous usage events for the self-hosted Umami instance whose
// pageview tag rides in index.html. The events carry counts and
// categories only -- never a symbol, a script source or anything that
// identifies a user -- and they exist so feature usage (a finished
// backtest, an opened walk-forward panel) is visible at all: a
// pageview-only setup cannot tell a visitor who ran a strategy from
// one who bounced off the chart.

interface UmamiTracker {
  track: (name: string, data?: Readonly<Record<string, string | number>>) => void
}

export const ANALYTICS_EVENT = {
  appOpened: 'app_opened',
  scriptRun: 'script_run',
  backtestCompleted: 'backtest_completed',
  wfoOpened: 'wfo_opened',
  monteCarloRun: 'monte_carlo_run',
  wfoJobResumed: 'wfo_job_resumed',
  jobCancel: 'job_cancel',
  jobPause: 'job_pause',
  jobResume: 'job_resume',
  optimiserApply: 'optimiser_apply',
  /** The best card's new-job button was tapped on a settled,
   * already-applied result: the entry point that replaced the
   * redundant apply button at that spot. */
  optimiserNewJob: 'optimiser_new_job',
  wfoPresetApplied: 'wfo_preset_applied',
  densityChanged: 'density_changed',
  /** The app colour theme was switched; the payload names the theme
   * switched to, so the split shows whether anyone leaves the dark
   * default at all. */
  themeChanged: 'theme_changed',
  /** The UI language was switched in the language dropdown; the
   * payload names the language switched to, so the split shows which
   * of the shipped locales anyone actually picks. */
  languageChanged: 'language_changed',
  optimiserViewChanged: 'optimiser_view_changed',
  optimiserFieldHelpOpened: 'optimiser_field_help_opened',
  settingsResetDefaults: 'settings_reset_defaults',
  registerClicked: 'register_clicked',
  shareCreated: 'share_created',
  guestModalShown: 'guest_modal_shown',
  guestModalSignupClicked: 'guest_modal_signup_clicked',
  guestModalDismissed: 'guest_modal_dismissed',
  scriptPublished: 'script_published',
  scriptUpdated: 'script_updated',
  scriptBoosted: 'script_boosted',
  scriptCommented: 'script_commented',
  libraryOpened: 'library_opened',
  /** A parameter set from the account history or a named set was
   * applied to the chart's script from the optimiser's run list. */
  paramSetApplied: 'param_set_applied',
  /** A top candidate was kept as a named parameter set. */
  paramSetSaved: 'param_set_saved',
  /** The settings sheet's load-last button applied the newest
   * stored winner for the script. */
  paramLastOptLoaded: 'param_last_opt_loaded',
  /** A named parameter set was deleted. */
  paramSetDeleted: 'param_set_deleted',
  /** A named parameter set was renamed. */
  paramSetRenamed: 'param_set_renamed',
  /** Paper trading: the funnel from attention to a running book —
   * an instance created, started, and revisited in its detail view
   * are the paper feature's activation steps. */
  paperInstanceCreated: 'paper_instance_created',
  paperInstanceStarted: 'paper_instance_started',
  paperInstancePaused: 'paper_instance_paused',
  paperInstanceResumed: 'paper_instance_resumed',
  paperInstanceStopped: 'paper_instance_stopped',
  paperInstanceRemoved: 'paper_instance_removed',
  paperDetailOpened: 'paper_detail_opened',
  paperExportDownloaded: 'paper_export_downloaded',
} as const

export type AnalyticsEventName = (typeof ANALYTICS_EVENT)[keyof typeof ANALYTICS_EVENT]

interface QueuedEvent {
  readonly name: AnalyticsEventName
  readonly data: Readonly<Record<string, string | number>> | undefined
}

const _queue: QueuedEvent[] = []
let _flushTimer: number | undefined
let _flushAttempts = 0

// The tracker script loads async and is a prime blocker target, so an
// event fired during boot can precede window.umami by seconds -- or
// it never arrives at all. Events queue until the tracker shows up;
// the retry gives up after roughly ten seconds and drops the queue,
// because a blocked tracker means the visitor opted out of being
// counted, not that the app should buffer forever.
const FLUSH_INTERVAL_MS = 250
const FLUSH_MAX_ATTEMPTS = 40

function _tracker(): UmamiTracker | undefined {
  // lib.dom has no Umami global; the cast states the exact shape the
  // helper relies on instead of trusting an ambient declaration.
  return (window as unknown as { umami?: UmamiTracker }).umami
}

function _flush(): void {
  const tracker = _tracker()
  if (tracker === undefined) {
    return
  }
  while (_queue.length > 0) {
    const event = _queue.shift()
    if (event === undefined) {
      break
    }
    // A throwing tracker must never surface in the feature that fired
    // the event, so each send is wrapped and its failure dropped.
    from(() => tracker.track(event.name, event.data))
  }
}

function _scheduleFlush(): void {
  if (_flushTimer !== undefined) {
    return
  }
  _flushTimer = window.setInterval(() => {
    _flushAttempts += 1
    _flush()
    if (_queue.length === 0 || _flushAttempts >= FLUSH_MAX_ATTEMPTS) {
      window.clearInterval(_flushTimer)
      _flushTimer = undefined
      _flushAttempts = 0
      _queue.length = 0
    }
  }, FLUSH_INTERVAL_MS)
}

export function trackAnalyticsEvent(
  name: AnalyticsEventName,
  data?: Readonly<Record<string, string | number>>,
): void {
  _queue.push({ name, data })
  _flush()
  if (_queue.length > 0) {
    _scheduleFlush()
  }
}
