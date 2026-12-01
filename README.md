# Clockroom

A playable interaction study for comparing two rhythmic clocks. Four voices share a four-beat loop. Each has its own event count, phase and mute control.

[Open the instrument](https://sqa2022.github.io/clockroom-phase-study/)

Select Clock B and press Play. B has three pulses against A's four, with one shared attack on the downbeat. Move B one step later to separate the two rhythms. At four steps, they meet again on beat four. The diamonds, exact beat positions and synthesized audio describe the same score.

**Export MIDI** downloads the audible clocks on separate MIDI channels as a single-track, four-beat Standard MIDI File. The file preserves tempo, note pitches and exact pulse positions. Playback uses Web Audio with synthesized tones and requires no instrument, account or samples. Tab reaches the transport, each clock and its controls. Arrow keys change the phase slider.

To run locally, use `python -m http.server 8000` from the project directory, then open `http://localhost:8000`. Run `node --test model.test.mjs` to check the rhythm model and independently decode the generated MIDI events.
