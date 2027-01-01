import {w} from '@/app/page-words';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Header, Vignette } from '@/app/ui';
import { safeReturnPath } from '@/lib/origin';
import AuthForm from './auth-form';

export const dynamic = 'force-dynamic';
const paths = ['sign-in', 'sign-up', 'forgot-password', 'confirm-email'] as const;
type Path = (typeof paths)[number];
const titles: Record<string, string> = {
  'sign-in': 'Sign in',
  'sign-up': 'Create an account',
  'forgot-password': 'Reset your password',
  'confirm-email': 'Confirm your email',
};

export async function generateMetadata({ params }: { params: Promise<{ path: string }> }): Promise<Metadata> {
  const { path } = await params;
  return { title: `${titles[path] ?? 'Page not found'} — ContractLock` };
}

export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ path: string }>;
  searchParams: Promise<{ return_to?: string; confirmed?: string }>;
}) {
  const { path } = await params;
  if (!paths.includes(path as Path)) notFound();
  const query = await searchParams;
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="auth-layout">
        <section className="editor">
          <AuthForm
            key={path}
            mode={path as Path}
            returnTo={typeof query.return_to === 'string' && query.return_to ? safeReturnPath(query.return_to) : null}
            confirmed={query.confirmed === '1'}
          />
        </section>
        <aside className="auth-aside" aria-hidden="true">
          <Vignette />
          <p className="tagline">{w('Write the scope once. Let the record do the remembering.')}</p>
        </aside>
      </main>
    </>
  );
}
