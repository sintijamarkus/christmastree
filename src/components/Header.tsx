"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signInWithGoogle, signOut, useAuth } from "@/lib/useAuth";

const links = [
  { href: "/", label: "Rate" },
  { href: "/add", label: "Add a tree" },
  { href: "/my-trees", label: "My Trees" },
];

export default function Header() {
  const { user, ready } = useAuth();
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-10 border-b border-green-900/20 bg-green-800 text-white">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-3 py-2">
        <Link href="/" className="font-bold whitespace-nowrap">🎄 Tree Ratings</Link>
        {ready && (
          user ? (
            <button onClick={signOut} className="rounded px-2 py-1 text-sm underline">Sign out</button>
          ) : (
            <button onClick={() => signInWithGoogle()} className="rounded bg-white px-3 py-1 text-sm font-medium text-green-900">
              Continue with Google
            </button>
          )
        )}
      </div>
      <nav className="mx-auto flex max-w-xl gap-1 px-2 pb-2">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={pathname === l.href ? "page" : undefined}
            className={`flex-1 rounded px-2 py-2 text-center text-sm ${pathname === l.href ? "bg-white text-green-900 font-semibold" : "bg-green-700"}`}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
