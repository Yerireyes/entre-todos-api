import type { QueryClient } from '@tanstack/react-query';
import { Link, Outlet, createRootRouteWithContext } from '@tanstack/react-router';

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: () => <p className="py-20 text-center text-lg">Esta página no existe. 🧹</p>,
});

function RootLayout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <Link to="/" className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="" className="size-9" />
          <span className="text-xl font-extrabold tracking-tight text-brand-900">Entre Todos</span>
        </Link>
        <nav className="flex items-center gap-2 text-sm font-semibold">
          <Link
            to="/"
            className="rounded-full px-3 py-1.5 hover:bg-brand-50"
            activeProps={{ className: 'bg-brand-50 text-brand-700' }}
            activeOptions={{ exact: true }}
          >
            Inicio
          </Link>
          <Link
            to="/login"
            className="rounded-full bg-brand-700 px-4 py-1.5 text-white hover:bg-brand-900"
          >
            Entrar
          </Link>
        </nav>
      </header>
      <main className="flex-1 pb-16">
        <Outlet />
      </main>
    </div>
  );
}
