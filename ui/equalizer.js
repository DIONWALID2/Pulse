const frequencies = [60, 150, 400, 1000, 3500, 10000];
const presets = {
  Flat: [0, 0, 0, 0, 0, 0],
  Bass: [6, 4, 1, 0, -1, 0],
  Voice: [-3, -2, 0, 3, 4, 1],
  Bright: [-2, -1, 0, 1, 3, 5],
};
let gains = JSON.parse(localStorage.pulseEQ || "null") || [...presets.Flat];
let ctx,
  filters = [],
  input,
  headroom;
function apply() {
  localStorage.pulseEQ = JSON.stringify(gains);
  if (!ctx) return;
  filters.forEach((f, i) =>
    f.gain.setTargetAtTime(gains[i], ctx.currentTime, 0.02),
  );
  headroom.gain.setTargetAtTime(
    10 ** (-Math.max(0, ...gains) / 20),
    ctx.currentTime,
    0.02,
  );
}
export function prepareEQ(audio) {
  if (!window.AudioContext) return;
  if (!ctx) {
    ctx = new AudioContext();
    input = ctx.createMediaElementSource(audio);
    headroom = ctx.createGain();
    let tail = input.connect(headroom);
    filters = frequencies.map((freq, i) => {
      const node = ctx.createBiquadFilter();
      node.type = i === 0 ? "lowshelf" : i === 5 ? "highshelf" : "peaking";
      node.frequency.value = freq;
      node.Q.value = 1;
      tail = tail.connect(node);
      return node;
    });
    tail.connect(ctx.destination);
    apply();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}
export function equalizer(modal) {
  modal(
    '<h2>Equalizer</h2><p>For downloaded and imported audio in Pulse</p><div class="actions eqPresets">' +
      Object.keys(presets)
        .map((k) => '<button class="outline">' + k + "</button>")
        .join("") +
      "</div>" +
      frequencies
        .map(
          (f, i) =>
            '<label class="band">' +
            (f < 1000 ? f : f / 1000 + "k") +
            ' Hz<input aria-label="' +
            f +
            ' Hz" type="range" min="-10" max="10" value="' +
            gains[i] +
            '"><output>' +
            gains[i] +
            " dB</output></label>",
        )
        .join(""),
  );
  document.querySelectorAll(".band input").forEach((el, i) => {
    el.oninput = () => {
      gains[i] = +el.value;
      el.nextElementSibling.textContent = el.value + " dB";
      apply();
    };
  });
  document.querySelectorAll(".eqPresets button").forEach(
    (el) =>
      (el.onclick = () => {
        gains = [...presets[el.textContent]];
        apply();
        equalizer(modal);
      }),
  );
}
