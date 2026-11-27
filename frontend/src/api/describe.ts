/** Capture times have no reliable time zone, so only the calendar date is shown. */
export function describePhoto(capturedAt: string | null, number: number) {
  const date = capturedAt?.slice(0, 10)
  return date ? `Photo ${number}, taken ${date}` : `Photo ${number}`
}
