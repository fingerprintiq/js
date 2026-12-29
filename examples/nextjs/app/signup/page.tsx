import { Suspense } from 'react';
import { SignupForm } from './form';
import { TestVisitors, testKey } from './test-visitors';

type Props = { searchParams: Promise<{ as?: string }> };

export default function SignupPage({ searchParams }: Props) {
  return (
    <>
      <h1>Sign up</h1>
      <Suspense><FormWithKey searchParams={searchParams} /></Suspense>
    </>
  );
}

async function FormWithKey({ searchParams }: Props) {
  const { as = 'person' } = await searchParams; // also makes Next.js read the key when the page is opened
  const ownKey = process.env.FINGERPRINTIQ_PUBLIC_KEY!;
  if (!ownKey.startsWith('fiq_test_')) return <SignupForm apiKey={ownKey} />;

  // Only with a test key. With your own key you can delete this and test-visitors.tsx.
  return (
    <>
      <SignupForm key={as} apiKey={testKey(as)} />
      <TestVisitors chosen={as} />
    </>
  );
}
