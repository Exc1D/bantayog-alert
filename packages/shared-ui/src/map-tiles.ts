/**
 * The map pictures behind every map. One place, so another map server is one change.
 *
 * OpenStreetMap needs no key, but answers "Access blocked" to a page that does not
 * say who it is, so the pictures always send the address of the site. The rules:
 * https://operations.osmfoundation.org/policies/tiles/
 */
export const MAP_TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  referrerPolicy: 'strict-origin-when-cross-origin',
} as const
