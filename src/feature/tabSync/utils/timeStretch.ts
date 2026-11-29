/**
 * Slows a recording down without lowering it (WSOLA).
 *
 * The output is built from overlapping 48 ms grains taken from the input at
 * `rate` times the output's pace. Each grain is nudged by up to 6 ms to where it
 * best continues the previous one, which keeps notes from phasing. The search
 * runs on a 4× thinned copy and is refined at full rate, so a five-minute song
 * at half speed takes well under a second in a worker.
 *
 * Time maps linearly: output sample i plays what the input had at i × rate.
 */
export function timeStretch(
  input: Float32Array,
  rate: number,
  sampleRate: number,
): Float32Array {
  if (rate >= 0.999) return input;
  const frame = Math.round(sampleRate * 0.048) & ~1;
  const hopOut = frame / 2;
  const hopIn = hopOut * rate;
  const tolerance = Math.round(sampleRate * 0.006);
  const outLength = Math.ceil(input.length / rate);
  const out = new Float32Array(outLength + frame);
  const norm = new Float32Array(outLength + frame);

  const window = new Float32Array(frame);
  for (let i = 0; i < frame; i++)
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);

  const thin = 4;
  const coarse = new Float32Array(Math.ceil(input.length / thin));
  for (let i = 0; i < coarse.length; i++) coarse[i] = input[i * thin] ?? 0;
  const overlap = hopOut;
  const coarseOverlap = Math.floor(overlap / thin);
  const coarseTol = Math.ceil(tolerance / thin);

  let previous = 0;
  for (let k = 0; k * hopOut < outLength; k++) {
    const nominal = Math.round(k * hopIn);
    let start = nominal;
    if (k > 0) {
      // Where the previous grain would naturally carry on.
      const natural = previous + hopOut;
      let bestDelta = 0;
      let best = -Infinity;
      const cNat = Math.floor(natural / thin);
      const cNom = Math.floor(nominal / thin);
      for (let d = -coarseTol; d <= coarseTol; d++) {
        const c0 = cNom + d;
        if (
          c0 < 0 ||
          c0 + coarseOverlap >= coarse.length ||
          cNat + coarseOverlap >= coarse.length
        )
          continue;
        let sum = 0;
        for (let j = 0; j < coarseOverlap; j++)
          sum += coarse[c0 + j] * coarse[cNat + j];
        if (sum > best) {
          best = sum;
          bestDelta = d * thin;
        }
      }
      let refined = bestDelta;
      best = -Infinity;
      for (let d = bestDelta - thin; d <= bestDelta + thin; d++) {
        const s0 = nominal + d;
        if (
          s0 < 0 ||
          s0 + overlap >= input.length ||
          natural + overlap >= input.length
        )
          continue;
        let sum = 0;
        for (let j = 0; j < overlap; j += 2)
          sum += input[s0 + j] * input[natural + j];
        if (sum > best) {
          best = sum;
          refined = d;
        }
      }
      start = Math.max(0, nominal + refined);
    }
    const at = k * hopOut;
    for (let i = 0; i < frame; i++) {
      const v = input[start + i];
      if (v === undefined) break;
      out[at + i] += v * window[i];
      norm[at + i] += window[i];
    }
    previous = start;
  }

  const result = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++)
    result[i] = norm[i] > 1e-3 ? out[i] / norm[i] : out[i];
  return result;
}
