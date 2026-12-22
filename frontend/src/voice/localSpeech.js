// Keep a short lead-in so the first syllable survives the speech threshold.
export function listen(context, source, onText, speakingRef) {
  const processor = context.createScriptProcessor(1024, 1, 1);
  let frames = [];
  let voiced = 0;
  let quiet = 0;
  let pending = false;
  let disposed = false;
  let noise = 0.002;

  function clear() {
    frames = [];
    voiced = quiet = 0;
  }

  processor.onaudioprocess = async ({ inputBuffer }) => {
    if (pending || speakingRef.current || disposed) return clear();
    const samples = inputBuffer.getChannelData(0);
    let power = 0;
    for (const value of samples) power += value * value;
    const rms = Math.sqrt(power / samples.length);
    frames.push(samples.slice());
    if (rms > Math.max(0.009, noise * 3)) {
      voiced++;
      quiet = 0;
    } else if (!voiced) {
      noise = 0.96 * noise + 0.04 * rms;
      if (frames.length > 4) frames.shift();
      return;
    } else quiet++;

    if (quiet < 14 && frames.length < 300) return;
    if (voiced < 2) return clear();
    const pcm = new Int16Array(frames.length * samples.length);
    let offset = 0;
    for (const frame of frames) {
      for (const sample of frame) pcm[offset++] = Math.max(-1, Math.min(1, sample)) * 32767;
    }
    clear();
    pending = true;
    try {
      const text = await window.echo.listen(pcm);
      if (!disposed && text && !speakingRef.current) await onText(text);
    } catch (error) {
      if (!disposed) console.error("Voice processing failed", error);
    } finally {
      pending = false;
    }
  };
  source.connect(processor);
  processor.connect(context.destination);
  return () => {
    disposed = true;
    processor.disconnect();
    processor.onaudioprocess = null;
  };
}
