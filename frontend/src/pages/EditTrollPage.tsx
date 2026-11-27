import { Anchor, Button, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { useForm } from '@mantine/form'
import { Link, useNavigate, useParams } from 'react-router'
import { type Troll, useTroll, useUpdateTroll } from '../api/trolls'
import { toTrollFields, trollRules, trollValues } from '../components/formValues'
import { SaveFailure } from '../components/SaveFailure'
import { AboutInputs, LocationInputs, NameInput } from '../components/TrollInputs'

function EditForm({ troll }: { troll: Troll }) {
  const navigate = useNavigate()
  const save = useUpdateTroll(troll.id)
  const form = useForm({ initialValues: trollValues(troll), validate: trollRules })
  return (
    <form
      noValidate
      onSubmit={form.onSubmit((values) =>
        save.mutate(toTrollFields(values), {
          onSuccess: () => void navigate(`/trolls/${troll.id}`),
        }),
      )}
    >
      <Stack>
        <NameInput form={form} />
        <LocationInputs form={form} />
        <AboutInputs form={form} />
        <SaveFailure error={save.error} />
        <Group>
          <Button type="submit" loading={save.isPending}>
            Save troll
          </Button>
          <Button component={Link} to={`/trolls/${troll.id}`} variant="default">
            Cancel
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

export function EditTrollPage() {
  const { trollId = '' } = useParams()
  const query = useTroll(trollId)

  if (query.isPending) return <Loader aria-label="Loading the troll" />
  if (!query.data) return <Text role="alert">The troll could not be loaded.</Text>
  return (
    <Stack>
      <Anchor component={Link} to={`/trolls/${query.data.id}`}>
        Back to the troll
      </Anchor>
      <Title order={1}>Edit troll</Title>
      <EditForm key={query.data.id} troll={query.data} />
    </Stack>
  )
}
