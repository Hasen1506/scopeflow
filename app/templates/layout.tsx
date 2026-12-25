import type {Metadata} from 'next';

// The page itself is a client component, so its <title> is set here.
export const metadata: Metadata = {title: 'Templates — ContractLock', description: 'Free agreement templates for client work, rentals, weddings, repairs and movers. Start from one, set your price, and send a link the other side can agree to.'};
export default function Layout({children}: {children: React.ReactNode}) { return children; }
