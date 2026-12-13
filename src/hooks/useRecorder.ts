'use client'

import { useState, useRef, useCallback, useEffect } from 'react'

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
  audioTrack?: MediaStreamTrack | null
  start: (audioTrack?: MediaStreamTrack) => void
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

// Boost a quiet phone mic before it reaches the recogniser. The compressor
// catches peaks so the extra gain does not clip loud speech.
const MIC_GAIN = 1.8
const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    autoGainControl: true,
    noiseSuppression: true,
    echoCancellation: true,
    channelCount: 1,
  },
}

export function useRecorder() {
  const [state, setState] = useState<RecorderState>('idle')
  const [transcript, setTranscript] = useState('')
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  // Stream used only for the waveform when the recogniser cannot take a track.
  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const processedStreamRef = useRef<MediaStream | null>(null)
  const processedTrackRef = useRef<MediaStreamTrack | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startTimeRef = useRef<number>(0)
  const transcriptRef = useRef<string>('')
  const hasSpeechRef = useRef(false)
  const stateRef = useRef<RecorderState>('idle')
  const restartingRef = useRef(false)
  const stoppingRef = useRef(false)

  const cleanupAudio = useCallback(() => {
    processedTrackRef.current?.stop()
    processedTrackRef.current = null
    processedStreamRef.current?.getTracks().forEach((track) => track.stop())
    processedStreamRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    setAnalyser(null)
  }, [])

  useEffect(() => cleanupAudio, [cleanupAudio])

  const getSpeechRecognition = () => {
    const w = window as SpeechRecognitionWindow
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition
    return SR ? new SR() : null
  }

  /**
   * Build a boosted mono track and hand it to SpeechRecognition. This is the
   * only way to change the level the recogniser hears: plain start() opens its
   * own microphone and ignores Web Audio processing.
   */
  const setupProcessedTrack = useCallback(async (): Promise<MediaStreamTrack | null> => {
    if (!navigator.mediaDevices?.getUserMedia) return null

    const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS)
    processedStreamRef.current = stream

    const ctx = new AudioContext()
    audioCtxRef.current = ctx
    if (ctx.state === 'suspended') await ctx.resume()

    const source = ctx.createMediaStreamSource(stream)
    const gain = ctx.createGain()
    gain.gain.value = MIC_GAIN

    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -24
    compressor.knee.value = 30
    compressor.ratio.value = 4
    compressor.attack.value = 0.003
    compressor.release.value = 0.25

    const destination = ctx.createMediaStreamDestination()
    source.connect(gain)
    gain.connect(compressor)
    compressor.connect(destination)

    const analyserNode = ctx.createAnalyser()
    analyserNode.fftSize = 256
    gain.connect(analyserNode)
    setAnalyser(analyserNode)

    const track = destination.stream.getAudioTracks()[0] ?? null
    processedTrackRef.current = track
    return track
  }, [])

  const start = useCallback(async () => {
    setError(null)
    setTranscript('')
    transcriptRef.current = ''
    hasSpeechRef.current = false
    setDuration(0)
    stoppingRef.current = false
    recognitionRef.current?.stop()
    recognitionRef.current = null
    cleanupAudio()

    const recognition = getSpeechRecognition()
    if (!recognition) {
      setError('Voice recording requires Chrome or Edge.')
      return
    }

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

    recognition.continuous = !isMobile
    recognition.interimResults = true
    recognition.lang = 'en-ZA'

    const startRecognition = async () => {
      const track = processedTrackRef.current
      if (track && track.readyState === 'live') {
        try {
          recognition.start(track)
          return
        } catch (err) {
          console.warn('[useRecorder] start(track) rejected, falling back:', err)
          cleanupAudio()
          await new Promise((resolve) => setTimeout(resolve, 250))
        }
      }
      recognition.start()
    }

    // Restart recognition after it ends, with a short delay so the browser's
    // engine fully releases before we grab it again. The processed track is
    // reused here, otherwise a long note would silently revert to the quiet
    // default microphone after the first restart.
    const restartRecognition = () => {
      if (restartingRef.current) return
      restartingRef.current = true
      setTimeout(() => {
        restartingRef.current = false
        if (stateRef.current !== 'recording') return
        void startRecognition().catch(() => {
          // Already running or engine still tearing down - try once more shortly.
          setTimeout(() => {
            if (stateRef.current === 'recording') {
              try { recognition.start() } catch { /* give up until next onend/onerror */ }
            }
          }, 300)
        })
      }, 250)
    }

    let finalText = ''
    recognition.onresult = (e: SpeechResultEvent) => {
      if (recognitionRef.current !== recognition) return
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) finalText += t + ' '
        else interim = t
      }
      const combined = finalText + interim
      setTranscript(combined)
      transcriptRef.current = combined
      if (combined.trim()) hasSpeechRef.current = true
    }

    recognition.onerror = (e: SpeechErrorEvent) => {
      if (recognitionRef.current !== recognition) return
      console.warn('[useRecorder] recognition error:', e.error)

      // The user stopped the note. Closing the processed track can make the
      // recogniser emit a final not-allowed or audio-capture while it tears
      // down; that is not a permission failure and must not raise the UI error.
      if (stoppingRef.current) return

      if (e.error === 'network' || e.error === 'aborted') {
        // stop() triggers the native onend handler, which owns restarting -
        // avoid also restarting here or the two calls race and one throws.
        try { recognition.stop() } catch { /* already stopped */ }
        return
      }

      const capturedSpeech = hasSpeechRef.current || transcriptRef.current.trim().length > 0
      const recordingInProgress = stateRef.current === 'recording'
      const justStarted = Date.now() - startTimeRef.current < 3000

      // Some Android Chrome builds accept start(track), then reject the track
      // a few seconds later with not-allowed, audio-capture or
      // service-not-allowed. That is a track problem, not a user permission
      // problem, so drop the boosted track and retry with the default mic.
      const trackRejected =
        e.error === 'not-allowed' ||
        e.error === 'audio-capture' ||
        e.error === 'service-not-allowed' ||
        e.error === 'service-not-available'
      if (trackRejected && processedTrackRef.current) {
        console.warn('[useRecorder] processed track rejected, retrying with the default mic')
        try { recognition.stop() } catch { /* already stopped */ }
        cleanupAudio()
        restartRecognition()
        return
      }

      // A recogniser can emit a late error on a long note even though the
      // transcript is intact. Never replace a usable note with a red
      // permission banner; onend/restartRecognition own recovery. Keep the
      // permission message only for a failure in the first few seconds.
      if (capturedSpeech || (recordingInProgress && !justStarted)) {
        console.warn('[useRecorder] ignoring recogniser error during an active note:', e.error)
        return
      }

      if (e.error === 'not-allowed' || e.error === 'audio-capture') {
        setError(
          e.error === 'not-allowed'
            ? 'Microphone permission denied. Please allow microphone access in your browser settings.'
            : 'No microphone was found. Check that your device has a working microphone.'
        )
        return
      }
      if (e.error === 'service-not-allowed' || e.error === 'service-not-available') {
        setError('Speech recognition service unavailable. Check your internet connection.')
        return
      }
      if (e.error !== 'no-speech') setError(`Recognition error: ${e.error}`)
    }

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return
      if (stateRef.current === 'recording') restartRecognition()
    }

    recognitionRef.current = recognition

    // Chromium and Edge accept a MediaStreamTrack in start(). On those browsers
    // we request the mic ourselves, boost it, and pass the processed track in.
    // Safari and Firefox ignore the property, so they keep the default mic.
    if ('audioTrack' in recognition) {
      try {
        await setupProcessedTrack()
      } catch (err) {
        console.warn('[useRecorder] processed audio unavailable, using the default mic:', err)
        cleanupAudio()
      }
    }

    try {
      await startRecognition()
    } catch (e) {
      console.error('[useRecorder] recognition.start() failed:', e)
      cleanupAudio()
      setError('Could not start speech recognition. Try reloading the page.')
      return
    }

    startTimeRef.current = Date.now()
    stateRef.current = 'recording'
    setState('recording')

    // Without a processed track, fall back to a separate stream for the
    // waveform. Skip it on mobile: getUserMedia can grab exclusive mic access
    // and silence a recogniser that opened its own microphone.
    if (!processedTrackRef.current && !isMobile) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        streamRef.current = stream
        const ctx = new AudioContext()
        audioCtxRef.current = ctx
        const source = ctx.createMediaStreamSource(stream)
        const analyserNode = ctx.createAnalyser()
        analyserNode.fftSize = 256
        source.connect(analyserNode)
        setAnalyser(analyserNode)
      } catch {
        // Waveform is non-essential - continue without it
        console.warn('[useRecorder] AudioContext setup failed, continuing without waveform')
      }
    }

    intervalRef.current = setInterval(() => {
      setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 1000)
  }, [cleanupAudio, setupProcessedTrack])

  const stop = useCallback((): { transcript: string; duration: number } => {
    if (intervalRef.current) clearInterval(intervalRef.current)

    // Read from ref so we always get the latest value
    const finalTranscript = transcriptRef.current
    const finalDuration = Math.floor((Date.now() - startTimeRef.current) / 1000)

    // Mark thinking before stop() so onend does not restart recognition.
    const recognition = recognitionRef.current
    stateRef.current = 'thinking'
    stoppingRef.current = true
    restartingRef.current = false
    recognitionRef.current = null
    recognition?.stop()
    cleanupAudio()
    if (hasSpeechRef.current) setError(null)
    setState('thinking')

    return { transcript: finalTranscript, duration: finalDuration }
  }, [cleanupAudio])

  const reset = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    cleanupAudio()
    stoppingRef.current = false
    stateRef.current = 'idle'
    setState('idle')
    setTranscript('')
    transcriptRef.current = ''
    hasSpeechRef.current = false
    setDuration(0)
    setError(null)
  }, [cleanupAudio])

  return { state, transcript, duration, error, analyser, start, stop, reset }
}
