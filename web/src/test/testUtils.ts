/**
 * Shared helpers for the jsdom component tests (no @testing-library/jest-dom
 * dependency — assertions use plain DOM/RTL matchers). Importing this module
 * registers the RTL cleanup hook.
 */
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

/** json() fetch mock: handler receives the request URL string. */
export function mockFetch(handler: (url: string) => unknown | Promise<unknown>) {
  return mockFetchRaw(async (url) => ({ status: 200, body: await handler(url) }));
}

export interface MockResponse {
  status: number;
  body: unknown;
}

/** Full-control fetch mock: the handler decides status and body per request. */
export function mockFetchRaw(handler: (url: string) => MockResponse | Promise<MockResponse>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const { status, body } = await handler(String(input));
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => body,
      text: async () => JSON.stringify(body),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Fail every fetch with a network-level error (服务不可达 scenarios). */
export function mockFetchNetworkFailure() {
  const fetchMock = vi.fn(async () => {
    throw new TypeError('fetch failed');
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/**
 * Pin the `lg` breakpoint for the responsive App shell. jsdom implements
 * `matchMedia` against its default 1024px viewport (which *matches*
 * `min-width: 64rem`), so tests that exercise the mobile drawer must pin the
 * viewport mode explicitly.
 */
export function stubMatchMedia(matches: boolean) {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const queryList = {
    matches,
    media: '(min-width: 64rem)',
    onchange: null,
    addEventListener(type: string, listener: (event: { matches: boolean }) => void) {
      if (type === 'change') listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: { matches: boolean }) => void) {
      if (type === 'change') listeners.delete(listener);
    },
    addListener(listener: (event: { matches: boolean }) => void) {
      listeners.add(listener);
    },
    removeListener(listener: (event: { matches: boolean }) => void) {
      listeners.delete(listener);
    },
    dispatchEvent() {
      return false;
    },
  };
  const stub = vi.fn(() => queryList);
  vi.stubGlobal('matchMedia', stub);
  return {
    queryList,
    /** Simulate crossing the breakpoint in either direction. */
    change(next: boolean) {
      queryList.matches = next;
      for (const listener of listeners) listener({ matches: next, media: queryList.media } as MediaQueryListEvent);
    },
    stub,
  };
}

/** Return a non-2xx JSON error response. */
export function mockFetchError(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => ({
    ok: false,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

interface StubRecord {
  callback: IntersectionObserverCallback;
  elements: Element[];
}

const stubbed: StubRecord[] = [];

class IntersectionObserverStub implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin = '';
  readonly thresholds: ReadonlyArray<number> = [];
  private readonly record: StubRecord;

  constructor(callback: IntersectionObserverCallback) {
    this.record = { callback, elements: [] };
    stubbed.push(this.record);
  }

  observe(element: Element): void {
    this.record.elements.push(element);
  }

  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

/**
 * Install an IntersectionObserver stub. `trigger()` simulates the sentinel
 * scrolling into view — jsdom has no layout, so tests drive it explicitly
 * (this is what the real browser does automatically, AC-F3.6).
 */
export function installIntersectionObserverStub() {
  stubbed.length = 0;
  vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
  return {
    trigger(isIntersecting = true) {
      for (const record of stubbed) {
        const entries = record.elements.map(
          (target) =>
            ({
              isIntersecting,
              target,
            }) as IntersectionObserverEntry,
        );
        if (entries.length > 0) record.callback(entries, this as unknown as IntersectionObserver);
      }
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
