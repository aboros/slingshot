"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

/**
 * Submit button of a Server Action form: while the form's action runs it shows
 * the Button `loading` state (spinner, `aria-busy`, not clickable) and keeps
 * its label. Use it in every `<form action={...}>`.
 */
export function SubmitButton(props: React.ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return <Button {...props} type="submit" loading={props.loading || pending} />;
}
