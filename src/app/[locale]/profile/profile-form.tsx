"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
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
  const [state, action, pending] = useActionState(saveProfile, initial);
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

  const errorKey = state.status === "error" ? state.error : null;

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="photoPath" value={photoPath ?? ""} />

      <div className="flex flex-col gap-2">
        <Label htmlFor="displayName">{t("displayName")}</Label>
        <Input
          id="displayName"
          name="displayName"
          defaultValue={values.displayName}
          required
          maxLength={100}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="country">{t("country")}</Label>
        <NativeSelect id="country" name="country" defaultValue={values.country}>
          <option value="">{t("countryNone")}</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="bio">{t("bio")}</Label>
        <Textarea
          id="bio"
          name="bio"
          defaultValue={values.bio}
          maxLength={500}
        />
        <p className="text-sm text-muted-foreground">{t("bioHint")}</p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="showBio"
            defaultChecked={values.showBio}
            className="size-4"
          />
          {t("showBio")}
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="links">{t("links")}</Label>
        <Textarea
          id="links"
          name="links"
          defaultValue={values.links.join("\n")}
        />
        <p className="text-sm text-muted-foreground">{t("linksHint")}</p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="showLinks"
            defaultChecked={values.showLinks}
            className="size-4"
          />
          {t("showLinks")}
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="photo">{t("photo")}</Label>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt=""
            className="size-24 rounded-full object-cover"
          />
        )}
        <Input
          id="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => onFile(e.target.files?.[0])}
          disabled={uploading}
        />
        <p className="text-sm text-muted-foreground">
          {uploading ? t("photoUploading") : t("photoHint")}
        </p>
        {photoPath && (
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPhotoPath(null);
                setPreview(null);
              }}
            >
              {t("photoRemove")}
            </Button>
          </div>
        )}
        {photoError && (
          <p role="alert" className="text-sm text-destructive">
            {t("photoFailed")}
          </p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="showPhoto"
            defaultChecked={values.showPhoto}
            className="size-4"
          />
          {t("showPhoto")}
        </label>
      </div>

      {errorKey && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${errorKey}`)}
        </p>
      )}
      {state.status === "saved" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {t("saved")}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending || uploading}>
          {pending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
