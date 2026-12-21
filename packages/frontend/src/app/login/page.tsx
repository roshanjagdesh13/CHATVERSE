"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authApi } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    adult: false,
    code: "",
    email: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [confirmAge, setConfirmAge] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await authApi.login(formData);
      const { user, revision } = response.data;
      localStorage.setItem("user", JSON.stringify({ id: user.id }));
      localStorage.setItem("sessionRevision", revision);

      router.push("/dashboard");
    } catch (err: any) {
      if (err.response?.data?.code === "ADULT_CONFIRMATION_REQUIRED")
        setConfirmAge(true);
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">Welcome Back</h1>
          <p className="text-white/80">Sign in to continue to CHATVERSE</p>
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
                Password
              </label>
              <input
                id="field1"
                type="password"
                required
                value={formData.password}
                onChange={(e) =>
                  setFormData({ ...formData, password: e.target.value })
                }
                className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                placeholder="••••••••"
              />
            </div>

            <label className="block text-sm text-white">
              Authenticator or recovery code (if enabled)
              <input
                autoComplete="one-time-code"
                className="block w-full p-3 rounded-lg mt-2 bg-white/10"
                value={formData.code}
                onChange={(e) =>
                  setFormData({ ...formData, code: e.target.value.trim() })
                }
              />
            </label>
            {confirmAge && (
              <label className="flex gap-2 items-center text-white">
                <input
                  type="checkbox"
                  required
                  checked={formData.adult}
                  onChange={(e) =>
                    setFormData({ ...formData, adult: e.target.checked })
                  }
                />
                I confirm I am 18 or older
              </label>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-white text-purple-600 rounded-lg font-semibold hover:bg-white/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Signing In..." : "Sign In"}
            </button>
          </form>
          <Link className="block mt-4" href="/account">
            Forgot your password?
          </Link>

          <div className="mt-6 text-center">
            <p className="text-white/70">
              Don't have an account?{" "}
              <Link
                href="/register"
                className="text-white font-semibold hover:underline"
              >
                Sign Up
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
