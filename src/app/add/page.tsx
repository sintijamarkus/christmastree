"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ALLOWED_TYPES, BUCKET, MAX_BYTES, MAX_TITLE, getSupabase } from "@/lib/supabase";
import { signInWithGoogle, useAuth } from "@/lib/useAuth";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function fileProblem(file: File | null): string | null {
  if (!file) return "Choose a photo of your tree.";
  if (!ALLOWED_TYPES.includes(file.type)) return "Use a JPEG, PNG or WebP photo.";
  if (file.size > MAX_BYTES) return `That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`;
  return null;
}

export default function AddTree() {
  const { user, ready } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Revoke the old preview URL when it changes or the page closes.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (!ready) return <main className="p-6 text-center text-gray-500">Loading…</main>;
  if (!user) {
    return (
      <main className="mx-auto max-w-xl p-6 text-center">
        <p className="mb-4">Sign in to add your Christmas tree.</p>
        <button onClick={() => signInWithGoogle("/add")} className="rounded bg-green-700 px-4 py-2 text-white">
          Continue with Google
        </button>
      </main>
    );
  }

  const titleTooLong = title.trim().length > MAX_TITLE;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = fileProblem(file) ?? (titleTooLong ? `Title must be ${MAX_TITLE} characters or fewer.` : null);
    if (problem) return setError(problem);

    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const path = `${user!.id}/${crypto.randomUUID()}.${EXT[file!.type]}`;

    // 1) Upload the photo. Storage enforces type + 5 MB on the server too.
    const up = await supabase.storage.from(BUCKET).upload(path, file!, { contentType: file!.type, upsert: false });
    if (up.error) {
      setBusy(false);
      return setError(`Upload failed: ${up.error.message}. Nothing was saved, so you can try again.`);
    }

    // 2) Create the post. If that fails, remove the photo so there's no half-made post.
    const ins = await supabase.from("trees").insert({ image_path: path, title: title.trim() || null });
    if (ins.error) {
      await supabase.storage.from(BUCKET).remove([path]);
      setBusy(false);
      return setError(`Saving failed: ${ins.error.message}. Nothing was saved, so you can try again.`);
    }

    setBusy(false);
    setDone(true);
    setFile(null);
    setPreview(null);
    setTitle("");
    if (inputRef.current) inputRef.current.value = "";
  }

  if (done) {
    return (
      <main className="mx-auto max-w-xl p-6 text-center">
        <p role="status" className="mb-4 text-xl font-semibold text-green-800">🎉 Your tree is posted!</p>
        <div className="flex justify-center gap-2">
          <button onClick={() => setDone(false)} className="rounded bg-green-700 px-4 py-2 text-white">Add another</button>
          <Link href="/my-trees" className="rounded border border-green-700 px-4 py-2 text-green-800">My Trees</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-xl p-3">
      <h1 className="mb-3 text-2xl font-bold">Add a tree</h1>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Photo (JPEG, PNG or WebP, max 5 MB)</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setPreview(f ? URL.createObjectURL(f) : null);
              setError(f ? fileProblem(f) : null);
            }}
            className="rounded border p-2"
          />
        </label>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Preview of your tree" className="max-h-80 w-full rounded object-contain bg-gray-100" />
        )}
        <label className="flex flex-col gap-1">
          <span className="font-medium">Title (optional)</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Grandma's living-room fir"
            aria-invalid={titleTooLong}
            aria-describedby="title-count"
            className="rounded border p-2"
          />
          <span id="title-count" className={`text-sm ${titleTooLong ? "text-red-700" : "text-gray-500"}`}>
            {title.trim().length}/{MAX_TITLE}
            {titleTooLong && ": too long"}
          </span>
        </label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-green-700 px-4 py-3 text-lg text-white disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Post tree"}
        </button>
      </form>
    </main>
  );
}
