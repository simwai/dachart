// A series' first-load state, tracked per series key: the chart must
// be able to tell "still fetching" apart from "the fetch settled and
// there is nothing" -- an unset series is not an empty market, and
// only a settled fetch (an empty answer, or a failure) may be shown
// to the visitor as "No data".
export type SeriesLoadState = 'idle' | 'loading' | 'loaded' | 'empty' | 'failed'
