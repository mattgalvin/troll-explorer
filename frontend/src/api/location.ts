export interface Point {
  latitude: number
  longitude: number
}

/** The position held by two form fields or a record, if both are usable. */
export function pointOf(latitude: unknown, longitude: unknown): Point | null {
  return typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null
}

const round = (value: number) => Math.round(value * 1e6) / 1e6

/** To six decimals, about ten centimetres, which is how the application keeps positions. */
export const roundedPoint = ({ latitude, longitude }: Point): Point => ({
  latitude: round(latitude),
  longitude: round(longitude),
})
