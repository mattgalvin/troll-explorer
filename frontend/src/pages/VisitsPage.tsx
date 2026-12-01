import {
  Alert,
  Anchor,
  Badge,
  Group,
  Loader,
  NativeSelect,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core'
import { Link, useSearchParams } from 'react-router'
import { useVisits } from '../api/trolls'
import { PhotoThumb } from '../components/PhotoRows'

export function VisitsPage() {
  const [params, setParams] = useSearchParams()
  // The filters live in the address, so they survive going to a visit and back
  const filters = Object.fromEntries(
    ['sort', 'country', 'state'].flatMap((key) => {
      const value = params.get(key)
      return value ? [[key, value]] : []
    }),
  )
  const query = useVisits(filters)
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const filtered = Boolean(filters.country || filters.state)

  return (
    <Stack>
      <Title order={1}>Visits</Title>
      <Group>
        <NativeSelect
          label="Order"
          value={filters.sort ?? ''}
          onChange={(event) => set('sort', event.currentTarget.value)}
          data={[
            { value: '', label: 'Troll order' },
            { value: 'newest', label: 'Newest first' },
            { value: 'oldest', label: 'Oldest first' },
          ]}
        />
        <NativeSelect
          label="Country"
          value={filters.country ?? ''}
          onChange={(event) => set('country', event.currentTarget.value)}
          data={[
            { value: '', label: 'All countries' },
            ...(query.data?.countries ?? []).map((name) => ({ value: name, label: name })),
          ]}
        />
        <NativeSelect
          label="Publication"
          value={filters.state ?? ''}
          onChange={(event) => set('state', event.currentTarget.value)}
          data={[
            { value: '', label: 'All' },
            { value: 'draft', label: 'Drafts' },
            { value: 'published', label: 'Published' },
          ]}
        />
      </Group>
      {query.isPending ? (
        <Loader aria-label="Loading visits" />
      ) : !query.data ? (
        <Alert color="red" title="Visits could not be loaded">
          Reload the page to try again.
        </Alert>
      ) : query.data.visits.length === 0 ? (
        <Text>{filtered ? 'No visits match these filters.' : 'No visits yet.'}</Text>
      ) : (
        <Table.ScrollContainer minWidth={560}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Cover</Table.Th>
                <Table.Th>Troll</Table.Th>
                <Table.Th>Date</Table.Th>
                <Table.Th>Country</Table.Th>
                <Table.Th>Photos</Table.Th>
                <Table.Th>Publication</Table.Th>
                <Table.Th>Actions</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.visits.map((visit) => (
                <Table.Tr key={visit.id}>
                  <Table.Td w={130}>
                    {visit.cover && (
                      <PhotoThumb
                        key={visit.cover.asset_id}
                        assetId={visit.cover.asset_id}
                        alt={`Cover of ${visit.troll_name}`}
                        height={70}
                        photoWidth={visit.cover.width}
                        photoHeight={visit.cover.height}
                      />
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Anchor component={Link} to={`/trolls/${visit.troll_id}`}>
                      {visit.troll_name}
                    </Anchor>
                    {visit.title && <Text size="sm">{visit.title}</Text>}
                  </Table.Td>
                  <Table.Td>{visit.visit_date}</Table.Td>
                  <Table.Td>{visit.country}</Table.Td>
                  <Table.Td>{visit.photo_count}</Table.Td>
                  <Table.Td>
                    <Badge variant="light">{visit.state === 'draft' ? 'Draft' : 'Published'}</Badge>
                  </Table.Td>
                  <Table.Td>
                    <Anchor
                      component={Link}
                      to={`/visits/${visit.id}/edit`}
                      aria-label={`Edit visit to ${visit.troll_name}`}
                    >
                      Edit
                    </Anchor>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  )
}
