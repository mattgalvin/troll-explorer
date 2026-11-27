import {
  Alert,
  Anchor,
  Button,
  Group,
  List,
  Modal,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { useForm } from '@mantine/form'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import {
  type AlbumSummary,
  type Duplicate,
  type NewTroll,
  type TrollStatus,
  useAddTroll,
  useDuplicateCheck,
} from '../api/trolls'
import { LocationMap } from './LocationMap'
import { PhotoPicker } from './PhotoPicker'

const within = (limit: number, name: string) => (value: number | string) =>
  typeof value === 'number' && Math.abs(value) <= limit
    ? null
    : `Enter a ${name} from -${limit} to ${limit}, or click the map`

function saveProblem(error: Error) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) {
      return 'Your session has ended. Open Troll Explorer in a new tab, sign in, then save again.'
    }
    if (error.status === 422 && typeof error.data?.detail !== 'string') {
      return 'Check the values entered, then save again.'
    }
    return error.message
  }
  return 'The server could not be reached. Try again.'
}

export function NewTrollForm({ album }: { album: AlbumSummary }) {
  const navigate = useNavigate()
  const check = useDuplicateCheck()
  const add = useAddTroll()
  const [selected, setSelected] = useState<string[]>([])
  const [chosenCover, setChosenCover] = useState<string | null>(null)
  const [duplicates, setDuplicates] = useState<{ found: Duplicate[]; troll: NewTroll } | null>(null)
  // The first photo selected is the cover unless another is chosen
  const cover = chosenCover && selected.includes(chosenCover) ? chosenCover : (selected[0] ?? null)

  const form = useForm({
    // Copied from the album once; later changes in Lightroom do not affect the troll
    initialValues: {
      name: album.name.slice(0, 120),
      latitude: (album.latitude ?? '') as number | string,
      longitude: (album.longitude ?? '') as number | string,
      visit_date: album.visit_date ?? '',
      description: '',
      country: '',
      region: '',
      year_built: '' as number | string,
      official_url: '',
      status: 'unknown' as TrollStatus,
      title: '',
      story: '',
    },
    validate: {
      name: (value) => (value.trim() ? null : 'Enter a name'),
      latitude: within(90, 'latitude'),
      longitude: within(180, 'longitude'),
      visit_date: (value) => (value ? null : 'Enter the visit date'),
      year_built: (value) =>
        value === '' || (Number.isInteger(value) && Number(value) >= 1900 && Number(value) <= 2100)
          ? null
          : 'Enter a year from 1900 to 2100',
      official_url: (value) =>
        !value.trim() || /^https?:\/\/\S+$/i.test(value.trim())
          ? null
          : 'Enter a web address starting with http:// or https://',
    },
  })

  const { latitude, longitude } = form.values
  const point =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
      ? { latitude, longitude }
      : null

  const save = (troll: NewTroll) => {
    setDuplicates(null)
    add.mutate(troll, { onSuccess: (saved) => void navigate(`/trolls/${saved.id}`) })
  }

  const submit = form.onSubmit((values) => {
    const troll: NewTroll = {
      ...values,
      album_id: album.id,
      latitude: Number(values.latitude),
      longitude: Number(values.longitude),
      year_built: values.year_built === '' ? null : Number(values.year_built),
      photo_ids: selected,
      cover_photo_id: cover,
    }
    add.reset()
    check.mutate(troll, {
      onSuccess: (found) => (found.length ? setDuplicates({ found, troll }) : save(troll)),
    })
  })

  const busy = check.isPending || add.isPending
  const failure = check.error ?? add.error
  const existing = add.error instanceof ApiError ? add.error.data?.troll_id : undefined

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <TextInput
          label="Troll name"
          withAsterisk
          maxLength={120}
          {...form.getInputProps('name')}
        />
        <TextInput
          type="date"
          label="Visit date"
          withAsterisk
          maw={220}
          {...form.getInputProps('visit_date')}
        />

        <Title order={2}>Location</Title>
        <Text size="sm">Drag the pin or click the map to move it.</Text>
        <LocationMap
          label="Troll location"
          value={point}
          onChange={(place) => {
            form.setValues(place)
            form.clearFieldError('latitude')
            form.clearFieldError('longitude')
          }}
        />
        <Group grow align="flex-start">
          <NumberInput
            label="Latitude"
            withAsterisk
            decimalScale={6}
            hideControls
            {...form.getInputProps('latitude')}
          />
          <NumberInput
            label="Longitude"
            withAsterisk
            decimalScale={6}
            hideControls
            {...form.getInputProps('longitude')}
          />
        </Group>

        <Title order={2}>Photos</Title>
        <PhotoPicker
          photos={album.photos}
          selected={selected}
          cover={cover}
          onSelect={setSelected}
          onCover={setChosenCover}
        />

        <Title order={2}>Your visit (optional)</Title>
        <TextInput label="Visit title" maxLength={200} {...form.getInputProps('title')} />
        <Textarea
          label="Story"
          description="About your visit. Markdown formatting works."
          autosize
          minRows={5}
          maxLength={20000}
          {...form.getInputProps('story')}
        />

        <Title order={2}>About the troll (optional)</Title>
        <Textarea
          label="Description"
          description="About the troll itself."
          autosize
          minRows={3}
          maxLength={5000}
          {...form.getInputProps('description')}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label="Country" maxLength={80} {...form.getInputProps('country')} />
          <TextInput label="Region or city" maxLength={120} {...form.getInputProps('region')} />
          <NumberInput
            label="Year built"
            allowDecimal={false}
            allowNegative={false}
            hideControls
            {...form.getInputProps('year_built')}
          />
          <NativeSelect
            label="Status"
            data={[
              { value: 'unknown', label: 'Unknown' },
              { value: 'active', label: 'Active' },
              { value: 'damaged', label: 'Damaged' },
              { value: 'removed', label: 'Removed' },
            ]}
            {...form.getInputProps('status')}
          />
        </SimpleGrid>
        <TextInput label="Official web link" {...form.getInputProps('official_url')} />

        {failure && (
          <Alert color="red" title="The troll was not saved">
            {saveProblem(failure)}{' '}
            {typeof existing === 'number' && (
              <Anchor component={Link} to={`/trolls/${existing}`} inherit>
                Open that troll
              </Anchor>
            )}
          </Alert>
        )}
        <Group>
          <Button type="submit" loading={busy}>
            Save troll and draft visit
          </Button>
          <Button component={Link} to="/trolls/new" variant="default">
            Cancel
          </Button>
        </Group>
      </Stack>

      <Modal
        opened={duplicates !== null}
        onClose={() => setDuplicates(null)}
        title="This troll may already exist"
        closeButtonProps={{ 'aria-label': 'Close' }}
      >
        <Stack>
          <List>
            {duplicates?.found.map((match) => (
              <List.Item key={match.id}>
                <Anchor href={`/trolls/${match.id}`} target="_blank">
                  {match.name}
                </Anchor>
                {': '}
                {[
                  match.nearby && `${match.distance_metres} m away`,
                  match.similar_name && 'similar name',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </List.Item>
            ))}
          </List>
          <Group>
            <Button onClick={() => duplicates && save(duplicates.troll)}>Save anyway</Button>
            <Button variant="default" onClick={() => setDuplicates(null)}>
              Go back
            </Button>
          </Group>
        </Stack>
      </Modal>
    </form>
  )
}
