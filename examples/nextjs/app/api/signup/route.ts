import { checkVisit } from '@fingerprintiq/server';

export async function POST(request: Request) {
  const { email, requestId }: { email: string; requestId?: string } = await request.json();

  const { visit, isBlocked, needsProof } = await checkVisit(requestId, {
    secretKey: process.env.FINGERPRINTIQ_SECRET_KEY!,
    use: 'signup',
  });
  if (isBlocked) {
    return Response.json({ message: 'We could not create this account.' }, { status: 403 });
  }

  // Create the account for `email` here. Then: if (visit) await linkVisit(visit.requestId, accountId, …)
  if (needsProof) {
    // Email them a link. The account stays closed until they open it.
    return Response.json({ message: 'Check your email to finish.' });
  }
  return Response.json({ message: 'Welcome!' });
}
