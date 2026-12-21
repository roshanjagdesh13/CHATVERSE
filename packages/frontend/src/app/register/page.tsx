"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authApi } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    adult: false,
    email: "",
    username: "",
    password: "",
    displayName: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await authApi.register(formData);
      const { user, revision } = response.data;
      localStorage.setItem("user", JSON.stringify({ id: user.id }));
      localStorage.setItem("sessionRevision", revision);

      router.push("/dashboard");
    } catch (err: any) {
      setError(err.response?.data?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">Join CHATVERSE</h1>
          <p className="text-white/80">
            Create your account and start chatting
          </p>
        </div>

        <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 border border-white/20">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-3 text-white text-sm">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="field0"
                className="block text-white mb-2 text-sm font-medium"
              >
                Email
              </label>
              <input
                id="field0"
                type="email"
                required
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                placeholder="your@email.com"
              />
            </div>

            <div>
              <label
                htmlFor="field1"
                className="block text-white mb-2 text-sm font-medium"
              >
                Username
              </label>
              <input
                id="field1"
                type="text"
                required
                value={formData.username}
                onChange={(e) =>
                  setFormData({ ...formData, username: e.target.value })
                }
                className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                placeholder="username"
                pattern="[a-zA-Z0-9_]{3,24}"
                title="3–24 letters, digits or underscores"
              />
            </div>

            <div>
              <label
                htmlFor="field2"
                className="block text-white mb-2 text-sm font-medium"
              >
                Display Name
              </label>
              <input
                id="field2"
                type="text"
                required
                value={formData.displayName}
                onChange={(e) =>
                  setFormData({ ...formData, displayName: e.target.value })
                }
                className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                placeholder="Your Name"
              />
            </div>

            <div>
              <label
                htmlFor="field3"
                className="block text-white mb-2 text-sm font-medium"
              >
                Password
              </label>
              <input
                id="field3"
                type="password"
                minLength={10}
                title="10 characters minimum"
                required
                value={formData.password}
                onChange={(e) =>
                  setFormData({ ...formData, password: e.target.value })
                }
                className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                placeholder="10+ characters"
              />
            </div>

            <label className="flex gap-3 items-start text-sm text-white">
              <input
                style={{ width: 20, height: 20 }}
                type="checkbox"
                required
                checked={formData.adult}
                onChange={(e) =>
                  setFormData({ ...formData, adult: e.target.checked })
                }
              />
              I am 18 or older. This local service stores chat on the server.
              Never share sensitive data or abusive material.
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-white text-purple-600 rounded-lg font-semibold hover:bg-white/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Creating Account..." : "Sign Up"}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-white/70">
              Already have an account?{" "}
              <Link
                href="/login"
                className="text-white font-semibold hover:underline"
              >
                Sign In
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
