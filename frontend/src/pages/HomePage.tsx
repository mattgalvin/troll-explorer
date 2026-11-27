import { Alert, Button, Stack, Text, Title } from '@mantine/core'
import { Link, useSearchParams } from 'react-router'
import type { Account } from '../api/account'

const problems: Record<string, string> = {
  not_allowed: 'That Google account is not allowed to sign in here.',
  cancelled: 'Sign-in was cancelled.',
  expired: 'The sign-in took too long or was already used. Try again.',
  failed: 'Google sign-in failed. Try again.',
  not_configured: 'Google sign-in is not set up yet. See the README.',
}

export function HomePage({ account }: { account: Account | null }) {
  const [params] = useSearchParams()
  const problem = problems[params.get('error') ?? '']

  return (
    <Stack align="flex-start">
      <Title order={1}>
        {account ? `Welcome${account.display_name ? `, ${account.display_name}` : ''}` : 'Welcome'}
      </Title>
      {account ? (
        <>
          <Text>You are signed in as {account.email}.</Text>
          <Button component={Link} to="/lightroom">
            Browse Lightroom
          </Button>
        </>
      ) : (
        <>
          {problem && (
            <Alert color="red" title="Not signed in">
              {problem}
            </Alert>
          )}
          <Text>Sign in to document troll visits.</Text>
          {/* A full page load: the server redirects to Google */}
          <Button component="a" href="/auth/google/start">
            Sign in with Google
          </Button>
        </>
      )}
    </Stack>
  )
}
