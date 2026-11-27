/** Capture times have no reliable time zone, so only the calendar date is shown. */
export function describePhoto(capturedAt: string | null, number: number) {
  const date = capturedAt?.slice(0, 10)
  return date ? `Photo ${number}, taken ${date}` : `Photo ${number}`
}

/** Opens in the phone's map application where there is one. */
export const directionsUrl = (latitude: number, longitude: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
