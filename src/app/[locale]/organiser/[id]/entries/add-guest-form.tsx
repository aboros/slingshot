"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Field, Notice, fieldControlClass } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addGuestAction, type EntryResult } from "../../actions";

/**
 * The guest form of the Add player sheet. The display name starts as the text
 * searched for and follows it until the organiser edits the name themselves.
 * Submitting does not reload the page: the result goes back to the entries
 * screen, which shows the new entry and the message; the typed values stay
 * when it fails and clear when it worked.
 */
export function AddGuestForm({
  tournamentId,
  categoryId,
  categoryLabel,
  isKids,
  countries,
  initialName,
  autoFocus,
  onResult,
}: {
  tournamentId: string;
  categoryId: string;
  categoryLabel: string;
  isKids: boolean;
  countries: { code: string; name: string }[];
  initialName: string;
  autoFocus: boolean;
  onResult: (result: EntryResult) => void;
}) {
  const t = useTranslations("Organiser");
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState(initialName);
  const edited = useRef(false);
  useEffect(() => {
    if (!edited.current) setName(initialName);
  }, [initialName]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const f = new FormData(e.currentTarget);
    setPending(true);
    const result = await addGuestAction({
      tournamentId,
      categoryId,
      displayName: name,
      country: String(f.get("country") ?? ""),
      note: String(f.get("note") ?? ""),
    });
    setPending(false);
    if (result.entry) {
      formRef.current?.reset();
      edited.current = false;
      setName("");
      nameRef.current?.focus();
    }
    onResult(result);
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field
        label={t("displayName")}
        htmlFor="gname"
        hint={initialName ? t("nameHintPrefilled") : t("publicNotice")}
      >
        <input
          ref={nameRef}
          id="gname"
          name="displayName"
          required
          maxLength={100}
          autoFocus={autoFocus}
          value={name}
          onChange={(e) => {
            edited.current = true;
            setName(e.target.value);
          }}
          className={fieldControlClass}
        />
      </Field>
      <Field label={t("country")} htmlFor="gcountry">
        <select
          id="gcountry"
          name="country"
          defaultValue=""
          className={fieldControlClass}
        >
          <option value="">{t("countryNone")}</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("note")} htmlFor="gnote" hint={t("noteHint")}>
        <Textarea id="gnote" name="note" maxLength={1000} />
      </Field>
      {isKids && <Notice tone="info">{t("kidsHint")}</Notice>}
      <Button type="submit" size="primary" loading={pending}>
        {t("createAndAdd", { category: categoryLabel })}
      </Button>
    </form>
  );
}
