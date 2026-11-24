"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, AnimatePresence } from "framer-motion";
import { createPartnerSchema } from "@/lib/validations/partner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function CreatePartnerForm({ onSubmit, isSubmitting, error }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm({ resolver: zodResolver(createPartnerSchema) });

  const handleValid = async (values) => {
    await onSubmit(values);
    reset();
  };

  return (
    <form onSubmit={handleSubmit(handleValid)} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="partner-name">Business name</Label>
        <Input
          id="partner-name"
          placeholder="Café De Hoek"
          {...register("name")}
          className={errors.name ? "border-destructive focus-visible:ring-destructive" : ""}
        />
        <AnimatePresence mode="wait">
          {errors.name && (
            <motion.p
              key="name-err"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="text-xs text-destructive"
            >
              {errors.name.message}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="partner-email">Email</Label>
        <Input
          id="partner-email"
          type="email"
          placeholder="owner@example.com"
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

      <AnimatePresence mode="wait">
        {error && (
          <motion.p
            key="server-err"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="bg-gold text-black hover:bg-gold-hover"
        >
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
              Creating…
            </span>
          ) : (
            "Create partner"
          )}
        </Button>
      </div>
    </form>
  );
}
