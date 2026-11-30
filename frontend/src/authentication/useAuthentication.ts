import { useMutation, useQuery } from '@tanstack/react-query'
import * as auth from './authenticationServices'

export const useSignIn = () => useMutation({ mutationFn: async (values: Parameters<typeof auth.signIn>[0]) => {
  auth.saveSession(await auth.signIn(values))
} })
export const useRegister = () => useMutation({ mutationFn: auth.register })
export const useVerifyEmail = () => useMutation({ mutationFn: auth.verifyEmail })
export const useResendCode = () => useMutation({ mutationFn: auth.resendCode })
export const useRecruiterCredentials = () => useMutation({ mutationFn: auth.getRecruiterCredentials })
export const useGoogleSignIn = () => useMutation({ mutationFn: async () => {
  auth.saveSession(await auth.completeGoogleSignIn())
} })
export const usePasswordReset = () => useMutation({ mutationFn: auth.requestPasswordReset })

export function useWorkspaceProfile(token: string) {
  return useQuery({
    queryKey: ['workspace-profile', token],
    queryFn: ({ signal }) => auth.getWorkspaceProfile(signal),
    retry: false,
  })
}
