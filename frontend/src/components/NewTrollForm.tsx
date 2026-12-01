import { Anchor, Button, Group, List, Modal, Stack, Title } from '@mantine/core'
import { useForm } from '@mantine/form'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  type AlbumSummary,
  type Duplicate,
  type NewTroll,
  useAddTroll,
  useDuplicateCheck,
} from '../api/trolls'
import { pointOf } from '../api/location'
import { dateRule, toTrollFields, trollRules, trollValues } from './formValues'
import { PhotoPicker } from './PhotoPicker'
import { SaveFailure } from './SaveFailure'
import { AboutInputs, DateInput, LocationInputs, NameInput, StoryInputs } from './TrollInputs'
import { usePhotoChoice } from './usePhotoChoice'

export function NewTrollForm({ album }: { album: AlbumSummary }) {
  const navigate = useNavigate()
  const check = useDuplicateCheck()
  const add = useAddTroll()
  const photos = usePhotoChoice()
  const [duplicates, setDuplicates] = useState<{ found: Duplicate[]; troll: NewTroll } | null>(null)

  const form = useForm({
    // Copied from the album once; later changes in Lightroom do not affect the troll
    initialValues: {
      ...trollValues(),
      name: album.name.slice(0, 120),
      latitude: (album.latitude ?? '') as number | string,
      longitude: (album.longitude ?? '') as number | string,
      visit_date: album.visit_date ?? '',
      title: '',
      story: '',
    },
    validate: { ...trollRules, visit_date: dateRule },
  })

  const save = (troll: NewTroll) => {
    setDuplicates(null)
    add.mutate(troll, { onSuccess: (saved) => void navigate(`/trolls/${saved.id}`) })
  }

  const submit = form.onSubmit((values) => {
    const troll: NewTroll = {
      ...toTrollFields(values),
      album_id: album.id,
      visit_date: values.visit_date,
      title: values.title,
      story: values.story,
      photo_ids: photos.selected,
      cover_photo_id: photos.cover,
    }
    add.reset()
    check.mutate(troll, {
      onSuccess: (found) => (found.length ? setDuplicates({ found, troll }) : save(troll)),
    })
  })

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <NameInput form={form} />
        <DateInput form={form} />
        <LocationInputs form={form} />

        <Title order={2}>Photos</Title>
        <PhotoPicker
          photos={album.photos}
          {...photos}
          location={{
            troll: pointOf(form.values.latitude, form.values.longitude),
            onSet: (place) => {
              form.setValues(place)
              form.clearFieldError('latitude')
              form.clearFieldError('longitude')
            },
          }}
        />

        <Title order={2}>Your visit (optional)</Title>
        <StoryInputs form={form} />
        <AboutInputs form={form} />

        <SaveFailure error={check.error ?? add.error} title="The troll was not saved" />
        <Group>
          <Button type="submit" loading={check.isPending || add.isPending}>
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
                <Anchor href={`/trolls/${match.id}`} target="_blank" underline="always">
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
