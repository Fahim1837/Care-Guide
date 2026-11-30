import { useState } from 'react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { createQueryClient } from '@/lib/queryClients'
import type { createAppRouter } from '@/lib/routes'

export default function App({ router, queryClient }: {
  router: ReturnType<typeof createAppRouter>
  queryClient?: QueryClient
}) {
  const [client] = useState(() => queryClient ?? createQueryClient())

  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
