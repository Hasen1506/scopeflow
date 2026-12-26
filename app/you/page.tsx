import type {Metadata} from 'next';
import YouPage from '../look/you-page';

export const metadata: Metadata = {title: 'You — ContractLock', robots: {index: false, follow: false}};
export default function Page() { return <YouPage />; }
