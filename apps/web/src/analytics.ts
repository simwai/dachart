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
  /** The publication editor's Markdown preview was opened (payload:
   * which editor surface — publish dialog or the page's edit form). */
  publicationPreviewToggled: 'publication_preview_toggled',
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
  /** A preloaded Community Best champion's origin label was shown
   * in the study settings (payload: the champion's run type). */
  communityBestShown: 'community_best_shown',
  /** A preloaded Community Best champion's inputs were actually
   * taken over as the study's stand (payload: the champion's run
   * type). No parameter values, no symbol — the counts say whether
   * the preload is used at all. */
  communityBestApplied: 'community_best_applied',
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

// The operator is this app's heaviest user by an order of magnitude,
// and his unfiltered clicks drown the handful of real visitors the
// stats exist to measure -- in the first month his own sessions were
// a double-digit share of all pageviews. Two layers keep his usage
// out without touching anyone else's: this wrapper drops every event
// while excluded, and the persisted flag makes index.html raise
// Umami's own localStorage kill switch before the tracker tag runs,
// so his pageviews never leave the device either. Exclusion follows
// the session's operator flag (set by the auth store), never a trait
// a real user could share: no IP, location or browser fingerprint is
// ever consulted.
const EXCLUDED_STORAGE_KEY = 'dachart.analytics.excluded'
const UMAMI_DISABLED_KEY = 'umami.disabled'

function _storage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function _ownFlagSet(): boolean {
  const storage = _storage()
  if (storage === undefined) {
    return false
  }
  try {
    return storage.getItem(EXCLUDED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

let _excluded = _ownFlagSet()

export function isAnalyticsExcluded(): boolean {
  return _excluded
}

export function setAnalyticsExcluded(excluded: boolean): void {
  _excluded = excluded
  const storage = _storage()
  if (storage === undefined) {
    return
  }
  try {
    if (excluded) {
      storage.setItem(EXCLUDED_STORAGE_KEY, '1')
      storage.setItem(UMAMI_DISABLED_KEY, '1')
    } else {
      // The kill switch is only lowered again when this app raised
      // it; a visitor who set umami.disabled by hand stays opted out.
      const wasOurs = storage.getItem(EXCLUDED_STORAGE_KEY) === '1'
      storage.removeItem(EXCLUDED_STORAGE_KEY)
      if (wasOurs) {
        storage.removeItem(UMAMI_DISABLED_KEY)
      }
    }
  } catch {
    // A storage that refuses writes still leaves the in-memory gate.
  }
}

function _disabledByHand(): boolean {
  const storage = _storage()
  if (storage === undefined) {
    return false
  }
  try {
    return storage.getItem(UMAMI_DISABLED_KEY) !== null
  } catch {
    return false
  }
}

// A release is built once and promoted to production unchanged, so
// the shell always ships with the production website id; the deploy
// rewrites the id in the staging webroot copy (deploy/dachart-deploy.sh).
// If that rewrite is ever missed, staging traffic would land in the
// production property: pageviews there are noise, but events are the
// numbers decisions are read from, so the wrapper drops events
// whenever a staging host still carries the production id.
const PRODUCTION_WEBSITE_ID = '7c897215-dc37-4a11-a384-149e29865b21'

function _eventsMisroutedToProduction(): boolean {
  // The wrapper's standing rule applies here too: a check that cannot
  // run (a partial window in a test, a locked-down browser) must never
  // throw into the feature that fired the event -- it just does not
  // engage.
  try {
    if (!window.location?.hostname.startsWith('staging.')) {
      return false
    }
    const tag = document.querySelector('script[data-website-id]')
    return tag?.getAttribute('data-website-id') === PRODUCTION_WEBSITE_ID
  } catch {
    return false
  }
}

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
    from(() => {
      tracker.track(event.name, event.data)
    })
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
  if (_excluded || _disabledByHand() || _eventsMisroutedToProduction()) {
    return
  }
  _queue.push({ name, data })
  _flush()
  if (_queue.length > 0) {
    _scheduleFlush()
  }
}

let _recorderInjected = false

// Session replay is a separate Umami script with its own collection
// endpoints; it records only when the website's recorder is enabled
// server-side. It is injected from here instead of riding a static tag
// in index.html so an excluded session never even loads it -- the
// recorder does not honour the umami.disabled switch the tracker
// checks. The tag copies the tracker tag's website id and host prefix,
// so both scripts always report to the same property.
export function initAnalytics(): void {
  if (_excluded || _recorderInjected) {
    return
  }
  try {
    const tag = document.querySelector('script[data-website-id]')
    const websiteId = tag?.getAttribute('data-website-id')
    if (tag === null || websiteId === undefined || websiteId === null || websiteId === '') {
      return
    }
    _recorderInjected = true
    const recorder = document.createElement('script')
    recorder.async = true
    recorder.src = '/assets/r.js'
    recorder.setAttribute('data-website-id', websiteId)
    recorder.setAttribute('data-host-url', tag.getAttribute('data-host-url') ?? '/assets')
    document.head.appendChild(recorder)
  } catch {
    // A recorder that cannot load must never break the app boot.
  }
}
