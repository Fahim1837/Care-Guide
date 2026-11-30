import { useCallback, useEffect, type CSSProperties } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Navigate, Outlet, useNavigate } from 'react-router-dom'
import { authError, clearSession, getSessionToken } from '@/authentication/authenticationServices'
import { useWorkspaceProfile } from '@/authentication/useAuthentication'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { routes } from '@/lib/routes'
import WorkspaceSidebar from './WorkspaceSidebar'

function useLogout() {
  const client = useQueryClient()
  const navigate = useNavigate()

  return useCallback(() => {
    clearSession()
    void navigate(routes.login, { replace: true })
    client.clear()
  }, [client, navigate])
}

function Workspace({ token }: { token: string }) {
  const profile = useWorkspaceProfile(token)
  const logout = useLogout()

  const status = isAxiosError(profile.error) ? profile.error.response?.status : undefined
  const rejected = status === 401 || status === 403

  useEffect(() => {
    if (rejected) logout()
  }, [logout, rejected])

  if (rejected) return null

  return (
    <SidebarProvider className="workspace" style={{ '--sidebar-width': '14.5rem' } as CSSProperties}>
      <TooltipProvider>
        <WorkspaceSidebar displayName={profile.isSuccess ? profile.data.display_name : undefined} accountPending={profile.isPending} onLogout={logout} />
      </TooltipProvider>
      <SidebarInset className="min-w-0">
        <header className="relative flex h-14 items-center border-b px-4">
          <SidebarTrigger
            aria-label="Toggle sidebar"
            className="md:absolute md:left-0 md:z-20 md:-translate-x-1/2 md:rounded-full md:border-border md:bg-background md:shadow-sm"
          />
        </header>
        <div className="mx-auto w-full max-w-[90rem] p-4 sm:p-8 lg:p-12">
          {profile.isError ? (
            <div className="space-y-4">
              <p role="alert">
                {status === 404 ? 'The workspace profile endpoint is unavailable on the connected server.' : authError(profile.error)}
              </p>
              <Button onClick={() => void profile.refetch()} disabled={profile.isFetching}>Try again</Button>
            </div>
          ) : profile.isPending ? (
            <p role="status">Loading workspace...</p>
          ) : (
            <Outlet />
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default function PrivateLayout() {
  const token = getSessionToken()
  return token ? <Workspace token={token} /> : <Navigate to={routes.login} replace />
}
