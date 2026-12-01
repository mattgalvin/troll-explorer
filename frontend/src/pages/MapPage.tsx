import { Alert, Anchor, List, Loader, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { Link, useSearchParams } from 'react-router'
import { useTrolls } from '../api/trolls'
import { TrollMap } from '../components/TrollMap'

export function MapPage() {
  const query = useTrolls()
  const [params, setParams] = useSearchParams()
  const filter = params.get('show') ?? 'all'

  if (query.isPending) return <Loader aria-label="Loading your trolls" />
  if (!query.data) {
    return (
      <Alert color="red" title="Your trolls could not be loaded">
        Reload the page to try again.
      </Alert>
    )
  }
  const visited = query.data.filter((t) => t.visited).length
  const shown = query.data.filter((t) => filter === 'all' || t.visited === (filter === 'visited'))

  return (
    <Stack>
      <Title order={1}>Your trolls</Title>
      <Text>
        {visited} visited, {query.data.length - visited} not visited
      </Text>
      <SegmentedControl
        aria-label="Show"
        w="fit-content"
        value={filter}
        onChange={(value) => setParams(value === 'all' ? {} : { show: value }, { replace: true })}
        data={[
          { value: 'all', label: 'All' },
          { value: 'visited', label: 'Visited' },
          { value: 'unvisited', label: 'Not visited' },
        ]}
      />
      {/* A new key refits the map when the filter changes */}
      <TrollMap
        key={filter}
        label="Map of your trolls"
        trolls={shown.map((troll) => ({
          ...troll,
          href: `/trolls/${troll.id}`,
          note: troll.visited ? 'Visited' : 'Not visited',
        }))}
      />
      <Text size="sm">A tick marks a visited troll; a question mark one not yet visited.</Text>
      {shown.length === 0 ? (
        <Text>No trolls to show.</Text>
      ) : (
        <List aria-label="Trolls">
          {shown.map((troll) => (
            <List.Item key={troll.id}>
              <Anchor component={Link} to={`/trolls/${troll.id}`} underline="always">
                {troll.name}
              </Anchor>
              {troll.country ? `, ${troll.country}` : ''} (
              {troll.visited ? 'visited' : 'not visited'})
            </List.Item>
          ))}
        </List>
      )}
    </Stack>
  )
}
