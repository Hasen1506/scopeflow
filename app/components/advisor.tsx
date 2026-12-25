'use client';
// Who sees the AI Advisor, and the light way to open it. The chat itself (markdown, animation, templates)
// is a separate download that only starts for someone who can use it.
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth/client';

export type AdvisorPersona = 'wedding-planner' | 'rights-shield' | 'scope-coach';
export interface OpenAdvisorDetail {
  persona?: AdvisorPersona;
  mode?: 'editor' | 'events';
  prompt?: string;
  contextSummary?: string;
  collectionId?: string | null;
}

/** Pages where someone reads, signs, pays, checks a record or signs in: nothing may sit between them and that. */
const NO_ADVISOR = /^\/(review|cosign|pay|payment-return|auth|verify|oauth|onboarding|share)(\/|$)/;
export const advisorAllowedOn = (path: string | null) => !NO_ADVISOR.test(path ?? '/');
/** Whether to offer AI here: signed in, on a server that has an AI provider. */
export const useAdvisorAvailable = () => useAuth().user?.advisor === true;

export function openAdvisorDrawer(detail?: OpenAdvisorDetail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenAdvisorDetail>('termslock:open-advisor', { detail }));
}

const AdvisorChat = dynamic(() => import('./advisor-chat'), { ssr: false });
export default function Advisor() {
  const path = usePathname(), available = useAdvisorAvailable() && advisorAllowedOn(path);
  return available ? <AdvisorChat /> : null;
}
