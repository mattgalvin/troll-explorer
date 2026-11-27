import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { SaveFailure } from './SaveFailure'

interface Props {
  /** The button that asks, such as "Delete visit" */
  label: string
  explanation: string
  pending: boolean
  error: Error | null
  onConfirm: () => void
}

export function ConfirmDelete({ label, explanation, pending, error, onConfirm }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button color="red" variant="outline" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal
        opened={open}
        onClose={() => setOpen(false)}
        title={`${label}?`}
        closeButtonProps={{ 'aria-label': 'Close' }}
      >
        <Stack>
          <Text>{explanation}</Text>
          <SaveFailure error={error} title="Not deleted" />
          <Group>
            <Button color="red" loading={pending} onClick={onConfirm}>
              Yes, delete
            </Button>
            <Button variant="default" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}
