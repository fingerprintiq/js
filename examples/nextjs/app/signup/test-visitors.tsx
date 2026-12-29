import Link from 'next/link';

const VISITORS = [
  { id: 'person', name: 'A person', result: 'The account opens' },
  { id: 'bot', name: 'A bot', answer: 'isBlocked', result: 'No account is made' },
  { id: 'challenge', name: 'A person your rule asks for proof', answer: 'needsProof', result: 'The account waits for the email link' },
  { id: 'down', name: 'A person whose ad blocker stops us', answer: 'needsProof', result: 'The account waits for the email link' },
];

export const testKey = (id: string) => `fiq_test_${VISITORS.some((visitor) => visitor.id === id) ? id : 'person'}`;

export function TestVisitors({ chosen }: { chosen: string }) {
  return (
    <nav aria-label="Test visitors">
      <h2>Send it as</h2>
      <ul>
        {VISITORS.map(({ id, name, answer, result }) => (
          <li key={id}>
            <Link href={`/signup?as=${id}`} aria-current={id === chosen ? 'true' : undefined}>{name}</Link>
            <span>{answer && <code>{answer}</code>} {result}</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
