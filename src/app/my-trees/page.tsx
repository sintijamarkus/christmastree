"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BUCKET, getSupabase, photoUrl, type Stats, type Tree } from "@/lib/supabase";
import { signInWithGoogle, useAuth } from "@/lib/useAuth";

type MyTree = Tree & { stats?: Stats };

export default function MyTrees() {
  const { user, ready } = useAuth();
  const [trees, setTrees] = useState<MyTree[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [orphanPhotos, setOrphanPhotos] = useState<string[]>([]);

  const load = useCallback(async (uid: string) => {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("trees")
      .select("id, title, image_path")
      .eq("owner_id", uid)
      .order("created_at", { ascending: false });
    if (error) return setError("Couldn't load your trees. Please refresh.");
    const withStats = await Promise.all(
      (data as Tree[]).map(async (t) => {
        const { data: s } = await supabase.rpc("tree_stats", { p_tree: t.id });
        return { ...t, stats: (s as Stats[] | null)?.[0] };
      })
    );
    setTrees(withStats);
  }, []);

  useEffect(() => {
    // Fetching data when the user signs in is the intended use of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) load(user.id);
  }, [user, load]);

  async function removePhoto(path: string) {
    const { error } = await getSupabase().storage.from(BUCKET).remove([path]);
    if (error) {
      setOrphanPhotos((p) => (p.includes(path) ? p : [...p, path]));
      return false;
    }
    setOrphanPhotos((p) => p.filter((x) => x !== path));
    return true;
  }

  async function del(t: MyTree) {
    if (deleting) return;
    if (!window.confirm(`Delete ${t.title ? `"${t.title}"` : "this tree"}? Its photo and all its ratings will be removed.`)) return;
    setDeleting(t.id);
    setError(null);
    setMessage(null);
    // 1) Delete the post (ratings are removed by ON DELETE CASCADE). RLS: owner only.
    const { data, error } = await getSupabase().from("trees").delete().eq("id", t.id).select("image_path");
    if (error || !data?.length) {
      setDeleting(null);
      return setError("Delete failed. Nothing was removed, so you can try again.");
    }
    // 2) Delete the photo. If this fails, offer a retry.
    const ok = await removePhoto(t.image_path);
    setDeleting(null);
    setMessage(ok ? "Tree deleted." : "Tree deleted, but its photo couldn't be removed. Tap “Retry photo cleanup”.");
    if (user) load(user.id);
  }

  if (!ready) return <main className="p-6 text-center text-gray-500">Loading…</main>;
  if (!user) {
    return (
      <main className="mx-auto max-w-xl p-6 text-center">
        <p className="mb-4">Sign in to see your trees.</p>
        <button onClick={() => signInWithGoogle("/my-trees")} className="rounded bg-green-700 px-4 py-2 text-white">
          Continue with Google
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-xl p-3">
      <h1 className="mb-3 text-2xl font-bold">My Trees</h1>
      {message && <p role="status" className="mb-3 rounded bg-green-50 p-2 text-green-800">{message}</p>}
      {error && <p role="alert" className="mb-3 text-red-700">{error}</p>}
      {orphanPhotos.length > 0 && (
        <button
          onClick={async () => {
            const results = await Promise.all(orphanPhotos.map(removePhoto));
            setMessage(results.every(Boolean) ? "Photo cleanup done." : "Photo cleanup still failing. Try again later.");
          }}
          className="mb-3 rounded border border-red-700 px-3 py-2 text-red-700"
        >
          Retry photo cleanup
        </button>
      )}
      {trees === null && !error && <p className="text-gray-500">Loading your trees…</p>}
      {trees?.length === 0 && (
        <p>
          You haven&apos;t posted a tree yet. <Link href="/add" className="text-green-800 underline">Add one</Link>
        </p>
      )}
      <ul className="grid grid-cols-2 gap-3">
        {trees?.map((t) => (
          <li key={t.id} className="flex flex-col overflow-hidden rounded-lg border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(t.image_path)} alt={t.title ?? "My tree"} className="aspect-square w-full bg-gray-100 object-cover" />
            <div className="flex flex-1 flex-col gap-1 p-2">
              <p className="truncate font-medium">{t.title || "Untitled"}</p>
              <p className="text-sm text-gray-600">
                {t.stats && t.stats.vote_count > 0
                  ? `${Number(t.stats.avg_stars).toFixed(1)} ★ · ${t.stats.vote_count} vote${t.stats.vote_count === 1 ? "" : "s"}`
                  : "No votes yet"}
              </p>
              <button
                onClick={() => del(t)}
                disabled={deleting !== null}
                className="mt-auto rounded border border-red-700 px-2 py-1 text-sm text-red-700 disabled:opacity-50"
              >
                {deleting === t.id ? "Deleting…" : "Delete"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
