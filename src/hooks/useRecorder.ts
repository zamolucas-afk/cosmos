'use client'

import { useState, useRef, useCallback } from 'react'

export type RecorderState = 'idle' | 'recording' | 'thinking'

// Minimal Web Speech API shapes. The DOM lib types are inconsistent across
// browsers, so the hook owns just the surface it uses.
type SpeechResultAlternative = { transcript: string }
type SpeechResult = { isFinal: boolean; 0: SpeechResultAlternative }
type SpeechResultList = { length: number; [index: number]: SpeechResult }
type SpeechResultEvent = { resultIndex: number; results: SpeechResultList }
type SpeechErrorEvent = { error: string }

type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: SpeechErrorEvent) => void) | null
  onend: (() => void) | null
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

export function useRecorder() {
  const [state, setState] = useState<RecorderState>('idle')
  const [transcript, setTranscript] = useState('')
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startTimeRef = useRef<number>(0)
  const transcriptRef = useRef<string>('')
  const stateRef = useRef<RecorderState>('idle')
  const restartingRef = useRef(false)

  const getSpeechRecognition = () => {
    const w = window as SpeechRecognitionWindow
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition
    return SR ? new SR() : null
  }

  const start = useCallback(async () => {
    setError(null)
    setTranscript('')
    transcriptRef.current = ''
    setDuration(0)

    const recognition = getSpeechRecognition()
    if (!recognition) {
      setError('Voice recording requires Chrome or Edge.')
      return
    }

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

    // Set up speech recognition FIRST — on Android, getUserMedia can grab
    // exclusive mic access and block SpeechRecognition from getting audio
    recognition.continuous = !isMobile
    recognition.interimResults = true
    recognition.lang = 'en-ZA'

    // Restart recognition after it ends, with a short delay so the browser's
    // engine fully releases before we grab it again — starting immediately
    // after stop/end intermittently throws InvalidStateError on Android and
    // silently kills transcription for the rest of the recording.
    const restartRecognition = () => {
      if (restartingRef.current) return
      restartingRef.current = true
      setTimeout(() => {
        restartingRef.current = false
        if (stateRef.current !== 'recording') return
        try {
          recognition.start()
        } catch {
          // Already running or engine still tearing down — try once more shortly.
          setTimeout(() => {
            if (stateRef.current === 'recording') {
              try { recognition.start() } catch { /* give up until next onend/onerror */ }
            }
          }, 300)
        }
      }, 250)
    }

    let finalText = ''
    recognition.onresult = (e: SpeechResultEvent) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) finalText += t + ' '
        else interim = t
      }
      const combined = finalText + interim
      setTranscript(combined)
      transcriptRef.current = combined
    }

    recognition.onerror = (e: SpeechErrorEvent) => {
      console.warn('[useRecorder] recognition error:', e.error)
      if (e.error === 'network' || e.error === 'aborted') {
        // stop() triggers the native onend handler, which owns restarting —
        // avoid also restarting here or the two calls race and one throws.
        try { recognition.stop() } catch { /* already stopped */ }
        return
      }
      if (e.error === 'not-allowed') {
        setError('Microphone permission denied. Please allow microphone access in your browser settings.')
        return
      }
      if (e.error === 'service-not-available') {
        setError('Speech recognition service unavailable. Check your internet connection.')
        return
      }
      if (e.error !== 'no-speech') setError(`Recognition error: ${e.error}`)
    }

    recognition.onend = () => {
      if (stateRef.current === 'recording') restartRecognition()
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (e) {
      console.error('[useRecorder] recognition.start() failed:', e)
      setError('Could not start speech recognition. Try reloading the page.')
      return
    }

    startTimeRef.current = Date.now()
    stateRef.current = 'recording'
    setState('recording')

    // Set up audio analyser for waveform visualization
    // On mobile: skip getUserMedia to avoid mic conflict with SpeechRecognition
    // SpeechRecognition manages its own mic access on Android
    if (!isMobile) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        streamRef.current = stream
        const audioCtx = new AudioContext()
        audioCtxRef.current = audioCtx
        const source = audioCtx.createMediaStreamSource(stream)
        const analyserNode = audioCtx.createAnalyser()
        analyserNode.fftSize = 256
        source.connect(analyserNode)
        setAnalyser(analyserNode)
      } catch {
        // Waveform is non-essential — continue without it
        console.warn('[useRecorder] AudioContext setup failed, continuing without waveform')
      }
    }

    intervalRef.current = setInterval(() => {
      setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 1000)
  }, [])

  const stop = useCallback((): { transcript: string; duration: number } => {
    if (intervalRef.current) clearInterval(intervalRef.current)

    // Read from ref so we always get the latest value
    const finalTranscript = transcriptRef.current
    const finalDuration = Math.floor((Date.now() - startTimeRef.current) / 1000)

    recognitionRef.current?.stop()
    streamRef.current?.getTracks().forEach(t => t.stop())
    audioCtxRef.current?.close()
    setAnalyser(null)
    stateRef.current = 'thinking'
    restartingRef.current = false
    setState('thinking')

    return { transcript: finalTranscript, duration: finalDuration }
  }, [])

  const reset = useCallback(() => {
    stateRef.current = 'idle'
    setState('idle')
    setTranscript('')
    transcriptRef.current = ''
    setDuration(0)
    setError(null)
    setAnalyser(null)
  }, [])

  return { state, transcript, duration, error, analyser, start, stop, reset }
}
