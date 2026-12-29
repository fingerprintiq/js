# Stop fake signups with Next.js

A signup form that refuses bots, asks for proof when you are not sure, and locks nobody out. It runs without an account.

```bash
npx create-next-app@latest my-app --example https://github.com/fingerprintiq/js/tree/main/examples/nextjs
cd my-app
npm run dev
```

Open [localhost:3000](http://localhost:3000), and send the form as a person, a bot, or somebody with an ad blocker.

| File | What it does |
|---|---|
| `app/signup/form.tsx` | Identifies the visitor when they send the form |
| `app/api/signup/route.ts` | Asks FingerprintIQ about that visit, and decides |
| `app/signup/test-visitors.tsx` | The list of test visitors. Delete it when you have your own keys |

## Use your own keys

```bash
npx @fingerprintiq/cli login
npx @fingerprintiq/cli init --file .env.local
```

Then make the account where `route.ts` says so. The [guide](https://docs.fingerprintiq.com/guides/nextjs) explains each part, and [this page](https://docs.fingerprintiq.com/guides/own-domain) gets you past ad blockers.
