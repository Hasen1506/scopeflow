import type {Metadata} from 'next';
import MoneyPage from '../look/money-page';

export const metadata: Metadata = {title: 'Money — ContractLock', robots: {index: false, follow: false}};
export default function Page() { return <MoneyPage />; }
