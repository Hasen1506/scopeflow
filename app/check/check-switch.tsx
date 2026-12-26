'use client';
import dynamic from 'next/dynamic';
import {useNewLook} from '../components/slots/theme-switcher';
import ShieldClient from './shield-client';

const CheckPage = dynamic(() => import('../look/check-page'), {ssr: false, loading: () => <main className="shell" id="content" />});
/** One address, two looks, the same rules (lib/legal-shield.ts). */
export default function CheckSwitch() { return useNewLook() ? <CheckPage /> : <div className="old-look"><ShieldClient /></div>; }
