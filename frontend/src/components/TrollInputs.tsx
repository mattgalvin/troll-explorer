/* eslint-disable @typescript-eslint/no-explicit-any -- these inputs belong to larger forms */
import {
  Group,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import type { UseFormReturnType } from '@mantine/form'
import { LocationMap } from './LocationMap'

type Form = UseFormReturnType<any>

export function NameInput({ form }: { form: Form }) {
  return (
    <TextInput label="Troll name" withAsterisk maxLength={120} {...form.getInputProps('name')} />
  )
}

export function LocationInputs({ form }: { form: Form }) {
  const { latitude, longitude } = form.values
  const point =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
      ? { latitude, longitude }
      : null

  return (
    <Stack>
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
    </Stack>
  )
}

export function AboutInputs({ form }: { form: Form }) {
  return (
    <Stack>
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
    </Stack>
  )
}

export function DateInput({ form }: { form: Form }) {
  return (
    <TextInput
      type="date"
      label="Visit date"
      withAsterisk
      maw={220}
      {...form.getInputProps('visit_date')}
    />
  )
}

export function StoryInputs({ form }: { form: Form }) {
  return (
    <>
      <TextInput label="Visit title" maxLength={200} {...form.getInputProps('title')} />
      <Textarea
        label="Story"
        description="About your visit. Markdown formatting works."
        autosize
        minRows={5}
        maxLength={20000}
        {...form.getInputProps('story')}
      />
    </>
  )
}
