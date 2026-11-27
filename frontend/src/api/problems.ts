import { ApiError } from './client'

/** What to tell the owner when a change was not made. */
export function saveProblem(error: Error) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) {
      return 'Your session has ended. Open Troll Explorer in a new tab, sign in, then try again.'
    }
    if (error.status === 422 && typeof error.data?.detail !== 'string') {
      return 'Check the values entered, then try again.'
    }
    return error.message
  }
  return 'The server could not be reached. Try again.'
}
