// etreedb.org performances, as the live API returned them (set lists trimmed).

import type { EtreePerformance } from '../etree/convert'

/** Phish, 1990-06-05, as etreedb.org has it (performance 2613). */
export const phish: EtreePerformance = {
  id: 2613,
  date: '06/05/90',
  year: 1990,
  venue: "Cat's Cradle",
  city: 'Carrboro',
  state: 'NC',
  set1: "The Squirming Coil, Uncle Pen, Mike's Song > I am Hydrogen > Weekapaug Groove",
  set2: 'Sweet Adeline, You Enjoy Myself  > Curtis Lowe, E: Whipping Post*, Golgi Apparatus',
  set3: '\n',
  artist: { name: 'Phish' }
}

/** The Grateful Dead, 1977-05-08 (performance 1009): one song per line, HTML entities. */
export const cornell: EtreePerformance = {
  id: 1009,
  date: '05/08/77',
  year: 1977,
  venue: 'Barton Hall, Cornell University',
  city: 'Ithaca',
  state: 'NY',
  set1: 'New Minglewood Blues\nLoser\nLazy Lightning &gt;\nSupplication',
  set2: 'Scarlet Begonias &gt;\nFire On The Mountain\n\nOne More Saturday Night',
  set3: '',
  artist: { name: 'Grateful Dead' }
}
