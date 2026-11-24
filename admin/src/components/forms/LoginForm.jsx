"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { loginSchema } from "@/lib/validations/auth";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginForm({ showFill = false }) {
  const { login } = useAuth();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values) => {
    setServerError("");
    setIsSubmitting(true);
    try {
      const session = await login(values);
      const dest =
        session.role === "admin" ? "/admin" : session.role === "partner" ? "/business" : "/";
      router.push(dest);
    } catch (err) {
      const msg =
        err.status === 401
          ? "Invalid email or password."
          : err.data?.error ?? err.message ?? "Login failed. Please try again.";
      setServerError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-8 shadow-sm">
      <div className="mb-6 text-center">
        <p className="mb-1 text-lg font-semibold tracking-tight">
          Locals<span className="text-gold" data-no-translate>Choice</span>
        </p>
        <h1 className="text-xl font-semibold text-charcoal">Welcome back</h1>
        <p className="mt-1 text-sm text-muted-fg">Sign in to your account</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...register("email")}
            className={errors.email ? "border-destructive focus-visible:ring-destructive" : ""}
          />
          <AnimatePresence mode="wait">
            {errors.email && (
              <motion.p
                key="email-err"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="text-xs text-destructive"
              >
                {errors.email.message}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              {...register("password")}
              className={`pr-10 ${errors.password ? "border-destructive focus-visible:ring-destructive" : ""}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              tabIndex={-1}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-fg hover:text-charcoal"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <AnimatePresence mode="wait">
            {errors.password && (
              <motion.p
                key="pw-err"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="text-xs text-destructive"
              >
                {errors.password.message}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence mode="wait">
          {serverError && (
            <motion.div
              key="server-err"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {serverError}
            </motion.div>
          )}
        </AnimatePresence>

        <Button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-gold text-black hover:bg-gold-hover"
        >
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
              Signing in…
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <LogIn size={15} />
              Sign in
            </span>
          )}
        </Button>

        {showFill && (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="w-1/2"
              onClick={() => {
                setValue("email", "admin@localschoice.com");
                setValue("password", "LocalsChoice2026!");
              }}
            >
              Fill Locals Choice
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-1/2"
              onClick={() => {
                setValue("email", "admin@localgifts.com");
                setValue("password", "LocalGifts2026!");
              }}
            >
              Fill LocalGifts
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
