import {SENDER_LOOK_SCRIPT} from '@/lib/theme';
import {senderUsesNewLook} from '@/lib/sender-look';

/** First thing on a client's page: the look of the person who sent it, set before anything is painted. */
export async function SenderLook({token, link}: {token: string; link?: 'review' | 'cosign'}) {
  return await senderUsesNewLook(token, link) ? <script dangerouslySetInnerHTML={{__html: SENDER_LOOK_SCRIPT}} /> : null;
}
