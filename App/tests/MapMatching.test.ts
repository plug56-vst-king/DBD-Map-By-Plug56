import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { findBestMapMatch } from '../src/lib/MapMatching.ts';

test('Hens current names cannot shadow a longer old-variation name', () => {
  const maps = [{ name: 'Coal Tower' }, { name: 'Coal Tower II' }];
  assert.equal(findBestMapMatch('THE MACMILLAN ESTATE COAL TOWER II', maps, 0.55)?.name, 'Coal Tower II');
  assert.equal(findBestMapMatch('THE MACMILLAN ESTATE COAL TOWER', maps, 0.55)?.name, 'Coal Tower');
});
test('Hens RPD shorthand matches the complete in-game name', () => {
  const maps = [{ name: 'RPD East Wing' }, { name: 'RPD West Wing' }];
  assert.equal(findBestMapMatch('RACCOON CITY POLICE STATION WEST WING', maps, 0.55)?.name, 'RPD West Wing');
});
