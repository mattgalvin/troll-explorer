import { Badge, Button } from '@mantine/core'
import { type Point, pointOf, roundedPoint } from '../api/location'

interface Props {
  /** Where the photo was taken, where known */
  photo: { latitude: number | null; longitude: number | null } | undefined
  /** Names the photo for screen readers */
  label: string
  troll: Point | null
  onSet: (place: Point) => void
  pending?: boolean
  size?: string
}

/** Puts the troll where a photo was taken. Nothing is shown for a photo without a position. */
export function TrollLocationAction(props: Props) {
  const { photo, label, troll, onSet, pending, size = 'compact-xs' } = props
  const found = pointOf(photo?.latitude, photo?.longitude)
  if (!found) return null
  const place = roundedPoint(found)
  const current =
    troll !== null &&
    roundedPoint(troll).latitude === place.latitude &&
    roundedPoint(troll).longitude === place.longitude
  if (current) {
    return (
      <Badge color="teal.9" size="lg">
        Troll location
      </Badge>
    )
  }
  return (
    <Button
      size={size}
      variant="light"
      loading={pending}
      aria-label={`Set troll location from ${label}`}
      onClick={() => onSet(place)}
    >
      Set troll location
    </Button>
  )
}
