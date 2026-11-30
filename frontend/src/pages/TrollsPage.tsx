import { Alert, Anchor, Badge, Button, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router'
import { type TrollSummary, useReorderTrolls, useTrolls } from '../api/trolls'
import { PhotoThumb } from '../components/PhotoRows'
import { SaveFailure } from '../components/SaveFailure'
import { SortableList } from '../components/SortableList'

const STATES = { draft: 'Draft', published: 'Published' } as const

/** The owner's trolls in their order, which every other list of trolls follows. */
export function TrollsPage() {
  const query = useTrolls()
  const reorder = useReorderTrolls()

  // While an order is being saved it is shown; if saving fails, the saved order returns
  const trolls =
    query.data && reorder.isPending ? inOrder(query.data, reorder.variables) : query.data

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1}>Manage trolls</Title>
        <Button component={Link} to="/trolls/new">
          Add troll
        </Button>
      </Group>
      {query.isPending ? (
        <Loader aria-label="Loading your trolls" />
      ) : !trolls ? (
        <Alert color="red" title="Your trolls could not be loaded">
          Reload the page to try again.
        </Alert>
      ) : trolls.length === 0 ? (
        <Text>No trolls yet.</Text>
      ) : (
        <>
          <Text size="sm" c="dimmed">
            Drag a troll by its handle to change the order. The website changes when you next
            publish it.
          </Text>
          <SaveFailure error={reorder.error} title="The new order was not saved" />
          <Text role="status" size="sm">
            {reorder.isPending ? 'Saving the order' : reorder.isSuccess ? 'Order saved' : ''}
          </Text>
          <SortableList
            items={trolls}
            id={(troll) => troll.id}
            name={(troll) => troll.name}
            onReorder={(next) => reorder.mutate(next.map((troll) => troll.id))}
          >
            {(troll) => (
              <>
                {/* The same space with or without a cover, so that names line up */}
                <Group w={90} justify="center" style={{ flexShrink: 0 }}>
                  {troll.cover && (
                    <PhotoThumb
                      key={troll.cover.asset_id}
                      assetId={troll.cover.asset_id}
                      alt={`Cover of ${troll.name}`}
                      height={60}
                      photoWidth={troll.cover.width}
                      photoHeight={troll.cover.height}
                    />
                  )}
                </Group>
                <Stack gap={0} flex={1} miw={0}>
                  <Anchor component={Link} to={`/trolls/${troll.id}`} fw={700}>
                    {troll.name}
                  </Anchor>
                  <Text size="sm" c="dimmed">
                    {troll.country}
                  </Text>
                </Stack>
                <Badge variant="light" color={troll.state ? undefined : 'gray'}>
                  {troll.state ? STATES[troll.state] : 'No visit'}
                </Badge>
              </>
            )}
          </SortableList>
        </>
      )}
    </Stack>
  )
}

/** The trolls arranged as the identifiers are. Any not named keep to the end. */
function inOrder(trolls: TrollSummary[], ids: number[]) {
  const place = (troll: TrollSummary) => {
    const found = ids.indexOf(troll.id)
    return found < 0 ? ids.length : found
  }
  return [...trolls].sort((a, b) => place(a) - place(b))
}
