import { Files, FileText, Layers3, LogOut, UserRound, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar'
import { routes } from '@/lib/routes'

const appearances = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
]

const colorThemes = ['Green', 'Blue', 'Grey', 'Orange']
const colorThemeKey = 'care-guide.color-theme'

function readColorTheme() {
  try {
    const stored = localStorage.getItem(colorThemeKey)
    return colorThemes.find((label) => label.toLowerCase() === stored)?.toLowerCase() ?? 'green'
  } catch {
    return 'green'
  }
}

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
  const [colorTheme, setColorTheme] = useState(readColorTheme)
  const AppearanceIcon = appearances.find(({ value }) => value === theme)?.Icon ?? Monitor

  useEffect(() => {
    document.documentElement.dataset.colorTheme = colorTheme
    try {
      localStorage.setItem(colorThemeKey, colorTheme)
    } catch {
      // The selected palette still applies when browser storage is unavailable.
    }
  }, [colorTheme])

  const accountLabel = displayName ?? (accountPending ? 'Loading account...' : 'Account unavailable')
  const expanded = state === 'expanded' || isMobile
  const navigation = [
    { path: routes.documents, label: 'Documents', Icon: Files },
    { path: routes.invoices, label: 'Invoices', Icon: FileText },
  ]

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pt-4">
        <div className="flex h-10 items-center gap-2">
          {expanded && (
            <>
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <Layers3 className="size-4" aria-hidden="true" />
              </div>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">Ledger Intake</span>
            </>
          )}
          {!isMobile && (
            <SidebarTrigger aria-label="Toggle sidebar" aria-expanded={expanded}
              className="mx-auto text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
          )}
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
              <SidebarMenuButton render={<DropdownMenuTrigger />} aria-label="Theme Settings" title="Theme Settings">
                <Palette aria-hidden="true" />
                {expanded && <span>Theme Settings</span>}
              </SidebarMenuButton>
              <DropdownMenuContent side="top" align="start">
                <DropdownMenuRadioGroup value={colorTheme} onValueChange={setColorTheme}>
                  {colorThemes.map((label) => (
                    <DropdownMenuRadioItem key={label} value={label.toLowerCase()} closeOnClick>
                      <span className="theme-swatch size-3 shrink-0 rounded-full" data-color-theme={label.toLowerCase()} aria-hidden="true" />
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <DropdownMenu>
              <SidebarMenuButton render={<DropdownMenuTrigger />} aria-label="Appearance" title="Appearance">
                <AppearanceIcon aria-hidden="true" />
                {expanded && <span>Appearance</span>}
              </SidebarMenuButton>
              <DropdownMenuContent side="top" align="start">
                <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
                  {appearances.map(({ value, label, Icon }) => (
                    <DropdownMenuRadioItem key={value} value={value} closeOnClick>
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
