'use client';

import { useActionState } from 'react';
import { useFingerprintIQ } from '@fingerprintiq/js/next';

export function SignupForm({ apiKey }: { apiKey: string }) {
  const { identify } = useFingerprintIQ({ apiKey, prepare: true });

  const [message, signUp, isSending] = useActionState(async (_: string, form: FormData) => {
    // An ad blocker may stop this. Send the form anyway, and the server asks for proof.
    const visitor = await identify({ complete: true }).catch(() => null);

    try {
      const response = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), requestId: visitor?.requestId }),
      });
      const answer: { message: string } = await response.json();
      return answer.message;
    } catch {
      return 'That did not work. Please try again.';
    }
  }, '');

  return (
    <form action={signUp}>
      <label>Email <input type="email" name="email" required /></label>
      <button disabled={isSending}>Sign up</button>
      <p role="status">{message}</p>
    </form>
  );
}
