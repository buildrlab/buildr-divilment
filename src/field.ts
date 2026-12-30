/** The field near Curry where the sheepdog trials are held. */
export const FIELD = { x0: 990, z0: -4599, x1: 1080, z1: -4527 };
export const inField = (x: number, z: number, pad = 3) => x > FIELD.x0 - pad && x < FIELD.x1 + pad && z > FIELD.z0 - pad && z < FIELD.z1 + pad;
