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
  at the tightest point); only the slope, 16 degrees, is an estimate. The gate stands at `GATE_AT`, where the racer's
  arms close in the film (film frame 286), 2.7 m below the tightest point.
- `fall.ts` is the gate giving way. The arm reaches the inside pole just after the boots are level with it (`TOUCH` in
  `engine.ts`) and leans it over at the racer's own speed (`leanAt`); let go, it drops on its hinge and bounces. The
  cloth is worked out once, as the run loads (`dropCloth`): it is pulled along by the pole, tears off the outside pole
  when it is taut, folds and settles on the snow. The outside pole gives a little and stays up. What the camera passes
  close by is smeared over the time one picture lasts, so it never hides the racer.
- `PACE` in `course.ts` is the speed ramp: 0.41 of real speed at the gate, real speed in between, one turn in 2.25
  seconds. It has no flat slow part and no corners: 1.15 seconds down, 1.05 seconds up, even in the logarithm of the
  speed and over the time the visitor sees. **The same ramp is baked into the clip**, so the browser plays it at a
  steady 60 frames a second. Change `PACE` and both clips have to be made again, or the skis leave the boots.
- `camera.ts` is a second skier behind the racer who keeps them in the middle, as low as the lens of the film was. Its
  line gives back the film's own angle between the line of sight and the racer's movement (within 1 degree on average).
  So it also decides where the skis point on the hill, and which way the snow passes under them: do not move it by eye.
- **There is one clock: the clip picture that is really on the screen.** `reel.ts` reads the clip frame by frame
  (WebCodecs; two video elements where that is missing) and `stage.ts` draws the snow, the gates, the camera and the
  skis at exactly that picture's place on the course, and draws nothing when no new picture came. Never drive the
  ground from `currentTime` or the wall clock: that let the snow run up to 90 cm ahead of the racer.
- `world.ts` lays out the hill, the forest, the nets, the lift and the skis; `gateArt.ts` prints the cloths;
  `engine.ts` and `shaders.ts` draw; `SupportersRun.tsx` loads all of it near the screen.
- `turn.mp4` and `turn-s.mp4` are the racer alone, from the home page's own footage: colour in the top half, matte in
  the bottom half, 135 frames for one turn, starting `CLIP_LEAD` before the edges change. Odd turns show it mirrored.
  The poles are redrawn, and between film frames 184 and 244 their swing is made up: no film shows it.
- The skis are drawn, not filmed. `SKI` in `pose.ts` has a place, a direction, a climb and an edge angle for **each ski
  on its own**, every eight frames, fitted to the 4K film; the two are never quite parallel. A new clip needs a new
  table. Measured: tips, tails, upper edges and the red heel pieces wherever the film shows them; the drawn ski lands
  within 3 to 8 pixels of them on average (520 pixels are a metre). Between film frames 184 and 224 the clip changes
  from one shot to another: there the skis follow the second shot. Estimated, from the frames around them and the same
  ski in the next turn: what spray, gates or the other boot hide, above all both tails at 88-240 and the left heel
  piece at 172-240. The lower edge sits in the snow (`SOLID_FS` covers it, more the further it tips), so the edge angle
  leans on the shin and the boot. The skis bend with the edge angle, never more than their sidecut allows.
- `lying` in `engine.ts` lays each ski flat on this page's snow and keeps a third of the film's own tipping. Against
  the way the racer moves over the snow the skis are 1 degree off round the gate, and about 9 degrees while they pivot
  early in the turn, as in the film.
- **The snow has a shutter.** `stage.ts` also hands over the picture before (`RunState.before`); `SNOW_FS` works out how
  far each spot of snow moved since then and blurs it along that way (`SHUTTER`). The groomed ridges fade as that step
  nears half their spacing: at full speed they move 6 to 9 spacings a picture and would seem to stand still.
- The racer's shade reaches the boots: the moving shade map holds the cast shadow (red) and, seen from straight above,
  the body close over the snow (green). The spray thins out where it would hide either from the camera.
- The hill's small rolls (`ROLLS` in `world.ts`, and the same sum in `shaders.ts`) repeat how the skis tip against the
  film's camera through the turn: 10 cm, once per gate. The hill's side slope could not be told apart from the camera's
  own tilt, so it stays flat.
- `skis.webp` holds both topsheets, left and right, tip up, made from Rossignol's product photo of the 193 cm GS ski.
- `alps*.webp` is the view down the valley. Its relief comes from swisstopo's elevation data: **the credit under the
  run has to stay**. `trees*.webp` (trees and rocks), `snow-*.webp` and `lift.bin` (pylon and chair) are our own
  renders, partly from CC0 models by Poly Haven. All share one sun, set at the top of `shaders.ts`.
- `run-still*.webp` stand in without WebGL, without JavaScript or on data saver, and show the first supporters at
  the moment the run opens (`OPEN_AT` in `stage.ts`); make new ones when the list changes a lot.
- The printed page is the press kit alone. The biography and the facts live in `partnersData.ts`; check them after
  each season against `careerData.ts`.
