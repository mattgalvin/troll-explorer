import { Anchor, Button, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { useForm } from '@mantine/form'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { useDeleteVisit, useUpdateVisit, useVisit, type VisitPage } from '../api/trolls'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { dateRule } from '../components/formValues'
import { PhotoEditor } from '../components/PhotoEditor'
import { PublishControls } from '../components/PublishControls'
import { SaveFailure } from '../components/SaveFailure'
import { DateInput, StoryInputs } from '../components/TrollInputs'

function Details({ visit }: { visit: VisitPage }) {
  const save = useUpdateVisit(visit.id)
  const form = useForm({
    initialValues: {
      visit_date: visit.visit_date,
      title: visit.title ?? '',
      story: visit.story ?? '',
    },
    validate: { visit_date: dateRule },
  })
  return (
    <form
      noValidate
      onSubmit={form.onSubmit((values) =>
        save.mutate(values, { onSuccess: () => form.resetDirty(values) }),
      )}
    >
      <Stack>
        <DateInput form={form} />
        <StoryInputs form={form} />
        <SaveFailure error={save.error} />
        <Group>
          <Button type="submit" loading={save.isPending}>
            Save details
          </Button>
          <Text role="status" size="sm">
            {save.isSuccess && !form.isDirty() ? 'Details saved' : ''}
          </Text>
        </Group>
      </Stack>
    </form>
  )
}

export function EditVisitPage() {
  const { visitId = '' } = useParams()
  const navigate = useNavigate()
  const query = useVisit(visitId)
  const remove = useDeleteVisit(visitId)

  if (query.isPending) return <Loader aria-label="Loading the visit" />
  // A visit deleted elsewhere may still be in the cache
  const deleted = query.error instanceof ApiError && query.error.status === 404
  if (!query.data || deleted) return <Text role="alert">The visit could not be loaded.</Text>
  const visit = query.data

  return (
    <Stack>
      <Anchor component={Link} to={`/trolls/${visit.troll_id}`}>
        Back to the troll
      </Anchor>
      <Title order={1}>Edit visit: {visit.troll_name}</Title>
      <PublishControls visitId={visit.id} state={visit.state} photoCount={visit.photos.length} />
      <Details key={visit.id} visit={visit} />
      <PhotoEditor key={`${visit.id}/${visit.album_id}`} visit={visit} />
      <Title order={2}>Album and deletion</Title>
      <Group>
        <Button component={Link} to={`/visits/${visit.id}/album`} variant="default">
          Change album
        </Button>
        <ConfirmDelete
          label="Delete visit"
          explanation="The story and photo selection are removed. The troll stays on your map as unvisited. Nothing in Lightroom changes."
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(undefined, {
              onSuccess: () => void navigate(`/trolls/${visit.troll_id}`),
            })
          }
        />
      </Group>
    </Stack>
  )
}
