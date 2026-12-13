/**
 * A robot singer for automated checks. It replaces the microphone with a synthetic
 * voice that follows whatever the app is asking for (window.psaltika.state()).
 * window.__robot.rule(state) may return cents to sing off by, or null to stay silent.
 */
(() => {
  // legato: keep singing the last note while the app plays the next one, as a singer does
  const robot = { rule: null, glide: null, legato: false, log: [] };
  window.__robot = robot;
  let rc = null;
  let osc = null;
  let gain = null;
  let out = null;
  function build() {
    rc = new AudioContext();
    osc = rc.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 140;
    // a rough vowel: two formants on top of a gentle roll-off
    const lp = rc.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    const f1 = rc.createBiquadFilter();
    f1.type = "peaking";
    f1.frequency.value = 700;
    f1.Q.value = 4;
    f1.gain.value = 12;
    const f2 = rc.createBiquadFilter();
    f2.type = "peaking";
    f2.frequency.value = 1150;
    f2.Q.value = 6;
    f2.gain.value = 9;
    // vibrato, as a real voice has
    const lfo = rc.createOscillator();
    lfo.frequency.value = 5.2;
    const depth = rc.createGain();
    depth.gain.value = 0.6;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start();
    gain = rc.createGain();
    gain.gain.value = 0;
    // room noise
    const nb = rc.createBuffer(1, rc.sampleRate * 2, rc.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.004;
    const noise = rc.createBufferSource();
    noise.buffer = nb;
    noise.loop = true;
    out = rc.createGain();
    osc.connect(lp).connect(f1).connect(f2).connect(gain).connect(out);
    noise.connect(out);
    noise.start();
    osc.start();
    let on = false;
    setInterval(() => {
      const t = rc.currentTime;
      let hz = null;
      if (robot.glide) hz = robot.glide(performance.now() / 1000);
      else if (window.psaltika) {
        const st = window.psaltika.state();
        if (st.targetHz) {
          const c = robot.rule ? robot.rule(st) : 0;
          if (c != null) hz = st.targetHz * 2 ** (c / 1200);
        } else if (robot.legato && st.running) hz = lastHz;
      }
      lastHz = hz;
      if (hz) {
        osc.frequency.setTargetAtTime(hz, t, on ? 0.012 : 0.001);
        gain.gain.setTargetAtTime(0.25, t, 0.012);
        on = true;
      } else {
        gain.gain.setTargetAtTime(0, t, 0.015);
        on = false;
      }
    }, 5);
  }
  navigator.mediaDevices.getUserMedia = async () => {
    if (!rc) build();
    if (rc.state === "suspended") await rc.resume();
    // a fresh stream every time, as a real microphone gives: the app stops the tracks it gets
    const dest = rc.createMediaStreamDestination();
    out.connect(dest);
    return dest.stream;
  };
})();
