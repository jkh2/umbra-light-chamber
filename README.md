# Umbra — Light Chamber

**[Play Umbra in your browser](https://jkh2.github.io/umbra-light-chamber/)**

A small light in a dark room. Skim a fingertip or mouse through a cluster of hollow steel spheres. A slow sweep parts them gently. A quick flick brightens the light and sends the spheres ricocheting across the chamber. Graze the edge of a larger sphere to spin it and watch the brushed marks travel across its surface.

The room opens in zero gravity. Switch **Gravity** on and watch the spheres bounce, roll apart, and settle. Turn it off and sweep the light along the floor to lift them again.

| Control | Action |
| --- | --- |
| Mouse or one-finger drag | Move the light. Faster passes impart more momentum. |
| Arrow keys | Move the light with the keyboard. |
| G | Toggle gravity. |
| Space | Pause or resume the simulation. |
| R | Restore the opening arrangement. |

## Run locally

From the repository root, run `python -m http.server 8000` and open `http://localhost:8000`. On Windows, `py -m http.server 8000` works with the Python launcher.

## Rendering and physics

Three.js r181 renders instanced metal spheres using WebGPU on supported devices. WebGL 2 and a shaded Canvas 2D renderer cover other browsers. Three.js and its MIT license are bundled in `vendor/`. No install, build step, external assets, or account is required to play.

420 hollow shells span roughly half a millimeter to one inch in diameter. A fixed 90 Hz physics step resolves sphere contacts and chamber boundaries. The shell mass model scales with surface area. Pointer sweeps use projected contacts so you can strike a sphere at any visible depth. Gravity, drag and dissipative collisions govern settling.

The optical flare uses Kenney’s [Particle Pack](https://kenney.nl/assets/particle-pack), released under CC0. The original notice is included alongside the texture.

## GitHub Pages

The site is served from the root of the `gh-pages` branch. To publish an update, fast-forward `gh-pages` to the tested commit on `main`.
