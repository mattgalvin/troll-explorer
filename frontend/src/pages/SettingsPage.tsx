import { Button, Stack, Text, TextInput, Title } from '@mantine/core'
import { useForm } from '@mantine/form'
import { type Account, useSaveDisplayName } from '../api/account'

export function SettingsPage({ account }: { account: Account }) {
  const save = useSaveDisplayName(account)
  const form = useForm({
    initialValues: { displayName: account.display_name ?? '' },
    validate: {
      displayName: (value) => (value.trim().length > 80 ? 'Use 80 characters or fewer' : null),
    },
  })

  return (
    <Stack maw={480}>
      <Title order={1}>Settings</Title>
      <form
        onSubmit={form.onSubmit(({ displayName }) =>
          save.mutate(displayName, {
            onSuccess: (saved) => {
              // Show the name as the server stored it, and treat that as unchanged
              const values = { displayName: saved.display_name ?? '' }
              form.setValues(values)
              form.resetDirty(values)
            },
          }),
        )}
      >
        <Stack align="flex-start">
          <TextInput
            label="Public display name"
            description="Shown in the public gallery. Your email address is never shown there."
            w="100%"
            {...form.getInputProps('displayName')}
          />
          <Button type="submit" loading={save.isPending}>
            Save
          </Button>
          <Text role="status" c={save.isError ? 'red' : 'green'} size="sm">
            {save.isSuccess && !form.isDirty() && 'Saved'}
            {save.isError && 'The name was not saved. Try again.'}
          </Text>
        </Stack>
      </form>
    </Stack>
  )
}
