import { Alert, Anchor, List, Loader, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router'
import { ImageSource } from '../components/ImageSource'
import { TrollMap } from '../components/TrollMap'
import { usePublicMap, usePublicSource } from '../public/source'

export function PublicMapPage() {
  const source = usePublicSource()
  const query = usePublicMap()

  if (query.isPending) return <Loader aria-label="Loading the map" />
  if (!query.data) {
    return (
      <Alert color="red" title="The map could not be loaded">
        Reload the page to try again.
      </Alert>
    )
  }
  return (
    <Stack>
      <Title order={1}>Troll map</Title>
      {query.data.length === 0 && <Text>No visits published yet.</Text>}
      <ImageSource.Provider value={source.imageUrl}>
        <TrollMap
          label="Map of visited trolls"
          trolls={query.data.map((troll) => ({
            id: troll.id,
            name: troll.name,
            latitude: troll.latitude,
            longitude: troll.longitude,
            visited: true,
            cover: troll.cover && { ...troll.cover, asset_id: troll.cover.id },
            href: `/gallery/${troll.visit_id}`,
            note: `Visited ${troll.visit_date}`,
          }))}
        />
      </ImageSource.Provider>
      <List aria-label="Trolls">
        {query.data.map((troll) => (
          <List.Item key={troll.id}>
            <Anchor component={Link} to={`/gallery/${troll.visit_id}`} underline="always">
              {troll.name}
            </Anchor>
            , visited {troll.visit_date}
          </List.Item>
        ))}
      </List>
    </Stack>
  )
}
