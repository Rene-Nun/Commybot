'use client';

import { useEffect, useState } from 'react';

type Stats = { users: number; generations: number; downloads: number; pro: number };

export default function AdminPage() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    fetch('/api/analytics')
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {});
  }, []);

  return (
    <main className="min-h-screen bg-white text-black antialiased">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <h1 className="mb-8 font-serif text-3xl">Analítica</h1>
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-lg border border-neutral-200 p-6">
            <p className="text-3xl font-bold">{stats?.users ?? '—'}</p>
            <p className="mt-1 text-xs text-neutral-500">Usuarios</p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-6">
            <p className="text-3xl font-bold">{stats?.generations ?? '—'}</p>
            <p className="mt-1 text-xs text-neutral-500">Diseños generados</p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-6">
            <p className="text-3xl font-bold">{stats?.downloads ?? '—'}</p>
            <p className="mt-1 text-xs text-neutral-500">Descargas</p>
          </div>
          <div className="rounded-lg border border-neutral-200 p-6">
            <p className="text-3xl font-bold">{stats?.pro ?? '—'}</p>
            <p className="mt-1 text-xs text-neutral-500">Suscriptores Pro</p>
          </div>
        </div>
      </div>
    </main>
  );
}