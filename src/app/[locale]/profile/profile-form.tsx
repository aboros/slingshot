"use client";

import { useActionState, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ds/submit-button";
import {
  CheckRow,
  Field,
  Notice,
  fieldControlClass,
  useStatusMessage,
} from "@/components/ds";
import { Textarea } from "@/components/ui/textarea";
import { resizeToJpeg } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";
import { saveProfile, type ProfileState } from "./actions";

export type ProfileValues = {
  userId: string;
  displayName: string;
  country: string;
  bio: string;
  links: string[];
  photoPath: string | null;
  showPhoto: boolean;
  showBio: boolean;
  showLinks: boolean;
};

const initial: ProfileState = { status: "idle" };

export function ProfileForm({
  values,
  countries,
  photoUrl,
}: {
  values: ProfileValues;
  countries: { code: string; name: string }[];
  photoUrl: string | null;
}) {
  const t = useTranslations("Profile");
  const locale = useLocale();
  const [state, action] = useActionState(saveProfile, initial);
  const [photoPath, setPhotoPath] = useState(values.photoPath);
  const [preview, setPreview] = useState(photoUrl);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setPhotoError(false);
    setUploading(true);
    try {
      const blob = await resizeToJpeg(file);
      const supabase = createClient();
      const path = `${values.userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage
        .from("avatars")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      setPhotoPath(path);
      setPreview(URL.createObjectURL(blob));
    } catch {
      setPhotoError(true);
    } finally {
      setUploading(false);
    }
  }

  const { show } = useStatusMessage();
  useEffect(() => {
    if (state.status === "saved") {
      show({ tone: "success", message: t("saved") });
    } else if (state.status === "error") {
      show({ tone: "error", message: t(`errors.${state.error}`) });
    }
  }, [state, show, t]);

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="photoPath" value={photoPath ?? ""} />

      <Field label={t("displayName")} htmlFor="displayName">
        <input
          id="displayName"
          name="displayName"
          defaultValue={values.displayName}
          required
          maxLength={100}
          className={fieldControlClass}
        />
      </Field>

      <Field label={t("country")} htmlFor="country">
        <select
          id="country"
          name="country"
          // An uncontrolled select ignores a changed defaultValue; remount it.
          key={values.country}
          defaultValue={values.country}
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

      <div className="flex flex-col gap-1">
        <Field label={t("bio")} htmlFor="bio" hint={t("bioHint")}>
          <Textarea
            id="bio"
            name="bio"
            defaultValue={values.bio}
            maxLength={500}
          />
        </Field>
        <CheckRow
          name="showBio"
          defaultChecked={values.showBio}
          label={t("showBio")}
        />
      </div>

      <div className="flex flex-col gap-1">
        <Field label={t("links")} htmlFor="links" hint={t("linksHint")}>
          <Textarea
            id="links"
            name="links"
            defaultValue={values.links.join("\n")}
          />
        </Field>
        <CheckRow
          name="showLinks"
          defaultChecked={values.showLinks}
          label={t("showLinks")}
        />
      </div>

      <div className="flex flex-col gap-1">
        <Field
          label={t("photo")}
          htmlFor="photo"
          hint={uploading ? t("photoUploading") : t("photoHint")}
        >
          <div className="flex items-center gap-4">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt=""
                className="size-[72px] shrink-0 rounded-pill object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="size-[72px] shrink-0 rounded-pill bg-surface"
              />
            )}
            <input
              id="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => onFile(e.target.files?.[0])}
              disabled={uploading}
              className="min-w-0 flex-1 text-label file:mr-3 file:h-touch file:rounded-xl file:border-[1.5px] file:border-border file:bg-transparent file:px-4 file:text-body file:font-semibold"
            />
          </div>
        </Field>
        {photoPath && (
          <Button
            type="button"
            variant="outline"
            size="touch"
            className="self-start"
            onClick={() => {
              setPhotoPath(null);
              setPreview(null);
            }}
          >
            {t("photoRemove")}
          </Button>
        )}
        {photoError && <Notice tone="error">{t("photoFailed")}</Notice>}
        <CheckRow
          name="showPhoto"
          defaultChecked={values.showPhoto}
          label={t("showPhoto")}
        />
      </div>

      <SubmitButton size="primary" disabled={uploading}>
        {t("save")}
      </SubmitButton>
    </form>
  );
}
