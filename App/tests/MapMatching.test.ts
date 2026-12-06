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
test('map name read with scenery noise or a few wrong letters still matches', () => {
  const maps = [
    { name: 'Torment Creek', family: 'Coldwind Farm' },
    { name: "Mother's Dwelling", family: 'Red Forest' },
    { name: 'Coal Tower', family: 'MacMillan Estate' },
  ];
  assert.equal(findBestMapMatch('TORMENT CREEK COL DWIND FARM', maps, 0.55)?.name, 'Torment Creek');
  assert.equal(findBestMapMatch('TORMENT CREK COL DWIND FARM', maps, 0.55)?.name, 'Torment Creek');
  assert.equal(findBestMapMatch('MOTHERS DWELLING', maps, 0.55)?.name, "Mother's Dwelling");
  assert.equal(findBestMapMatch('MOTHERS DWELLNG', maps, 0.55)?.name, "Mother's Dwelling");
});
test('scenery noise alone does not pick a random map', () => {
  const maps = [
    { name: 'Torment Creek', family: 'Coldwind Farm' },
    { name: "Mother's Dwelling", family: 'Red Forest' },
    { name: 'Coal Tower', family: 'MacMillan Estate' },
  ];
  assert.equal(findBestMapMatch('TL MTT Ee TO k i', maps, 0.55), null);
});
