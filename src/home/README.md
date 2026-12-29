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
  the bottom half, 150 frames for one turn, starting `CLIP_LEAD` before the edges change. Odd turns show it mirrored.
  The speed ramp is baked in: `PACE` in `course.ts` slows life to 0.35 at the gates, `turnedAt` says which moment of the
  turn each clip frame shows, and the hill, the gates and the snow read the same table. Change `PACE` and the clip has to
  be encoded again.
  Skis, boots and bindings are the filmed ones, cut out with the body. `BOOTS` in `pose.ts` says where the boots
  stand in each frame and where the skis point: the tracks and the spray start there. A new clip needs a new table.
- Through the tightest part the footage has the skis under snow, or end-on behind a gate. No ski is made up there: the
  spray covers it, low, so that the boots stay in sight as in the film. It leaves the edges of the outside ski first, in
  `shaders.ts` (`thrown` is how much over one turn), and is built from three passes: a soft cloud at half size, the
  veil that lights it, and the grains.
- The racer knocks the inside pole flat. The cloth tears off the outside pole and goes down with it (`KNOCK` and `TEAR`
  in `engine.ts`, `hang` in `shaders.ts`), so that only a bare pole crosses the racer, for three pictures, as the camera
  goes by.
- Two things in the clip are filled in, as the film does not show them. The front ski stays whole, as last seen, for the
  few frames until the spray covers it. And the clip joins two passages of the film early in each slow part: they show the
  outside pole on opposite sides of the arm, so there it turns slowly from the one to the other.
- `alps*.webp` is the view down the valley. Its relief comes from swisstopo's elevation data: **the credit under the
  run has to stay**. `trees*.webp` (trees and rocks), `snow-*.webp` and `lift.bin` (pylon and chair) are our own
  renders, partly from CC0 models by Poly Haven. All share one sun, set at the top of `shaders.ts`.
- `run-still*.webp` stand in without WebGL, without JavaScript or on data saver, and show the first supporters at
  the moment the run opens (`OPEN_AT` in `stage.ts`); make new ones when the list changes a lot.
- The printed page is the press kit alone. The biography and the facts live in `partnersData.ts`; check them after
  each season against `careerData.ts`.
