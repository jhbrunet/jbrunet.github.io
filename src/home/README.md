# Home, coaching and partners pages (`/`, `/coaching`, `/partners` and their French versions)

The redesigned home page, taken from `t3/main-page-visual-review` and kept apart from the rest of the site.

- It has its own root layouts, `src/app/(home-en)` and `src/app/(home-fr)`, so its styles never reach other pages.
- Files here mirror `src/components`, `src/data` and `src/styles` on that branch, with `@/` written as `@/home/`.
- Different from that branch on purpose: copy names only timing-room features that are live here, the FIS guide
  links are left out (that page is not on `main`), and legal links and structured data come from `src/data`.
- When the rest of that branch goes live, take its files whole and delete this folder and the two `(home-*)` groups.

## Coaching page

- Built here, not on that branch: `components/coaching`, `data/coachingData.ts` and `styles/coaching.css`. It reuses
  the home header, footer and `course.css`. When the redesign branch goes live, keep these files over its `ShopView`.
- Coaching is not for sale yet. Each visitor can set one gate per course, and a course opens once it has all its gates.
  Goals are in `COURSE_GOALS`; counts come from `/api/hub/interest`, which stores totals only, so nobody can be
  contacted unless they write. To open a course, change its copy in `COACHING_COPY`.

## Partners page

- Also built here: `components/partners`, `data/partnersData.ts` and `styles/partners.css`. Keep these files over the
  redesign branch's `PartnersView`.
- The brand typed in the hero only changes the picture and the subject of the mail links. It is never stored or sent.
- `clothPrint.ts` holds the outline of the cloth in `run-gate.webp`. If that picture changes, measure it again.
- `data/supporters.ts` is the list of official supporters. **One entry is one gate in the run**: copy an entry, change
  the name and two colours, and the loop, the names under it and the pole colours follow. A one-colour SVG logo in
  `public/media/supporters` is optional: the cloth tints it, the list under the scene shows its own `fill`. The scene
  never changes, only the gates do.
- They are supporters (gear, help through the club), not sponsors. Keep that word off the page.
- `components/partners/run` draws the run. `course.ts` picks one thing, where the racer goes, and works out the rest
  from it: the line, the bend, the gates, the tracks and the spray. Change the turn there and nowhere else. Its numbers
  are measured in the footage (64 km/h, gates 24 m apart, 40 degrees across the hill as the edges change, 12 m radius
  at the apex, the gate 2.7 m below it where the arms close); only the slope, 16 degrees, is an estimate. `camera.ts` is
  a second skier behind the racer; where it stands, and how it leans as the edges change, also decide where the skis point
  on the hill, so do not move it by eye. `world.ts` lays out the hill, the forest, the nets and the lift; its `ROLLS` follow the terrain in the film,
  so that the snow runs away along the filmed skis (the same sum stands in `shaders.ts`); `gateArt.ts` prints the cloths;
  `engine.ts` and `shaders.ts` draw; `SupportersRun.tsx` loads all of it near the screen.
- **The film's picture is the only clock.** `reel.ts` decodes the clip picture by picture (WebCodecs) and `stage.ts` draws
  the hill, the gates, the snow and the cloth for exactly the picture that is up, or draws nothing. Never let a playing
  video and an animation clock run side by side: they part by up to two pictures, 60 cm of snow, and the racer seems to
  slide. Where WebCodecs is missing, two video elements take turns and the hill follows the frame they show.
- The snow carries the blur of one exposure along its own way across the picture (`smear` in `shaders.ts`).
- `turn.mp4` and `turn-s.mp4` are the racer alone, from the home page's own footage: colour in the top half, matte in
  the bottom half, 135 frames for one turn, starting `CLIP_LEAD` before the edges change. Odd turns show it mirrored.
  Skis, boots and bindings are the filmed ones, cut out with the body. `BOOTS` in `pose.ts` says where the boots
  stand in each frame and where the skis point: the tracks and the spray start there. A new clip needs a new table.
  Both are H.264 High with at most 3 reference pictures and 2 B-frames, to ask little of a phone's decoder.
- Through the tightest part the footage has the skis under snow, or end-on behind a gate. No ski is made up there: the
  spray covers skis and soles, up to the ankle, and drops as the filmed skis come out again just before the gate
  (`lidAt` in `engine.ts`). Never show boots on bare snow without skis. It leaves the edges of the outside ski first, in
  `shaders.ts` (`thrown` is how much over one turn), and is built from three passes: a cloud at half size, most of it
  clumps with a lit and a shaded side and only a little mist, the veil that lights it, and the grains.
- `fall.ts` is the gate going down and coming up again: pole, cloth, pole, worked out as one system when the run loads
  (about 0.2 seconds, in small pieces) and kept as a table, so it can be shown at any moment. It needs nothing but
  `course.ts`, `gateArt.ts` and `world.ts`. The arm reaches the inside pole just after the boots are level with it
  (`TOUCH` in `engine.ts`); the pole turns on its spring, slaps the snow after 0.085 seconds, lies
  there for 0.055 (half a beat of its own whip, `LIES`) while the racer moves on, and is upright after 0.27, 7 degrees
  past it, then rests. **The cloth stays fastened to both poles**: the owner of the site wants that.
  - From the film (240 pictures a second): when and how fast the pole goes down, that its tip whips nine times a second,
    that the cloth folds along the diagonal, and that the outside pole is tugged about 5 degrees (here 9) and swings back.
  - From the FIS rules for flex poles and gate panels: 1.8 m of pole, 250 g a metre, one hinge at the snow, the
    strength of its spring, a panel of 75 by 50 cm.
  - Estimated, for the film does not show it: the slap, how long the pole lies, how hard it bounces (`BOUNCE`), the way
    up, and the sleeves that slide along the poles (`SLIDE`). They take up the longer way between the poles while one is down, and
    fly up as the pole springs back. That is also what keeps the racer's head free: look at it before changing them.
- The pole comes up between the camera and the racer, so for five or six pictures it crosses them. That is where a real
  follow camera is, not a fault of the pole: another way to fall does not change it. Only a longer rest would, and then
  the gate is behind the camera before the pole stands. On a phone the camera waits a little for it (`STAY` in `camera.ts`).
- A club's backers are printed three at a time under the first one, and two at a time on a phone (`WIDE` and `PHONE` in
  `gateArt.ts`), so that each name can be read there. All 9 have had their turn after 13.5 seconds, on a phone after 22.5.
- Once the gate is passed (`LETGO` in `engine.ts`) poles and cloth are drawn over the racer, at several moments between
  two pictures, so that they are smeared as the camera's shutter would.
- `PACE` in `course.ts` is the speed ramp: 0.41 of real speed at the gate, real speed in between, one turn in 2.25
  seconds. It has no flat slow part and no corners: 1.15 seconds down, 1.05 seconds up, even in the logarithm of the
  speed and over the time the visitor sees. **The same ramp is baked into the clip**, so the browser plays it at a
  steady 60 frames a second. Change `PACE` and both clips have to be made again, or the skis leave the boots.
- Three things in the clip are filled in, as the film does not show them. The front ski stays whole, as last seen, for the
  few frames until the spray covers it. And the clip joins two passages of the film early in each slow part, one of them
  mirrored. They show the outside pole on opposite sides of the arm, so there it turns slowly from the one to the other;
  and the suit is not the same left and right, so its pattern moves across the back over about 30 pictures instead of
  changing sides in 3. Only the colours of the suit are touched for that, never the body or how it moves.
- `alps*.webp` is the view down the valley. Its relief comes from swisstopo's elevation data: **the credit under the
  run has to stay**. `trees*.webp` (trees and rocks), `snow-*.webp` and `lift.bin` (pylon and chair) are our own
  renders, partly from CC0 models by Poly Haven. All share one sun, set at the top of `shaders.ts`.
- `run-still*.webp` stand in without WebGL, without JavaScript or on data saver, and show the first supporters at
  the moment the run opens (`OPEN_AT` in `stage.ts`); make new ones when the list changes a lot.
- The printed page is the press kit alone. The biography and the facts live in `partnersData.ts`; check them after
  each season against `careerData.ts`.
