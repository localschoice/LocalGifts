"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, AnimatePresence } from "framer-motion";
import { resendEmailSchema } from "@/lib/validations/pass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ResendEmailForm({ defaultEmail, onSubmit, isSubmitting, error, success }) {
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(resendEmailSchema),
    defaultValues: { email: defaultEmail ?? "" },
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="resend-email">Email address</Label>
        <Input
          id="resend-email"
          type="email"
          placeholder="customer@example.com"
          {...register("email")}
          className={errors.email ? "border-destructive focus-visible:ring-destructive" : ""}
        />
        <AnimatePresence mode="wait">
          {errors.email && (
            <motion.p key="err" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="text-xs text-destructive">
              {errors.email.message}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        {error && (
          <motion.p key="server-err" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </motion.p>
        )}
        {success && (
          <motion.p key="success" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm text-success">
            Email sent successfully.
          </motion.p>
        )}
      </AnimatePresence>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting} className="bg-gold text-black hover:bg-gold-hover">
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
              Sending…
            </span>
          ) : "Resend email"}
        </Button>
      </div>
    </form>
  );
}
