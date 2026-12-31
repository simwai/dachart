import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { playbackIntervalMs, stepBackCutoff, stepForwardCutoff } from '../pine/replay'
import { useLayoutStore } from './layout-store'
import { useMarketStore } from './market-store'

export type ReplayMode = 'off' | 'picking' | 'active'

/**
 * Bar replay state for the whole layout: one cutoff timestamp shared
 * by every pane, so panes on other symbols or timeframes align by
 * time rather than by bar count. The pane the user armed the pick on
 * anchors stepping — its bar times are the steps — while every pane
 * truncates its own series at the same cutoff.
 */
export const useReplayStore = defineStore('replay', () => {
  const layout = useLayoutStore()
  const market = useMarketStore()

  const _mode = ref<ReplayMode>('off')
  const _paneIndex = ref(-1)
  const _cutoffMs = ref<number | undefined>(undefined)
  const _startCutoffMs = ref<number | undefined>(undefined)
  const _playing = ref(false)
  const _speed = ref(1)

  let _timer: ReturnType<typeof setInterval> | undefined

  const mode = computed(() => _mode.value)
  const active = computed(() => _mode.value === 'active')
  const picking = computed(() => _mode.value === 'picking')
  const paneIndex = computed(() => _paneIndex.value)
  const cutoffMs = computed(() => _cutoffMs.value)
  const startCutoffMs = computed(() => _startCutoffMs.value)
  const playing = computed(() => _playing.value)
  const speed = computed(() => _speed.value)

  function _anchorTimes(): readonly number[] {
    const pane = layout.panes[_paneIndex.value]
    return pane ? market.seriesFor(pane).map((candle) => candle.timeMs) : []
  }

  const canStepForward = computed(
    () =>
      _mode.value === 'active' &&
      _cutoffMs.value !== undefined &&
      stepForwardCutoff(_anchorTimes(), _cutoffMs.value) !== undefined,
  )

  const canStepBack = computed(
    () =>
      _mode.value === 'active' &&
      _cutoffMs.value !== undefined &&
      _startCutoffMs.value !== undefined &&
      stepBackCutoff(_anchorTimes(), _cutoffMs.value, _startCutoffMs.value) !== undefined,
  )

  function _stopTimer(): void {
    if (_timer !== undefined) {
      clearInterval(_timer)
      _timer = undefined
    }
  }

  function _startTimer(): void {
    _stopTimer()
    _timer = setInterval(() => {
      if (!stepForward()) {
        pause()
      }
    }, playbackIntervalMs(_speed.value))
  }

  function armPick(index: number): void {
    pause()
    _mode.value = 'picking'
    _paneIndex.value = index
  }

  function cancelPick(): void {
    if (_mode.value !== 'picking') {
      return
    }
    _mode.value = 'off'
    _paneIndex.value = -1
  }

  function startAt(timeMs: number, index: number): void {
    pause()
    _mode.value = 'active'
    _paneIndex.value = index
    _cutoffMs.value = timeMs
    _startCutoffMs.value = timeMs
  }

  function exit(): void {
    pause()
    _mode.value = 'off'
    _paneIndex.value = -1
    _cutoffMs.value = undefined
    _startCutoffMs.value = undefined
  }

  /** Advance the cutoff by one anchor bar; false when the loaded
   * window is spent, so playback can stop itself at the end. */
  function stepForward(): boolean {
    if (_mode.value !== 'active' || _cutoffMs.value === undefined) {
      return false
    }
    const next = stepForwardCutoff(_anchorTimes(), _cutoffMs.value)
    if (next === undefined) {
      return false
    }
    _cutoffMs.value = next
    return true
  }

  function stepBack(): void {
    if (
      _mode.value !== 'active' ||
      _cutoffMs.value === undefined ||
      _startCutoffMs.value === undefined
    ) {
      return
    }
    const previous = stepBackCutoff(_anchorTimes(), _cutoffMs.value, _startCutoffMs.value)
    if (previous !== undefined) {
      _cutoffMs.value = previous
    }
  }

  function play(): void {
    if (_mode.value !== 'active' || _playing.value || !canStepForward.value) {
      return
    }
    _playing.value = true
    _startTimer()
  }

  function pause(): void {
    _playing.value = false
    _stopTimer()
  }

  function togglePlay(): void {
    if (_playing.value) {
      pause()
    } else {
      play()
    }
  }

  function setSpeed(barsPerSecond: number): void {
    _speed.value = barsPerSecond
    if (_playing.value) {
      _startTimer()
    }
  }

  return {
    mode,
    active,
    picking,
    paneIndex,
    cutoffMs,
    startCutoffMs,
    playing,
    speed,
    canStepForward,
    canStepBack,
    armPick,
    cancelPick,
    startAt,
    exit,
    stepForward,
    stepBack,
    play,
    pause,
    togglePlay,
    setSpeed,
  }
})
