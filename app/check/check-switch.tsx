'use client';
import dynamic from 'next/dynamic';
import {useNewLook} from '../components/slots/theme-switcher';
import {useAppLang} from '../components/app-lang-provider';
import ShieldClient from './shield-client';

const CheckPage = dynamic(() => import('../look/check-page'), {ssr: false, loading: () => <main className="shell" id="content" />});
/** One address, two looks, the same rules (lib/legal-shield.ts). The older page is in English only, so any other language gets the newer one in the older colours. */
export default function CheckSwitch() { const newLook = useNewLook(), {lang} = useAppLang(); return newLook || lang !== 'en' ? <CheckPage /> : <div className="old-look"><ShieldClient /></div>; }
