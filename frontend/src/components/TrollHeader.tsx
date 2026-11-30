import { Accordion, Anchor, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { directionsUrl } from '../api/describe'
import type { Point } from '../api/location'
import type { PublicVisit } from '../public/source'
import { LocationMap } from './LocationMap'

type Photos = (Point & { label: string })[]

function Fact({ name, value }: { name: string; value: string | number }) {
  return (
    <Group justify="space-between" wrap="nowrap">
      <Text c="dimmed">{name}</Text>
      <Text tt="capitalize">{value}</Text>
    </Group>
  )
}

function Overview({ visit }: { visit: PublicVisit }) {
  const { troll } = visit
  const place = [troll.region, troll.country].filter(Boolean).join(', ')
  return (
    <Stack gap="sm">
      <div>
        {place && <Text size="lg">{place}</Text>}
        <Text c="dimmed">Last visited {visit.visit_date}</Text>
      </div>
      {troll.description && (
        <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {troll.description}
        </Text>
      )}
      <div>
        {troll.year_built && <Fact name="Built" value={troll.year_built} />}
        {troll.status !== 'unknown' && <Fact name="Status" value={troll.status} />}
        {/* Only web addresses are linked */}
        {troll.official_url && /^https?:\/\//i.test(troll.official_url) && (
          <Anchor href={troll.official_url} target="_blank" rel="noreferrer">
            Official page
          </Anchor>
        )}
      </div>
    </Stack>
  )
}

function Location({
  troll,
  photos,
  height,
}: {
  troll: PublicVisit['troll']
  photos: Photos
  height: number | 'fill'
}) {
  return (
    <Stack gap="xs" flex={1}>
      <LocationMap
        label={`Location of ${troll.name}`}
        value={troll}
        photos={photos}
        height={height}
      />
      <Text size="sm" c="dimmed">
        Troll: {troll.latitude}, {troll.longitude}
        {photos.length > 0 ? '. Dots show where photos were taken.' : ''}
      </Text>
      <Anchor
        size="sm"
        href={directionsUrl(troll.latitude, troll.longitude)}
        target="_blank"
        rel="noreferrer"
        w="fit-content"
      >
        Directions
      </Anchor>
    </Stack>
  )
}

/**
 * The troll's name, then what is known about it and where it is: side by side on a wide
 * screen, and as sections to open on a narrow one.
 */
export function TrollHeader({ visit, photos }: { visit: PublicVisit; photos: Photos }) {
  // Read at once, so that a narrow screen never builds the wide layout and its map first
  const wide = useMediaQuery('(min-width: 48em)', false, { getInitialValueInEffect: false })
  const { troll } = visit

  return (
    <Stack>
      <Title order={1}>{troll.name}</Title>
      {wide ? (
        <SimpleGrid cols={2}>
          <Card withBorder>
            <Overview visit={visit} />
          </Card>
          <Card withBorder>
            <Location troll={troll} photos={photos} height="fill" />
          </Card>
        </SimpleGrid>
      ) : (
        // A closed section holds nothing, and opening is immediate, so the map is always
        // built in a space of its full size
        <Accordion multiple variant="contained" keepMounted={false} transitionDuration={0}>
          <Accordion.Item value="overview">
            <Accordion.Control>Overview</Accordion.Control>
            <Accordion.Panel>
              <Overview visit={visit} />
            </Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value="location">
            <Accordion.Control>Location</Accordion.Control>
            <Accordion.Panel>
              <Location troll={troll} photos={photos} height={300} />
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      )}
    </Stack>
  )
}
