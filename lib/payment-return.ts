/** UX-01: what the client reads on coming back from a payment page. Only a cancelled one is said to be cancelled: "pending" was paid and waits for the provider. */
export const paymentReturned = (param: string): 'ok' | 'cancel' => param === 'cancel' ? 'cancel' : 'ok';
