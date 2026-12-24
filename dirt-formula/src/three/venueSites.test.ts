import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../data/tracks';
import { compileTrack, projectOntoPit, projectOntoTrack } from '../sim/trackMath';
import { weekendLayout, rallyFinishFraction } from '../sim/rallyRoute';
import { billboardSites } from './venueSites';

test('billboard footprints clear all circuits, pit approaches and three rally variants', () => {
  for (const venue of TRACKS) {
    for (const mode of [undefined, 'world', 'rally'] as const) {
      for (let stage = 0; stage < (mode === 'rally' ? 3 : 1); stage++) {
        const spec = weekendLayout(venue, mode, stage);
        const track = compileTrack(spec, 420, mode !== 'rally');
        const finish = mode === 'rally' ? rallyFinishFraction(spec) : 1;
        const sites = billboardSites(track, finish);
        assert.ok(sites.length >= 5, venue.id);
        for (const site of sites) {
          const road = projectOntoTrack(track, site.x, site.z);
          assert.ok(road.absLateral > road.halfWidth + 6, venue.id);
          if (track.pitEnabled) assert.ok(projectOntoPit(track, site.x, site.z).distance > 10, venue.id);
          assert.ok(Number.isFinite(site.yaw));
        }
      }
    }
  }
});
