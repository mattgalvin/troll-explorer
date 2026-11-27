import { Alert, Anchor } from '@mantine/core'
import { Link } from 'react-router'
import { ApiError } from '../api/client'
import { saveProblem } from '../api/problems'

export function SaveFailure({
  error,
  title = 'Not saved',
}: {
  error: Error | null
  title?: string
}) {
  if (!error) return null
  const other = error instanceof ApiError ? error.data?.troll_id : undefined
  return (
    <Alert color="red" title={title}>
      {saveProblem(error)}{' '}
      {typeof other === 'number' && (
        <Anchor component={Link} to={`/trolls/${other}`} inherit>
          Open that troll
        </Anchor>
      )}
    </Alert>
  )
}
