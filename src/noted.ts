/** Real places that need more than an ordinary building: where they are on the map, and how far round them nothing grows. `open` ones have no roof, and people can walk in. */
export const NOTED: { id: string; x: number; z: number; clear: number; open?: boolean }[] = [
  { id: 'ballymote', x: 17963, z: -13787, clear: 40, open: true }, { id: 'markree', x: 21761, z: -23426, clear: 46 }, { id: 'glasshouse', x: 20888, z: -34367, clear: 0 }, { id: 'blackrock', x: 11573, z: -38254, clear: 130 }, { id: 'oyster', x: 14603, z: -37627, clear: 14 },
];
/** The Metal Man stands on a rock in the channel. */
export const MAN = { x: 14305, z: -37854 };
