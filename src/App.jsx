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

  async function playMidiLikeChord() {
    setIsPlaying(true)
    try {
      const ctx = audioCtxRef.current ?? new AudioContext()
      audioCtxRef.current = ctx

      let time = ctx.currentTime + 0.05

      chord.midiLike.forEach((note) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()

        osc.type = 'sine'
        osc.frequency.value = noteToFrequency(note)

        gain.gain.setValueAtTime(0.0001, time)
        gain.gain.exponentialRampToValueAtTime(0.2, time + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42)

        osc.connect(gain)
        gain.connect(ctx.destination)

        osc.start(time)
        osc.stop(time + 0.44)

        time += 0.45
      })

      const block = ctx.createOscillator()
      const block2 = ctx.createOscillator()
      const blockGain = ctx.createGain()
      block.type = 'triangle'
      block2.type = 'triangle'
      block.frequency.value = noteToFrequency(chord.midiLike[0])
      block2.frequency.value = noteToFrequency(chord.midiLike[2])
      blockGain.gain.setValueAtTime(0.0001, time)
      blockGain.gain.exponentialRampToValueAtTime(0.18, time + 0.02)
      blockGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.85)
      block.connect(blockGain)
      block2.connect(blockGain)
      blockGain.connect(ctx.destination)
      block.start(time)
      block2.start(time)
      block.stop(time + 0.9)
      block2.stop(time + 0.9)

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
          Play each chord voicing, hum the tones, and get instant feedback on which
          notes you hit correctly.
        </p>
      </section>

      <section className="card trainer">
        <div className="row">
          <label>
            Chord voicing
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
          <div className="score">Correct: {score}</div>
        </div>

        <div className="actions">
          <button onClick={playMidiLikeChord} disabled={isPlaying}>
            {isPlaying ? 'Playing...' : '▶ Play MIDI'}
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
