"use client";

import { useEffect, useState } from "react";

export default function FactDisplay() {
  const [fact, setFact] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/fact")
      .then((res) => res.json())
      .then((data) => setFact(data.fact))
      .catch(() => setError("Failed to fetch fact"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="flex flex-col p-2 items-center gap-4">
      <p className="text-white text-sm">Fun Fact</p>
      {loading ? (
        <p className="text-blue-400 text-sm">Loading...</p>
      ) : error ? (
        <p className="text-red-400 text-sm">{error}</p>
      ) : (
        <div className="h-24 overflow-y-auto w-full mb-6">
          <p className="text-white text-sm font-medium">{fact}</p>
        </div>
      )}
    </div>
  );
}
