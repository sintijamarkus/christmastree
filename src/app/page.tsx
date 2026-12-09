"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase, photoUrl, type Stats, type Tree } from "@/lib/supabase";
import { signInWithGoogle, useAuth } from "@/lib/useAuth";

type Phase = "loading" | "tree" | "empty" | "results" | "error";

export default function Home() {
  const { user, ready } = useAuth();
  const [phase, setPhase] = useState<Phase>("loading");
  const [tree, setTree] = useState<Tree | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false); // blocks double-clicks before React re-renders

  const loadTree = useCallback(async (prefer?: string | null) => {
    setPhase("loading");
    setError(null);
    setStats(null);
    const { data, error } = await getSupabase().rpc("next_tree", { p_prefer: prefer ?? null });
    if (error) {
      setError("Couldn't load a tree. Check your connection and try again.");
      setPhase("error");
      return;
    }
    const next = (data as Tree[])[0] ?? null;
    setTree(next);
    setPhase(next ? "tree" : "empty");
    // Keep the URL pointing at the shown tree (used to come back after Google sign-in).
    window.history.replaceState(null, "", next ? `/?tree=${next.id}` : "/");
  }, []);

  // Reload whenever the signed-in user changes (e.g. after returning from Google).
  useEffect(() => {
    if (!ready) return;
    const prefer = new URL(window.location.href).searchParams.get("tree");
    // Fetching a tree on load / sign-in is the intended use of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTree(prefer);
  }, [ready, user?.id, loadTree]);

  async function vote(stars: number) {
    if (!tree || submittingRef.current) return;
    if (!user) {
      await signInWithGoogle(`/?tree=${tree.id}`);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    const { data, error } = await getSupabase().rpc("rate_tree", { p_tree: tree.id, p_stars: stars });
    submittingRef.current = false;
    setSubmitting(false);
    const s = (data as Stats[] | null)?.[0];
    if (error || !s || s.my_stars == null) {
      setError(
        error?.message?.includes("own tree")
          ? "You can't rate your own tree."
          : "Your vote wasn't saved. Please tap a star again."
      );
      return;
    }
    setStats(s);
    setPhase("results");
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-3">
      {phase === "loading" && <p className="py-20 text-center text-gray-500">Finding a tree…</p>}

      {phase === "error" && (
        <div className="py-16 text-center">
          <p role="alert" className="mb-4 text-red-700">{error}</p>
          <button onClick={() => loadTree()} className="rounded bg-green-700 px-4 py-2 text-white">Try again</button>
        </div>
      )}

      {phase === "empty" && (
        <div className="py-16 text-center">
          <p className="mb-2 text-xl font-semibold">No trees to rate right now 🎄</p>
          <p className="mb-6 text-gray-600">
            {user ? "You've rated every tree from other people. Check back later!" : "Nobody has posted a tree yet."}
          </p>
          <Link href="/add" className="rounded bg-green-700 px-4 py-2 text-white">Add your tree</Link>
        </div>
      )}

      {(phase === "tree" || phase === "results") && tree && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl(tree.image_path)}
            alt={tree.title ? `Christmas tree: ${tree.title}` : "A Christmas tree"}
            className="max-h-[60vh] w-full rounded-lg bg-gray-100 object-contain"
          />
          {tree.title && <h1 className="text-center text-xl font-semibold break-words">{tree.title}</h1>}

          {phase === "tree" && (
            <div className="text-center">
              <p id="rate-label" className="mb-2 text-gray-700">
                {user ? "How good is this tree?" : "Tap a star to rate (you'll sign in with Google first)"}
              </p>
              <div role="group" aria-labelledby="rate-label" className="flex justify-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={submitting}
                    onClick={() => vote(n)}
                    aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    className="h-14 w-14 rounded-full text-4xl text-amber-400 hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-50"
                  >
                    ★
                  </button>
                ))}
              </div>
              {submitting && <p className="mt-2 text-gray-500">Saving your vote…</p>}
              {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
            </div>
          )}

          {phase === "results" && stats && (
            <div className="rounded-lg bg-green-50 p-4 text-center" aria-live="polite">
              <p className="text-gray-700">You gave {stats.my_stars} ★</p>
              <p className="text-3xl font-bold">
                {Number(stats.avg_stars).toFixed(1)} <span className="text-amber-400">★</span>
              </p>
              <p className="mb-4 text-gray-600">
                average from {stats.vote_count} vote{stats.vote_count === 1 ? "" : "s"}
              </p>
              <button onClick={() => loadTree()} className="w-full rounded bg-green-700 px-4 py-3 text-lg text-white">
                Next tree →
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
