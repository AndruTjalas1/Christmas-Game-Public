// Self-contained audio. Uses bundled files from src/audio when they exist,
// otherwise synthesizes chiptune sounds, so the game never errors or goes silent.
//
// To use real audio, drop files in src/audio named exactly:
//   bgm, menu, click, hit, bigHit, heal, bossAttack, victory, defeat   (.mp3 / .wav / .ogg)
// Battle tracks in src/audio/battle music are shuffled and played sequentially.

export type SfxName = 'click' | 'hit' | 'bigHit' | 'heal' | 'bossAttack' | 'victory' | 'defeat'

export interface AudioState {
  sfxMuted: boolean
  bgmMuted: boolean
}

const FILE_NAMES = ['bgm', 'menu', 'click', 'hit', 'bigHit', 'heal', 'bossAttack', 'victory', 'defeat']
const STORAGE_KEY = 'family-rpg-audio'

const fileUrls = import.meta.glob('../audio/*.{mp3,wav,ogg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
const battleTrackUrls = import.meta.glob('../audio/battle music/*.{mp3,wav,ogg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
const BATTLE_TRACK_PATHS = Object.keys(battleTrackUrls)

function urlFor(name: string): string | undefined {
  for (const [path, url] of Object.entries(fileUrls)) {
    const base = path.split('/').pop()!.replace(/\.[^.]+$/, '')
    if (base === name) return url
  }
  return undefined
}

const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12)

// --- Music data -------------------------------------------------------------

const BPM = 150
const STEP_SEC = 60 / BPM / 4 // 16th notes
const LOOP_STEPS = 64 // 4 bars
const BATTLE_TRACK_FADE_SECONDS = 1.5
/** Bass roots per bar: Am, F, C, G */
const BASS_ROOTS = [45, 41, 48, 43]
/** Arpeggio triads per bar */
const ARP_CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [60, 64, 67],
  [55, 59, 62],
]
const ARP_PATTERN = [0, 1, 2, 1]

/** "We Wish You a Merry Christmas" as [midi note, beats] */
const FANFARE: [number, number][] = [
  [67, 1],
  [72, 1], [72, 0.5], [74, 0.5], [72, 0.5], [71, 0.5],
  [69, 1], [69, 1], [69, 1],
  [74, 1], [74, 0.5], [76, 0.5], [74, 0.5], [72, 0.5],
  [71, 1], [67, 1], [67, 1],
  [76, 1], [76, 0.5], [77, 0.5], [76, 0.5], [74, 0.5],
  [72, 1], [69, 1], [67, 0.5], [67, 0.5],
  [69, 1], [74, 1], [71, 1],
  [72, 3],
]
const FANFARE_BEAT = 0.3

interface Nodes {
  master: GainNode
  sfx: GainNode
  bgm: GainNode
  victory: GainNode
  noise: AudioBuffer
}

function loadState(): AudioState {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return { sfxMuted: saved.sfxMuted === true, bgmMuted: saved.bgmMuted === true }
  } catch {
    return { sfxMuted: false, bgmMuted: false }
  }
}

class AudioManager {
  private ctx: AudioContext | null = null
  private nodes: Nodes | null = null
  private buffers = new Map<string, AudioBuffer>()
  private loading: Promise<void> = Promise.resolve()
  private state: AudioState = loadState()
  private listeners = new Set<() => void>()

  private bgmWanted = false
  private bgmTrack: 'bgm' | 'menu' = 'bgm'
  private bgmTimer: number | null = null
  private bgmSource: AudioBufferSourceNode | null = null
  private battleSources = new Set<AudioBufferSourceNode>()
  private battleTrackEndTime: number | null = null
  private victorySource: AudioBufferSourceNode | null = null
  private victoryRequest = 0
  private battleBuffers = new Map<string, AudioBuffer>()
  private battleLoads = new Map<string, Promise<AudioBuffer>>()
  private battleQueue: string[] = []
  private nextBattleTrackPath: string | null = null
  private failedBattleTracks = new Set<string>()
  private lastBattleTrack: string | null = null
  private battleTrackPending = false
  private musicGeneration = 0
  private nextStepTime = 0
  private step = 0

  // --- UI state (works with useSyncExternalStore) ---------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState = () => this.state

  private setState(patch: Partial<AudioState>) {
    this.state = { ...this.state, ...patch }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state))
    } catch {
      /* storage can be unavailable on some TV browsers */
    }
    this.applyGains()
    this.listeners.forEach((l) => l())
  }

  toggleSfx = () => this.setState({ sfxMuted: !this.state.sfxMuted })
  toggleBgm = () => this.setState({ bgmMuted: !this.state.bgmMuted })

  private applyGains() {
    if (!this.ctx || !this.nodes) return
    const t = this.ctx.currentTime
    this.nodes.sfx.gain.setTargetAtTime(this.state.sfxMuted ? 0 : 0.9, t, 0.02)
    this.nodes.bgm.gain.setTargetAtTime(this.state.bgmMuted ? 0 : 0.3, t, 0.05)
  }

  // --- Unlocking (browsers block audio until a click / key press) -----------

  /** Safe to call as often as you like, e.g. from every click. */
  unlock = () => {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Ctor) return
        const ctx = new Ctor()
        const master = ctx.createGain()
        master.gain.value = 0.8
        master.connect(ctx.destination)
        const sfx = ctx.createGain()
        sfx.connect(master)
        const bgm = ctx.createGain()
        bgm.connect(master)
        const victory = ctx.createGain()
        victory.gain.value = 0
        victory.connect(bgm)

        const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
        const data = noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

        this.ctx = ctx
        this.nodes = { master, sfx, bgm, victory, noise }
        this.applyGains()
        this.loading = this.loadFiles()
        this.beginWhenReady()
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    } catch {
      /* audio is a bonus: never crash the game */
    }
  }

  /** Unlock on the first click / key / touch anywhere. Returns a cleanup function. */
  installAutoUnlock = () => {
    const events = ['pointerdown', 'click', 'keydown', 'touchend']
    events.forEach((e) => window.addEventListener(e, this.unlock))
    return () => events.forEach((e) => window.removeEventListener(e, this.unlock))
  }

  private async loadFiles() {
    const ctx = this.ctx
    if (!ctx) return
    await Promise.all(
      FILE_NAMES.map(async (name) => {
        const url = urlFor(name)
        if (!url) return
        try {
          const res = await fetch(url)
          this.buffers.set(name, await ctx.decodeAudioData(await res.arrayBuffer()))
        } catch {
          /* keep the synthesized version */
        }
      }),
    )
  }

  // --- Sound effects ---------------------------------------------------------

  play(name: SfxName) {
    if (name === 'victory') {
      this.stopVictoryMusic()
      if (!this.ctx || !this.nodes || this.state.bgmMuted) return
      const request = ++this.victoryRequest
      void this.loading.then(() => {
        if (request === this.victoryRequest) this.playVictoryMusic()
      })
      return
    }

    const { ctx, nodes } = this
    if (!ctx || !nodes || this.state.sfxMuted) return
    try {
      const buffer = this.buffers.get(name)
      if (buffer) {
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.connect(nodes.sfx)
        src.start()
        return
      }
      this.synth(name, ctx.currentTime + 0.01)
    } catch {
      /* ignore */
    }
  }

  private playVictoryMusic() {
    const { ctx, nodes } = this
    if (!ctx || !nodes || this.state.bgmMuted) return
    try {
      nodes.victory.gain.cancelScheduledValues(ctx.currentTime)
      nodes.victory.gain.setValueAtTime(1, ctx.currentTime)
      const buffer = this.buffers.get('victory')
      if (buffer) {
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.connect(nodes.victory)
        src.onended = () => {
          if (this.victorySource === src) this.victorySource = null
        }
        src.start()
        this.victorySource = src
        return
      }
      this.fanfare(ctx.currentTime + 0.01, nodes.victory)
    } catch {
      /* ignore */
    }
  }

  private stopVictoryMusic() {
    this.victoryRequest++
    if (this.victorySource) {
      try {
        this.victorySource.stop()
      } catch {
        /* already stopped */
      }
      this.victorySource = null
    }

    const { ctx, nodes } = this
    if (!ctx || !nodes) return
    nodes.victory.gain.cancelScheduledValues(ctx.currentTime)
    nodes.victory.gain.setValueAtTime(0, ctx.currentTime)
  }

  // --- Background music ------------------------------------------------------

  startBgm() {
    this.startMusic('bgm')
  }

  startMenuMusic() {
    this.startMusic('menu')
  }

  private startMusic(track: 'bgm' | 'menu') {
    if (this.bgmWanted && this.bgmTrack === track) return
    this.stopBgm()
    this.bgmTrack = track
    this.bgmWanted = true
    this.beginWhenReady()
  }

  stopBgm() {
    this.bgmWanted = false
    this.musicGeneration++
    this.battleQueue = []
    this.nextBattleTrackPath = null
    this.failedBattleTracks.clear()
    this.lastBattleTrack = null
    this.battleTrackPending = false
    this.battleTrackEndTime = null
    this.battleBuffers.clear()
    this.stopVictoryMusic()
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer)
      this.bgmTimer = null
    }
    const sources = new Set(this.battleSources)
    if (this.bgmSource) sources.add(this.bgmSource)
    sources.forEach((source) => {
      try {
        source.stop()
      } catch {
        /* already stopped */
      }
    })
    this.battleSources.clear()
    this.bgmSource = null
  }

  private beginWhenReady() {
    void this.loading.then(() => {
      if (this.bgmWanted) this.beginBgm()
    })
  }

  private beginBgm() {
    const { ctx, nodes } = this
    if (!ctx || !nodes || this.bgmTimer !== null || this.bgmSource) return
    if (this.bgmTrack === 'bgm' && BATTLE_TRACK_PATHS.length > 0) {
      void this.playNextBattleTrack(this.musicGeneration)
      return
    }
    const buffer = this.buffers.get(this.bgmTrack)
    if (buffer) {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true
      src.connect(nodes.bgm)
      src.start()
      this.bgmSource = src
      return
    }
    this.startSynthBgm(ctx)
  }

  private startSynthBgm(ctx: AudioContext) {
    this.step = 0
    this.nextStepTime = ctx.currentTime + 0.05
    this.bgmTimer = window.setInterval(() => this.schedule(), 25)
  }

  private startBattleTrack(path: string, buffer: AudioBuffer, generation: number, startTime: number) {
    const { ctx, nodes } = this
    if (!ctx || !nodes || generation !== this.musicGeneration || !this.bgmWanted) return

    this.lastBattleTrack = path
    const src = ctx.createBufferSource()
    const trackGain = ctx.createGain()
    const fadeDuration = Math.min(BATTLE_TRACK_FADE_SECONDS, buffer.duration / 2)
    src.buffer = buffer
    this.battleBuffers.delete(path)
    trackGain.gain.setValueAtTime(0, startTime)
    trackGain.gain.linearRampToValueAtTime(1, startTime + fadeDuration)
    trackGain.gain.setValueAtTime(1, startTime + buffer.duration - fadeDuration)
    trackGain.gain.linearRampToValueAtTime(0, startTime + buffer.duration)
    src.connect(trackGain)
    trackGain.connect(nodes.bgm)
    src.onended = () => {
      this.battleSources.delete(src)
      if (this.bgmSource !== src || generation !== this.musicGeneration) return
      this.bgmSource = null
      this.battleTrackEndTime = null
      void this.playNextBattleTrack(generation)
    }
    this.battleSources.add(src)
    this.bgmSource = src
    this.battleTrackEndTime = startTime + buffer.duration
    src.start(startTime)
  }

  private takeNextBattleTrack(): string | undefined {
    if (this.battleQueue.length === 0) {
      const tracks = BATTLE_TRACK_PATHS.filter((path) => !this.failedBattleTracks.has(path))
      for (let i = tracks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[tracks[i], tracks[j]] = [tracks[j], tracks[i]]
      }
      if (tracks.length > 1 && tracks[0] === this.lastBattleTrack) {
        ;[tracks[0], tracks[1]] = [tracks[1], tracks[0]]
      }
      this.battleQueue = tracks
    }
    return this.battleQueue.shift()
  }

  private loadBattleTrack(path: string, ctx: AudioContext): Promise<AudioBuffer> {
    const cached = this.battleBuffers.get(path)
    if (cached) return Promise.resolve(cached)
    const pending = this.battleLoads.get(path)
    if (pending) return pending
    const url = battleTrackUrls[path]
    if (!url) return Promise.reject(new Error(`Missing battle music URL for ${path}`))

    const loading = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`Battle track request failed: ${response.status}`)
        return response.arrayBuffer()
      })
      .then((data) => ctx.decodeAudioData(data))
      .then(
        (buffer) => {
          this.battleBuffers.set(path, buffer)
          this.battleLoads.delete(path)
          return buffer
        },
        (error: unknown) => {
          this.battleLoads.delete(path)
          throw error
        },
      )
    this.battleLoads.set(path, loading)
    return loading
  }

  private async playNextBattleTrack(generation: number) {
    if (
      this.battleTrackPending ||
      generation !== this.musicGeneration ||
      !this.bgmWanted ||
      this.bgmTrack !== 'bgm'
    ) {
      return
    }

    const { ctx, nodes } = this
    if (!ctx || !nodes) return
    this.battleTrackPending = true
    const path = this.nextBattleTrackPath ?? this.takeNextBattleTrack()
    this.nextBattleTrackPath = null
    if (!path) {
      this.battleTrackPending = false
      this.startSynthBgm(ctx)
      return
    }

    let buffer: AudioBuffer
    try {
      buffer = await this.loadBattleTrack(path, ctx)
    } catch (error) {
      if (generation !== this.musicGeneration) return
      console.warn(`Skipping unavailable battle track: ${path}`, error)
      this.failedBattleTracks.add(path)
      this.battleTrackPending = false
      void this.playNextBattleTrack(generation)
      return
    }

    if (
      generation !== this.musicGeneration ||
      !this.bgmWanted ||
      this.bgmTrack !== 'bgm'
    ) {
      return
    }

    this.battleTrackPending = false
    this.startBattleTrack(path, buffer, generation, ctx.currentTime)
    this.preloadNextBattleTrack(generation)
  }

  private preloadNextBattleTrack(generation: number) {
    if (
      this.nextBattleTrackPath ||
      generation !== this.musicGeneration ||
      !this.bgmWanted ||
      this.bgmTrack !== 'bgm'
    ) {
      return
    }
    const path = this.takeNextBattleTrack()
    const ctx = this.ctx
    if (!path || !ctx) return
    this.nextBattleTrackPath = path
    void this.loadBattleTrack(path, ctx)
      .then((buffer) => {
        if (
          generation !== this.musicGeneration ||
          !this.bgmWanted ||
          this.bgmTrack !== 'bgm' ||
          this.nextBattleTrackPath !== path ||
          this.battleTrackPending
        ) {
          return
        }
        this.nextBattleTrackPath = null
        const fadeDuration = Math.min(BATTLE_TRACK_FADE_SECONDS, buffer.duration / 2)
        const endTime = this.battleTrackEndTime ?? ctx.currentTime
        const startTime = Math.max(ctx.currentTime, endTime - fadeDuration)
        this.startBattleTrack(path, buffer, generation, startTime)
        this.preloadNextBattleTrack(generation)
      })
      .catch((error: unknown) => {
        if (generation !== this.musicGeneration) return
        console.warn(`Skipping unavailable battle track: ${path}`, error)
        this.failedBattleTracks.add(path)
        if (this.nextBattleTrackPath === path) this.nextBattleTrackPath = null
        this.preloadNextBattleTrack(generation)
      })
  }

  /** Look-ahead scheduler so the loop stays tight even if the page stutters */
  private schedule() {
    const ctx = this.ctx
    if (!ctx) return
    if (this.nextStepTime < ctx.currentTime - 0.5) this.nextStepTime = ctx.currentTime
    while (this.nextStepTime < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextStepTime)
      this.nextStepTime += STEP_SEC
      this.step = (this.step + 1) % LOOP_STEPS
    }
  }

  private playStep(step: number, t: number) {
    const dest = this.nodes!.bgm
    const bar = step >> 4
    const i = step & 15
    const chord = ARP_CHORDS[bar]

    if (i % 2 === 0) {
      const root = BASS_ROOTS[bar] + (i % 4 === 2 ? 12 : 0)
      this.tone(midiToHz(root), t, STEP_SEC * 1.8, 'triangle', 0.3, dest)
    }
    this.tone(midiToHz(chord[ARP_PATTERN[i % 4]] + 12), t, STEP_SEC * 0.9, 'square', 0.07, dest)
    if (i % 8 === 0) {
      this.tone(130, t, 0.12, 'sine', 0.45, dest, 40)
      this.tone(midiToHz(chord[0] + 24), t, 0.45, 'sine', 0.07, dest)
    }
    if (i % 8 === 4) this.noise(t, 0.09, 0.18, dest, 'bandpass', 1800)
    if (i % 2 === 1) this.noise(t, 0.03, 0.06, dest, 'highpass', 7000)
  }

  // --- Synth building blocks -------------------------------------------------

  private tone(
    freq: number,
    t: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    dest: AudioNode,
    endFreq?: number,
  ) {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain)
    gain.connect(dest)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  private noise(
    t: number,
    dur: number,
    vol: number,
    dest: AudioNode,
    filterType: BiquadFilterType,
    filterFreq: number,
  ) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.nodes!.noise
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = filterFreq
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(vol, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    src.start(t)
    src.stop(t + dur + 0.02)
  }

  private synth(name: SfxName, t: number) {
    const dest = this.nodes!.sfx
    switch (name) {
      case 'click':
        this.tone(880, t, 0.06, 'square', 0.15, dest, 1320)
        break
      case 'hit':
        this.noise(t, 0.12, 0.5, dest, 'lowpass', 2500)
        this.tone(320, t, 0.14, 'square', 0.3, dest, 90)
        break
      case 'bigHit':
        this.noise(t, 0.35, 0.8, dest, 'lowpass', 1800)
        this.tone(220, t, 0.3, 'sawtooth', 0.4, dest, 45)
        this.tone(110, t + 0.05, 0.35, 'square', 0.3, dest, 40)
        break
      case 'heal':
        ;[72, 76, 79, 84].forEach((m, i) =>
          this.tone(midiToHz(m), t + i * 0.08, 0.18, 'triangle', 0.3, dest),
        )
        this.tone(midiToHz(88), t + 0.32, 0.4, 'sine', 0.2, dest)
        break
      case 'bossAttack':
        this.tone(180, t, 0.35, 'sawtooth', 0.35, dest, 50)
        this.noise(t, 0.3, 0.5, dest, 'bandpass', 900)
        this.tone(90, t + 0.1, 0.3, 'square', 0.25, dest, 35)
        break
      case 'victory':
        this.fanfare(t, dest)
        break
      case 'defeat':
        ;[64, 62, 60, 55].forEach((m, i) =>
          this.tone(midiToHz(m), t + i * 0.28, i === 3 ? 0.9 : 0.4, 'square', 0.22, dest, midiToHz(m) * 0.96),
        )
        break
    }
  }

  private fanfare(start: number, dest: AudioNode) {
    let t = start
    for (const [midi, beats] of FANFARE) {
      const dur = beats * FANFARE_BEAT
      this.tone(midiToHz(midi), t, dur * 0.92, 'square', 0.2, dest)
      this.tone(midiToHz(midi - 12), t, dur * 0.92, 'triangle', 0.25, dest)
      t += dur
    }
  }
}

export const audioManager = new AudioManager()
