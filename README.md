# Umbra — Light Chamber

**[Play Umbra in your browser](https://jkh2.github.io/umbra-light-chamber/)**

A small light in a dark room. Skim a fingertip or mouse through a cluster of hollow steel spheres. A slow sweep parts them gently. A quick flick brightens the light and sends the spheres ricocheting across the chamber. Graze the edge of a larger sphere to spin it and watch the brushed marks travel across its surface.

The room opens in zero gravity. Switch **Gravity** on and watch the spheres bounce, roll apart, and settle. Turn it off and sweep the light along the floor to lift them again.

| Control | Action |
| --- | --- |
| Mouse or one-finger drag | Move the light. Faster passes impart more momentum. |
| **Hands** button or H | Steer the light with your hand through the camera. |
| Hold C | Gather and charge. Release to blast, or release mid-flick to throw the light. |
| Scroll wheel | Expand or compress the light. |
| V | Next light colour. |
| **Sound** button or M | Cycle sound: plasma only (default), all sounds, musical, off. |
| Arrow keys | Move the light with the keyboard. |
| G | Toggle gravity. |
| Space | Pause or resume the simulation. |
| R | Restore the opening arrangement. |

## Hand control

Switch on **Hands** and the camera follows up to two hands. Video stays on your device. The hand tracker (Google's MediaPipe) downloads the first time you switch it on, so that step needs a connection.

Each gesture is a clear state with an effect you can see right away. Closing pulls in and opening lets go. Nothing depends on how far your hand is from the camera.

**One hand**

- **Open hand: steer.** The light follows your palm. Fast sweeps flare it and scatter the spheres.
- **Make and hold a fist: gather and charge.** Nearby spheres pack in around the light and travel with it as you move, picking up more along the way. The charge builds in three levels, each with its own colour and rising chime: gold, then ember, then a crackling violet-white. Spheres held close soak up the charge and glow.
- **Open your fist: release.** Level 1 is a push. Level 2 sends a shockwave you can see, a ring of light that strikes each sphere as it passes. Level 3 is a nova that lights the room and charges every sphere nearby.
- **Hold full charge as long as you like.** The orb shimmers and crackles to show it's maxed out, and it waits for you to let go.
- **Open your fist mid-swing: throw.** The orb flies with a trail, cracks off the walls (each strike sends out a shockwave while it still holds charge), plows through spheres, and curves back to your hand. A ring marks your hand while it's away. It settles back when it reaches you, and a closed fist grabs it from farther away.
- **Tilt your open hand like turning a dial: change colour.** Hold it tilted and the light glides through white, gold, ember, rose, violet, electric blue, cyan and green. Tilt the other way to go back. Bring your hand upright to keep the colour. The whole chamber takes on the light's colour.

**Two hands**

- **Hold the light between your palms.** It sits at their midpoint.
- **Pull apart: expand.** The light grows into a big, soft plasma ball and gently pushes the spheres back.
- **Squeeze together: compress.** The light shrinks to a small, white-hot point that crackles with more arcs and casts crisp shadows.
- **Clap: thunder.** Bring your hands together fast for a thunderclap and a shockwave.

The light stays on one plane in the middle of the chamber and keeps clear of the walls, so shadows stay believable. A small preview in the corner shows what the camera sees. On a computer, scroll to expand or compress, press V for the next colour, and hold C to gather (release to blast). Add `?handsim` to the address to drive the light with simulated hands for testing.

## Sound

Every sound is generated live in the browser. There are no audio files. Sound starts after your first tap or key press, because browsers require it.

- **The spheres ring.** They're hollow steel, so every collision rings with a struck shell's bell-like overtones. Small spheres tink high, big ones ring low and long, and harder hits ring louder. Each sound comes from where the collision happened, left or right, and far collisions sound softer than near ones. With gravity on, floor hits add a soft thud.
- **The plasma hums and crackles.** A big light hums deeper, and a compressed one rises to a tense whine with denser crackle. Flinging the light makes it surge with a whoosh, and the tone shifts with the light's colour.
- **Arcs zap.** A sharp electric snap each time an arc jumps to a sphere.
- **Charge, release and throw.** Holding a fist builds a rising whine with a chime at each level, and a full charge makes the hum warble gently. Releasing booms, louder at each level, and a nova cracks like thunder. A throw whooshes, wall strikes crack, and a catch lands with a soft thump. Charged spheres hiss faintly as they cool.
- **A metallic room echo** puts every sound inside the steel chamber.

The **Sound** button cycles through four modes. *Plasma only*, the default, plays the hum, crackle, arcs, charge and boom but not the sphere clinks. *Sound* adds the clinks. *Musical* snaps every clink to a pentatonic scale, so sweeping through the spheres plays a melody. *Muted* turns it all off. Your choice is remembered.

## Run locally

From the repository root, run `python -m http.server 8000` and open `http://localhost:8000`. On Windows, `py -m http.server 8000` works with the Python launcher.

## Rendering and physics

Three.js r181 renders the chamber as one lit 3D scene, using WebGPU on supported devices and WebGL 2 elsewhere. A shaded Canvas 2D renderer covers browsers with neither. Three.js and its MIT license are bundled in `vendor/`, along with its bloom node. No install, build step, external assets, or account is required to play.

The orb is a real light source. It lights the walls, floor and ceiling with inverse-square falloff and casts soft shadows from every sphere. It also shows up in the steel through a live reflection of the chamber that refreshes as the light moves. Spheres in front of the orb block its glow and spheres behind it are washed by it. A filmic (AgX) tone curve and a restrained bloom keep the core white-hot and the glints crisp.

The orb is a ball of white plasma. Turbulence boils across its surface, thin filaments crackle outward from it, and a faint flicker makes every shadow in the room shimmer. When a steel sphere drifts close, an arc jumps to it and gives it a small kick. A fast flick charges the plasma toward electric blue and makes the arcs more frequent.

There are two modes, switched with the **HD / Lite** button at the top:

- **HD** fills the chamber with 420 spheres, all at full detail with full shadows. Computers start here.
- **Lite** keeps 210 spheres (all the big and medium ones), draws the smaller ones with fewer triangles, skips shadows from the tiniest specks, refreshes shadows every other frame, and renders at a lighter resolution. Phones start here.

Anyone can switch, and the choice is remembered. Within either mode, quality also steps down on its own if a device struggles. If HD still can't keep up and you haven't picked a mode, it switches to Lite and says so. Add `?q=high`, `?q=medium` or `?q=low` to the address to pin a render setting, or `?gl` to force the WebGL 2 path.

420 hollow shells (210 in Lite) span roughly half a millimeter to one inch in diameter. A fixed 90 Hz physics step resolves sphere contacts and chamber boundaries. The shell mass model scales with surface area. Pointer sweeps use projected contacts so you can strike a sphere at any visible depth. Gravity, drag and dissipative collisions govern settling.

The Canvas 2D fallback's optical flare uses Kenney’s [Particle Pack](https://kenney.nl/assets/particle-pack), released under CC0. The original notice is included alongside the texture.

## GitHub Pages

The site is published from the root of the `main` branch, so the newest version on `main` is the live version.
