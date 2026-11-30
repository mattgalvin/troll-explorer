import { Alert } from '@mantine/core'
import { useSearchParams } from 'react-router'

const problems: Record<string, string> = {
  not_allowed: 'That Google account is not allowed to sign in here.',
  cancelled: 'Sign-in was cancelled.',
  expired: 'The sign-in took too long or was already used. Try again.',
  failed: 'Google sign-in failed. Try again.',
  not_configured: 'Google sign-in is not set up yet. See the README.',
}

/** Why the server sent the visitor back here without signing them in. */
export function SignInProblem() {
  const [params] = useSearchParams()
  const code = params.get('error') ?? ''
  if (!Object.hasOwn(problems, code)) return null
  return (
    <Alert color="red" title="Not signed in">
      {problems[code]}
    </Alert>
  )
}
