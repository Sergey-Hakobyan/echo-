import { useCallback, useEffect, useRef, useState } from "react";

import clips from "../voice/clips.json";
import { createConversation, createGreetingPicker } from "../voice/greetings";
import { listen } from "../voice/localSpeech";

const greeting = createGreetingPicker();
const converse = createConversation();

export default function useVoiceAssistant(enabled) {
  const [speaking, setSpeaking] = useState(false);
  const analyserRef = useRef(null);
  const contextRef = useRef(null);
  const inConversation = useRef(false);
  const generation = useRef(0);
  const speakingRef = useRef(false);

  const playbackRef = useRef(null);

  const stopPlayback = useCallback(() => {
    playbackRef.current?.pause();
    playbackRef.current = null;
    analyserRef.current = null;
    window.speechSynthesis?.cancel();
    speakingRef.current = false;
  }, []);

  const say = useCallback(async (message) => {
    stopPlayback();
    const audio = new Audio();
    playbackRef.current = audio;
    speakingRef.current = true;
    const start = () => {
      if (playbackRef.current === audio) setSpeaking(true);
    };
    const finish = () => {
      if (playbackRef.current !== audio) return;
      playbackRef.current = null;
      speakingRef.current = false;
      setSpeaking(false);
    };
    const fallback = () => {
      if (playbackRef.current !== audio) return;
      if (!window.speechSynthesis) return finish();
      const utterance = new SpeechSynthesisUtterance(message);
      utterance.lang = "en-GB";
      utterance.onstart = start;
      utterance.onend = utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
    };
    try {
      const url = clips[message] ? "./voice/" + clips[message]
        : "data:audio/wav;base64," + await window.echo.speak(message);
      if (playbackRef.current !== audio) return;
      audio.src = url;
    } catch { return fallback(); }
    const context = contextRef.current;
    if (context?.state === "running") {
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
      analyserRef.current = analyser;
    }
    audio.onplaying = start;
    audio.onended = finish;
    audio.play().catch(fallback);
  }, [stopPlayback]);

  const command = useCallback(async (value) => {
    const current = generation.current;
    const text = value.trim().replace(/[.!?,]+$/, "");
    if (!text || text.startsWith("(") || text.startsWith("[")) return;
    const wake = /^(?:(?:hey|hi|привет)[, ]+)?(?:echo|eco|echa|ekho|эхо|эко|ехо)(?=$|[,.!? :—-])/i;
    const addressed = wake.test(text);
    const phrase = text.replace(wake, "").replace(/^[, .!?:—-]+/, "");
    const social = converse(text.toLowerCase().replace(/[,!?]/g, ""));
    const awake = addressed || inConversation.current;
    const respond = (line, keepListening = true) => {
      if (generation.current !== current) return;
      inConversation.current = keepListening;
      return say(line);
    };
    if (addressed && !phrase) return respond(greeting());
    if (social) {
      if (social.farewell) window.echo.reset();
      return respond(social.line, !social.farewell);
    }
    try {
      const result = await window.echo.command(phrase, awake);
      if (generation.current !== current) return;
      if (result) return respond(result);
      if (awake) return respond(await window.echo.chat(phrase));
    } catch {
      return respond("I ran into a problem with that. Could we try again?");
    }
  }, [say]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let stream;
    let context;
    let stopRecognition;

    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (disposed) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      context = new AudioContext({ sampleRate: 16000 });
      contextRef.current = context;
      const source = context.createMediaStreamSource(stream);

      await context.resume();
      if (disposed) return;
      stopRecognition = listen(context, source, text => {
        if (!disposed) return command(text);
      }, speakingRef);
      if (disposed) stopRecognition?.();
    }
    start().catch(error => {
      if (disposed) return;
      stream?.getTracks().forEach(track => track.stop());
      context?.close();
      console.error("Voice assistant unavailable", error);
    });
    return () => {
      disposed = true;
      stopRecognition?.();
      analyserRef.current = null;
      contextRef.current = null;
      stream?.getTracks().forEach(track => track.stop());
      context?.close();
    };
  }, [enabled, command]);

  useEffect(() => stopPlayback, [stopPlayback]);

  function resetVoice() {
    stopPlayback();
    generation.current++;
    inConversation.current = false;
    window.echo.reset();
    setSpeaking(false);
  }

  return { speaking, analyserRef, resetVoice };
}
