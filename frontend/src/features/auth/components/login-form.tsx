"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { login } from "@/features/auth/api/login";
import {
  validateLoginForm,
  type LoginFormErrors,
  type LoginFormValues,
} from "@/features/auth/schemas/login.schema";

/** Login.dc.html's inputs: taller and darker than the shared field default. */
const FIELD_CLASS = "h-12 rounded-lg bg-surface-900 px-3.5 text-[15px]";

/** The login card: email + password. Redirects to /home on success. */
export function LoginForm() {
  const router = useRouter();
  const [values, setValues] = useState<LoginFormValues>({ email: "", password: "" });
  const [errors, setErrors] = useState<LoginFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const fieldErrors = validateLoginForm(values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      await login(values);
      router.push("/home");
      router.refresh();
    } catch (error) {
      setFormError(
        error instanceof ApiError ? error.message : "Could not sign in. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="relative flex w-full max-w-[420px] flex-col gap-ds-4 rounded-xl border border-border-strong bg-surface-800 p-ds-6 shadow-md inset-shadow-highlight"
    >
      <FormField
        id="email"
        type="email"
        autoComplete="email"
        label="Email"
        placeholder="you@example.com"
        value={values.email}
        onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
        error={errors.email}
        className={FIELD_CLASS}
      />
      <FormField
        id="password"
        type="password"
        autoComplete="current-password"
        label="Password"
        placeholder="••••••••"
        value={values.password}
        onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
        error={errors.password}
        className={FIELD_CLASS}
      />

      {formError ? (
        <p role="alert" className="text-body-sm text-data-negative">
          {formError}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={isSubmitting}
        className="mt-ds-1 h-12 gap-ds-2 rounded-lg text-[15px] font-semibold inset-shadow-[0_1px_0_rgba(255,255,255,0.25)]"
      >
        {isSubmitting ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : null}
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
