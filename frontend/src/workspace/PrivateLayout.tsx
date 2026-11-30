import { useCallback, useEffect, type CSSProperties, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { authError, clearSession, getSessionToken } from '@/authentication/authenticationServices'
import { useWorkspaceProfile } from '@/authentication/useAuthentication'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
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

function WorkspaceContent({ children }: { children: ReactNode }) {
  const { isMobile, openMobile } = useSidebar()
  return (
    <SidebarInset className="min-w-0 gap-2 px-3 pt-3 pb-6 sm:px-5 lg:px-6 lg:pt-5">
      {isMobile && <SidebarTrigger aria-label="Toggle sidebar" aria-expanded={openMobile} className="self-start" />}
      {children}
    </SidebarInset>
  )
}

function Workspace({ token }: { token: string }) {
  const profile = useWorkspaceProfile(token)
  const logout = useLogout()
  const { pathname } = useLocation()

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
      <WorkspaceContent>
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
          <div key={pathname} className="min-w-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
            <Outlet />
          </div>
        )}
      </WorkspaceContent>
    </SidebarProvider>
  )
}

export default function PrivateLayout() {
  const token = getSessionToken()
  return token ? <Workspace token={token} /> : <Navigate to={routes.login} replace />
}
