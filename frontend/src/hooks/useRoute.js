import { useCallback, useEffect, useState } from "react";

function normalizePath(rawPath) {
  if (!rawPath) return "/";
  const trimmed = rawPath.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function useRoute() {
  const [path, setPath] = useState(() =>
    typeof window !== "undefined" ? normalizePath(window.location.pathname) : "/"
  );

  useEffect(() => {
    const onPopState = () => {
      setPath(normalizePath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((nextPath) => {
    const normalized = normalizePath(nextPath);
    if (normalizePath(window.location.pathname) !== normalized) {
      window.history.pushState({}, "", normalized);
    }
    setPath(normalized);
  }, []);

  return { path, navigate };
}
