import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/login')({
  component: LoginPage,
});

/** Pantalla provisional: el módulo de autenticación es la siguiente fase del MVP. */
function LoginPage() {
  return (
    <div className="mx-auto mt-10 max-w-sm rounded-3xl bg-white p-8 shadow-sm">
      <h1 className="text-2xl font-extrabold">Entrar</h1>
      <p className="mt-1 text-sm text-ink/75">Pronto podrás entrar con tu correo o con Google.</p>
      <form className="mt-6 space-y-4" onSubmit={(event) => event.preventDefault()}>
        <label className="block text-sm font-semibold">
          Correo
          <input
            type="email"
            autoComplete="email"
            disabled
            className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
          />
        </label>
        <label className="block text-sm font-semibold">
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            disabled
            className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
          />
        </label>
        <button
          type="submit"
          disabled
          className="w-full rounded-xl bg-brand-700 py-2.5 font-bold text-white opacity-60"
        >
          Próximamente
        </button>
      </form>
    </div>
  );
}
