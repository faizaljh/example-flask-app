"use client";

import { getAuthToken } from "@/lib/client-auth";

declare global {
  interface Window {
    __tdOriginalFetch?: typeof fetch;
    __tdFetchPatched?: boolean;
  }
}

const isApiPath = (input: RequestInfo | URL) => {
  if (typeof input === "string") {
    return input.startsWith("/api/");
  }

  if (input instanceof URL) {
    return input.pathname.startsWith("/api/");
  }

  if (typeof Request !== "undefined" && input instanceof Request) {
    const url = input.url.startsWith("http") ? new URL(input.url) : new URL(input.url, window.location.origin);
    return url.pathname.startsWith("/api/");
  }

  return false;
};

export default function AuthFetchProvider() {
  if (typeof window !== "undefined" && !window.__tdFetchPatched) {
    const originalFetch = window.fetch.bind(window);
    window.__tdOriginalFetch = originalFetch;

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!isApiPath(input)) {
        return originalFetch(input, init);
      }

      const token = getAuthToken();
      if (!token) {
        return originalFetch(input, init);
      }

      const headers = new Headers(init?.headers);
      if (!headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }

      return originalFetch(input, {
        ...init,
        headers,
      });
    };

    window.__tdFetchPatched = true;
  }

  return null;
}
