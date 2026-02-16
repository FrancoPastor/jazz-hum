import { useMemo, useRef, useState } from 'react'
import { PitchDetector } from 'pitchy'
import './App.css'
import { chords } from './data/chords'

const NOTE_INDEX = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function noteToFrequency(note) {
  const match = note.match(/^([A-G](?:#|b)?)(\d)$/)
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

function App() {
  const [activeChord, setActiveChord] = useState(0)
  const [playMode, setPlayMode] = useState('arp-chord')
  const [isListening, setIsListening] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [detectedByChord, setDetectedByChord] = useState(() =>
    Object.fromEntries(chords.map((c) => [c.id, []])),
  )
  const [lastDetected, setLastDetected] = useState('—')
  const [micError, setMicError] = useState('')

  const audioCtxRef = useRef(null)
  const micRef = useRef({ stream: null, rafId: null, source: null, analyser: null })

  const chord = chords[activeChord]
  const detectedSet = useMemo(
    () => new Set(detectedByChord[chord.id] ?? []),
    [detectedByChord, chord.id],
  )

  const score = `${detectedSet.size}/${chord.tones.length}`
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

  async function playMidiLikeChord() {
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

      let time = ctx.currentTime + 0.05
      chord.midiLike.forEach((note) => {
        playSingleTone(ctx, note, time, 0.44)
        time += 0.45
      })

      playFullChord(ctx, chord.midiLike, time, 1)
      setTimeout(() => setIsPlaying(false), 1200 + chord.midiLike.length * 450)
    } catch {
      setIsPlaying(false)
    }
  }

  async function startListening() {
    if (isListening) return
    setMicError('')

    const mediaDevices = navigator?.mediaDevices
    if (!mediaDevices?.getUserMedia) {
      setMicError(
        'Microphone API unavailable. Open this app on localhost or HTTPS and allow mic permission.',
      )
      return
    }

    let stream
    try {
      stream = await mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      setMicError(`Could not access microphone: ${err?.message ?? 'permission denied'}`)
      return
    }

    const ctx = audioCtxRef.current ?? new AudioContext()
    audioCtxRef.current = ctx

    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    source.connect(analyser)

    const detector = PitchDetector.forFloat32Array(analyser.fftSize)
    const input = new Float32Array(detector.inputLength)

    setIsListening(true)

    const tick = () => {
      analyser.getFloatTimeDomainData(input)
      const [pitch, clarity] = detector.findPitch(input, ctx.sampleRate)

      if (pitch && clarity > 0.92 && pitch > 70 && pitch < 900) {
        const note = frequencyToNote(pitch)
        setLastDetected(note)

        if (chord.tones.includes(note)) {
          setDetectedByChord((prev) => {
            const current = prev[chord.id] ?? []
            if (current.includes(note)) return prev
            return { ...prev, [chord.id]: [...current, note] }
          })
        }
      }

      micRef.current.rafId = requestAnimationFrame(tick)
    }

    micRef.current = { stream, source, analyser, rafId: requestAnimationFrame(tick) }
  }

  function stopListening() {
    const mic = micRef.current
    if (mic.rafId) cancelAnimationFrame(mic.rafId)
    mic.stream?.getTracks().forEach((t) => t.stop())
    setIsListening(false)
  }

  function resetCurrent() {
    setDetectedByChord((prev) => ({ ...prev, [chord.id]: [] }))
    setLastDetected('—')
  }

  return (
    <main className="app">
      <section className="card hero">
        <p className="eyebrow">Frydryck • Ear Training</p>
        <h1>Jazz 4-Voice Humming Trainer</h1>
        <p>
          Two playback modes: <strong>Arpeggio + Chord</strong> or <strong>Just Chord</strong>.
          Then hum the tones and get instant note-by-note feedback.
        </p>
      </section>

      <section className="card trainer">
        <div className="row">
          <label>
            Chord / tension preset (8)
            <select
              value={activeChord}
              onChange={(e) => {
                stopListening()
                setLastDetected('—')
                setActiveChord(Number(e.target.value))
              }}
            >
              {chords.map((c, i) => (
                <option key={c.id} value={i}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Playback mode
            <select value={playMode} onChange={(e) => setPlayMode(e.target.value)}>
              <option value="arp-chord">Arpeggio + Chord</option>
              <option value="just-chord">Just Chord (2s)</option>
            </select>
          </label>

          <div className="score">Correct: {score}</div>
        </div>

        <div className="preset-list" aria-label="Available chord tensions">
          {chords.map((c, i) => (
            <button
              key={c.id}
              className={`chip ${i === activeChord ? 'active' : ''}`}
              onClick={() => {
                stopListening()
                setLastDetected('—')
                setActiveChord(i)
              }}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="actions">
          <button onClick={playMidiLikeChord} disabled={isPlaying}>
            {isPlaying ? 'Playing...' : '▶ Play'}
          </button>
          {!isListening ? (
            <button className="mic" onClick={startListening}>
              🎤 Start Mic
            </button>
          ) : (
            <button className="mic active" onClick={stopListening}>
              ⏹ Stop Mic
            </button>
          )}
          <button className="ghost" onClick={resetCurrent}>
            Reset
          </button>
        </div>

        <p className="target">
          Target tones: <strong>{chord.tones.join(' • ')}</strong>
        </p>
        <p className="detected">Last detected note: {lastDetected}</p>
        {micError ? <p className="mic-error">{micError}</p> : null}

        {allCorrect ? (
          <div className="success-banner" role="status" aria-live="polite">
            🎉 Great job! You hummed all tones correctly.
          </div>
        ) : null}

        <div className="tones">
          {chord.tones.map((tone) => {
            const ok = detectedSet.has(tone)
            return (
              <div key={tone} className={`tone ${ok ? 'ok' : ''}`}>
                <span>{tone}</span>
                <small>{ok ? '✓ correct' : 'pending'}</small>
              </div>
            )
          })}
        </div>
      </section>
    </main>
  )
}

export default App
