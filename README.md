# @fingerprintiq/js

[![npm](https://img.shields.io/npm/v/@fingerprintiq/js.svg)](https://www.npmjs.com/package/@fingerprintiq/js)
[![npm downloads](https://img.shields.io/npm/dm/@fingerprintiq/js.svg)](https://www.npmjs.com/package/@fingerprintiq/js)
[![bundle size](https://img.shields.io/bundlephobia/minzip/@fingerprintiq/js)](https://bundlephobia.com/package/@fingerprintiq/js)
[![license](https://img.shields.io/npm/l/@fingerprintiq/js.svg)](./LICENSE)

Know who is on your page: a returning visitor, a new one, or a bot. The SDK reads 32 browser signals, our edge adds what it sees of the connection, and you get a visitor ID with verdicts.

- **Docs**: [docs.fingerprintiq.com](https://docs.fingerprintiq.com)
- **SDK reference**: [docs.fingerprintiq.com/sdk/javascript](https://docs.fingerprintiq.com/sdk/javascript)
- **npm**: [npmjs.com/package/@fingerprintiq/js](https://www.npmjs.com/package/@fingerprintiq/js)
- **Issues**: [github.com/fingerprintiq/js/issues](https://github.com/fingerprintiq/js/issues)

## Install

```bash
npm install @fingerprintiq/js
# or
pnpm add @fingerprintiq/js
# or
yarn add @fingerprintiq/js
```

## Start from a finished app

A Next.js signup form that refuses bots and locks nobody out. It runs without an account:

```bash
npx create-next-app@latest my-app --example https://github.com/fingerprintiq/js/tree/main/examples/nextjs
```

## Quick Start

```typescript
import FingerprintIQ from '@fingerprintiq/js';

const fiq = new FingerprintIQ({ apiKey: 'fiq_live_...' });
const result = await fiq.identify();

console.log(result.visitorId);      // "iq_01abc..."
console.log(result.verdicts.bot.result); // false
```

Grab an API key from the [FingerprintIQ dashboard](https://fingerprintiq.com/dashboard) — the free plan includes 25,000 identifications a month.

## Framework Integrations

### React

```tsx
import { useFingerprintIQ } from '@fingerprintiq/js/react';

function Component() {
  const { result, loading, error } = useFingerprintIQ({ apiKey: 'fiq_live_...' });

  if (loading) return <p>Identifying…</p>;
  if (error) return <p>Error: {error.message}</p>;
  return <p>Visitor: {result?.visitorId}</p>;
}
```

### Next.js (App Router)

```tsx
'use client';
import { useFingerprintIQ } from '@fingerprintiq/js/next';

export function VisitorGate() {
  const { result } = useFingerprintIQ({ apiKey: 'fiq_live_...' });
  return <p>Visitor: {result?.visitorId}</p>;
}
```

### Vue 3

```vue
<script setup lang="ts">
import { useFingerprintIQ } from '@fingerprintiq/js/vue';

const { result, loading, error } = useFingerprintIQ({ apiKey: 'fiq_live_...' });
</script>

<template>
  <p v-if="loading">Identifying…</p>
  <p v-else-if="error">Error: {{ error.message }}</p>
  <p v-else>Visitor: {{ result?.visitorId }}</p>
</template>
```

Each subpath auto-calls `identify()` on mount. Pass `manual: true` to skip that and call `identify()` yourself when ready.

For a form, pass `prepare: true` instead (from version 0.10). The hook then reads the signals while the page is idle, sends us nothing, and waits for your call. With every signal, that takes about 0.2 seconds instead of 1.7:

```tsx
const { identify } = useFingerprintIQ({ apiKey: 'fiq_live_...', prepare: true });

// On submit. An ad blocker may stop it, so go on without an answer.
const visitor = await identify({ complete: true }).catch(() => null);
```

If you must ask the visitor first, pass `manual: true` and call the `prepare()` that the hook returns after they agree.

## What it reads

Canvas, graphics card, audio, fonts, voices, screen, system fonts, display settings, languages, time zone, browser features, wallet extensions, and signs of automation or tampering. [All 32 signals](https://docs.fingerprintiq.com/signals/overview). It never asks the visitor for a permission.

Our edge adds the TLS handshake, HTTP version, header order, network owner and round-trip time.

## Configuration

```typescript
const fiq = new FingerprintIQ({
  apiKey: 'fiq_live_...',     // Required
  endpoint: '/visit',         // A route on your own site, see docs.fingerprintiq.com/guides/own-domain (default: fingerprintiq.com)
  timeout: 5000,              // How long identify() may take in all, in ms (default: 5000)
  detectWallets: true,        // Detect crypto wallets (default: true)
  cache: { storage: 'sessionStorage', ttl: 3600 }, // Reuse the last response (default: off)
});
```

### Two requests

From version 0.7, `identify()` sends the fast signals and resolves with the answer. The slow ones, such as fonts and the first seconds of mouse and keyboard use, follow in a second request. It updates the event on our side and never changes the answer your page already has. To wait for everything, call `identify({ complete: true })`.

Before a decision, such as a signup, read ahead so that nobody waits:

```javascript
// When the form opens. Reads what it can while the page is idle, and sends us nothing.
fiq.prepare();

// When it is sent. About as quick as a normal call, with every signal.
const { requestId } = await fiq.identify({ complete: true });
```

Passwords, reset codes, sign-in tokens and email addresses in the page's address are removed before anything is sent.

The SDK works in short tasks, so it does not freeze your page. `pnpm bench` measures it.

### When a visitor leaves early

From version 0.6, the browser finishes sending an `identify()` call that has started, even if the visitor closes or leaves the page. Your page does not get the answer, but the visit is in your dashboard. Signals are collected first, so a visitor who leaves during that step is not recorded.

### What it stores in the browser

By default, nothing. `cache` stores the last response. `persistence: 'auto'` keeps a signed visitor token in localStorage and a first-party cookie, except where people must agree first, such as the EU and the UK. `'storage'` keeps it everywhere, for people who have agreed. `fiq.clearVisitorToken()` removes it. The IP address is stored on our side with each event. See [Privacy and GDPR](https://docs.fingerprintiq.com/guides/gdpr).

## Check it on your server

A visitor can change what their browser sends you. Send `requestId` to your server and look it up with your secret key:

```typescript
const res = await fetch(`https://fingerprintiq.com/v1/events/${requestId}`, {
  headers: { Authorization: `Bearer ${process.env.FINGERPRINTIQ_SECRET_KEY}` },
});
const event = await res.json();
```

## Response

`requestId`, `visitorId`, `visitCount`, `botProbability`, `suspectScore`, `confidence`, `verdicts`, `riskFactors`, `ip` and `ipLocation`. `confidence` says how much signal arrived. It is not the chance that the ID is right. Every field is in the [API reference](https://docs.fingerprintiq.com/api/identify).

## Sibling Packages

| Package | Purpose |
|---------|---------|
| [`@fingerprintiq/js`](https://www.npmjs.com/package/@fingerprintiq/js) | Browser fingerprinting (this package) |
| [`@fingerprintiq/server`](https://www.npmjs.com/package/@fingerprintiq/server) | Server-side caller classification (Hono, Express) |
| [`@fingerprintiq/pulse`](https://www.npmjs.com/package/@fingerprintiq/pulse) | CLI usage analytics and machine fingerprinting |
| [`fingerprintiq`](https://pypi.org/project/fingerprintiq/) (PyPI) | Python SDK — Identify, Sentinel, Pulse |

## Contributing

This repo is a **read-only public mirror**. The master copy lives in the private FingerprintIQ monorepo and is synced here on every push to `main`. Please [file issues](https://github.com/fingerprintiq/js/issues) rather than PRs.

## License

MIT
