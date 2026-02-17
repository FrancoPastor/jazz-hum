import { useEffect, useMemo, useRef, useState } from 'react'
import { PitchDetector } from 'pitchy'
import './App.css'

const NOTE_INDEX = {
  C: 0,
  'C#': 1,
  D: 2,
  'D#': 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  'G#': 8,
  A: 9,
  'A#': 10,
  B: 11,
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const ROOTS = NOTE_NAMES
const QUARTER_TONE_TOLERANCE_SEMITONES = 0.5

const THREE_VOICE_PRESETS = [
  { id: 'major', name: 'Major', intervals: [0, 4, 7] },
  { id: 'minor', name: 'Minor', intervals: [0, 3, 7] },
  { id: 'diminished', name: 'Diminished', intervals: [0, 3, 6] },
  { id: 'augmented', name: 'Augmented', intervals: [0, 4, 8] },
]

const FOUR_VOICE_PRESETS = [
  { id: 'maj7', name: 'Maj7', intervals: [0, 4, 7, 11] },
  { id: 'min7', name: 'Min7', intervals: [0, 3, 7, 10] },
  { id: '7sharp13', name: '7#13', intervals: [0, 4, 10, 9] },
  { id: '11', name: '11', intervals: [0, 5, 7, 10] },
  { id: 'maj9', name: 'Maj9', intervals: [0, 4, 11, 2] },
  { id: '13', name: '13', intervals: [0, 4, 10, 9] },
  { id: 'min11', name: 'Min11', intervals: [0, 3, 5, 10] },
  { id: '7b9', name: '7b9', intervals: [0, 4, 10, 1] },
]

const ADVANCED_VOICINGS = [
  { id: 'maj13', name: 'Maj13', intervals: [0, 4, 7, 11, 2, 9] },
  { id: 'm11b13', name: 'm11b13', intervals: [0, 3, 7, 10, 5, 8] },
  { id: '13b9', name: '13b9', intervals: [0, 4, 7, 10, 1, 9] },
]

function noteToFrequency(note) {
  const match = note.match(/^([A-G](?:#)?)(\d)$/)
  if (!match) return 440
  const [, pitchClass, octaveStr] = match
  const octave = Number(octaveStr)
  const semitone = NOTE_INDEX[pitchClass]
  const midi = (octave + 1) * 12 + semitone
  return 440 * 2 ** ((midi - 69) / 12)
}

function frequencyToNote(freq) {
  const midi = Math.round(69 + 12 * Math.log2(freq / 440))
  const pitchClass = ((midi % 12) + 12) % 12
  return NOTE_NAMES[pitchClass]
}

function midiFromFrequency(freq) {
  return 69 + 12 * Math.log2(freq / 440)
}

function semitoneDistanceToPitchClass(midiValue, pitchClassIndex) {
  const raw = ((midiValue - pitchClassIndex + 6) % 12 + 12) % 12 - 6
  return Math.abs(raw)
}

function findMatchingToneFromPitch(pitch, targetTones) {
  const midiValue = midiFromFrequency(pitch)

  for (const tone of targetTones) {
    const pitchClassIndex = NOTE_INDEX[tone]
    if (pitchClassIndex === undefined) continue

    const distance = semitoneDistanceToPitchClass(midiValue, pitchClassIndex)
    if (distance <= QUARTER_TONE_TOLERANCE_SEMITONES) {
      return tone
    }
  }

  return null
}

function getRms(samples) {
  let sum = 0
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] * samples[i]
  }
  return Math.sqrt(sum / samples.length)
}

function buildChord(root, preset) {
  const rootIdx = NOTE_INDEX[root]
  const tones = preset.intervals.map((i) => NOTE_NAMES[(rootIdx + i) % 12])

  let prevMidi = 0
  const midiLike = preset.intervals.map((i, idx) => {
    let midi = 12 * 5 + rootIdx + i // C4 = 60 baseline
    if (idx > 0) {
      while (midi <= prevMidi) midi += 12
    }
    prevMidi = midi
    const pitchClass = NOTE_NAMES[midi % 12]
    const octave = Math.floor(midi / 12) - 1
    return `${pitchClass}${octave}`
  })

  return {
    id: `${root}-${preset.id}`,
    name: `${root} ${preset.name}`,
    tones,
    midiLike,
  }
}

function isContextUsable(ctx) {
  return Boolean(ctx) && ctx.state === 'running'
}

const I18N = {
  en: {
    title: 'Jazz Voicing Humming Trainer',
    subtitle: 'Pick voices (3 or 4), choose root + chord type, play it, then hum each target tone.',
    tone: 'Tone (12)',
    voices: 'Voices',
    voices3: '3 voices',
    voices4: '4 voices',
    chordType3: 'Chord type (3-voice)',
    chordType4: 'Tension / quality (4-voice)',
    playbackMode: 'Playback mode',
    arpChord: 'Arpeggio + Chord',
    justChord: 'Just Chord (2s)',
    random: 'Random',
    correct: 'Correct',
    play: 'Play',
    playing: 'Playing...',
    startMic: 'Start Mic',
    stopMic: 'Stop Mic',
    reset: 'Reset',
    targetTones: 'Target tones',
    rules: 'Tolerance is ±¼ tone (50 cents). Hum in voicing order from lowest to highest—higher tones count only after all lower tones are correct.',
    lastDetected: 'Last detected note',
    success: 'Great job! You hummed all tones correctly.',
    pending: 'pending',
    correctMark: '✓ correct',
    language: 'Language',
    english: 'English',
    spanish: 'Español',
    demo: 'Demo',
    students: 'Students',
    studentsTitle: 'Students Program',
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
    b1: '3-voice chords (maj, min, dim, aug)',
    i1: '4-voice jazz tensions',
    i2: 'Chord playback only (no arpeggios)',
    a1: 'Root note only (hum the tensions)',
    a2: '5+ voice voicings',
    startLevel: 'Start',
    backToLevels: 'Back to levels',
    nextChallenge: 'Next challenge',
    studentModeTitle: 'Student Practice',
    audioUnlockBanner: 'Audio is paused by your browser. Tap to re-enable sound.',
    audioUnlockButton: 'Tap to re-enable audio',
  },
  es: {
    title: 'Entrenador de Entonación de Voicings Jazz',
    subtitle: 'Elige 3 o 4 voces, selecciona tónica + tipo de acorde, reprodúcelo y luego canta cada nota.',
    tone: 'Tónica (12)',
    voices: 'Voces',
    voices3: '3 voces',
    voices4: '4 voces',
    chordType3: 'Tipo de acorde (3 voces)',
    chordType4: 'Tensión / cualidad (4 voces)',
    playbackMode: 'Modo de reproducción',
    arpChord: 'Arpegio + Acorde',
    justChord: 'Solo Acorde (2s)',
    random: 'Aleatorio',
    correct: 'Correctas',
    play: 'Reproducir',
    playing: 'Reproduciendo...',
    startMic: 'Iniciar Mic',
    stopMic: 'Detener Mic',
    reset: 'Reiniciar',
    targetTones: 'Notas objetivo',
    rules: 'La tolerancia es ±¼ de tono (50 cents). Canta en orden de voicing de grave a agudo: las notas agudas cuentan solo después de acertar las graves.',
    lastDetected: 'Última nota detectada',
    success: '¡Excelente! Cantaste todas las notas correctamente.',
    pending: 'pendiente',
    correctMark: '✓ correcta',
    language: 'Idioma',
    english: 'English',
    spanish: 'Español',
    demo: 'Demo',
    students: 'Estudiantes',
    studentsTitle: 'Programa de Estudiantes',
    beginner: 'Principiante',
    intermediate: 'Intermedio',
    advanced: 'Avanzado',
    b1: 'Acordes de 3 voces (maj, min, dim, aug)',
    i1: 'Tensiones jazz de 4 voces',
    i2: 'Solo acordes (sin arpegios)',
    a1: 'Solo nota raíz (cantar tensiones)',
    a2: 'Voicings de 5+ voces',
    startLevel: 'Empezar',
    backToLevels: 'Volver a niveles',
    nextChallenge: 'Siguiente reto',
    studentModeTitle: 'Práctica de Estudiantes',
    audioUnlockBanner: 'El audio está en pausa por el navegador. Toca para volver a activarlo.',
    audioUnlockButton: 'Tocar para reactivar audio',
  },
}

function App() {
  const [lang, setLang] = useState('en')
  const t = I18N[lang]
  const [section, setSection] = useState('demo')
  const [studentLevel, setStudentLevel] = useState(null)
  const [root, setRoot] = useState('C')
  const [voices, setVoices] = useState(4)
  const [presetId, setPresetId] = useState('maj7')
  const [playMode, setPlayMode] = useState('arp-chord')
  const [isListening, setIsListening] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [detectedByChord, setDetectedByChord] = useState({})
  const [lastDetected, setLastDetected] = useState('—')
  const [micError, setMicError] = useState('')
  const [audioUnlockNeeded, setAudioUnlockNeeded] = useState(false)

  const audioCtxRef = useRef(null)
  const micRef = useRef({ stream: null, rafId: null, source: null, analyser: null, hp: null, lp: null })
  const stabilityRef = useRef({ note: null, frames: 0 })

  const inStudentTraining = section === 'students' && Boolean(studentLevel)

  const availablePresets = useMemo(() => {
    if (inStudentTraining && studentLevel === 'advanced') return ADVANCED_VOICINGS
    if (inStudentTraining && studentLevel === 'beginner') return THREE_VOICE_PRESETS
    if (inStudentTraining && studentLevel === 'intermediate') return FOUR_VOICE_PRESETS
    return voices === 3 ? THREE_VOICE_PRESETS : FOUR_VOICE_PRESETS
  }, [voices, inStudentTraining, studentLevel])

  const preset = useMemo(
    () => availablePresets.find((p) => p.id === presetId) ?? availablePresets[0],
    [presetId, availablePresets],
  )
  const chord = useMemo(() => buildChord(root, preset), [root, preset])

  const detectedSet = useMemo(
    () => new Set(detectedByChord[chord.id] ?? []),
    [detectedByChord, chord.id],
  )

  useEffect(() => {
    if (!availablePresets.some((p) => p.id === presetId)) {
      setPresetId(availablePresets[0].id)
    }
  }, [voices, availablePresets, presetId])

  useEffect(() => {
    if (!inStudentTraining) return

    if (studentLevel === 'beginner') {
      setVoices(3)
      setPlayMode('arp-chord')
    } else if (studentLevel === 'intermediate') {
      setVoices(4)
      setPlayMode('just-chord')
    } else if (studentLevel === 'advanced') {
      setVoices(6)
      setPlayMode('just-chord')
    }
  }, [inStudentTraining, studentLevel])

  useEffect(() => {
    const tryResumeAudio = async () => {
      const ctx = audioCtxRef.current
      if (!ctx) return

      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        try {
          await ctx.resume()
        } catch {
          // Ignore; user gesture may still be required on some devices.
        }
      }

      setAudioUnlockNeeded(!isContextUsable(ctx))
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void tryResumeAudio()
      }
    }

    const onPageShow = () => {
      void tryResumeAudio()
    }

    const onUserGesture = () => {
      void tryResumeAudio()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('focus', onUserGesture)
    window.addEventListener('touchstart', onUserGesture, { passive: true })
    window.addEventListener('pointerdown', onUserGesture)
    window.addEventListener('keydown', onUserGesture)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('focus', onUserGesture)
      window.removeEventListener('touchstart', onUserGesture)
      window.removeEventListener('pointerdown', onUserGesture)
      window.removeEventListener('keydown', onUserGesture)
    }
  }, [])

  const validationTones = useMemo(() => {
    if (inStudentTraining && studentLevel === 'advanced') return chord.tones.slice(1)
    return chord.tones
  }, [inStudentTraining, studentLevel, chord.tones])

  const score = `${detectedSet.size}/${validationTones.length}`
  const allCorrect = detectedSet.size === validationTones.length

  async function ensureAudioContext() {
    let ctx = audioCtxRef.current

    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContext()
      audioCtxRef.current = ctx
    }

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      try {
        await ctx.resume()
      } catch {
        // Some mobile browsers may still require an explicit user gesture.
      }
    }

    setAudioUnlockNeeded(!isContextUsable(ctx))
    return ctx
  }

  async function recreateAudioContext() {
    const prev = audioCtxRef.current

    if (prev && prev.state !== 'closed') {
      try {
        await prev.close()
      } catch {
        // Ignore close errors and continue with a fresh context.
      }
    }

    const ctx = new AudioContext()
    audioCtxRef.current = ctx

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      try {
        await ctx.resume()
      } catch {
        // User gesture may still be required.
      }
    }

    setAudioUnlockNeeded(!isContextUsable(ctx))
    return ctx
  }

  async function unlockAudioByGesture() {
    try {
      let ctx = await ensureAudioContext()
      if (!isContextUsable(ctx)) {
        ctx = await recreateAudioContext()
      }

      if (!isContextUsable(ctx)) {
        setAudioUnlockNeeded(true)
        return
      }

      setAudioUnlockNeeded(false)
    } catch {
      setAudioUnlockNeeded(true)
    }
  }

  function playSingleTone(ctx, note, start, duration = 0.45) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = noteToFrequency(note)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration - 0.02)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration)
  }

  function playFullChord(ctx, notes, start, duration = 2) {
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration - 0.05)
    gain.connect(ctx.destination)

    notes.forEach((note) => {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = noteToFrequency(note)
      osc.connect(gain)
      osc.start(start)
      osc.stop(start + duration)
    })
  }

  async function playMidiLikeChord() {
    setIsPlaying(true)

    const schedulePlayback = (ctx) => {
      if (inStudentTraining && studentLevel === 'advanced') {
        const start = ctx.currentTime + 0.05
        playSingleTone(ctx, chord.midiLike[0], start, 2)
        setTimeout(() => setIsPlaying(false), 2100)
        return
      }

      if (playMode === 'just-chord') {
        const start = ctx.currentTime + 0.05
        playFullChord(ctx, chord.midiLike, start, 2)
        setTimeout(() => setIsPlaying(false), 2100)
        return
      }

      let time = ctx.currentTime + 0.05
      chord.midiLike.forEach((note) => {
        playSingleTone(ctx, note, time, 0.44)
        time += 0.45
      })

      playFullChord(ctx, chord.midiLike, time, 1)
      setTimeout(() => setIsPlaying(false), 1200 + chord.midiLike.length * 450)
    }

    try {
      let ctx = await ensureAudioContext()

      // Mobile browsers sometimes keep a context in a bad interrupted state
      // after app switching. In that case, force a fresh context and retry once.
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx = await recreateAudioContext()
      }

      if (!isContextUsable(ctx)) {
        setAudioUnlockNeeded(true)
        setIsPlaying(false)
        return
      }

      setAudioUnlockNeeded(false)
      schedulePlayback(ctx)
    } catch {
      try {
        const freshCtx = await recreateAudioContext()

        if (!isContextUsable(freshCtx)) {
          setAudioUnlockNeeded(true)
          setIsPlaying(false)
          return
        }

        setAudioUnlockNeeded(false)
        schedulePlayback(freshCtx)
      } catch {
        setAudioUnlockNeeded(true)
        setIsPlaying(false)
      }
    }
  }

  async function startListening() {
    if (isListening) return
    setMicError('')

    const mediaDevices = navigator?.mediaDevices
    if (!mediaDevices?.getUserMedia) {
      setMicError('Microphone API unavailable. Open this app on localhost or HTTPS and allow mic permission.')
      return
    }

    let stream
    try {
      stream = await mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      setMicError(`Could not access microphone: ${err?.message ?? 'permission denied'}`)
      return
    }

    const ctx = await ensureAudioContext()
    if (!isContextUsable(ctx)) {
      setAudioUnlockNeeded(true)
      setMicError('Audio is locked by the browser. Tap to re-enable audio first.')
      stream.getTracks().forEach((t) => t.stop())
      return
    }

    setAudioUnlockNeeded(false)

    const source = ctx.createMediaStreamSource(stream)
    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 70

    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 450

    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048

    source.connect(highpass)
    highpass.connect(lowpass)
    lowpass.connect(analyser)

    const detector = PitchDetector.forFloat32Array(analyser.fftSize)
    const input = new Float32Array(detector.inputLength)
    setIsListening(true)

    const tick = () => {
      analyser.getFloatTimeDomainData(input)
      const [pitch, clarity] = detector.findPitch(input, ctx.sampleRate)
      const rms = getRms(input)

      // Keep mostly sustained humming voice: enough energy, clear pitch, vocal range.
      if (pitch && clarity > 0.94 && rms > 0.012 && pitch > 70 && pitch < 380) {
        const note = frequencyToNote(pitch)
        const stable = stabilityRef.current

        if (stable.note === note) {
          stable.frames += 1
        } else {
          stable.note = note
          stable.frames = 1
        }

        // Require ~3 stable frames before accepting note to reject plosives/clicks.
        if (stable.frames >= 3) {
          setLastDetected(note)
          const matchedTone = findMatchingToneFromPitch(pitch, validationTones)

          if (matchedTone) {
            setDetectedByChord((prev) => {
              const current = prev[chord.id] ?? []
              const nextExpectedTone = validationTones[current.length]

              // Only accept tones in ascending voicing order (lowest -> highest).
              if (matchedTone !== nextExpectedTone) return prev

              return { ...prev, [chord.id]: [...current, matchedTone] }
            })
          }
        }
      } else {
        stabilityRef.current.note = null
        stabilityRef.current.frames = 0
      }

      micRef.current.rafId = requestAnimationFrame(tick)
    }

    micRef.current = {
      stream,
      source,
      analyser,
      hp: highpass,
      lp: lowpass,
      rafId: requestAnimationFrame(tick),
    }
  }

  function stopListening() {
    const mic = micRef.current
    if (mic.rafId) cancelAnimationFrame(mic.rafId)
    mic.stream?.getTracks().forEach((t) => t.stop())
    stabilityRef.current.note = null
    stabilityRef.current.frames = 0
    setIsListening(false)
  }

  function resetCurrent() {
    setDetectedByChord((prev) => ({ ...prev, [chord.id]: [] }))
    setLastDetected('—')
  }

  function pickRandom() {
    stopListening()
    const randomRoot = ROOTS[Math.floor(Math.random() * ROOTS.length)]
    const randomPreset = availablePresets[Math.floor(Math.random() * availablePresets.length)]
    setRoot(randomRoot)
    setPresetId(randomPreset.id)
    setLastDetected('—')
    setDetectedByChord((prev) => ({ ...prev, [`${randomRoot}-${randomPreset.id}`]: [] }))
  }

  function startStudentLevel(level) {
    setStudentLevel(level)
    stopListening()
    setLastDetected('—')

    if (level === 'beginner') setVoices(3)
    if (level === 'intermediate') setVoices(4)
    if (level === 'advanced') setVoices(6)

    const presets =
      level === 'beginner'
        ? THREE_VOICE_PRESETS
        : level === 'intermediate'
          ? FOUR_VOICE_PRESETS
          : ADVANCED_VOICINGS

    const randomRoot = ROOTS[Math.floor(Math.random() * ROOTS.length)]
    const randomPreset = presets[Math.floor(Math.random() * presets.length)]
    setRoot(randomRoot)
    setPresetId(randomPreset.id)
    setDetectedByChord((prev) => ({ ...prev, [`${randomRoot}-${randomPreset.id}`]: [] }))
  }

  return (
    <main className="app">
      <section className="card hero">
        <p className="eyebrow">Frydryck • Ear Training</p>
        <h1>{t.title}</h1>
        <p>{t.subtitle}</p>
      </section>

      <section className="card trainer section-switcher">
        <button
          className={section === 'demo' ? 'tab active' : 'tab'}
          onClick={() => {
            stopListening()
            setStudentLevel(null)
            setSection('demo')
          }}
        >
          {t.demo}
        </button>
        <button
          className={section === 'students' ? 'tab active' : 'tab'}
          onClick={() => {
            stopListening()
            setSection('students')
          }}
        >
          {t.students}
        </button>

        <label className="lang-switch">
          {t.language}
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="en">{t.english}</option>
            <option value="es">{t.spanish}</option>
          </select>
        </label>
      </section>

      {section === 'demo' ? (
      <section className="card trainer">
        <div className="row">
          <label>
            {t.tone}
            <select value={root} onChange={(e) => setRoot(e.target.value)}>
              {ROOTS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>

          <label>
            {t.voices}
            <select
              value={voices}
              onChange={(e) => {
                stopListening()
                setLastDetected('—')
                setVoices(Number(e.target.value))
              }}
            >
              <option value={3}>{t.voices3}</option>
              <option value={4}>{t.voices4}</option>
            </select>
          </label>

          <label>
            {voices === 3 ? t.chordType3 : t.chordType4}
            <select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {availablePresets.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>

          <label>
            {t.playbackMode}
            <select value={playMode} onChange={(e) => setPlayMode(e.target.value)}>
              <option value="arp-chord">{t.arpChord}</option>
              <option value="just-chord">{t.justChord}</option>
            </select>
          </label>

          {/* language switch moved to section header */}

          <button className="random" onClick={pickRandom}>🎲 {t.random}</button>
          <div className="score">{t.correct}: {score}</div>
        </div>

        <div className="actions">
          <button onClick={playMidiLikeChord} disabled={isPlaying}>{isPlaying ? t.playing : `▶ ${t.play} ${chord.name}`}</button>
          {!isListening ? (
            <button className="mic" onClick={startListening}>🎤 {t.startMic}</button>
          ) : (
            <button className="mic active" onClick={stopListening}>⏹ {t.stopMic}</button>
          )}
          <button className="ghost" onClick={resetCurrent}>{t.reset}</button>
        </div>

        {audioUnlockNeeded ? (
          <div className="audio-unlock-banner" role="status" aria-live="polite">
            <span>{t.audioUnlockBanner}</span>
            <button className="audio-unlock-btn" onClick={unlockAudioByGesture}>{t.audioUnlockButton}</button>
          </div>
        ) : null}

        <p className="target">{t.targetTones}: <strong>{chord.tones.join(' • ')}</strong></p>
        <p className="rules">{t.rules}</p>
        <p className="detected">{t.lastDetected}: {lastDetected}</p>
        {micError ? <p className="mic-error">{micError}</p> : null}

        {allCorrect ? (
          <div className="success-banner" role="status" aria-live="polite">🎉 {t.success}</div>
        ) : null}

        <div className="tones">
          {chord.tones.map((tone) => {
            const ok = detectedSet.has(tone)
            return (
              <div key={tone} className={`tone ${ok ? 'ok' : ''}`}>
                <span>{tone}</span>
                <small>{ok ? t.correctMark : t.pending}</small>
              </div>
            )
          })}
        </div>
      </section>
      ) : (
      <section className="card trainer">
        <h2>{t.studentsTitle}</h2>

        {!studentLevel ? (
          <div className="levels-grid">
            <article className="level-card">
              <h3>{t.beginner}</h3>
              <ul>
                <li>{t.b1}</li>
              </ul>
              <button onClick={() => startStudentLevel('beginner')}>{t.startLevel}</button>
            </article>

            <article className="level-card">
              <h3>{t.intermediate}</h3>
              <ul>
                <li>{t.i1}</li>
                <li>{t.i2}</li>
              </ul>
              <button onClick={() => startStudentLevel('intermediate')}>{t.startLevel}</button>
            </article>

            <article className="level-card">
              <h3>{t.advanced}</h3>
              <ul>
                <li>{t.a1}</li>
                <li>{t.a2}</li>
              </ul>
              <button onClick={() => startStudentLevel('advanced')}>{t.startLevel}</button>
            </article>
          </div>
        ) : (
          <>
            <p className="detected"><strong>{t.studentModeTitle}:</strong> {studentLevel === 'beginner' ? t.beginner : studentLevel === 'intermediate' ? t.intermediate : t.advanced}</p>
            <p className="target">{t.targetTones}: <strong>{validationTones.join(' • ')}</strong></p>
            <p className="rules">{t.rules}</p>
            <p className="detected">{t.lastDetected}: {lastDetected}</p>
            {micError ? <p className="mic-error">{micError}</p> : null}

            <div className="actions">
              <button onClick={playMidiLikeChord} disabled={isPlaying}>{isPlaying ? t.playing : `▶ ${t.play} ${chord.name}`}</button>
              {!isListening ? (
                <button className="mic" onClick={startListening}>🎤 {t.startMic}</button>
              ) : (
                <button className="mic active" onClick={stopListening}>⏹ {t.stopMic}</button>
              )}
              <button className="ghost" onClick={pickRandom}>{t.nextChallenge}</button>
              <button className="ghost" onClick={() => { stopListening(); setStudentLevel(null) }}>{t.backToLevels}</button>
              <div className="score">{t.correct}: {score}</div>
            </div>

            {audioUnlockNeeded ? (
              <div className="audio-unlock-banner" role="status" aria-live="polite">
                <span>{t.audioUnlockBanner}</span>
                <button className="audio-unlock-btn" onClick={unlockAudioByGesture}>{t.audioUnlockButton}</button>
              </div>
            ) : null}

            {allCorrect ? (
              <div className="success-banner" role="status" aria-live="polite">🎉 {t.success}</div>
            ) : null}

            <div className="tones">
              {validationTones.map((tone) => {
                const ok = detectedSet.has(tone)
                return (
                  <div key={tone} className={`tone ${ok ? 'ok' : ''}`}>
                    <span>{tone}</span>
                    <small>{ok ? t.correctMark : t.pending}</small>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>
      )}
    </main>
  )
}

export default App
