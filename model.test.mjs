import test from "node:test";
import assert from "node:assert/strict";
import { initialStreams, midiFile, phaseFraction, positionLabel, pulseCounts, ticksFor } from "./model.mjs";

// Read ordinary format-0 files independently of the writer, including variable-length deltas.
function decode(bytes) {
  const ascii = (start, length) => String.fromCharCode(...bytes.slice(start, start + length));
  const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(ascii(0, 4), "MThd");
  assert.equal(value.getUint32(4), 6);
  assert.equal(value.getUint16(8), 0);
  assert.equal(value.getUint16(10), 1);
  assert.equal(ascii(14, 4), "MTrk");
  assert.equal(value.getUint32(18), bytes.length - 22);
  let offset = 22, time = 0;
  const events = [];
  function variable() {
    let result = 0, byte;
    do {
      assert.ok(offset < bytes.length);
      byte = bytes[offset++];
      result = result * 128 + (byte & 127);
    } while (byte & 128);
    return result;
  }
  while (offset < bytes.length) {
    time += variable();
    const status = bytes[offset++];
    if (status === 255) {
      const tag = bytes[offset++];
      const length = variable();
      events.push({ time, tag, data: [...bytes.slice(offset, offset + length)] });
      offset += length;
    } else {
      assert.ok([0x80, 0x90].includes(status & 0xf0));
      events.push({ time, status, note: bytes[offset++], velocity: bytes[offset++] });
    }
  }
  return { division: value.getUint16(12), events };
}

test("four against three shares precisely the first downbeat", () => {
  const [four, three] = initialStreams();
  assert.deepEqual(ticksFor(four), [0, 12, 24, 36]);
  assert.deepEqual(ticksFor(three), [0, 16, 32]);
  assert.deepEqual(ticksFor(four, three), [0]);
});
test("a 1/12-beat phase shift removes all intersections; four steps place one on beat four", () => {
  const [four, three] = initialStreams();
  assert.deepEqual(ticksFor(four, { ...three, phase: 1 }), []);
  assert.deepEqual(ticksFor(four, { ...three, phase: 4 }), [36]);
});
test("each supported pulse count keeps its event count across every legal phase", () => {
  for (const pulses of pulseCounts) {
    for (let phase = 0; phase < 48 / pulses; phase++) {
      const ticks = ticksFor({ pulses, phase });
      assert.equal(ticks.length, pulses);
      assert.equal(ticks[0], phase);
      assert.ok(ticks.every((t, i) => t >= 0 && t < 48 && (!i || t - ticks[i - 1] === 48 / pulses)));
    }
  }
});
test("beat positions and phase fractions stay exact", () => {
  assert.deepEqual([0, 1, 4, 6, 12, 15].map(phaseFraction), ["0", "1/12", "1/3", "1/2", "1", "5/4"]);
  assert.deepEqual([0, 12, 18, 44].map(positionLabel), ["1", "2", "2 + 1/2", "4 + 2/3"]);
});
test("MIDI has explicit tempo, 4/4, three unmuted voices and one-bar duration", () => {
  const { division, events } = decode(midiFile(initialStreams(), 96));
  assert.equal(division, 480);
  assert.deepEqual(events[0], { time: 0, tag: 81, data: [9, 137, 104] });
  assert.deepEqual(events[1], { time: 0, tag: 88, data: [4, 2, 24, 8] });
  const on = events.filter(e => (e.status >> 4) === 9);
  assert.equal(on.length, 13);
  assert.deepEqual([...new Set(on.map(e => e.status & 15))], [0, 1, 2]);
  assert.deepEqual(on.filter(e => e.note === 55).map(e => e.time), [0, 640, 1280]);
  for (const note of on) {
    assert.ok(events.some(e => e.time === note.time + 30 && e.note === note.note && e.status === note.status - 16));
  }
  assert.deepEqual(events.at(-1), { time: 1920, tag: 47, data: [] });
});
test("MIDI honors edits and can export a completely silent bar", () => {
  const streams = initialStreams();
  streams.forEach(s => s.muted = true);
  const silent = decode(midiFile(streams, 120)).events;
  assert.equal(silent.length, 3);
  assert.equal(silent.at(-1).time, 1920);
  streams[3].muted = false;
  streams[3].phase = 3;
  const events = decode(midiFile(streams, 120)).events;
  assert.deepEqual(events.filter(e => e.status === 0x93).map(e => e.time),
    [120, 360, 600, 840, 1080, 1320, 1560, 1800]);
  assert.deepEqual(events[0].data, [7, 161, 32]);
});
