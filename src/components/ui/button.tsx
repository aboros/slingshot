import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ds/spinner";

const buttonCva = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border-[1.5px] border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground [&:is(:hover,[data-force=hover])]:bg-brand-hover [&:is(:active,[data-force=pressed]):not(:disabled)]:bg-brand-pressed [&:is(:active,[data-force=pressed]):not(:disabled)]:border-brand [&:is(:focus-visible,[data-force=focus])]:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--brand)] [&:is(:active,[data-force=pressed]):not(:disabled)]:shadow-[inset_0_0_0_3px_var(--surface)] [&:is(:disabled,[data-force=disabled])]:border-border [&:is(:disabled,[data-force=disabled])]:bg-control-quiet [&:is(:disabled,[data-force=disabled])]:text-muted-foreground",
        outline:
          "border-border bg-control text-foreground aria-expanded:bg-muted aria-expanded:text-foreground [&:is(:hover,[data-force=hover])]:bg-control-quiet [&:is(:active,[data-force=pressed]):not(:disabled)]:bg-border [&:is(:active,[data-force=pressed]):not(:disabled)]:border-border [&:is(:focus-visible,[data-force=focus])]:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--brand)] [&:is(:active,[data-force=pressed]):not(:disabled)]:shadow-[inset_0_0_0_3px_var(--surface)] [&:is(:disabled,[data-force=disabled])]:border-border [&:is(:disabled,[data-force=disabled])]:bg-control-quiet [&:is(:disabled,[data-force=disabled])]:text-muted-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-miss text-background [&:is(:hover,[data-force=hover])]:bg-miss-hover [&:is(:active,[data-force=pressed]):not(:disabled)]:bg-miss-pressed [&:is(:active,[data-force=pressed]):not(:disabled)]:border-miss [&:is(:focus-visible,[data-force=focus])]:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--brand)] [&:is(:active,[data-force=pressed]):not(:disabled)]:shadow-[inset_0_0_0_3px_var(--surface)] [&:is(:disabled,[data-force=disabled])]:border-border [&:is(:disabled,[data-force=disabled])]:bg-control-quiet [&:is(:disabled,[data-force=disabled])]:text-muted-foreground",
        "danger-outline":
          "border-miss bg-control text-miss [&:is(:hover,[data-force=hover])]:bg-miss-soft [&:is(:active,[data-force=pressed]):not(:disabled)]:bg-miss-soft-pressed [&:is(:active,[data-force=pressed]):not(:disabled)]:border-miss [&:is(:focus-visible,[data-force=focus])]:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--brand)] [&:is(:active,[data-force=pressed]):not(:disabled)]:shadow-[inset_0_0_0_3px_var(--surface)] [&:is(:disabled,[data-force=disabled])]:border-border [&:is(:disabled,[data-force=disabled])]:bg-control-quiet [&:is(:disabled,[data-force=disabled])]:text-muted-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        touch: "h-touch gap-2 rounded-xl px-6 text-body font-semibold",
        md: "h-[52px] gap-2 rounded-xl px-6 text-body font-semibold",
        primary: "h-primary gap-2 rounded-xl px-6 text-body font-bold",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/**
 * `loading` is for an action that is running: a spinner replaces the icon
 * space before the label, the button keeps its colours and label, is not
 * clickable (Base UI `focusableWhenDisabled`) and announces `aria-busy`. It is not `disabled`, so it keeps the variant's
 * look as in Paper.
 */
function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  children,
  disabled,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonCva> & { loading?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-loading={loading ? "" : undefined}
      aria-busy={loading || undefined}
      className={cn(
        buttonVariants({ variant, size, className }),
        loading && "pointer-events-none",
      )}
      // Base UI blocks clicks and Enter/Space and sets aria-disabled, but keeps
      // the button focusable and without the `disabled` attribute (so the
      // variant's own look stays, not the grey disabled one).
      disabled={disabled || loading}
      focusableWhenDisabled={loading || undefined}
      {...props}
    >
      {loading && <Spinner size={20} className="text-current" />}
      {children as React.ReactNode}
    </ButtonPrimitive>
  );
}

/**
 * Class names for a button-styled element (a Link). Merged through `cn`, so a
 * variant's `border-border` beats the base `border-transparent`, as it does on
 * the Button component.
 */
function buttonVariants(props?: Parameters<typeof buttonCva>[0]) {
  return cn(buttonCva(props));
}

export { Button, buttonVariants };
