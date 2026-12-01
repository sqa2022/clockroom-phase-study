import { hitsAt, initialStreams, midiFile, period, phaseFraction, positionLabel, pulseCounts, soundPulse, ticksFor, ticksPerLoop } from "./model.mjs";

const q = id => document.getElementById(id);
const streams = initialStreams();
const colors = ["#c5e78d", "#f1ae84", "#92cfd6", "#caaeeb"];
let selected = 1;
let reference = 0;
let bpm = 96;
let context, output, timer, frame, nextTime, nextTick;
let queued = [];
let playing = false;
let starting = false;

function markers(ticks, className) {
  const nodes = document.createDocumentFragment();
  for (const tick of ticks) {
    const marker = document.createElement("i");
    marker.className = className;
    marker.style.gridColumn = String(tick + 1);
    nodes.append(marker);
  }
  return nodes;
}

function choose(index) {
  if (index === reference) reference = selected;
  selected = index;
  render();
}

for (const [index, stream] of streams.entries()) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lane";
  button.style.setProperty("--ink", colors[index]);
  button.innerHTML = '<span class="lane-name"><span class="letter"></span><small></small></span><span class="grid" aria-hidden="true"></span>';
  button.querySelector(".letter").textContent = stream.id;
  button.addEventListener("click", () => choose(index));
  q("lanes").append(button);
}
for (const count of pulseCounts) q("pulses").add(new Option(count, count));

function render() {
  streams.forEach((stream, index) => {
    const button = q("lanes").children[index];
    button.setAttribute("aria-pressed", String(index === selected));
    button.setAttribute("aria-label", "Edit clock " + stream.id + ", " + stream.pulses + " pulses" + (stream.muted ? ", muted" : ""));
    button.classList.toggle("muted", stream.muted);
    button.querySelector("small").textContent = "×" + stream.pulses;
    button.querySelector(".grid").replaceChildren(markers(ticksFor(stream), "pulse"));
  });
  const stream = streams[selected];
  const other = streams[reference];
  q("edit-title").textContent = "Clock " + stream.id;
  q("swatch").style.background = colors[selected];
  q("pulses").value = String(stream.pulses);
  q("phase").max = String(period(stream) - 1);
  q("phase").value = String(stream.phase);
  const phase = phaseFraction(stream.phase) + (stream.phase > 0 && stream.phase <= 12 ? " beat" : " beats");
  q("phase-amount").textContent = phase;
  q("phase").setAttribute("aria-valuetext", phase);
  q("earlier").disabled = stream.phase === 0;
  q("later").disabled = stream.phase >= period(stream) - 1;
  q("reference").replaceChildren(...streams.flatMap((candidate, index) =>
    index === selected ? [] : [new Option("Clock " + candidate.id, index)]));
  q("reference").value = String(reference);
  q("muted").checked = stream.muted;
  const shared = ticksFor(stream, other);
  q("alignment").replaceChildren(markers(shared, "shared"));
  q("pair-label").textContent = [stream.id, other.id].sort().join(" + ");
  q("count").textContent = String(shared.length);
  const positions = shared.length
    ? (shared.length === 1 ? "Beat " : "Beats ") + shared.map(positionLabel).join(", ")
    : "No shared attacks this bar.";
  q("positions").textContent = positions + (stream.muted || other.muted ? " · One or both clocks muted." : "");
  const heard = streams.filter(clock => !clock.muted).length;
  q("audible").textContent = heard + (heard === 1 ? " clock audible" : " clocks audible");
}

function setPhase(phase) {
  const stream = streams[selected];
  stream.phase = Math.min(period(stream) - 1, Math.max(0, phase));
  render();
}
q("phase").addEventListener("input", event => setPhase(Number(event.target.value)));
q("earlier").addEventListener("click", () => setPhase(streams[selected].phase - 1));
q("later").addEventListener("click", () => setPhase(streams[selected].phase + 1));
q("pulses").addEventListener("change", event => {
  const stream = streams[selected];
  stream.pulses = Number(event.target.value);
  stream.phase %= period(stream);
  render();
});
q("reference").addEventListener("change", event => {
  reference = Number(event.target.value);
  render();
});
q("muted").addEventListener("change", event => {
  streams[selected].muted = event.target.checked;
  render();
});
q("bpm").addEventListener("change", event => {
  const input = event.target;
  bpm = Number.isFinite(input.valueAsNumber) ? Math.max(40, Math.min(220, Math.round(input.valueAsNumber))) : bpm;
  input.value = String(bpm);
});

function schedule() {
  const now = context.currentTime;
  const interval = 60 / bpm / 12;
  if (nextTime < now) {
    const missed = Math.ceil((now - nextTime) / interval);
    nextTick += missed;
    nextTime += missed * interval;
  }
  while (nextTime < now + 0.085) {
    const tick = nextTick % ticksPerLoop;
    for (const stream of streams) {
      if (!stream.muted && hitsAt(stream, tick)) soundPulse(context, output, stream.note, nextTime);
    }
    queued.push({ tick, at: nextTime });
    nextTick++;
    nextTime += interval;
  }
}
function draw() {
  while (queued.length && queued[0].at <= context.currentTime) {
    document.documentElement.style.setProperty("--head", (queued.shift().tick * 100 / ticksPerLoop) + "%");
  }
  frame = requestAnimationFrame(draw);
}
function setPlaying(state) {
  playing = state;
  q("play").setAttribute("aria-pressed", String(state));
  q("play").querySelector("span").textContent = state ? "Stop" : "Play";
  document.documentElement.style.setProperty("--playing", state ? "block" : "none");
}
function stop() {
  clearInterval(timer);
  cancelAnimationFrame(frame);
  queued = [];
  if (output) {
    output.gain.cancelScheduledValues(context.currentTime);
    output.gain.setTargetAtTime(0, context.currentTime, 0.004);
    const old = output;
    setTimeout(() => old.disconnect(), 60);
  }
  setPlaying(false);
}
q("play").addEventListener("click", async () => {
  if (playing) { stop(); return; }
  if (starting) return;
  starting = true;
  try {
    context ??= new AudioContext();
    await context.resume();
    output = context.createGain();
    output.connect(context.destination);
    nextTime = context.currentTime + 0.035;
    nextTick = 0;
    queued = [];
    document.documentElement.style.setProperty("--head", "0%");
    setPlaying(true);
    schedule();
    timer = setInterval(schedule, 20);
    draw();
    q("notice").textContent = "";
  } catch {
    stop();
    q("notice").textContent = "Audio could not start. You can still edit the pattern and export it.";
  } finally { starting = false; }
});
document.addEventListener("visibilitychange", () => { if (document.hidden && playing) stop(); });
q("export").addEventListener("click", () => {
  const blob = new Blob([midiFile(streams, bpm)], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "clockroom-" + bpm + "bpm.mid";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  q("notice").textContent = "Exported one bar at " + bpm + " BPM.";
});
render();
