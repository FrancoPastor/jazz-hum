import { useEffect, useMemo, useRef, useState } from 'react'
import { PitchDetector } from 'pitchy'
import './App.css'
import { supabase, supabaseEnabled } from './lib/supabase'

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

const TENSION_PRESETS = [
  { id: 'maj7', name: 'Maj7', intervals: [0, 4, 7, 11] },
  { id: 'min7', name: 'Min7', intervals: [0, 3, 7, 10] },
  { id: '7sharp13', name: '7#13', intervals: [0, 4, 10, 9] },
  { id: '11', name: '11', intervals: [0, 5, 7, 10] },
  { id: 'maj9', name: 'Maj9', intervals: [0, 4, 11, 2] },
  { id: '13', name: '13', intervals: [0, 4, 10, 9] },
  { id: 'min11', name: 'Min11', intervals: [0, 3, 5, 10] },
  { id: '7b9', name: '7b9', intervals: [0, 4, 10, 1] },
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
    if (distance <= QUARTER_TONE_TOLERANCE_SEMITONES) return tone
  }

  return null
}

function frequencyToNote(freq) {
  const midi = Math.round(69 + 12 * Math.log2(freq / 440))
  const pitchClass = ((midi % 12) + 12) % 12
  return NOTE_NAMES[pitchClass]
}

function getRms(samples) {
  let sum = 0
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i]
  return Math.sqrt(sum / samples.length)
}

function buildChord(root, preset) {
  const rootIdx = NOTE_INDEX[root]
  const tones = preset.intervals.map((i) => NOTE_NAMES[(rootIdx + i) % 12])

  let prevMidi = 0
  const midiLike = preset.intervals.map((i, idx) => {
    let midi = 12 * 5 + rootIdx + i
    if (idx > 0) while (midi <= prevMidi) midi += 12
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

function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function loginWithEmail(e) {
    e.preventDefault()
    setError('')
    setBusy(true)

    const { error: loginError } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)

    if (loginError) {
      setError(loginError.message)
    }
  }

  async function signUpWithEmail() {
    setError('')
    setBusy(true)
    const { error: signupError } = await supabase.auth.signUp({ email, password })
    setBusy(false)

    if (signupError) setError(signupError.message)
    else setError('Signup successful. Check your email to confirm, then log in.')
  }

  async function loginWithGoogle() {
    setError('')
    const { error: googleError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (googleError) setError(googleError.message)
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={loginWithEmail}>
        <h1>Frydryck Social</h1>
        <p>Log in with email or Google to access sections.</p>

        {!supabaseEnabled ? (
          <p className="error">
            Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
          </p>
        ) : null}

        <label>
          Email
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </label>

        <label>
          Password
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
        </label>

        <button type="submit" disabled={!supabaseEnabled || busy}>Login with Email</button>

        <button type="button" onClick={signUpWithEmail} disabled={!supabaseEnabled || busy}>
          Sign Up with Email
        </button>

        <button
          type="button"
          className="google"
          onClick={loginWithGoogle}
          disabled={!supabaseEnabled || busy}
        >
          Continue with Google
        </button>

        {error ? <small className="error">{error}</small> : null}
      </form>
    </div>
  )
}

function JazzSection() {
  const [root, setRoot] = useState('C')
  const [presetId, setPresetId] = useState('maj7')
  const [playMode, setPlayMode] = useState('arp-chord')
  const [isListening, setIsListening] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [detectedByChord, setDetectedByChord] = useState({})
  const [lastDetected, setLastDetected] = useState('—')
  const [micError, setMicError] = useState('')

  const audioCtxRef = useRef(null)
  const micRef = useRef({ stream: null, rafId: null })
  const stabilityRef = useRef({ note: null, frames: 0 })

  const preset = useMemo(
    () => TENSION_PRESETS.find((p) => p.id === presetId) ?? TENSION_PRESETS[0],
    [presetId],
  )

  const chord = useMemo(() => buildChord(root, preset), [root, preset])
  const detectedSet = useMemo(() => new Set(detectedByChord[chord.id] ?? []), [detectedByChord, chord.id])
  const allCorrect = detectedSet.size === chord.tones.length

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

  async function playChord() {
    setIsPlaying(true)
    try {
      const ctx = audioCtxRef.current ?? new AudioContext()
      audioCtxRef.current = ctx

      if (playMode === 'just-chord') {
        const start = ctx.currentTime + 0.05
        playFullChord(ctx, chord.midiLike, start, 2)
        setTimeout(() => setIsPlaying(false), 2100)
        return
      }

      let t = ctx.currentTime + 0.05
      chord.midiLike.forEach((n) => {
        playSingleTone(ctx, n, t, 0.44)
        t += 0.45
      })
      playFullChord(ctx, chord.midiLike, t, 1)
      setTimeout(() => setIsPlaying(false), 1200 + chord.midiLike.length * 450)
    } catch {
      setIsPlaying(false)
    }
  }

  async function startListening() {
    if (isListening) return
    setMicError('')

    if (!navigator?.mediaDevices?.getUserMedia) {
      setMicError('Microphone API unavailable. Use localhost or HTTPS and allow mic permission.')
      return
    }

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      setMicError(`Could not access microphone: ${err?.message ?? 'permission denied'}`)
      return
    }

    const ctx = audioCtxRef.current ?? new AudioContext()
    audioCtxRef.current = ctx

    const source = ctx.createMediaStreamSource(stream)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 70

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 450

    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048

    source.connect(hp)
    hp.connect(lp)
    lp.connect(analyser)

    const detector = PitchDetector.forFloat32Array(analyser.fftSize)
    const input = new Float32Array(detector.inputLength)
    setIsListening(true)

    const tick = () => {
      analyser.getFloatTimeDomainData(input)
      const [pitch, clarity] = detector.findPitch(input, ctx.sampleRate)
      const rms = getRms(input)

      if (pitch && clarity > 0.94 && rms > 0.012 && pitch > 70 && pitch < 380) {
        const note = frequencyToNote(pitch)
        const stable = stabilityRef.current

        if (stable.note === note) stable.frames += 1
        else {
          stable.note = note
          stable.frames = 1
        }

        if (stable.frames >= 3) {
          setLastDetected(note)
          const matchedTone = findMatchingToneFromPitch(pitch, chord.tones)
          if (matchedTone) {
            setDetectedByChord((prev) => {
              const current = prev[chord.id] ?? []
              if (current.includes(matchedTone)) return prev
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

    micRef.current = { stream, rafId: requestAnimationFrame(tick) }
  }

  function stopListening() {
    if (micRef.current.rafId) cancelAnimationFrame(micRef.current.rafId)
    micRef.current.stream?.getTracks().forEach((t) => t.stop())
    setIsListening(false)
  }

  function randomize() {
    stopListening()
    setRoot(ROOTS[Math.floor(Math.random() * ROOTS.length)])
    setPresetId(TENSION_PRESETS[Math.floor(Math.random() * TENSION_PRESETS.length)].id)
    setLastDetected('—')
  }

  return (
    <section className="panel">
      <h2>Jazz Humming</h2>
      <p className="muted">Tolerance: ±¼ tone. Wrong notes are ignored. Filter tuned for sustained humming.</p>

      <div className="controls">
        <label>
          Tone
          <select value={root} onChange={(e) => setRoot(e.target.value)}>
            {ROOTS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>

        <label>
          Tension
          <select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
            {TENSION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>

        <label>
          Playback
          <select value={playMode} onChange={(e) => setPlayMode(e.target.value)}>
            <option value="arp-chord">Arpeggio + Chord</option>
            <option value="just-chord">Just Chord (2s)</option>
          </select>
        </label>

        <button className="random" onClick={randomize}>🎲 Random</button>
      </div>

      <div className="actions">
        <button onClick={playChord} disabled={isPlaying}>{isPlaying ? 'Playing...' : `▶ Play ${chord.name}`}</button>
        {!isListening ? (
          <button onClick={startListening}>🎤 Start Mic</button>
        ) : (
          <button className="stop" onClick={stopListening}>⏹ Stop Mic</button>
        )}
      </div>

      <p><strong>Target:</strong> {chord.tones.join(' • ')}</p>
      <p><strong>Last detected:</strong> {lastDetected}</p>
      {micError ? <p className="error">{micError}</p> : null}

      {allCorrect ? <p className="success">🎉 Great job! You hummed all tones correctly.</p> : null}

      <div className="tones">
        {chord.tones.map((tone) => {
          const ok = detectedSet.has(tone)
          return (
            <div key={tone} className={`tone ${ok ? 'ok' : ''}`}>
              <span>{tone}</span>
              <small>{ok ? '✓' : 'pending'}</small>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function App() {
  const [session, setSession] = useState(null)
  const [section, setSection] = useState('jazz')

  useEffect(() => {
    if (!supabaseEnabled) return

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null)
    })

    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })

    return () => data.subscription.unsubscribe()
  }, [])

  async function logout() {
    if (!supabaseEnabled) return
    await supabase.auth.signOut()
  }

  if (!session) return <LoginScreen />

  return (
    <main className="shell">
      <aside className="sidebar">
        <h1>Frydryck Social</h1>
        <p className="muted">{session.user.email}</p>

        <button className={section === 'jazz' ? 'active' : ''} onClick={() => setSection('jazz')}>
          🎵 Jazz Humming
        </button>
        <button disabled>🧪 More sections soon</button>
        <button className="logout" onClick={logout}>Logout</button>
      </aside>

      <div className="content">{section === 'jazz' ? <JazzSection /> : null}</div>
    </main>
  )
}

export default App
