"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { setPasswordSchema } from "@/lib/validations/auth";
import { businessAuthService } from "@/services/businessAuthService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SetPasswordForm({ token }) {
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(setPasswordSchema) });

  const onSubmit = async ({ password }) => {
    setServerError("");
    setIsSubmitting(true);
    try {
      await businessAuthService.acceptInvite({ token, password });
      setSuccess(true);
    } catch (err) {
      setServerError(err.data?.error ?? err.message ?? "Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="rounded-lg border border-border bg-surface p-8 text-center shadow-sm">
        <p className="mb-1 text-lg font-semibold tracking-tight">
          Locals<span className="text-gold" data-no-translate>Choice</span>
        </p>
        <h1 className="mt-4 text-xl font-semibold text-charcoal">Password set</h1>
        <p className="mt-2 text-sm text-muted-fg">
          Your Business OS account is ready. You can now sign in.
        </p>
        <Button asChild className="mt-6 w-full bg-gold text-black hover:bg-gold-hover">
          <a href="/">Go to sign in</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-8 shadow-sm">
      <div className="mb-6 text-center">
        <p className="mb-1 text-lg font-semibold tracking-tight">
          Locals<span className="text-gold" data-no-translate>Choice</span>
        </p>
        <h1 className="text-xl font-semibold text-charcoal">Set your password</h1>
        <p className="mt-1 text-sm text-muted-fg">Activate your Business OS account</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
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
              Setting password…
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <KeyRound size={15} />
              Set password
            </span>
          )}
        </Button>
      </form>
    </div>
  );
}
