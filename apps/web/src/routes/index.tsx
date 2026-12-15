import { DEFAULT_CATEGORIES, DEFAULT_TASKS } from '@entre-todos/domain';
import { createFileRoute } from '@tanstack/react-router';
import { ApiStatus } from '../components/api-status';

export const Route = createFileRoute('/')({
  component: HomePage,
});

const STEPS = [
  {
    title: 'Cada tarea pesa distinto',
    text: 'Barrer la sala no cuesta lo mismo que lavar los platos del almuerzo. Tú defines los puntos.',
  },
  {
    title: 'Cada quien según su capacidad',
    text: 'La meta familiar se reparte por capacidad: un niño de 6 años no carga lo mismo que un adulto.',
  },
  {
    title: 'Quien no cumple, paga',
    text: 'Si alguien no llega a su meta varias veces, le toca una penitencia de la lista familiar.',
  },
];

function HomePage() {
  return (
    <div className="space-y-12">
      <section className="rounded-3xl bg-brand-700 px-6 py-10 text-white sm:px-10 sm:py-14">
        <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-100">
          Las tareas de la casa
        </p>
        <h1 className="max-w-xl text-4xl font-extrabold leading-tight sm:text-5xl">
          Repartidas de forma justa, entre todos.
        </h1>
        <p className="mt-4 max-w-lg text-brand-100">
          Registra lo que hace cada miembro de la familia, también por quien no tiene celular, y
          mira quién está cumpliendo su parte.
        </p>
        <div className="mt-8">
          <ApiStatus />
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <article key={step.title} className="rounded-2xl bg-white p-6 shadow-sm">
            <span className="flex size-8 items-center justify-center rounded-full bg-sun/30 font-extrabold text-ink">
              {index + 1}
            </span>
            <h2 className="mt-4 text-lg font-bold">{step.title}</h2>
            <p className="mt-1 text-sm text-ink/75">{step.text}</p>
          </article>
        ))}
      </section>

      <section>
        <h2 className="text-2xl font-extrabold">Catálogo base</h2>
        <p className="mt-1 text-ink/75">
          Cada familia empieza con estas tareas y puede cambiar sus puntos o crear las suyas.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {DEFAULT_CATEGORIES.map((category) => (
            <div key={category.key} className="rounded-2xl bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 font-bold">
                <span aria-hidden>{category.icon}</span> {category.name}
              </h3>
              <ul className="mt-3 divide-y divide-ink/5">
                {DEFAULT_TASKS.filter((task) => task.categoryKey === category.key).map((task) => (
                  <li key={task.name} className="flex items-center justify-between py-2 text-sm">
                    <span>{task.name}</span>
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-bold text-brand-700">
                      {task.points} pts
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
