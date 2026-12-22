"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Field, fieldControlClass } from "@/components/ds";
import { Button } from "@/components/ui/button";

/**
 * Assigns a scorer by exact email address: the fallback of the Add scorer sheet
 * for people the name search cannot find. The field follows the search text
 * until it is edited; the value stays when it fails and clears when it worked.
 */
export function ScorerEmailForm({
  initialEmail,
  autoFocus,
  onAdd,
}: {
  initialEmail: string;
  autoFocus: boolean;
  /** Resolves to true when the scorer was added */
  onAdd: (email: string) => Promise<boolean>;
}) {
  const t = useTranslations("Organiser");
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState(initialEmail);
  const edited = useRef(false);
  useEffect(() => {
    if (!edited.current) setEmail(initialEmail);
  }, [initialEmail]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    const added = await onAdd(email);
    setPending(false);
    if (added) {
      edited.current = false;
      setEmail("");
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field
        label={t("userEmail")}
        htmlFor="scorer-email"
        hint={t("addScorerHint")}
      >
        <input
          id="scorer-email"
          name="email"
          type="email"
          required
          autoFocus={autoFocus}
          placeholder="name@example.com"
          value={email}
          onChange={(e) => {
            edited.current = true;
            setEmail(e.target.value);
          }}
          className={fieldControlClass}
        />
      </Field>
      <Button type="submit" size="primary" loading={pending}>
        {t("addScorerButton")}
      </Button>
    </form>
  );
}
