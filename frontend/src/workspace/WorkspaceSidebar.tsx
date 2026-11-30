import { Files, FileText, Layers3, LogOut, UserRound, Monitor, Moon, Settings2, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { NavLink } from 'react-router-dom'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar,
} from '@/components/ui/sidebar'
import { routes } from '@/lib/routes'

const themes = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
]

function initials(displayName: string) {
  const words = displayName.trim().split(/\s+/)
  const letters = words.length === 1
    ? Array.from(words[0]).slice(0, 2).join('')
    : Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]
  return letters.toLocaleUpperCase()
}

export default function WorkspaceSidebar({ displayName, accountPending, onLogout }: {
  displayName?: string
  accountPending: boolean
  onLogout: () => void
}) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const { theme, setTheme } = useTheme()
  const accountLabel = displayName ?? (accountPending ? 'Loading account...' : 'Account unavailable')
  const expanded = state === 'expanded' || isMobile
  const navigation = [
    { path: routes.documents, label: 'Documents', Icon: Files },
    { path: routes.invoices, label: 'Invoices', Icon: FileText },
  ]

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pt-4">
        <div className="flex h-10 items-center gap-2 overflow-hidden">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <Layers3 className="size-4" aria-hidden="true" />
          </div>
          {expanded && <span className="whitespace-nowrap text-sm font-semibold">Ledger Intake</span>}
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="pt-4">
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <nav aria-label="Workspace">
            <SidebarMenu>
              {navigation.map(({ path, label, Icon }) => (
                <SidebarMenuItem key={path}>
                  <SidebarMenuButton
                    render={<NavLink to={path} aria-label={label} onClick={() => setOpenMobile(false)} />}
                    tooltip={label}
                    className="h-10 aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold"
                  >
                    <Icon aria-hidden="true" />
                    {expanded && <span>{label}</span>}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="pb-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <SidebarMenuButton render={<DropdownMenuTrigger />} aria-label="Theme settings" title="Theme settings">
                <Settings2 aria-hidden="true" />
                {expanded && <span>Theme settings</span>}
              </SidebarMenuButton>
              <DropdownMenuContent side="top" align="start">
                <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
                  {themes.map(({ value, label, Icon }) => (
                    <DropdownMenuRadioItem key={value} value={value}>
                      <Icon aria-hidden="true" />{label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton aria-label="Log out" tooltip="Log out" onClick={onLogout}>
              <LogOut aria-hidden="true" />
              {expanded && <span>Log out</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarSeparator className="mx-0 w-full" />
        <div className="flex h-9 min-w-0 items-center gap-2" title={accountLabel}>
          <Avatar className="size-8 shrink-0" aria-hidden="true">
            <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground">{displayName ? initials(displayName) : <UserRound className="size-4" />}</AvatarFallback>
          </Avatar>
          {expanded && <span className="truncate text-sm font-medium">{accountLabel}</span>}
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
