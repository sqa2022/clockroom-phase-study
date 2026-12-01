export const ticksPerBeat = 12;
export const ticksPerLoop = ticksPerBeat * 4;
export const pulseCounts = [2, 3, 4, 6, 8, 12];

export function initialStreams() {
  return [
    { id: "A", pulses: 4, phase: 0, note: 48, muted: false },
    { id: "B", pulses: 3, phase: 0, note: 55, muted: false },
    { id: "C", pulses: 6, phase: 0, note: 64, muted: false },
    { id: "D", pulses: 8, phase: 0, note: 71, muted: true },
  ];
}

export function period(stream) {
  return ticksPerLoop / stream.pulses;
}

export function hitsAt(stream, tick) {
  return (tick - stream.phase) % period(stream) === 0;
}

export function ticksFor(...streams) {
  return Array.from({ length: ticksPerLoop }, (_, tick) => tick)
    .filter(tick => streams.every(stream => hitsAt(stream, tick)));
}

export function phaseFraction(ticks) {
  if (!ticks) return "0";
  let a = ticks;
  let b = ticksPerBeat;
  while (b) [a, b] = [b, a % b];
  return ticksPerBeat / a === 1 ? String(ticks / a) : (ticks / a) + "/" + (ticksPerBeat / a);
}

export function positionLabel(tick) {
  const beat = Math.floor(tick / ticksPerBeat) + 1;
  const fraction = tick % ticksPerBeat;
  return fraction ? beat + " + " + phaseFraction(fraction) : String(beat);
}

function variableLength(integer) {
  const bytes = [integer & 127];
  for (let rest = integer >>> 7; rest; rest >>>= 7) bytes.unshift((rest & 127) | 128);
  return bytes;
}

export function midiFile(streams, bpm) {
  const micros = Math.round(60_000_000 / bpm);
  const track = [0, 0xff, 0x51, 3, micros >>> 16, (micros >>> 8) & 255, micros & 255,
    0, 0xff, 0x58, 4, 4, 2, 24, 8];
  const messages = [];
  streams.forEach((stream, channel) => {
    if (stream.muted) return;
    for (const tick of ticksFor(stream)) {
      const start = tick * 40;
      messages.push([start, 0x90 + channel, stream.note, 88]);
      messages.push([start + 30, 0x80 + channel, stream.note, 0]);
    }
  });
  messages.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let previous = 0;
  for (const [at, type, pitch, velocity] of messages) {
    track.push(...variableLength(at - previous), type, pitch, velocity);
    previous = at;
  }
  track.push(...variableLength(4 * 480 - previous), 0xff, 0x2f, 0);
  const size = track.length;
  return Uint8Array.from([
    77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224,
    77, 84, 114, 107, size >>> 24, (size >>> 16) & 255, (size >>> 8) & 255, size & 255,
    ...track,
  ]);
}

export function soundPulse(context, output, midiNote, when) {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 440 * 2 ** ((midiNote - 69) / 12);
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(0.12, when + 0.006);
  envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
  oscillator.connect(envelope).connect(output);
  oscillator.start(when);
  oscillator.stop(when + 0.15);
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
}
