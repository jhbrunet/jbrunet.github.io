/** Everything alive and built on the range: lifts, skiers, forests, villages. */
import * as THREE from 'three';
import { Buildings } from './buildings';
import { NightGlow, ShadowDecals, SkiTracks, SnowSpray } from './effects';
import { Houses } from './houses';
import { ClearanceField, MeshBuilder, createBreather, createSharedUniforms, litMaterial } from './kit';
import type { SkiRangeQuality, SkiRangeTheme } from './layout';
import { auditLifts } from './liftAudit';
import { LiftSystem, carriersOn, countStandingRiders, planLifts } from './lifts';
import { PeopleMesh } from './people';
import { SkierSystem, countSkiers } from './skiers';
import type { TerrainBundle } from './terrain';
import { MAX_VEHICLES, Traffic } from './traffic';
import { Forest } from './trees';

export interface ResortBundle {
  /** Trees, buildings, lifts, riders and skiers. */
  group: THREE.Group;
  /** elapsed: seconds since start; dt: seconds since last frame. Must not allocate. */
  update(elapsed: number, dt: number, camera: THREE.Camera): void;
  setTheme(theme: SkiRangeTheme): void;
  /** false = hold everything still in a nice pose (prefers-reduced-motion). */
  setMotion(enabled: boolean): void;
  dispose(): void;
}

export async function createResort(
  terrain: TerrainBundle,
  opts: { quality: SkiRangeQuality; theme: SkiRangeTheme }
): Promise<ResortBundle> {
  const { quality } = opts;
  const group = new THREE.Group();
  group.name = 'resort';
  const shared = createSharedUniforms();
  const statics = new MeshBuilder();
  const breathe = createBreather();
  const field = new ClearanceField();
  await breathe();

  const paths = await planLifts(terrain, field, quality, breathe);
  // Stations may have moved a little along their lines to find level ground
  const lines = paths.map((p) => p.spec);
  field.stampLifts(lines);
  await breathe();
  const standing = countStandingRiders(paths);
  const skierCount = countSkiers(quality);
  const carriers = paths.reduce((n, p) => n + carriersOn(p), 0);
  const people = new PeopleMesh(shared, standing + skierCount);
  const shadows = new ShadowDecals(shared, carriers + standing + skierCount + MAX_VEHICLES * 2);
  const tracks = new SkiTracks(shared, quality === 'high' ? 8400 : 2600, quality === 'high' ? 18 : 14);
  const spray = new SnowSpray(shared, quality === 'high' ? 600 : 200);
  await breathe();

  const lifts = new LiftSystem(shared, paths, statics, terrain, people, shadows, quality === 'low');
  await breathe();
  const skiers = new SkierSystem(terrain, quality, people, shadows, tracks, spray, statics, field, lines);
  await breathe();

  const buildings = new Buildings(statics, terrain, field, lines, quality === 'high');
  await breathe();
  const houses = new Houses(shared, buildings.houses);
  await breathe();
  const traffic = new Traffic(shared, terrain, statics, buildings.parked, shadows, quality === 'high');
  await breathe();
  const forest = new Forest(shared, terrain, field, quality);
  await breathe();
  const glow = new NightGlow(shared, buildings.lights, terrain.heightAt, quality === 'high' ? 0.075 : 0.12);
  await breathe();

  const solid = new THREE.Mesh(
    statics.build(),
    litMaterial(shared, {
      key: 'static',
      // tag.w 3 = window: cold glass by day, lamplight by night
      vertexColor: 'if (aTag.w > 2.5) vGlow = vec4(1.0, 0.62, 0.27, aTag.y);',
    })
  );
  solid.name = 'steel-and-timber';
  solid.castShadow = true;
  solid.receiveShadow = true;
  group.add(solid, ...houses.meshes, traffic.mesh, ...forest.meshes, ...glow.objects, ...lifts.objects, people.mesh, shadows.mesh, tracks.mesh, spray.points);

  // `__skiRange.resort.group.userData.audit()` lists every lift's towers, spans and problems
  if (process.env.NODE_ENV !== 'production') group.userData.audit = () => auditLifts(paths, terrain, new ClearanceField());

  let moving = true;
  const step = (dt: number) => {
    shared.uClock.value += dt;
    lifts.update(dt);
    skiers.update(dt);
    traffic.update(dt);
    spray.step(dt);
  };
  const flush = () => {
    people.flush();
    shadows.flush();
    tracks.flush();
  };
  // Pre-roll so the first frame (and the frozen pose) already has tracks, queues and groups in mid-turn
  for (let i = 0; i < 180; i += 1) {
    step(0.1);
    await breathe();
  }
  flush();

  const bufferSize = new THREE.Vector2();
  solid.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(bufferSize);
    if (camera instanceof THREE.PerspectiveCamera && bufferSize.y > 0) {
      shared.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * bufferSize.y);
    }
  };

  const setTheme = (theme: SkiRangeTheme) => {
    shared.uNight.value = theme === 'dark' ? 1 : 0;
    glow.setNight(theme === 'dark');
  };
  setTheme(opts.theme);

  return {
    group,
    update(_elapsed, dt) {
      if (!moving || dt <= 0) return;
      step(Math.min(dt, 0.1));
      flush();
    },
    setTheme,
    setMotion(enabled) {
      moving = enabled;
    },
    dispose() {
      forest.dispose();
      glow.dispose();
      houses.dispose();
      traffic.dispose();
      lifts.dispose();
      people.dispose();
      shadows.dispose();
      tracks.dispose();
      spray.dispose();
      solid.geometry.dispose();
      (solid.material as THREE.Material).dispose();
      group.clear();
    },
  };
}
