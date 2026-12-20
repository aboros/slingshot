"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, fieldControlClass } from "@/components/ds";
import { sendMagicLink, type LoginState } from "./actions";

const initialState: LoginState = { status: "idle" };

export function LoginForm() {
  const t = useTranslations("Login");
  const locale = useLocale();
  const [state, action, pending] = useActionState(sendMagicLink, initialState);

  if (state.status === "sent") {
    return (
      <div
        role="status"
        className="flex flex-col gap-1 rounded-xl bg-hit-soft p-3.5 text-hit-text"
      >
        <h2 className="text-body font-bold">{t("sentTitle")}</h2>
        <p className="text-body">{t("sentBody", { email: state.email })}</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <Field label={t("emailLabel")} htmlFor="email">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className={fieldControlClass}
          aria-invalid={state.status === "error"}
          aria-describedby={
            state.status === "error" ? "login-error" : undefined
          }
        />
      </Field>
      {state.status === "error" && (
        <p id="login-error" role="alert" className="text-body text-miss">
          {t(state.error)}
        </p>
      )}
      <Button type="submit" size="primary" disabled={pending}>
        {pending ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}
