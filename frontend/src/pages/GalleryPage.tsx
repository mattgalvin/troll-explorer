import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  NativeSelect,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { publicImageUrl, useGallery } from '../api/public'
import { ImageSource } from '../components/ImageSource'
import { PhotoRows, PhotoTile } from '../components/PhotoRows'

const signInProblems: Record<string, string> = {
  not_allowed: 'That Google account is not allowed to sign in here.',
  cancelled: 'Sign-in was cancelled.',
  expired: 'The sign-in took too long or was already used. Try again.',
  failed: 'Google sign-in failed. Try again.',
  not_configured: 'Google sign-in is not set up yet. See the README.',
}

/** The front page: published visits, newest first. */
export function GalleryPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const filters = Object.fromEntries(
    ['country', 'troll', 'page'].flatMap((key) => {
      const value = params.get(key)
      return value ? [[key, value]] : []
    }),
  )
  const query = useGallery(filters)
  const code = params.get('error') ?? ''
  const problem = Object.hasOwn(signInProblems, code) ? signInProblems[code] : null
  const filtered = Boolean(filters.country || filters.troll)

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    next.delete('error')
    if (key !== 'page') next.delete('page') // a new filter starts at the first page
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }

  return (
    <Stack>
      {problem && (
        <Alert color="red" title="Not signed in">
          {problem}
        </Alert>
      )}
      <Title order={1}>Troll visits</Title>
      {query.isPending ? (
        <Loader aria-label="Loading the gallery" />
      ) : !query.data ? (
        <Alert color="red" title="The gallery could not be loaded">
          <Button size="compact-sm" variant="default" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          {(query.data.total > 0 || filtered) && (
            <Group>
              <NativeSelect
                label="Country"
                value={filters.country ?? ''}
                onChange={(event) => set('country', event.currentTarget.value)}
                data={[
                  { value: '', label: 'All countries' },
                  ...query.data.countries.map((name) => ({ value: name, label: name })),
                ]}
              />
              <NativeSelect
                label="Troll"
                value={filters.troll ?? ''}
                onChange={(event) => set('troll', event.currentTarget.value)}
                data={[
                  { value: '', label: 'All trolls' },
                  ...query.data.trolls.map((t) => ({ value: t.id, label: t.name })),
                ]}
              />
            </Group>
          )}
          {query.data.visits.length === 0 && (
            <Text>{filtered ? 'No visits match these filters.' : 'No visits published yet.'}</Text>
          )}
          <ImageSource.Provider value={publicImageUrl}>
            <PhotoRows>
              {query.data.visits.map((visit) => (
                <PhotoTile
                  key={visit.id}
                  assetId={visit.cover?.id ?? ''}
                  size="640"
                  alt={`Cover photo of ${visit.troll_name}`}
                  width={visit.cover?.width}
                  height={visit.cover?.height}
                  rowHeight={260}
                  onClick={() => void navigate(`/gallery/${visit.id}`)}
                >
                  <Stack gap={0} mt={6} mb="md">
                    <Anchor component={Link} to={`/gallery/${visit.id}`} fw={700}>
                      {visit.troll_name}
                    </Anchor>
                    <Text size="sm">
                      {[visit.region, visit.country].filter(Boolean).join(', ')}
                    </Text>
                    <Text size="sm" c="dimmed">
                      {visit.visit_date}
                    </Text>
                  </Stack>
                </PhotoTile>
              ))}
            </PhotoRows>
          </ImageSource.Provider>
          {query.data.pages > 1 && (
            <Group justify="center">
              <Button
                variant="default"
                disabled={query.data.page <= 1}
                onClick={() => set('page', String(query.data.page - 1))}
              >
                Newer
              </Button>
              <Text>
                Page {query.data.page} of {query.data.pages}
              </Text>
              <Button
                variant="default"
                disabled={query.data.page >= query.data.pages}
                onClick={() => set('page', String(query.data.page + 1))}
              >
                Older
              </Button>
            </Group>
          )}
        </>
      )}
    </Stack>
  )
}
